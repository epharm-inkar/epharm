package kz.epharm.posm.service

import com.fasterxml.jackson.databind.ObjectMapper
import kz.epharm.catalog.entity.ProductEntity
import kz.epharm.catalog.repository.ProductRepository
import kz.epharm.catalog.service.AccCatalogClassification
import kz.epharm.catalog.service.AccCatalogTaxonomy
import kz.epharm.catalog.service.AccScopeKind
import kz.epharm.posm.dto.CartItemDto
import kz.epharm.promo.entity.PromoStatus
import kz.epharm.promo.repository.PromoRepository
import kz.epharm.rules.entity.RuleEntity
import kz.epharm.rules.entity.RuleStatus
import kz.epharm.rules.entity.RuleTrigger
import kz.epharm.rules.repository.RuleRepository
import kz.epharm.rules.repository.RuleMatchReference
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.LocalDate
import java.time.ZoneId
import java.security.MessageDigest

/**
 * Результат матчинга правила к корзине: само правило + что в корзине его триггернуло
 * + продукт-рекомендация (резолвится к каталогу для имени/цены).
 */
data class RuleMatch(
    val rule: RuleEntity,
    val triggerSku: String?,
    val triggerName: String?,
    val triggerProduct: ProductEntity?, // товар-триггер из каталога (для объёма/цены в карточке)
    val triggerIpartId: String?,
    val triggerBarcode: String?,
    val recommend: ProductEntity,
)

/**
 * Конфликт правил — почему замену/кросс-селл показать нельзя (T2).
 *  - contradiction — один и тот же товар одновременно и заменяется, и допродаётся (противоречие).
 */
data class RuleConflict(
    val kind: String,
    val triggerSku: String?,
    val triggerName: String?,
    val reason: String,
    val ruleIds: List<String>,
)

/** Итог матчинга: что показать (matches) + о каких конфликтах сообщить фармацевту (conflicts). */
data class RuleMatchResult(
    val matches: List<RuleMatch>,
    val conflicts: List<RuleConflict>,
)

/**
 * Чистый матчер правил (ТЗ §4). Без побочных эффектов — подбор, детект конфликтов, ранжирование:
 *
 *   1. substitution: trigger матчит товар X в корзине, recommend(Y) ещё НЕ в корзине.
 *   2. crosssell:    trigger матчит корзину (A), recommend(B) ещё НЕ в корзине.
 *   3. КОНФЛИКТЫ (T2): противоречие замена↔кросс-селл — такие правила
 *      НЕ показываем, а возвращаем как conflicts (касса покажет «замена/кросс-селл невозможны»).
 *   4. порядок выживших: сначала substitution, затем crosssell; внутри multi-offer
 *      порядок из админки (offerRank), а для legacy-правил — бонус DESC.
 *   5. dedup по типу+recommend-товару (первый победил).
 *
 * РЕЗОЛВ корзины → наш productId: касса Стандарт-Н шлёт позиции с локальным PARTS.ID (sku),
 * EAN/GTIN (barcode) и/или названием (name). Матчим:
 *   (1) по штрих-коду (barcode) — стабильный межаптечный идентификатор товара;
 *   (2) иначе по iPartID (sku), если EAN недоступен;
 *   (3) иначе по имени (name) — нормализованное совпадение с ProductEntity.name (fallback);
 *   (4) иначе позиция не резолвится (в матчинге не участвует).
 *
 * Фильтр «не показывать отклонённое в этом чеке» и лимит top-5 на тип — в RecommendationService.
 */
@Service
class RulesEngineService(
    private val ruleRepository: RuleRepository,
    private val productRepository: ProductRepository,
    private val promoRepository: PromoRepository,
    private val accCatalogTaxonomy: AccCatalogTaxonomy,
    /** Smart replacements (24.11.2026): no replacement for a product on a network promotion or that earns no less. */
    private val replacementGuard: kz.epharm.posm.guard.ReplacementGuard? = null,
    /** Shared campaign windows (04.12.2026): no full PromoEntity load on every scan. Null in unit tests. */
    private val promoWindows: kz.epharm.promo.repository.PromoWindowLookup? = null,
    /** Shared copy of the products table for cart matching (04.12.2026). Null in unit tests. */
    private val productCatalog: kz.epharm.catalog.repository.ProductMatchCatalog? = null,
) {
    private val log = LoggerFactory.getLogger(RulesEngineService::class.java)

    @Transactional(readOnly = true)
    fun match(cart: List<CartItemDto>, scannedBarcode: String? = null, pilotTill: Boolean = false): RuleMatchResult {
        val activeRules = ruleRepository.findActiveMatchReferences()
        // Кампания — мастер-выключатель: правило из неактивной кампании НЕ показываем,
        // даже если оно осталось active в БД (смена статуса кампании не пересохраняет правила).
        // Границы дат включительны и считаются в часовом поясе аптек Казахстана: активный статус
        // не должен оживлять ещё не начавшуюся или уже завершившуюся кампанию.
        // Правила без promoId (legacy ручные) проходят как есть.
        val promoIds = activeRules.mapNotNull { it.promoId }.toSet()
        val today = LocalDate.now(CAMPAIGN_ZONE)
        val activePromoIds =
            if (promoIds.isEmpty()) emptySet()
            else if (promoWindows != null) promoWindows.windows(promoIds).values
                .filter { it.runsOn(today, pilotTill) }
                .map { it.id }
                .toSet()
            else promoRepository.findAllById(promoIds)
                .filter {
                    it.status == PromoStatus.active &&
                        (!it.pilotOnly || pilotTill) &&
                        (it.dateStart == null || !today.isBefore(it.dateStart)) &&
                        (it.dateEnd == null || !today.isAfter(it.dateEnd))
                }
                .map { it.id }
                .toSet()
        val active = activeRules.filter { it.promoId == null || it.promoId in activePromoIds }
        if (active.isEmpty()) return RuleMatchResult(emptyList(), emptyList())

        // Для online-рекомендаций не загружаем и не нормализуем весь каталог Medusa (28k+ строк)
        // на каждый скан. Нужны только товары из действующих правил: это одновременно быстрее и
        // безопаснее для fuzzy-fallback — нерелевантный товар каталога не может стать триггером.
        // Exact barcode ownership is global: an inactive product can still conflict with a rule.
        val byBarcode = barcodeIndex(cart)
        val needsFallback = cart.any { item ->
            val barcode = item.barcode?.trim()?.takeIf(String::isNotEmpty)
            (barcode == null || barcode !in byBarcode) &&
                (!item.sku.isNullOrBlank() || !item.name.isNullOrBlank())
        }
        val relevantProducts = if (needsFallback) relevantProducts(active) else emptyList()
        val relevantById = relevantProducts.associateBy(ProductEntity::id)
        val cartProducts: Map<String, ProductEntity> = resolveCart(cart, relevantProducts, byBarcode)
        val cartSkus: Set<String> = cartProducts.keys
        val cartBarcodes = cart.mapNotNull { it.barcode?.trim()?.takeIf(String::isNotEmpty) }.toSet()
        val cartIpartIds = cart.mapNotNull { it.sku?.trim()?.takeIf(String::isNotEmpty) }.toSet()
        val cartExactNames = cart.mapNotNull { it.name?.takeIf(String::isNotBlank)?.let(::normalizeName) }.toSet()
        val hasAccRules = active.any { it.kind.startsWith("acc_") || it.hasConditions }
        val classified = if (hasAccRules) accCatalogTaxonomy.unambiguousBarcodes(cartBarcodes) else emptyMap()
        val scopedCart = cart.mapNotNull { item ->
            val barcode = item.barcode?.trim().orEmpty()
            classified[barcode]?.takeUnless { barcode in byBarcode && byBarcode[barcode] == null }
                ?.let { item to it }
        }
        if (cartSkus.isEmpty() && scopedCart.isEmpty()) return RuleMatchResult(emptyList(), emptyList())

        // Keep the original fallback product pool, but hydrate rich rule cards only after
        // resolving the basket. This also covers unknown EANs resolved by local SKU/name.
        val potential = active.filter { reference ->
            when (reference.kind) {
                "product" -> reference.value in cartSkus
                "product_any" -> reference.productAnyIds().any { it in cartSkus }
                "mnn" -> cartProducts.values.any { it.mnn == reference.value }
                else -> AccScopeKind.entries.firstOrNull { it.wire == reference.kind }?.let { kind ->
                    reference.value?.let { key -> scopedCart.any { (_, classification) -> classification.matches(kind, key) } }
                } == true
            }
        }
        if (potential.isEmpty()) return RuleMatchResult(emptyList(), emptyList())
        val fullById = ruleRepository.findMatchCandidatesByIds(potential.map { it.id }).associateBy(RuleEntity::id)
        val candidates = potential.mapNotNull { fullById[it.id] }
            .filter { it.status == RuleStatus.active && (it.promoId == null || it.promoId in activePromoIds) }
        val recommendById = if (needsFallback || candidates.isEmpty()) relevantById
            else productsByIds(candidates.map { it.recommend }.toSet()).associateBy(ProductEntity::id)

        val raw = candidates.mapNotNull { rule ->
            val accKind = AccScopeKind.entries.firstOrNull { it.wire == rule.trigger.kind }
            val scopedMatch = if (accKind != null) {
                val key = rule.trigger.value as? String ?: return@mapNotNull null
                val matching = scopedCart.filter { (_, classification) ->
                    classification.matches(accKind, key) && matchesConditions(rule.trigger, classification)
                }
                matching.firstOrNull { (item, _) -> item.barcode?.trim() == scannedBarcode?.trim() }
                    ?: matching.firstOrNull()
                    ?: return@mapNotNull null
            } else null
            val exactTriggerSku = if (accKind == null) {
                matchTrigger(rule.trigger, cartSkus, cartProducts) ?: return@mapNotNull null
            } else null
            val triggerProduct = exactTriggerSku?.let(cartProducts::get)
                ?: scopedMatch?.first?.barcode?.trim()?.let { barcode ->
                    cartProducts.values.firstOrNull { barcode in it.scanBarcodes() }
                }
            val exactCartItem = if (accKind == null) triggerProduct?.let { product ->
                val matching = cart.filter { item ->
                    val barcode = item.barcode?.trim()?.takeIf(String::isNotEmpty)
                    val ipartId = item.sku?.trim()?.takeIf(String::isNotEmpty)
                    if (rule.trigger.conditions.isNotEmpty() &&
                        (barcode == null || classified[barcode]?.let { matchesConditions(rule.trigger, it) } != true ||
                            byBarcode[barcode]?.id != product.id)) return@filter false
                    when {
                        barcode != null && barcode in byBarcode -> byBarcode[barcode]?.id == product.id
                        ipartId != null -> ipartId == product.ipartId?.trim()
                        barcode == null -> item.name?.let(::normalizeName) == normalizeName(product.name)
                        else -> false
                    }
                }
                matching.firstOrNull { it.barcode?.trim() == scannedBarcode?.trim() } ?: matching.firstOrNull()
            } else null
            if (rule.trigger.conditions.isNotEmpty() && scopedMatch == null && exactCartItem == null) return@mapNotNull null
            val triggerSku = exactTriggerSku ?: scopedMatch?.let { (item, classification) ->
                accIdentity(classification, item.barcode!!.trim())
            }
            // recommend не должен уже лежать в корзине
            val recProduct = recommendById[rule.recommend] ?: return@mapNotNull null
            val alreadyInCart = if (accKind == null) {
                rule.recommend in cartSkus
            } else {
                // Broad membership is EAN-only. Do not let fuzzy name resolution turn an
                // unrelated ACC item into a false self-match, but still suppress the actual
                // recommended product when it is already in the basket.
                recProduct.scanBarcodes().any { it in cartBarcodes } ||
                    recProduct.ipartId?.trim()?.takeIf(String::isNotEmpty) in cartIpartIds ||
                    normalizeName(recProduct.name) in cartExactNames
            }
            if (alreadyInCart) return@mapNotNull null
            RuleMatch(
                rule = rule,
                triggerSku = triggerSku,
                triggerName = scopedMatch?.first?.name?.trim()?.takeIf(String::isNotEmpty)
                    ?: triggerProduct?.name ?: rule.trigger.label,
                triggerProduct = triggerProduct,
                triggerIpartId = scopedMatch?.first?.sku?.trim()?.takeIf(String::isNotEmpty)
                    ?: exactCartItem?.sku?.trim()?.takeIf(String::isNotEmpty)
                    ?: triggerProduct?.ipartId?.trim()?.takeIf(String::isNotEmpty),
                triggerBarcode = scopedMatch?.first?.barcode?.trim()?.takeIf(String::isNotEmpty)
                    ?: exactCartItem?.barcode?.trim()?.takeIf(String::isNotEmpty)
                    ?: triggerProduct?.barcode?.trim()?.takeIf(String::isNotEmpty),
                recommend = recProduct,
            )
        }

        // ── Детект конфликтов ────────────────────────────────────────────────
        val conflicts = mutableListOf<RuleConflict>()
        val suppressed = mutableSetOf<String>() // id правил, которые из-за конфликта не показываем

        // Одна исходная позиция может иметь несколько альтернатив: это основной multi-offer сценарий.
        // Конфликтом остаётся только одна и та же пара, одновременно заведённая как замена и cross-sell.
        raw.groupBy { (it.triggerBarcode ?: it.triggerSku) to it.recommend.id }
            .filterValues { ms -> ms.map { it.rule.type.name }.distinct().size >= 2 }
            .forEach { (pair, ms) ->
                conflicts += RuleConflict(
                    kind = "contradiction",
                    triggerSku = ms.first().triggerSku,
                    triggerName = ms.first().triggerName,
                    reason = "Кросс-селл/замена невозможны: товар «${ms.first().triggerName ?: pair.first}» " +
                        "одновременно заменяется и допродаётся",
                    ruleIds = ms.map { it.rule.id },
                )
                suppressed += ms.map { it.rule.id }
            }

        val survivors = raw
            .filterNot { it.rule.id in suppressed }
            .filterNot { replacementBlocked(it) }
            .sortedWith(
                compareBy(
                    { if (it.rule.type.name == "substitution") 0 else 1 }, // substitution раньше crosssell
                    { scopePriority(it.rule.trigger.kind) },                   // exact rules survive the 5-offer cap
                    { it.rule.card?.offerRank ?: Int.MAX_VALUE },            // порядок из админки
                    { -it.rule.bonus },                                     // legacy и равные rank — больший бонус выше
                    { it.rule.id },                                          // детерминированный fallback
                ),
            )
            .distinctBy { it.rule.type to it.recommend.id }

        return RuleMatchResult(survivors, conflicts)
    }

    /**
     * The customer keeps what they chose when it is on a network promotion now or earns the pharmacy no less than the
     * promoted product. Only replacements: a cross-sell adds to the basket and never takes the chosen product away.
     */
    private fun replacementBlocked(match: RuleMatch): Boolean {
        if (match.rule.type != kz.epharm.rules.entity.RuleType.substitution) return false
        val reason = replacementGuard?.blockReason(match.triggerProduct, match.triggerBarcode, match.recommend) ?: return false
        log.debug("Replacement {} not offered for {}: {}", match.rule.id, match.triggerSku, reason)
        return true
    }

    /**
     * Резолв корзины кассы → наши товары (id → ProductEntity).
     *   (1) по подтверждённому штрих-коду товара, включая aliases;
     *   (2) по iPartID (sku, trim, непустой) — точное совпадение ProductEntity.ipartId;
     *   (3) для позиций без точного матча — fallback по нормализованному имени.
     * Возврат — уникальные товары (по productId); один товар, даже если в корзине дважды, один раз.
     *
     * Коллизии (один iPartID / штрих-код / нормализованное имя у ≠ товаров) НЕ разрешаем «наугад»:
     * такой ключ считаем неоднозначным и НЕ матчим (с warn в лог) — лучше не показать рекомендацию,
     * чем показать рекомендацию чужого товара. Уникальность гарантируется только данными PIM.
     */
    private fun resolveCart(
        cart: List<CartItemDto>,
        candidates: List<ProductEntity>,
        byBarcode: Map<String, ProductEntity?>,
    ): Map<String, ProductEntity> {
        val byIpart = ipartIndex(cart, candidates)
        val byName = nameIndex(cart, byBarcode, byIpart, candidates)
        val resolved = LinkedHashMap<String, ProductEntity>()
        cart.forEach { item ->
            resolveOne(item, byIpart, byBarcode, byName, candidates)
                ?.let { resolved.putIfAbsent(it.id, it) }
        }
        return resolved
    }

    /**
     * Резолв позиций (штрих-код → iPartID → имя) в наши productId — для сверки чека из лога кассы
     * (источник №1, /api/posm/sales). По каждой позиции в исходном порядке — productId или null
     * (не нашли / неоднозначно). Тот же коллизионно-устойчивый матчинг, что и в рекомендациях.
     */
    @Transactional(readOnly = true)
    fun resolveToProductIds(items: List<CartItemDto>): List<String?> {
        val byBarcode = barcodeIndex(items)
        val byIpart = ipartIndex(items)
        val groups = nameGroups(items, byBarcode, byIpart)
        val duplicated = groups.count { it.value.size > 1 }
        if (duplicated > 0) {
            log.debug("POSM resolveToProductIds: {} names are carried by duplicate records of one product", duplicated)
        }
        val keyed = items.map { exactLine(it, byIpart, byBarcode) }
        val soldByKey = keyed.mapNotNullTo(HashSet()) { it.product?.id }
        return items.mapIndexed { index, item ->
            val line = keyed[index]
            when {
                line.product != null -> line.product.id
                line.closed -> null
                else -> nameProductId(item, groups, soldByKey)
            }
        }
    }

    /**
     * Which of [ids] are duplicate records of one product: the products table holds a website catalogue record
     * and a Daribar record of the same medicine, and a tip may recommend one while the till sells the other.
     * Two records are duplicates when they carry the same normalized name, or share a barcode and their names
     * agree on every number, dose, form and qualifier. Each id maps to the smallest id of its group (to itself
     * when it has no duplicate among [ids] or is unknown). Only the ids asked for are looked at, so this stays
     * a primary key read. For analytics (tip attribution): money keeps the exact identifiers of
     * [resolveStrongProductIds].
     */
    @Transactional(readOnly = true)
    fun canonicalProductIds(ids: Collection<String>): Map<String, String> {
        val wanted = ids.filter { it.isNotBlank() }.toSet()
        if (wanted.size < 2) return wanted.associateWith { it }
        return canonicalIds(wanted, productsByIds(wanted))
    }

    internal fun canonicalIds(wanted: Set<String>, products: List<ProductEntity>): Map<String, String> {
        val distinct = products.distinctBy { it.id }.sortedBy { it.id }
        val names = distinct.associate { it.id to normalizeName(it.name) }
        val codes = distinct.associate { it.id to it.scanBarcodes().toSet() }
        val group = distinct.associate { it.id to it.id }.toMutableMap()
        for ((i, a) in distinct.withIndex()) {
            for (b in distinct.subList(i + 1, distinct.size)) {
                val sameName = names.getValue(a.id).isNotEmpty() && names[a.id] == names[b.id]
                val sameCode = codes.getValue(a.id).intersect(codes.getValue(b.id)).isNotEmpty() &&
                    compatibleNameIdentity(nameFingerprint(a.name), nameFingerprint(b.name))
                if (!sameName && !sameCode) continue
                val keep = minOf(group.getValue(a.id), group.getValue(b.id))
                val drop = maxOf(group.getValue(a.id), group.getValue(b.id))
                if (keep != drop) group.replaceAll { _, label -> if (label == drop) keep else label }
            }
        }
        return wanted.associateWith { group[it] ?: it }
    }

    /** Money never uses names or falls back past an explicitly supplied, unknown/ambiguous EAN. */
    @Transactional(readOnly = true)
    fun resolveStrongProductIds(items: List<CartItemDto>): List<String?> {
        val byBarcode = barcodeIndex(items)
        val byIpart = ipartIndex(items)
        return items.map { item ->
            val barcode = item.barcode?.trim()?.takeIf(String::isNotEmpty)
            val byLocalSku = item.sku?.trim()?.takeIf(String::isNotEmpty)?.let { byIpart[it] }
            if (barcode != null) byBarcode[barcode]?.takeIf {
                byLocalSku == null || byLocalSku.id == it.id
            }?.id else byLocalSku?.id
        }
    }

    /** Индекс iPartID Стандарт-Н → товар: только однозначные ключи (коллизия → warn + пропуск). */
    private fun ipartIndex(
        cart: List<CartItemDto>,
        candidates: List<ProductEntity>? = null,
    ): Map<String, ProductEntity> {
        val ipartIds = cart.mapNotNull { it.sku?.trim()?.takeIf { id -> id.isNotEmpty() } }.distinct()
        if (ipartIds.isEmpty()) return emptyMap()
        val products = candidates?.filter { it.ipartId?.trim() in ipartIds }
            ?: (productCatalog?.byIpartIds(ipartIds) ?: productRepository.findAllByIpartIdIn(ipartIds))
        return products
            .filter { !it.ipartId.isNullOrBlank() }
            .groupBy { it.ipartId!!.trim() }
            .mapNotNull { (id, products) -> uniqueOrWarn(id, products, "iPartID")?.let { id to it } }
            .toMap()
    }

    private fun productsByIds(ids: Collection<String>): List<ProductEntity> =
        productCatalog?.byIds(ids) ?: productRepository.findMatchProductsByIds(ids)

    /** Null retains a known collision, so it cannot be mistaken for an absent key and name-matched. */
    private fun barcodeIndex(cart: List<CartItemDto>): Map<String, ProductEntity?> {
        val barcodes = cart.mapNotNull { it.barcode?.trim()?.takeIf { b -> b.isNotEmpty() } }.distinct()
        if (barcodes.isEmpty()) return emptyMap()
        return (productCatalog?.byBarcodes(barcodes) ?: productRepository.findAllByBarcodeIn(barcodes))
            .flatMap { product -> product.scanBarcodes().filter { it in barcodes }.map { it to product } }
            .groupBy({ it.first }, { it.second })
            .mapValues { (barcode, products) -> uniqueOrWarn(barcode, products, "штрих-код") }
    }

    /**
     * Нормализованное имя → разные товары (по id), которые его носят. Строим только если есть позиции без
     * точного матча, но с именем (чтобы не грузить каталог зря). Детерминированный порядок.
     */
    private fun nameGroups(
        cart: List<CartItemDto>,
        byBarcode: Map<String, ProductEntity?>,
        byIpart: Map<String, ProductEntity>,
        candidates: List<ProductEntity>? = null,
    ): Map<String, List<ProductEntity>> {
        val needName = cart.any { item ->
            val ipart = item.sku?.trim()?.takeIf { it.isNotEmpty() }
            val bc = item.barcode?.trim()?.takeIf { it.isNotEmpty() }
            (bc == null || bc !in byBarcode) &&
                (ipart == null || ipart !in byIpart) &&
                !item.name.isNullOrBlank()
        }
        if (!needName) return emptyMap()
        return (candidates ?: productCatalog?.allByName() ?: productRepository.findAllByOrderByNameAsc())
            .filter { it.name.isNotBlank() }
            .groupBy { normalizeName(it.name) }
            .mapValues { (_, products) -> products.distinctBy { it.id } }
    }

    /**
     * Индекс нормализованное-имя → товар для показа рекомендаций: имя, которое носят несколько товаров,
     * неоднозначно и не матчится. Одна строка в лог на вызов, а не по строке на каждое имя: в каталоге много
     * дублей одного товара, и раньше лог заливало сотнями строк на каждый скан.
     */
    private fun nameIndex(
        cart: List<CartItemDto>,
        byBarcode: Map<String, ProductEntity?>,
        byIpart: Map<String, ProductEntity>,
        candidates: List<ProductEntity>? = null,
    ): Map<String, ProductEntity> {
        val groups = nameGroups(cart, byBarcode, byIpart, candidates)
        val ambiguous = groups.filterValues { it.size > 1 }
        if (ambiguous.isNotEmpty()) {
            val (name, products) = ambiguous.entries.first()
            if (firstReport("name:$name")) log.warn(
                "POSM resolveCart: имён с несколькими товарами {}, такие позиции не матчим, например '{}' указывает на {}",
                ambiguous.size, name, products.map { it.id },
            )
        }
        return groups.filterValues { it.size == 1 }.mapValues { it.value.single() }
    }

    /** What the exact keys say about a line: the product they name, and whether a supplied EAN closed the question. */
    private class KeyedLine(val product: ProductEntity?, val closed: Boolean)

    private fun exactLine(
        item: CartItemDto,
        byIpart: Map<String, ProductEntity>,
        byBarcode: Map<String, ProductEntity?>,
    ): KeyedLine {
        val bc = item.barcode?.trim()?.takeIf { it.isNotEmpty() }
        // A known EAN is final even when it belongs to several products: no other key or name may override it.
        if (bc != null && bc in byBarcode) return KeyedLine(byBarcode[bc], closed = true)
        val ipart = item.sku?.trim()?.takeIf { it.isNotEmpty() }
        return KeyedLine(ipart?.let { byIpart[it] }, closed = false)
    }

    /**
     * Product of a line that no exact key resolved, by its name (sale journal and tip attribution).
     * Records that carry the same normalized name are duplicates of one product, so a name carried by several
     * of them is not ambiguous: the line resolves to one of them, always the same one. When another line of the
     * same receipt already stands for that product by an exact key, this line is left unresolved as it was, so
     * the lines that payout checks look for under a product id stay exactly the ones the exact keys found.
     */
    private fun nameProductId(
        item: CartItemDto,
        groups: Map<String, List<ProductEntity>>,
        soldByKey: Set<String>,
    ): String? {
        val name = item.name?.takeIf { it.isNotBlank() } ?: return null
        val group = groups[normalizeName(name)] ?: return null
        if (!compatibleNameIdentity(nameFingerprint(name), nameFingerprint(group.first().name))) return null
        return when {
            group.size == 1 -> group.single().id
            group.any { it.id in soldByKey } -> null
            else -> group.minWith(compareBy({ if (it.scanBarcodes().isEmpty()) 1 else 0 }, { it.id })).id
        }
    }

    /** Резолв одной позиции: сначала EAN/GTIN, потом локальный iPartID, затем имя. */
    private fun resolveOne(
        item: CartItemDto,
        byIpart: Map<String, ProductEntity>,
        byBarcode: Map<String, ProductEntity?>,
        byName: Map<String, ProductEntity>,
        candidates: List<ProductEntity>? = null,
    ): ProductEntity? {
        val ipart = item.sku?.trim()?.takeIf { it.isNotEmpty() }
        val bc = item.barcode?.trim()?.takeIf { it.isNotEmpty() }
        if (bc != null && bc in byBarcode) return byBarcode[bc]
        return ipart?.let { byIpart[it] }
            ?: item.name?.takeIf { it.isNotBlank() }?.let { name ->
                byName[normalizeName(name)]?.takeIf { product ->
                    compatibleNameIdentity(nameFingerprint(name), nameFingerprint(product.name))
                }
            }
            ?: item.name?.takeIf { it.isNotBlank() }
                ?.let { fuzzyNameCandidate(it, candidates.orEmpty()) }
    }

    /**
     * Загружает минимальный набор товаров, способных участвовать в действующих правилах.
     * По product/product_any берём trigger ids, по mnn — все товары указанного МНН;
     * recommend нужен и для ответа, и для проверки «уже в корзине».
     */
    private fun relevantProducts(rules: List<RuleMatchReference>): List<ProductEntity> {
        val productIds = LinkedHashSet<String>()
        val mnns = LinkedHashSet<String>()
        rules.forEach { rule ->
            productIds += rule.recommend
            when (rule.kind) {
                "product" -> rule.value?.let(productIds::add)
                "product_any" -> productIds.addAll(rule.productAnyIds())
                "mnn" -> rule.value?.let(mnns::add)
            }
        }
        // A scan may see thousands of active rules; load each key set once, not one SQL query per product/MNN.
        val byId = if (productIds.isEmpty()) emptyMap()
            else productsByIds(productIds).associateBy(ProductEntity::id)
        val byMnn = if (mnns.isEmpty()) emptyMap()
            else (productCatalog?.byMnns(mnns) ?: productRepository.findMatchProductsByMnns(mnns)).groupBy(ProductEntity::mnn)
        return buildList {
            productIds.mapNotNullTo(this, byId::get)
            mnns.forEach { addAll(byMnn[it].orEmpty()) }
        }.distinctBy(ProductEntity::id)
    }

    /** Numeric array elements must not become product IDs or pollute the clinical name fallback pool. */
    private fun RuleMatchReference.productAnyIds(): List<String> = productAnyJson?.let { raw ->
        ARRAY_JSON.readTree(raw).filter { it.isTextual }.map { it.textValue() }
    }.orEmpty()

    /**
     * Консервативный fallback для реальных касс Стандарт-Н, где EAN часто заменён внутренним
     * штрих-кодом, а название отличается порядком слов/сокращениями. Сравниваем только товары
     * активных правил, требуем одинаковые числа/дозировки и критичные квалификаторы (например,
     * детский/форте), высокий Jaccard и отрыв от второго кандидата. Неоднозначность = no match.
     */
    private fun fuzzyNameCandidate(raw: String, candidates: List<ProductEntity>): ProductEntity? {
        if (candidates.isEmpty()) return null
        val source = nameFingerprint(raw)
        if (source.tokens.size < 3) return null

        val ranked = candidates.asSequence()
            .filter { it.name.isNotBlank() }
            .map { it to nameFingerprint(it.name) }
            .filter { (_, target) -> compatibleNameIdentity(source, target) }
            .map { (product, target) ->
                val intersection = source.tokens.intersect(target.tokens).size.toDouble()
                val union = source.tokens.union(target.tokens).size.toDouble()
                product to if (union == 0.0) 0.0 else intersection / union
            }
            .sortedByDescending { it.second }
            .take(2)
            .toList()
        val best = ranked.firstOrNull() ?: return null
        val secondScore = ranked.getOrNull(1)?.second
        if (best.second < FUZZY_NAME_THRESHOLD ||
            (secondScore != null && best.second - secondScore < FUZZY_NAME_MARGIN)
        ) return null

        log.debug("POSM resolveCart: имя '{}' безопасно сопоставлено с productId={}", raw, best.first.id)
        return best.first
    }

    private fun compatibleNameIdentity(source: NameFingerprint, target: NameFingerprint): Boolean =
        source.numbers == target.numbers && source.measures == target.measures &&
            (source.forms.isEmpty() || target.forms.isEmpty() || source.forms == target.forms) &&
            source.qualifiers == target.qualifiers

    private fun nameFingerprint(raw: String): NameFingerprint {
        val tokens = WORD_OR_NUMBER.findAll(raw.lowercase())
            .map(MatchResult::value)
            .map { it.replace(',', '.') }
            .map { TOKEN_ALIASES[it] ?: it }
            .filterNot { it in NAME_STOP_WORDS }
            .toSet()
        return NameFingerprint(
            tokens = tokens,
            numbers = NUMBER.findAll(raw.lowercase())
                .map(MatchResult::value)
                .map { it.replace(',', '.') }
                .sorted()
                .toList(),
            // A dose and a pack size must not swap places or hide an extra component dose.
            measures = MEASURE.findAll(raw.lowercase())
                .map { it.value.replace(',', '.').replace(WHITESPACE, "") }
                .sorted()
                .toList(),
            forms = tokens.filterTo(linkedSetOf()) { it in DOSAGE_FORMS },
            qualifiers = tokens.filterTo(linkedSetOf()) { it in SAFETY_QUALIFIERS },
        )
    }

    /** 47 000 of the same two warnings in 12 hours (22.12.2026) buried the real ones: each key is logged once per start. */
    private fun firstReport(key: String) = reportedCollisions.size < MAX_REPORTED && reportedCollisions.add(key)

    private val reportedCollisions: MutableSet<String> = java.util.concurrent.ConcurrentHashMap.newKeySet()

    /**
     * Один товар на ключ → возвращаем его; несколько разных товаров на один ключ → неоднозначно,
     * warn в лог и null (не матчим). distinctBy.id — несколько строк одного товара коллизией не считаем.
     */
    private fun uniqueOrWarn(key: String, products: List<ProductEntity>, kind: String): ProductEntity? {
        val distinct = products.distinctBy { it.id }
        if (distinct.size > 1) {
            if (firstReport("$kind:$key")) log.warn(
                "POSM resolveCart: {} '{}' указывает на {} разных товаров {} — позицию не матчим (неоднозначно)",
                kind, key, distinct.size, distinct.map { it.id },
            )
            return null
        }
        return distinct.firstOrNull()
    }

    /**
     * Нормализация имени для fallback-матчинга: lowercase, trim, схлопывание внутренних
     * пробелов в один, выбрасываем всю пунктуацию — оставляем буквы (вкл. кириллицу),
     * цифры и пробелы. «Аквалор Норм спрей, 50 мл!» → «аквалор норм спрей 50 мл».
     */
    private fun normalizeName(raw: String): String =
        raw.lowercase()
            .map { ch -> if (ch.isLetterOrDigit() || ch.isWhitespace()) ch else ' ' }
            .joinToString("")
            .trim()
            .replace(WHITESPACE, " ")

    /**
     * Возвращает sku из корзины, которое триггернуло правило, или null если не сработало.
     *   kind=product      → trigger.value (productId) лежит в корзине
     *   kind=product_any  → любой из trigger.value лежит в корзине
     *   kind=mnn          → в корзине есть товар с этим МНН (кроме exclude)
     */
    private fun matchTrigger(
        trigger: RuleTrigger,
        cartSkus: Set<String>,
        cartProducts: Map<String, ProductEntity>,
    ): String? = when (trigger.kind) {
        "product" -> (trigger.value as? String)?.takeIf { it in cartSkus }
        "product_any" -> (trigger.value as? List<*>)
            ?.mapNotNull { it as? String }
            ?.firstOrNull { it in cartSkus }
        "mnn" -> {
            val mnn = trigger.value as? String
            val excluded = trigger.exclude ?: emptyList()
            if (mnn == null) null
            else cartProducts.values.firstOrNull { it.mnn == mnn && it.id !in excluded }?.id
        }
        else -> null
    }

    private fun matchesConditions(trigger: RuleTrigger, classification: AccCatalogClassification): Boolean =
        trigger.conditions.all { condition ->
            val kind = AccScopeKind.entries.firstOrNull { it.wire == condition.kind }
            kind != null && classification.matches(kind, condition.value)
        }

    private fun scopePriority(kind: String): Int = when (kind) {
        "product" -> 0
        "product_any" -> 1
        "acc_subgroup" -> 2
        "acc_mnn" -> 3
        "acc_group" -> 4
        else -> 5
    }

    /** Stable event identity for the concrete ACC package scanned, independent of display labels. */
    private fun accIdentity(classification: AccCatalogClassification, barcode: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest("${classification.wareId}\u001f$barcode".toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it.toInt() and 0xff) }
        return "acc_${digest.take(32)}"
    }

    private companion object {
        private const val MAX_REPORTED = 10_000
        private val ARRAY_JSON = ObjectMapper()
        private val CAMPAIGN_ZONE: ZoneId = ZoneId.of("Asia/Almaty")
        private val WHITESPACE = Regex("\\s+")
        private val NUMBER = Regex("\\d+(?:[.,]\\d+)?")
        private val MEASURE = Regex(
            "(?<![\\d.,])\\d+(?:[.,]\\d+)?\\s*(?:мкг|мг|мл|г|л|%)(?![\\p{L}])" +
                "(?:\\s*/\\s*(?:\\d+(?:[.,]\\d+)?\\s*)?(?:мкг|мг|мл|г|л)(?![\\p{L}]))?",
        )
        private val WORD_OR_NUMBER = Regex("[\\p{L}]+|\\d+(?:[.,]\\d+)?")
        private const val FUZZY_NAME_THRESHOLD = 0.82
        private const val FUZZY_NAME_MARGIN = 0.08
        private val NAME_STOP_WORDS = setOf("для", "применения", "прим", "лица")
        private val SAFETY_QUALIFIERS = setOf(
            "детский", "форте", "плюс", "макс", "лайт", "ночной", "дневной",
            "дср", "dsr", "ретард", "sr", "xr", "mr", "пролонгированный",
        )
        private val DOSAGE_FORMS = setOf(
            "капсула", "таблетка", "ампула", "раствор", "суспензия", "порошок",
            "спрей", "сироп", "гель", "крем", "мазь", "суппозиторий", "капли",
        )
        private val TOKEN_ALIASES = mapOf(
            "дет" to "детский",
            "детс" to "детский",
            "детей" to "детский",
            "детская" to "детский",
            "детское" to "детский",
            "таб" to "таблетка",
            "табл" to "таблетка",
            "таблетки" to "таблетка",
            "капс" to "капсула",
            "капсулы" to "капсула",
            "капсул" to "капсула",
            "таблеток" to "таблетка",
            "ампулы" to "ампула",
            "ампул" to "ампула",
            "суспензии" to "суспензия",
            "порошки" to "порошок",
            "сиропы" to "сироп",
            "гели" to "гель",
            "кремы" to "крем",
            "мази" to "мазь",
            "суппозитории" to "суппозиторий",
        )
    }

    private data class NameFingerprint(
        val tokens: Set<String>,
        val numbers: List<String>,
        val measures: List<String>,
        val forms: Set<String>,
        val qualifiers: Set<String>,
    )
}
