package kz.epharm.helper

/** Who the page is shown as: the whole network, one division, one pharmacy network manager (МАС) or one pharmacy. */
enum class HelperRole { director, division, manager, pharmacy }

data class HelperAccessDto(val allowed: Boolean, val ai: HelperAiStatusDto?)

data class HelperAiStatusDto(val connected: Boolean, val model: String?, val keyEnding: String?, val setBy: String?, val setAt: String?)

data class HelperAiKeyRequest(val key: String? = null, val model: String? = null)

data class HelperDivisionDto(val number: Int, val director: String, val pharmacies: Int)

data class HelperManagerDto(val name: String, val divisions: List<Int>, val pharmacies: Int)

data class HelperPeopleDto(
    val divisions: List<HelperDivisionDto>,
    val managers: List<HelperManagerDto>,
    val pharmacies: Int,
    /** The last day of Standard-N sales the server holds, null before the first read. */
    val dataTo: String?,
)

data class HelperScopeDto(
    val role: HelperRole,
    val id: String?,
    /** «Вся сеть», «Дивизион 3», «Блазова А. А.», «Аптека № 248». */
    val title: String,
    /** The person or the place under the title: the head of the division, the city and address. */
    val subtitle: String,
    val pharmacies: Int,
)

/** Sales of a period and of as many days right before it; money in tenge. */
data class HelperFiguresDto(
    val amount: Long = 0,
    val receipts: Long = 0,
    val promoAmount: Long = 0,
    val amountBefore: Long = 0,
    val receiptsBefore: Long = 0,
    val promoAmountBefore: Long = 0,
)

data class HelperDayDto(val day: String, val amount: Long, val receipts: Long, val amountBefore: Long)

data class HelperPharmacyDto(
    val profileId: Long,
    val number: String,
    val name: String,
    val city: String,
    val address: String,
    val division: Int?,
    val director: String,
    val manager: String,
    val category: String,
    val figures: HelperFiguresDto,
    /** Core products of the network that sold nowhere in this pharmacy in the last 4 weeks. */
    val missing: Int,
    /** Core products this pharmacy sold before and not in the last 7 days. */
    val stopped: Int,
    val openSignals: Int,
)

data class HelperProductDto(
    val productId: Int,
    val name: String,
    val manufacturer: String,
    val amount: Long,
    val amountBefore: Long,
    val quantity: Long,
    val promo: Boolean,
)

data class HelperGapDto(
    val productId: Int,
    val name: String,
    val manufacturer: String,
    /** Pharmacies of the view where it is missing (or stopped), and how many of the view were assessed. */
    val pharmacies: Int,
    val of: Int,
    /** What a pharmacy that sells it takes for it in a week, the median of the network, tenge. */
    val weeklyPerPharmacy: Long,
    /** Where: up to 12 pharmacy numbers. */
    val where: List<String>,
)

data class HelperGapsDto(
    val from: String?,
    val to: String?,
    /** Products sold in at least this share of the network's pharmacies count as the core assortment. */
    val coreShare: Double,
    val coreProducts: Int,
    val missing: List<HelperGapDto>,
    val stopped: List<HelperGapDto>,
)

data class HelperSignalDto(
    val id: String,
    val source: String,
    val profileId: Long?,
    val number: String?,
    val place: String,
    val receivedAt: String,
    val topic: String,
    val text: String,
    val status: String,
    val resolution: String,
    val updatedBy: String,
    val updatedAt: String,
    val history: List<Map<String, Any?>>,
)

data class HelperSignalUpdateRequest(val status: String? = null, val note: String? = null)

data class HelperReportDto(
    val scope: HelperScopeDto,
    val days: Int,
    val from: String,
    val to: String,
    val previousFrom: String,
    val previousTo: String,
    /** Both periods are fully held: growth can be trusted. */
    val complete: Boolean,
    val totals: HelperFiguresDto,
    val daily: List<HelperDayDto>,
    val pharmacies: List<HelperPharmacyDto>,
    val risers: List<HelperProductDto>,
    val fallers: List<HelperProductDto>,
    val promoProducts: List<HelperProductDto>,
    val gaps: HelperGapsDto,
    val signals: List<HelperSignalDto>,
)

/** One finding of the assistant: what happened, in numbers, and what to do about it. */
data class HelperFindingDto(
    /** growth, drop, gap, promo, signal, trend. */
    val kind: String,
    val title: String,
    val text: String,
    val action: String,
    /** The tab of the page that shows the evidence: pharmacies, products, gaps, promo, signals. */
    val tab: String,
)

data class HelperBriefDto(
    /** «ai:<model>» or «rules». */
    val engine: String,
    val headline: String,
    val findings: List<HelperFindingDto>,
    val dataTo: String,
    val generatedAt: String,
    /** Why the AI did not answer and the findings come from the rules; null when it did or is not connected. */
    val aiError: String?,
)
