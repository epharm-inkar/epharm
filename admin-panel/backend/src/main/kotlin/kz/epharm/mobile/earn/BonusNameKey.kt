package kz.epharm.mobile.earn

/**
 * 03.12.2026: Standard-N sells part of the promo stock under its own barcodes (8811000143411 for «Лифта 20мг таб №2»),
 * which no promo lists: a third of the December bonuses was lost. The same internal code may be a different product in
 * another pharmacy (8811000146887: «Детралекс 500мг таб №30» and «Унибром»), so the code alone proves nothing; the
 * receipt carries the Standard-N product name, and the promo has the same one. Letters and digits only, lower case.
 */
object BonusNameKey {
    fun sql(column: String) = "regexp_replace(lower(coalesce($column, '')), '[^0-9a-zа-яё]', '', 'g')"
}
