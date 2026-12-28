package kz.epharm.kabinet

import java.sql.ResultSet
import java.time.Clock
import java.time.LocalDate
import kz.epharm.dashboard.service.AnalyticsPeriod.Companion.ALMATY
import kz.epharm.helper.HelperDirectory
import kz.epharm.helper.HelperPlace
import kz.epharm.helper.HelperReports
import kz.epharm.helper.HelperScope
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

/** Rating in 2GIS of every pharmacy that has a card there. */
@Component
class KabinetRatings(private val jdbc: JdbcTemplate) {
    fun all(): Map<Long, KabinetRatingDto> = jdbc.query("SELECT * FROM kabinet_ratings") { rs, _ -> rs.getLong("standardn_profile_id") to row(rs) }.toMap()

    fun readAt(): String? = jdbc.queryForObject("SELECT max(read_at) FROM kabinet_ratings", java.sql.Timestamp::class.java)?.toInstant()?.toString()

    private fun row(rs: ResultSet) = KabinetRatingDto(
        firmId = rs.getString("firm_id"),
        rating = rs.getBigDecimal("rating")?.toDouble(),
        ratingsCount = rs.getInt("ratings_count"),
        reviewsYear = rs.getInt("reviews_year"),
        negativeYear = rs.getInt("negative_year"),
        reviewsMonth = rs.getInt("reviews_month"),
        negativeMonth = rs.getInt("negative_month"),
    )
}

/** One read for the first page and the table of pharmacies: the week of sales with ratings, courses, complaints and tasks. */
@Service
class KabinetOverviews(
    private val reports: HelperReports,
    private val directory: HelperDirectory,
    private val ratings: KabinetRatings,
    private val courses: KabinetCourses,
    private val tasks: KabinetTasks,
    private val complaints: KabinetComplaints,
    private val reviews: KabinetReviews,
    private val losses: KabinetLosses,
) {
    var clock: Clock = Clock.systemUTC()

    @Transactional(readOnly = true)
    fun people(scope: HelperScope): KabinetPeopleDto {
        val places = directory.places().filter { scope.contains(it.profileId) }
        val people = directory.people(places, null)
        return KabinetPeopleDto(people.divisions, people.managers, places.map(::place))
    }

    @Transactional(readOnly = true)
    fun places(): Map<Long, HelperPlace> = directory.places().associateBy { it.profileId }

    fun overview(scope: HelperScope): KabinetOverviewDto {
        val report = reports.report(scope.dto.role, scope.dto.id, WEEK)
        val rating = ratings.all()
        val given = courses.list(scope)
        val learners = courses.learners().filter { scope.contains(it.profileId) }.groupBy { it.profileId }
        val lost = losses.of(scope)
        val lostBy = lost?.pharmacies.orEmpty().associateBy { it.profileId }
        val scopeTasks = tasks.list(scope)
        val load = tasks.load(scope)
        val open = complaints.list(scope)
        val pharmacies = report.pharmacies.map { p ->
            val people = learners[p.profileId].orEmpty()
            KabinetPharmacyDto(
                profileId = p.profileId,
                city = p.city,
                address = p.address.ifBlank { p.name },
                division = p.division,
                director = p.director,
                manager = p.manager,
                category = p.category,
                figures = p.figures,
                rating = rating[p.profileId],
                coursePeople = people.size,
                coursePassed = people.count { it.passed },
                openComplaints = p.openSignals,
                openTasks = load[p.profileId]?.first ?: 0,
                lateTasks = load[p.profileId]?.second ?: 0,
                stopped = p.stopped,
                lost = lostBy[p.profileId]?.stoppedLost ?: 0,
            )
        }
        val todo = KabinetTodo.build(
            KabinetTodoFacts(
                today = LocalDate.now(clock.withZone(ALMATY)),
                wide = scope.profiles == null || scope.profiles.size > MANY,
                complaints = open,
                waitingReviews = reviews.waiting(scope),
                tasks = scopeTasks,
                courses = given,
                losses = lost,
                pharmacies = pharmacies,
            ),
        )
        return KabinetOverviewDto(
            scope = report.scope, from = report.from, to = report.to, previousFrom = report.previousFrom, previousTo = report.previousTo,
            complete = report.complete, totals = report.totals, daily = report.daily, pharmacies = pharmacies, courses = given,
            stoppedProducts = lost?.stopped?.size ?: 0, lost = lost?.stoppedLost ?: 0,
            openComplaints = open.count { it.signal.status != "resolved" }, todo = todo, ratingsAt = ratings.readAt(),
        )
    }

    private fun place(p: HelperPlace) =
        KabinetPlaceDto(p.profileId, p.city, p.address.ifBlank { p.name }, p.division, p.director, p.manager)

    private companion object {
        const val WEEK = 7
        const val MANY = 30
    }
}

/** Counts the first page of the network ahead of the first visitor: after a restart or a new read of the stock it took up to a minute. */
@Component
class KabinetWarmup(
    private val overviews: KabinetOverviews,
    private val reports: HelperReports,
    private val gate: KabinetGate,
    @org.springframework.beans.factory.annotation.Value("\${app.kabinet.jobs-enabled:true}") private val enabled: Boolean,
) {
    private val log = org.slf4j.LoggerFactory.getLogger(javaClass)

    @org.springframework.scheduling.annotation.Scheduled(initialDelayString = "PT90S", fixedDelayString = "PT5M")
    fun warm() {
        if (!enabled) return
        runCatching { reports.scope(kz.epharm.helper.HelperRole.director, null).let { gate.run("overview|${it.key}") { overviews.overview(it) } } }
            .onFailure { log.warn("kabinet: warm-up failed: {}", it.message) }
    }
}

/** Complaints of the bot and the site (`helper_signals`), with how urgent each is and what was asked of the pharmacy. */
@Component
class KabinetComplaints(
    private val signals: kz.epharm.helper.HelperSignals,
    private val directory: HelperDirectory,
    private val jdbc: JdbcTemplate,
) {
    var clock: Clock = Clock.systemUTC()

    fun list(scope: HelperScope): List<KabinetComplaintDto> {
        val places = directory.places().associateBy { it.profileId }
        val tasks = jdbc.query("SELECT signal_id, id::text FROM kabinet_tasks WHERE signal_id IS NOT NULL AND cancelled_at IS NULL") { rs, _ ->
            rs.getString(1) to rs.getString(2)
        }.groupBy({ it.first }, { it.second })
        val now = clock.instant()
        return signals.list(scope).filter { it.source !in REVIEWS }.map {
            val place = it.profileId?.let(places::get)
            KabinetComplaintDto(
                signal = it,
                urgent = KabinetTodo.urgent(it.topic, it.text),
                manager = place?.manager.orEmpty(),
                division = place?.division,
                hours = java.time.Duration.between(java.time.Instant.parse(it.receivedAt), now).toHours().coerceAtLeast(0),
                tasks = tasks[it.id].orEmpty(),
            )
        }
    }

    private companion object {
        val REVIEWS = setOf("2gis", "google")
    }
}
