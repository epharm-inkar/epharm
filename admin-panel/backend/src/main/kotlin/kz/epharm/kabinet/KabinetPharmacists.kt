package kz.epharm.kabinet

import java.sql.Date
import java.time.LocalDate
import kz.epharm.helper.HelperPlace
import kz.epharm.helper.HelperSales
import kz.epharm.helper.HelperScope
import kz.epharm.reporting.training.PeopleReport
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

data class KabinetPerson(val id: String, val name: String, val profileId: Long)

/** Pharmacists who work now, each with the pharmacy of their ePharm card. */
@Component
class KabinetStaff(private val jdbc: JdbcTemplate) {
    fun all(): List<KabinetPerson> = jdbc.query(
        """
        SELECT ph.id, ph.name, pharmacy.standardn_profile_id AS profile
          FROM pharmacists ph JOIN pharmacies pharmacy ON pharmacy.id = ph.pharmacy_id AND pharmacy.standardn_profile_id IS NOT NULL
         WHERE ph.status = 'active' AND NOT ph.course_reviewer
         ORDER BY ph.name, ph.id
        """.trimIndent(),
    ) { rs, _ -> KabinetPerson(rs.getString("id"), shownName(rs.getString("name")), rs.getLong("profile")) }
        .filterNot { PeopleReport.isTestName(it.name) }

    companion object {
        const val NAMELESS = "Имя не указано"
        private val LONG_NUMBER = Regex("\\d{6,}")

        /** Some cards hold an identity number in place of the name: that is personal data, no list may show it. */
        fun shownName(name: String?): String =
            name.orEmpty().trim().takeIf { n -> n.any(Char::isLetter) && !LONG_NUMBER.containsMatchIn(n) } ?: NAMELESS
    }
}

/** Every pharmacist of the view: receipts of the week, courses, tasks and saved sales, for whoever leads them. */
@Service
class KabinetPharmacists(
    private val jdbc: JdbcTemplate,
    private val staff: KabinetStaff,
    private val sales: HelperSales,
    private val courses: KabinetCourses,
    private val tasks: KabinetTasks,
    private val rescues: KabinetRescues,
) {
    private class Sold(val receipts: Int, val before: Int, val amount: Long, val amountBefore: Long, val promoPacks: Int)

    @Transactional(readOnly = true)
    fun list(scope: HelperScope, places: Map<Long, HelperPlace>): KabinetPharmacistsDto {
        val to = sales.lastDay() ?: return KabinetPharmacistsDto(null, null, emptyList())
        val from = to.minusDays(DAYS - 1)
        val sold = sold(from, to)
        val learned = courses.learners().groupBy { it.personId }
        val load = tasks.personalLoad()
        val saved = rescues.byPharmacist(from)
        return KabinetPharmacistsDto(from.toString(), to.toString(), staff.all().filter { scope.contains(it.profileId) }.map { p ->
            val place = places[p.profileId]
            val s = sold[p.id]
            val mine = learned[p.id].orEmpty()
            KabinetPharmacistDto(
                id = p.id, name = p.name, profileId = p.profileId, city = place?.city.orEmpty(), address = place?.address.orEmpty(),
                division = place?.division, director = place?.director.orEmpty(), manager = place?.manager.orEmpty(),
                receipts = s?.receipts ?: 0, receiptsBefore = s?.before ?: 0, amount = s?.amount ?: 0, amountBefore = s?.amountBefore ?: 0,
                promoPacks = s?.promoPacks ?: 0, courses = mine.size, coursesPassed = mine.count { it.passed },
                openTasks = load[p.id]?.first ?: 0, lateTasks = load[p.id]?.second ?: 0,
                rescued = saved[p.id]?.first ?: 0, rescuedAmount = saved[p.id]?.second ?: 0,
            )
        })
    }

    /** Receipts the tills sent to ePharm; a person who sold in two pharmacies is one person. */
    private fun sold(from: LocalDate, to: LocalDate): Map<String, Sold> = jdbc.query(
        """
        SELECT pharmacist_id,
               COALESCE(sum(receipts) FILTER (WHERE day >= ?), 0) AS n, COALESCE(sum(receipts) FILTER (WHERE day < ?), 0) AS n0,
               COALESCE(sum(amount) FILTER (WHERE day >= ?), 0) AS a, COALESCE(sum(amount) FILTER (WHERE day < ?), 0) AS a0,
               COALESCE(sum(promo_packs) FILTER (WHERE day >= ?), 0) AS packs
          FROM pharmacist_sales_daily WHERE pharmacist_id <> '' AND day BETWEEN ? AND ? GROUP BY 1
        """.trimIndent(),
        { rs, _ -> rs.getString(1) to Sold(rs.getInt("n"), rs.getInt("n0"), rs.getLong("a"), rs.getLong("a0"), rs.getBigDecimal("packs").toInt()) },
        *Array(5) { Date.valueOf(from) }, Date.valueOf(from.minusDays(DAYS)), Date.valueOf(to),
    ).toMap()

    private companion object {
        const val DAYS = 7L
    }
}
