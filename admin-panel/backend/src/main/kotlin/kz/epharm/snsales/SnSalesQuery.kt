package kz.epharm.snsales

import java.sql.Date
import java.sql.ResultSet
import java.time.Clock
import java.time.LocalDate
import kz.epharm.dashboard.service.AnalyticsPeriod
import kz.epharm.dashboard.service.StatementLimit
import kz.epharm.shared.error.AppException
import kz.epharm.shared.error.ErrorCode
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

/** A column the sales can be cut by. Only these names reach SQL: the request picks from the list, it never writes SQL. */
enum class SnDim(private val parts: List<Pair<String, String>>, val needs: Set<String>) {
    day(listOf("s.day" to "day"), emptySet()),
    pharmacy(
        listOf("s.profile_id" to "profile_id", "pl.pharmacy_id" to "pharmacy_id", "pl.pharmacy_name" to "pharmacy_name"),
        setOf("place"),
    ),
    city(listOf("pl.city" to "city"), setOf("place")),
    division(listOf("pl.division" to "division"), setOf("place")),
    product(listOf("u.product_id" to "product_id", "pr.ware_uuid" to "ware_uuid", "pr.name" to "product_name"), setOf("product")),
    manufacturer(listOf("pr.manufacturer" to "manufacturer"), setOf("product")),
    category(listOf("pr.category" to "category"), setOf("product")),
    supplier(listOf("su.name" to "supplier"), setOf("supplier")),
    ;

    /** `expr AS alias, ` for the SELECT list. */
    val select: String get() = parts.joinToString("") { (expr, alias) -> "$expr AS $alias, " }

    /** The expressions to GROUP BY: names would be ambiguous (s.day and ep.day). */
    val groupBy: List<String> get() = parts.map { it.first }

    /** The output columns of this cut, in the order a row lists them. */
    val columns: List<String> get() = parts.map { it.second }

    companion object {
        fun parse(by: String?, default: List<SnDim>): List<SnDim> {
            if (by.isNullOrBlank()) return default
            val names = by.split(",").map { it.trim() }.filter { it.isNotEmpty() }
            return names.map { name ->
                entries.firstOrNull { it.name == name } ?: throw AppException(
                    ErrorCode.VALIDATION_FAILED,
                    "Неизвестный разрез «$name»; можно: ${entries.joinToString(", ")}",
                    HttpStatus.BAD_REQUEST,
                )
            }.distinct()
        }
    }
}

data class SnHeldDto(val from: String?, val to: String?, val days: Int, val finalDays: Int, val lastReadAt: String?)

data class SnRowsDto(
    val from: String,
    val to: String,
    val groupBy: List<SnDim>,
    /** Days of the period the server does not hold (older than the kept window, today, or not read yet). */
    val missingDays: List<String>,
    val total: Int,
    val limit: Int,
    val offset: Int,
    val rows: List<Map<String, Any?>>,
)

/** Reads the whole Standard-N sales held by [SnSalesJob]; every figure in tenge and packs, sales minus returns. */
@Service
class SnSalesQuery(
    private val jdbc: NamedParameterJdbcTemplate,
    private val clock: Clock = Clock.systemUTC(),
) {
    @Transactional(readOnly = true)
    fun held(): SnHeldDto {
        jdbc.jdbcTemplate.execute(StatementLimit.PAGE)
        return jdbc.query(
            "SELECT min(day) f, max(day) t, count(*) n, count(*) FILTER (WHERE final) fin, max(read_at) r FROM sn_sales_days",
            MapSqlParameterSource(),
        ) { rs, _ ->
            SnHeldDto(
                rs.getDate("f")?.toString(), rs.getDate("t")?.toString(), rs.getInt("n"), rs.getInt("fin"),
                rs.getTimestamp("r")?.toInstant()?.toString(),
            )
        }.first()
    }

    /** Sales by product, supplier and place: [by] any cuts of [SnDim]; biggest amount first, [limit] rows from [offset]. */
    @Transactional(readOnly = true)
    fun sales(from: LocalDate?, to: LocalDate?, by: List<SnDim>, limit: Int, offset: Int): SnRowsDto {
        jdbc.jdbcTemplate.execute(SLOW)
        val period = period(from, to)
        val needs = by.flatMap { it.needs }.toSet()
        val columns = by.flatMap { it.columns }
        val sql = buildString {
            if ("place" in needs) append("WITH $PLACE ")
            append("SELECT ")
            by.forEach { append(it.select) }
            append(
                """
                sum(u.lines)::bigint AS lines, round(sum(u.qty) / 1000.0, 3) AS quantity,
                round(sum(u.amount) / 100.0, 2) AS amount, count(*) OVER () AS total_rows
                FROM sn_sales_day s
                CROSS JOIN LATERAL unnest(s.product_ids, s.supplier_ids, s.lines, s.qty_milli, s.sum_tiyn)
                    AS u(product_id, supplier_id, lines, qty, amount)
                """,
            )
            if ("place" in needs) append(" LEFT JOIN place pl ON pl.profile_id = s.profile_id")
            if ("product" in needs) append(" LEFT JOIN sn_products pr ON pr.id = u.product_id")
            if ("supplier" in needs) append(" LEFT JOIN sn_suppliers su ON su.id = u.supplier_id")
            append(" WHERE s.day BETWEEN :from AND :to")
            val group = by.flatMap { it.groupBy }
            if (group.isNotEmpty()) append(" GROUP BY ").append(group.joinToString(", "))
            append(" ORDER BY amount DESC")
            if (group.isNotEmpty()) append(", ").append(group.joinToString(", "))
            append(" LIMIT :limit OFFSET :offset")
        }
        var total = 0
        val rows = jdbc.query(sql, params(period).addValue("limit", limit).addValue("offset", offset)) { rs, _ ->
            total = rs.getInt("total_rows")
            row(rs, columns + listOf("lines", "quantity", "amount"))
        }
        return SnRowsDto(period.from.toString(), period.to.toString(), by, missing(period), total, limit, offset, rows)
    }

    /**
     * Receipts, sales and returns of Standard-N by [by] (day, pharmacy, city, division; none: the total), next to what ePharm
     * itself saw on the same days and pharmacies, so the completeness of ePharm is seen in one table.
     */
    @Transactional(readOnly = true)
    fun totals(from: LocalDate?, to: LocalDate?, by: List<SnDim>): SnRowsDto {
        jdbc.jdbcTemplate.execute(SLOW)
        val period = period(from, to)
        by.firstOrNull { it.needs.any { n -> n != "place" } }?.let {
            throw AppException(ErrorCode.VALIDATION_FAILED, "Итоги режутся только по day, pharmacy, city, division", HttpStatus.BAD_REQUEST)
        }
        val columns = by.flatMap { it.columns }
        val select = by.joinToString("") { it.select }
        val keys = by.flatMap { it.groupBy }
        val group = if (keys.isEmpty()) "" else " GROUP BY " + keys.joinToString(", ")
        val sql = """
            WITH $PLACE,
            ep AS (
                SELECT d.day, p.standardn_profile_id AS profile_id, sum(d.receipts) AS receipts, sum(d.amount) AS amount
                FROM pharmacist_sales_daily d
                JOIN pharmacies p ON p.id = d.pharmacy_id AND p.standardn_profile_id IS NOT NULL
                WHERE d.day BETWEEN :from AND :to
                GROUP BY 1, 2
            )
            SELECT $select
                   sum(s.receipts)::bigint AS receipts, round(sum(s.amount_tiyn) / 100.0, 2) AS amount,
                   sum(s.returns)::bigint AS returns, round(sum(s.returns_tiyn) / 100.0, 2) AS returns_amount,
                   COALESCE(sum(ep.receipts), 0)::bigint AS epharm_receipts, COALESCE(sum(ep.amount), 0)::bigint AS epharm_amount,
                   count(*) OVER () AS total_rows
            FROM sn_sales_day s
            LEFT JOIN place pl ON pl.profile_id = s.profile_id
            LEFT JOIN ep ON ep.day = s.day AND ep.profile_id = s.profile_id
            WHERE s.day BETWEEN :from AND :to
            $group
            ORDER BY ${if (keys.isEmpty()) "1" else keys.joinToString(", ")}
        """
        val out = columns + listOf("receipts", "amount", "returns", "returns_amount", "epharm_receipts", "epharm_amount")
        var total = 0
        val rows = jdbc.query(sql, params(period)) { rs, _ ->
            total = rs.getInt("total_rows")
            row(rs, out).let { r -> r + ("epharm_share_pct" to SnShare.pct(r["epharm_amount"], r["amount"])) }
        }
        return SnRowsDto(period.from.toString(), period.to.toString(), by, missing(period), total, rows.size, 0, rows)
    }

    /** Receipts by cash-desk user and pharmacy (by day when [daily]); the ePharm card when the IIN matches one. No IINs out. */
    @Transactional(readOnly = true)
    fun sellers(from: LocalDate?, to: LocalDate?, daily: Boolean, limit: Int, offset: Int): SnRowsDto {
        jdbc.jdbcTemplate.execute(SLOW)
        val period = period(from, to)
        val day = if (daily) "s.day, " else ""
        val sql = """
            WITH $PLACE
            SELECT $day s.profile_id, pl.pharmacy_id, pl.pharmacy_name, pl.city, pl.division,
                   s.user_id AS seller_user_id, max(s.name) AS seller_name, max(ph.id) AS pharmacist_id,
                   sum(s.receipts)::bigint AS receipts, round(sum(s.amount_tiyn) / 100.0, 2) AS amount,
                   sum(s.returns)::bigint AS returns, round(sum(s.returns_tiyn) / 100.0, 2) AS returns_amount,
                   count(*) OVER () AS total_rows
            FROM sn_sales_sellers s
            LEFT JOIN place pl ON pl.profile_id = s.profile_id
            LEFT JOIN pharmacists ph ON ph.iin = s.iin
            WHERE s.day BETWEEN :from AND :to
            GROUP BY $day s.profile_id, pl.pharmacy_id, pl.pharmacy_name, pl.city, pl.division, s.user_id
            ORDER BY amount DESC, s.profile_id, s.user_id ${if (daily) ", s.day" else ""}
            LIMIT :limit OFFSET :offset
        """
        val columns = (if (daily) listOf("day") else emptyList()) + listOf(
            "profile_id", "pharmacy_id", "pharmacy_name", "city", "division", "seller_user_id", "seller_name",
            "pharmacist_id", "receipts", "amount", "returns", "returns_amount",
        )
        var total = 0
        val rows = jdbc.query(sql, params(period).addValue("limit", limit).addValue("offset", offset)) { rs, _ ->
            total = rs.getInt("total_rows")
            row(rs, columns)
        }
        val by = if (daily) listOf(SnDim.day, SnDim.pharmacy) else listOf(SnDim.pharmacy)
        return SnRowsDto(period.from.toString(), period.to.toString(), by, missing(period), total, limit, offset, rows)
    }

    @Transactional(readOnly = true)
    fun products(limit: Int, offset: Int): List<Map<String, Any?>> {
        jdbc.jdbcTemplate.execute(StatementLimit.PAGE)
        return jdbc.query(
            "SELECT id AS product_id, ware_uuid, name AS product_name, manufacturer, category, atc FROM sn_products ORDER BY id LIMIT :l OFFSET :o",
            MapSqlParameterSource("l", limit).addValue("o", offset),
        ) { rs, _ -> row(rs, listOf("product_id", "ware_uuid", "product_name", "manufacturer", "category", "atc")) }
    }

    @Transactional(readOnly = true)
    fun suppliers(): List<Map<String, Any?>> {
        jdbc.jdbcTemplate.execute(StatementLimit.PAGE)
        return jdbc.query("SELECT id AS supplier_id, name AS supplier FROM sn_suppliers ORDER BY name", MapSqlParameterSource()) { rs, _ ->
            row(rs, listOf("supplier_id", "supplier"))
        }
    }

    private fun period(from: LocalDate?, to: LocalDate?): AnalyticsPeriod {
        // Yesterday is the last day Standard-N sales are held for; the default is the last 30 of them.
        val yesterday = LocalDate.now(clock.withZone(AnalyticsPeriod.ALMATY)).minusDays(1)
        return AnalyticsPeriod.of(from, to ?: yesterday, DEFAULT_DAYS, clock)
    }

    private fun missing(period: AnalyticsPeriod): List<String> {
        val held = jdbc.query(
            "SELECT day FROM sn_sales_days WHERE day BETWEEN :from AND :to",
            params(period),
        ) { rs, _ -> rs.getDate("day").toLocalDate() }.toSet()
        return period.dates().filter { it !in held }.map { it.toString() }
    }

    private fun params(period: AnalyticsPeriod) =
        MapSqlParameterSource("from", Date.valueOf(period.from)).addValue("to", Date.valueOf(period.to))

    private fun row(rs: ResultSet, columns: List<String>): Map<String, Any?> =
        columns.associateWith { name ->
            when (val v = rs.getObject(name)) {
                is Date -> v.toLocalDate().toString()
                is java.math.BigDecimal -> v.stripTrailingZeros().let { if (it.scale() <= 0) it.toBigInteger() else it }
                else -> v
            }
        }

    companion object {
        const val DEFAULT_DAYS = 30L
        const val MAX_LIMIT = 50_000

        /** Reading a long period with products unpacks millions of elements: more time than a page gets. */
        private const val SLOW = "SET LOCAL statement_timeout = '60s'"

        /**
         * The pharmacy of each Standard-N profile: the ePharm card when one is linked, else Standard-N's own caption.
         * G$PROFILES.CITY is a code (2001); its name is the city most cards linked to profiles of that code carry.
         */
        const val PLACE = """
            city_names AS (
                SELECT sp.city AS code, mode() WITHIN GROUP (ORDER BY ph.city) AS name
                FROM sn_profiles sp
                JOIN pharmacies ph ON ph.standardn_profile_id = sp.id
                WHERE ph.city NOT IN ('', '—')
                GROUP BY sp.city
            ),
            place AS (
                SELECT sp.id AS profile_id, ph.id AS pharmacy_id,
                       COALESCE(NULLIF(ph.name, ''), sp.caption) AS pharmacy_name,
                       COALESCE(NULLIF(NULLIF(ph.city, '—'), ''), cn.name, NULLIF(sp.city, '')) AS city,
                       dv.division, COALESCE(dv.director, '') AS director
                FROM sn_profiles sp
                LEFT JOIN (
                    SELECT DISTINCT ON (standardn_profile_id) id, name, city, standardn_profile_id
                    FROM pharmacies WHERE standardn_profile_id IS NOT NULL
                    ORDER BY standardn_profile_id, id
                ) ph ON ph.standardn_profile_id = sp.id
                LEFT JOIN city_names cn ON cn.code = sp.city
                LEFT JOIN pharmacy_divisions dv ON dv.standardn_profile_id = sp.id
            )
        """
    }
}

object SnShare {
    /** Share of [part] in [whole], %, one decimal; null when the whole is 0. */
    fun pct(part: Any?, whole: Any?): Double? {
        val p = (part as? Number)?.toDouble() ?: 0.0
        val w = (whole as? Number)?.toDouble() ?: return null
        if (w == 0.0) return null
        return Math.round(p / w * 1000.0) / 10.0
    }
}
