package kz.epharm.snsales

import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional

/** Writes the Standard-N sales the job reads into the compact tables of V144. */
@Repository
class SnSalesStore(private val jdbc: NamedParameterJdbcTemplate) {

    /** Days held, with whether each is final (read after the next day was over). */
    fun days(): Map<LocalDate, Boolean> =
        jdbc.query("SELECT day, final FROM sn_sales_days", MapSqlParameterSource()) { rs, _ ->
            rs.getDate("day").toLocalDate() to rs.getBoolean("final")
        }.toMap()

    /** New products are added, changed names and attributes updated; nothing is removed (old sales still refer to it). */
    @Transactional
    fun syncProducts(products: List<SnProduct>) {
        products.distinctBy { it.wareUuid }.chunked(BATCH).forEach { chunk ->
            jdbc.batchUpdate(
                """
                INSERT INTO sn_products (ware_uuid, name, manufacturer, category, atc, barcodes)
                VALUES (:uuid, :name, :manufacturer, :category, :atc, CAST(:barcodes AS text[]))
                ON CONFLICT (ware_uuid) DO UPDATE
                SET name = EXCLUDED.name, manufacturer = EXCLUDED.manufacturer, category = EXCLUDED.category,
                    atc = EXCLUDED.atc, barcodes = EXCLUDED.barcodes, updated_at = now()
                WHERE (sn_products.name, sn_products.manufacturer, sn_products.category, sn_products.atc, sn_products.barcodes)
                      IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.manufacturer, EXCLUDED.category, EXCLUDED.atc, EXCLUDED.barcodes)
                """,
                chunk.map {
                    MapSqlParameterSource()
                        .addValue("uuid", it.wareUuid)
                        .addValue("name", it.name)
                        .addValue("manufacturer", it.manufacturer)
                        .addValue("category", it.category)
                        .addValue("atc", it.atc)
                        .addValue("barcodes", textArray(it.barcodes))
                }.toTypedArray(),
            )
        }
    }

    @Transactional
    fun syncProfiles(profiles: List<SnProfile>) {
        if (profiles.isEmpty()) return
        jdbc.batchUpdate(
            """
            INSERT INTO sn_profiles (id, caption, city, status) VALUES (:id, :caption, :city, :status)
            ON CONFLICT (id) DO UPDATE
            SET caption = EXCLUDED.caption, city = EXCLUDED.city, status = EXCLUDED.status, updated_at = now()
            WHERE (sn_profiles.caption, sn_profiles.city, sn_profiles.status)
                  IS DISTINCT FROM (EXCLUDED.caption, EXCLUDED.city, EXCLUDED.status)
            """,
            profiles.distinctBy { it.id }.map {
                MapSqlParameterSource()
                    .addValue("id", it.id)
                    .addValue("caption", it.caption)
                    .addValue("city", it.city)
                    .addValue("status", it.status)
            }.toTypedArray(),
        )
    }

    /** Our id of every product (by WARES.ID); a product the dictionary does not know yet is added without a name. */
    @Transactional
    fun productIds(uuids: Set<String>): Map<String, Int> {
        if (uuids.isEmpty()) return emptyMap()
        uuids.chunked(BATCH).forEach { chunk ->
            jdbc.batchUpdate(
                "INSERT INTO sn_products (ware_uuid) VALUES (:uuid) ON CONFLICT (ware_uuid) DO NOTHING",
                chunk.map { MapSqlParameterSource("uuid", it) }.toTypedArray(),
            )
        }
        return uuids.chunked(BATCH).flatMap { chunk ->
            jdbc.query("SELECT id, ware_uuid FROM sn_products WHERE ware_uuid IN (:u)", MapSqlParameterSource("u", chunk)) { rs, _ ->
                rs.getString("ware_uuid").trim() to rs.getInt("id")
            }
        }.toMap()
    }

    @Transactional
    fun supplierIds(names: Set<String>): Map<String, Int> {
        if (names.isEmpty()) return emptyMap()
        jdbc.batchUpdate(
            "INSERT INTO sn_suppliers (name) VALUES (:name) ON CONFLICT (name) DO NOTHING",
            names.map { MapSqlParameterSource("name", it) }.toTypedArray(),
        )
        return jdbc.query("SELECT id, name FROM sn_suppliers WHERE name IN (:n)", MapSqlParameterSource("n", names)) { rs, _ ->
            rs.getString("name") to rs.getInt("id")
        }.toMap()
    }

    /** Replaces everything held for [day] in one transaction: a repeated read never doubles a figure. */
    @Transactional
    fun storeDay(day: LocalDate, rows: List<SnProfileDay>, sellers: List<SnSellerDay>, final: Boolean, readAt: Instant) {
        val d = MapSqlParameterSource("day", day)
        jdbc.update("DELETE FROM sn_sales_day WHERE day = :day", d)
        jdbc.update("DELETE FROM sn_sales_sellers WHERE day = :day", d)
        if (rows.isNotEmpty()) {
            jdbc.batchUpdate(
                """
                INSERT INTO sn_sales_day (day, profile_id, receipts, amount_tiyn, returns, returns_tiyn,
                                          product_ids, supplier_ids, lines, qty_milli, sum_tiyn)
                VALUES (:day, :profile, :receipts, :amount, :returns, :returnsTiyn,
                        CAST(:products AS integer[]), CAST(:suppliers AS integer[]), CAST(:lines AS integer[]),
                        CAST(:qty AS bigint[]), CAST(:sums AS bigint[]))
                """,
                rows.map {
                    MapSqlParameterSource()
                        .addValue("day", day)
                        .addValue("profile", it.profileId)
                        .addValue("receipts", it.receipts)
                        .addValue("amount", it.amountTiyn)
                        .addValue("returns", it.returns)
                        .addValue("returnsTiyn", it.returnsTiyn)
                        .addValue("products", pgArray(it.productIds))
                        .addValue("suppliers", pgArray(it.supplierIds))
                        .addValue("lines", pgArray(it.lines))
                        .addValue("qty", pgArray(it.qtyMilli))
                        .addValue("sums", pgArray(it.sumTiyn))
                }.toTypedArray(),
            )
        }
        if (sellers.isNotEmpty()) {
            jdbc.batchUpdate(
                """
                INSERT INTO sn_sales_sellers (day, profile_id, user_id, iin, name, receipts, amount_tiyn, returns, returns_tiyn)
                VALUES (:day, :profile, :user, :iin, :name, :receipts, :amount, :returns, :returnsTiyn)
                """,
                sellers.map {
                    MapSqlParameterSource()
                        .addValue("day", day)
                        .addValue("profile", it.profileId)
                        .addValue("user", it.userId)
                        .addValue("iin", it.iin)
                        .addValue("name", it.name)
                        .addValue("receipts", it.receipts)
                        .addValue("amount", it.amountTiyn)
                        .addValue("returns", it.returns)
                        .addValue("returnsTiyn", it.returnsTiyn)
                }.toTypedArray(),
            )
        }
        jdbc.update(
            """
            INSERT INTO sn_sales_days (day, read_at, receipts, final) VALUES (:day, :readAt, :receipts, :final)
            ON CONFLICT (day) DO UPDATE SET read_at = EXCLUDED.read_at, receipts = EXCLUDED.receipts, final = EXCLUDED.final
            """,
            MapSqlParameterSource("day", day)
                .addValue("readAt", Timestamp.from(readAt))
                .addValue("receipts", sellers.sumOf { it.receipts })
                .addValue("final", final),
        )
    }

    /** Drops the days before [first]; the dictionaries stay (they are small). */
    @Transactional
    fun purgeBefore(first: LocalDate): Int {
        val d = MapSqlParameterSource("first", first)
        jdbc.update("DELETE FROM sn_sales_sellers WHERE day < :first", d)
        jdbc.update("DELETE FROM sn_sales_day WHERE day < :first", d)
        return jdbc.update("DELETE FROM sn_sales_days WHERE day < :first", d)
    }

    private companion object {
        const val BATCH = 1000

        /** A Postgres array literal: passed as text and cast in SQL, so no driver or Spring array handling is involved. */
        fun pgArray(values: IntArray): String = values.joinToString(",", "{", "}")

        fun pgArray(values: LongArray): String = values.joinToString(",", "{", "}")

        /** A Postgres text[] literal; every element quoted, quotes and backslashes escaped. */
        fun textArray(values: List<String>): String =
            values.joinToString(",", "{", "}") { "\"" + it.replace("\\", "\\\\").replace("\"", "\\\"") + "\"" }
    }
}
