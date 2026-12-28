package kz.epharm.kabinet

import kz.epharm.helper.HelperDayDto
import kz.epharm.helper.HelperDivisionDto
import kz.epharm.helper.HelperFiguresDto
import kz.epharm.helper.HelperManagerDto
import kz.epharm.helper.HelperRole
import kz.epharm.helper.HelperScopeDto
import kz.epharm.helper.HelperSignalDto

data class KabinetMeDto(
    val admin: Boolean,
    val name: String,
    val role: HelperRole,
    val scopeId: String?,
    /** false: the test mode, nothing leaves the cabinet. */
    val delivery: Boolean,
    val peopleSignIn: Boolean,
    val reviews: KabinetReviewsStatusDto,
    /** false: the bot of the site has no key yet, new complaints do not come by themselves. */
    val bridge: Boolean,
)

data class KabinetReviewsStatusDto(val connected: Boolean, val syncedAt: String?, val error: String?, val ratingsAt: String?)

data class KabinetPeopleDto(
    val divisions: List<HelperDivisionDto>,
    val managers: List<HelperManagerDto>,
    val pharmacies: List<KabinetPlaceDto>,
)

data class KabinetPlaceDto(
    val profileId: Long,
    val city: String,
    val address: String,
    val division: Int?,
    val director: String,
    val manager: String,
)

data class KabinetRatingDto(
    val firmId: String,
    val rating: Double?,
    val ratingsCount: Int,
    val reviewsYear: Int,
    val negativeYear: Int,
    val reviewsMonth: Int,
    val negativeMonth: Int,
)

/** One pharmacy with everything the cabinet compares it by. */
data class KabinetPharmacyDto(
    val profileId: Long,
    val city: String,
    val address: String,
    val division: Int?,
    val director: String,
    val manager: String,
    val category: String,
    val figures: HelperFiguresDto,
    val rating: KabinetRatingDto?,
    /** Courses given to the people of the pharmacy (three courses of one person count three times) and how many are passed. */
    val coursePeople: Int,
    val coursePassed: Int,
    val openComplaints: Int,
    val openTasks: Int,
    val lateTasks: Int,
    /** Core products of the network this pharmacy sold and stopped selling, and what that costs in a week, tenge. */
    val stopped: Int,
    val lost: Long,
)

data class KabinetCourseDto(
    val id: String,
    val name: String,
    val people: Int,
    val passed: Int,
    val started: Int,
    val dueOn: String?,
)

data class KabinetLearnerDto(
    val name: String,
    val profileId: Long,
    val city: String,
    val address: String,
    val manager: String,
    /** passed, started or none. */
    val state: String,
    val progress: Int,
    val passedOn: String?,
)

data class KabinetCourseReportDto(val course: KabinetCourseDto, val people: List<KabinetLearnerDto>)

/** One thing to do: what happened, and one button that leads to where it is done. */
data class KabinetTodoDto(
    /** complaint, review, task, course, product, sales. */
    val kind: String,
    val urgent: Boolean,
    val title: String,
    val text: String,
    val action: String,
    /** The page of the cabinet, without the leading slash: «voice/sig-1», «tasks», «products/123». */
    val to: String,
)

data class KabinetOverviewDto(
    val scope: HelperScopeDto,
    val from: String,
    val to: String,
    val previousFrom: String,
    val previousTo: String,
    val complete: Boolean,
    val totals: HelperFiguresDto,
    val daily: List<HelperDayDto>,
    val pharmacies: List<KabinetPharmacyDto>,
    val courses: List<KabinetCourseDto>,
    /** Products that stopped selling: how many, and what the pharmacies of the view lose on them in a week, tenge. */
    val stoppedProducts: Int,
    val lost: Long,
    /** All open ones, with those whose pharmacy is not known: they belong to no row of [pharmacies]. */
    val openComplaints: Int,
    val todo: List<KabinetTodoDto>,
    val ratingsAt: String?,
)

data class KabinetReviewDto(
    val id: String,
    val profileId: Long?,
    val place: String,
    val manager: String,
    val author: String,
    val rating: Int,
    val text: String,
    val topics: List<String>,
    val createdAt: String,
    val answered: Boolean,
    val answer: String,
    val draft: String,
    val canReply: Boolean,
    val url: String,
)

data class KabinetReviewsDto(val status: KabinetReviewsStatusDto, val total: Int, val waiting: Int, val items: List<KabinetReviewDto>)

data class KabinetTextRequest(val text: String? = null)

data class KabinetComplaintDto(
    val signal: HelperSignalDto,
    /** Health, an expired product, a court: goes to the division head at once. */
    val urgent: Boolean,
    val manager: String,
    val division: Int?,
    /** Whole hours since it came, for the ones still open. */
    val hours: Long,
    val tasks: List<String>,
)

data class KabinetAudience(
    val divisions: List<Int> = emptyList(),
    val managers: List<String> = emptyList(),
    val cities: List<String> = emptyList(),
    val pharmacies: List<Long> = emptyList(),
    /** People by name, for a task given personally. */
    val pharmacists: List<String> = emptyList(),
)

data class KabinetTaskRequest(
    val title: String? = null,
    val body: String? = null,
    val executor: String? = null,
    val audience: KabinetAudience = KabinetAudience(),
    val dueOn: String? = null,
    val repeat: String? = null,
    val photo: Boolean = false,
    val signalId: String? = null,
)

data class KabinetTaskPreviewDto(val receivers: Int, val pharmacies: Int, val names: List<String>)

data class KabinetTaskDto(
    val id: String,
    val title: String,
    val body: String,
    val executor: String,
    val dueOn: String,
    val repeat: String,
    val photo: Boolean,
    val signalId: String?,
    val createdBy: String,
    val createdAs: String,
    val createdAt: String,
    val cancelled: Boolean,
    val late: Boolean,
    val total: Int,
    val accepted: Int,
    /** Reports waiting for «Принять» or «Вернуть». */
    val waiting: Int,
    val targets: List<KabinetTargetDto>? = null,
)

data class KabinetTargetDto(
    val id: String,
    val title: String,
    val profileId: Long?,
    val manager: String,
    val status: String,
    val comment: String,
    val photos: List<String>,
    val doneBy: String,
    val doneAt: String?,
    val reviewNote: String,
    val reviewedBy: String,
    /** The page of the receiver; only administrators get it. */
    val link: String?,
)

data class KabinetReviewTargetRequest(val accept: Boolean = false, val note: String? = null)

/** What the receiver of a task sees by the link. */
data class KabinetReportPageDto(
    val title: String,
    val body: String,
    val receiver: String,
    /** The name when the task was given to one pharmacist. */
    val person: String,
    val dueOn: String,
    val photo: Boolean,
    val status: String,
    val cancelled: Boolean,
    val comment: String,
    val photos: List<String>,
    val doneBy: String,
    val reviewNote: String,
)

data class KabinetReportRequest(val comment: String? = null, val doneBy: String? = null)

data class KabinetContactDto(val role: HelperRole, val scopeId: String, val title: String, val subtitle: String, val phone: String)

data class KabinetPhoneRequest(val role: HelperRole, val scopeId: String = "", val phone: String? = null)

data class KabinetNoticeDto(
    val id: String,
    val to: String,
    val kind: String,
    val text: String,
    val urgent: Boolean,
    val status: String,
    val createdAt: String,
    val notBefore: String,
    val sentAt: String?,
    val error: String,
)

data class KabinetWhatsappDto(
    val wanted: Boolean,
    /** absent: the service has not reported for three minutes. */
    val status: String,
    val qr: String?,
    val account: String,
    val detail: String,
    val seenAt: String?,
    val sentToday: Int,
)

data class KabinetWantedRequest(val wanted: Boolean = false)

data class KabinetBridgeStateRequest(
    val status: String = "off",
    val qr: String? = null,
    val account: String? = null,
    val detail: String? = null,
)

data class KabinetBridgeStateDto(val wanted: Boolean, val status: String)

data class KabinetBridgeMessageDto(val id: String, val phone: String, val text: String)

data class KabinetBridgeDoneRequest(val id: String = "", val ok: Boolean = false, val error: String? = null)

data class KabinetBridgeComplaintRequest(
    val id: String? = null,
    val source: String? = null,
    val profileId: Long? = null,
    val place: String? = null,
    val receivedAt: String? = null,
    val topic: String? = null,
    val text: String? = null,
)

data class KabinetBridgeRescueRequest(
    val id: String? = null,
    val profileId: Long? = null,
    val pharmacistId: String? = null,
    val pharmacist: String? = null,
    val product: String? = null,
    val amount: Long? = null,
    val way: String? = null,
    val fromProfileId: Long? = null,
    val status: String? = null,
    val createdAt: String? = null,
)

/** One product that stopped selling or was never sold: [lost] is tenge a week, [empty] pharmacies have none on the shelf. */
data class KabinetLossDto(
    val productId: Int,
    val name: String,
    val manufacturer: String,
    val pharmacies: Int,
    val of: Int,
    val lost: Long,
    val empty: Int,
)

data class KabinetPharmacyLossDto(val profileId: Long, val stopped: Int, val stoppedLost: Long, val missing: Int, val missingLost: Long)

data class KabinetLossesDto(
    val from: String,
    val to: String,
    val weekFrom: String,
    val coreProducts: Int,
    val assessed: Int,
    val stockReadAt: String?,
    val stoppedLost: Long,
    /** The part of [stoppedLost] where the shelf is empty: it comes back with a delivery. */
    val stoppedLostEmpty: Long,
    val missingLost: Long,
    val stopped: List<KabinetLossDto>,
    val missing: List<KabinetLossDto>,
    val pharmacies: List<KabinetPharmacyLossDto>,
)

data class KabinetWeekDto(val from: String, val to: String, val amount: Long)

data class KabinetProductRowDto(
    val profileId: Long,
    val city: String,
    val address: String,
    val division: Int?,
    val manager: String,
    /** stopped, missing, sells or rare (no sale this week, and that is usual for it). */
    val state: String,
    val stock: Double,
    /** The last day with a sale within eight weeks. */
    val lastSale: String?,
    val week: Long,
    /** A week before that one, the average of three. */
    val usual: Long,
    val lost: Long,
)

data class KabinetProductDto(
    val productId: Int,
    val name: String,
    val manufacturer: String,
    /** Most pharmacies of the network sell it. */
    val core: Boolean,
    val weekFrom: String,
    val to: String,
    val stockReadAt: String?,
    val weeks: List<KabinetWeekDto>,
    val lost: Long,
    val pharmacies: List<KabinetProductRowDto>,
)

data class KabinetPharmacistDto(
    val id: String,
    val name: String,
    val profileId: Long,
    val city: String,
    val address: String,
    val division: Int?,
    val director: String,
    val manager: String,
    val receipts: Int,
    val receiptsBefore: Int,
    val amount: Long,
    val amountBefore: Long,
    /** Packs of products with a bonus. */
    val promoPacks: Int,
    val courses: Int,
    val coursesPassed: Int,
    val openTasks: Int,
    val lateTasks: Int,
    val rescued: Int,
    val rescuedAmount: Long,
)

data class KabinetPharmacistsDto(val from: String?, val to: String?, val people: List<KabinetPharmacistDto>)

data class KabinetRescueDto(
    val id: String,
    val profileId: Long,
    val pharmacistId: String,
    val pharmacist: String,
    val product: String,
    val amount: Long,
    val way: String,
    val fromProfileId: Long?,
    val fromPlace: String,
    val status: String,
    val createdAt: String,
)

/** [connected] false: the order button is not on the tills yet, there is nothing to show. */
data class KabinetRescuesDto(val connected: Boolean, val from: String, val to: String, val items: List<KabinetRescueDto>)
