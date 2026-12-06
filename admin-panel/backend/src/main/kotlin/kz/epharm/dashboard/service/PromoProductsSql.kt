package kz.epharm.dashboard.service

import kz.epharm.mobile.earn.BonusNameKey

/**
 * The promo products of the admin panel as a CTE `promo(bc, promo_id, bonus)`: one row per barcode and per `name:` key of
 * every ACTIVE promo, the bonus per pack from its first tier; a code of two promos belongs to the one changed last. One rule for the promo block of Analytics and for the report by
 * pharmacist, so the same receipt line is promo in both.
 */
object PromoProductsSql {
    val CTE = """
        promo AS (
            SELECT DISTINCT ON (b.bc) b.bc, p.id AS promo_id, COALESCE((p.tiers -> 0 ->> 'bonus')::numeric, 0) AS bonus
            FROM promos p,
                 LATERAL (
                     SELECT jsonb_array_elements_text(p.barcodes) AS bc UNION SELECT p.barcode
                     UNION SELECT 'name:' || k
                     FROM unnest(ARRAY[${BonusNameKey.sql("p.title")}, ${BonusNameKey.sql("p.product_name")}]) k
                     WHERE k <> ''
                 ) b
            WHERE p.status = 'active' AND b.bc IS NOT NULL AND b.bc <> ''
            ORDER BY b.bc, p.updated_at DESC
        )
    """.trimIndent()

    /** A receipt line of a promo product, where the CTE `promo` is in scope. */
    fun isPromo(barcode: String, name: String) =
        "($barcode IN (SELECT bc FROM promo) OR 'name:' || ${BonusNameKey.sql(name)} IN (SELECT bc FROM promo))"

    /** Receipts that are sales: an explicit captured refund is not one (the same rule as the pharmacists' list). */
    fun notRefund(sale: String) = "COALESCE($sale.reward_evidence #>> '{completion,status}', '') <> 'refund'"
}
