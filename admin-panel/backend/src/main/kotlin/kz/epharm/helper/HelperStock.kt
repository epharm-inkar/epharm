package kz.epharm.helper

import java.sql.Date
import java.time.Instant
import java.time.LocalDate
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Component

/** One product in one pharmacy: its sales in the two periods and the last day it sold at all (within the days held). */
data class HelperProductSale(val lastSale: LocalDate?, val nowTiyn: Long, val beforeTiyn: Long, val nowQtyMilli: Long)

/**
 * The Standard-N stock snapshot of `SnStockJob` (`sn_stock`) and the per-pharmacy sales of one product: what the assistant
 * shows when a product is opened (INK-542, Sasha 17.12.2026: «есть или нет… когда последняя продажа»).
 */
@Component
class HelperStock(private val jdbc: NamedParameterJdbcTemplate) {

    fun readAt(): Instant? =
        jdbc.query("SELECT max(read_at) t FROM sn_stock", MapSqlParameterSource()) { rs, _ ->
            rs.getTimestamp("t")?.toInstant()
        }.firstOrNull()

    /** For each of [products]: in how many pharmacies of the view it is in stock now. */
    fun pharmaciesWithStock(products: Set<Int>, profiles: Set<Long>?): Map<Int, Int> {
        if (products.isEmpty() || (profiles != null && profiles.isEmpty())) return emptyMap()
        val sql = """
            SELECT u.p, count(*) AS n
            FROM sn_stock s
            CROSS JOIN LATERAL unnest(s.product_ids, s.qty_milli) AS u(p, q)
            WHERE u.p = ANY(CAST(:products AS int[])) AND u.q > 0 ${if (profiles == null) "" else "AND s.profile_id IN (:ids)"}
            GROUP BY u.p
        """.trimIndent()
        return jdbc.query(sql, params(products, profiles)) { rs, _ -> rs.getInt("p") to rs.getInt("n") }.toMap()
    }

    /** Which of [products] each pharmacy has on the shelf now. */
    fun heldProducts(products: Set<Int>): Map<Long, Set<Int>> {
        if (products.isEmpty()) return emptyMap()
        val sql = """
            SELECT s.profile_id, array_agg(DISTINCT u.p) AS held
            FROM sn_stock s
            CROSS JOIN LATERAL unnest(s.product_ids, s.qty_milli) AS u(p, q)
            WHERE u.p = ANY(CAST(:products AS int[])) AND u.q > 0
            GROUP BY s.profile_id
        """.trimIndent()
        return jdbc.query(sql, params(products, null)) { rs, _ ->
            rs.getLong("profile_id") to (rs.getArray("held").array as Array<*>).mapNotNull { (it as? Number)?.toInt() }.toSet()
        }.toMap()
    }

    /** Stock of one product in each pharmacy of the view that holds it, thousandths of a pack. */
    fun stockOf(product: Int, profiles: Set<Long>?): Map<Long, Long> {
        if (profiles != null && profiles.isEmpty()) return emptyMap()
        val sql = """
            SELECT s.profile_id, sum(u.q) AS q
            FROM sn_stock s
            CROSS JOIN LATERAL unnest(s.product_ids, s.qty_milli) AS u(p, q)
            WHERE u.p = :product ${if (profiles == null) "" else "AND s.profile_id IN (:ids)"}
            GROUP BY s.profile_id
            HAVING sum(u.q) > 0
        """.trimIndent()
        return jdbc.query(sql, params(setOf(product), profiles).addValue("product", product)) { rs, _ ->
            rs.getLong("profile_id") to rs.getLong("q")
        }.toMap()
    }

    /**
     * Sales of one product in each pharmacy of the view: the period from [nowFrom] to [to], the one from [beforeFrom] before
     * it, and the last day with a sale over every day held (also today's part read so far).
     */
    fun salesOf(product: Int, beforeFrom: LocalDate, nowFrom: LocalDate, to: LocalDate, profiles: Set<Long>?): Map<Long, HelperProductSale> {
        if (profiles != null && profiles.isEmpty()) return emptyMap()
        jdbc.jdbcTemplate.execute("SET LOCAL statement_timeout = '60s'")
        val sql = """
            SELECT s.profile_id,
                   max(s.day) FILTER (WHERE u.a > 0) AS last_sale,
                   COALESCE(sum(u.a) FILTER (WHERE s.day BETWEEN :nowFrom AND :to), 0) AS now_t,
                   COALESCE(sum(u.a) FILTER (WHERE s.day BETWEEN :beforeFrom AND :beforeTo), 0) AS before_t,
                   COALESCE(sum(u.q) FILTER (WHERE s.day BETWEEN :nowFrom AND :to), 0) AS now_q
            FROM sn_sales_day s
            CROSS JOIN LATERAL unnest(s.product_ids, s.sum_tiyn, s.qty_milli) AS u(p, a, q)
            WHERE u.p = :product ${if (profiles == null) "" else "AND s.profile_id IN (:ids)"}
            GROUP BY s.profile_id
        """.trimIndent()
        val params = params(setOf(product), profiles)
            .addValue("product", product)
            .addValue("nowFrom", Date.valueOf(nowFrom))
            .addValue("to", Date.valueOf(to))
            .addValue("beforeFrom", Date.valueOf(beforeFrom))
            .addValue("beforeTo", Date.valueOf(nowFrom.minusDays(1)))
        return jdbc.query(sql, params) { rs, _ ->
            rs.getLong("profile_id") to HelperProductSale(
                lastSale = rs.getDate("last_sale")?.toLocalDate(),
                nowTiyn = rs.getLong("now_t"),
                beforeTiyn = rs.getLong("before_t"),
                nowQtyMilli = rs.getLong("now_q"),
            )
        }.toMap()
    }

    fun product(product: Int): Pair<String, String>? =
        jdbc.query(
            "SELECT name, manufacturer FROM sn_products WHERE id = :id",
            MapSqlParameterSource("id", product),
        ) { rs, _ -> rs.getString("name").orEmpty() to rs.getString("manufacturer").orEmpty() }.firstOrNull()

    private fun params(products: Set<Int>, profiles: Set<Long>?): MapSqlParameterSource {
        val p = MapSqlParameterSource("products", products.sorted().joinToString(",", "{", "}"))
        return if (profiles == null) p else p.addValue("ids", profiles)
    }
}
