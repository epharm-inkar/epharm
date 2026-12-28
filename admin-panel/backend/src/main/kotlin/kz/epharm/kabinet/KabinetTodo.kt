package kz.epharm.kabinet

import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kz.epharm.helper.HelperFacts

/** What the to-do list is made of; pure data, so the rules are tested without a database. */
data class KabinetTodoFacts(
    val today: LocalDate,
    /** One person's pharmacies are named one by one, a network gets totals. */
    val wide: Boolean,
    val complaints: List<KabinetComplaintDto>,
    val waitingReviews: Int,
    val tasks: List<KabinetTaskDto>,
    val courses: List<KabinetCourseDto>,
    val losses: KabinetLossesDto?,
    val pharmacies: List<KabinetPharmacyDto>,
)

/** «Что сделать»: the few things worth a person's time today, the urgent first, each with one button. */
object KabinetTodo {
    private const val NAMED = 3
    private const val FALL_PCT = 20.0
    private const val FALL_TENGE = 100_000
    private const val DUE_SOON_DAYS = 7
    private const val COURSES_SHOWN = 2
    private const val STALE_HOURS = 48L

    private val URGENT = Regex(
        "здоров|отрав|аллерг|просроч|истёк|истек|срок годност|ожог|скор(?:ую|ая|ой) помощ|суд(?:ом|е|ь|иться)?(?![а-яё])|прокур|полици|департамент",
        RegexOption.IGNORE_CASE,
    )

    fun urgent(topic: String, text: String): Boolean = URGENT.containsMatchIn(topic) || URGENT.containsMatchIn(text)

    fun build(f: KabinetTodoFacts): List<KabinetTodoDto> =
        (complaints(f) + tasks(f) + reviews(f) + course(f) + sales(f) + products(f)).sortedByDescending { it.urgent }

    private fun complaints(f: KabinetTodoFacts): List<KabinetTodoDto> {
        val open = f.complaints.filter { it.signal.status != "resolved" }
        val fresh = open.filter { it.signal.status == "new" }.sortedWith(compareByDescending<KabinetComplaintDto> { it.urgent }.thenByDescending { it.hours })
        val stale = open.filter { it.signal.status == "in_work" && it.hours >= STALE_HOURS }
        val named = fresh.filter { it.urgent || !f.wide || fresh.size <= NAMED }.take(NAMED)
        val rest = fresh.size - named.size
        return named.map {
            KabinetTodoDto(
                "complaint", it.urgent, "Жалоба: ${it.signal.topic.ifBlank { "без темы" }.replaceFirstChar(Char::lowercase)}",
                "${place(it)} · ${ago(it.hours)}", "Разобрать", "voice/${it.signal.id}",
            )
        } + listOfNotNull(
            if (rest > 0) KabinetTodoDto(
                "complaint", false, if (named.isEmpty()) "Новые жалобы: $rest" else "Ещё новых жалоб: $rest",
                "никто не взял в работу", "Открыть", "voice",
            ) else null,
            if (stale.isNotEmpty()) KabinetTodoDto(
                "complaint", false, "Не закрыты дольше двух дней: ${stale.size} ${HelperFacts.plural(stale.size, "жалоба", "жалобы", "жалоб")}",
                "старшей ${ago(stale.maxOf { it.hours })}", "Закрыть", "voice?state=in_work",
            ) else null,
        )
    }

    private fun tasks(f: KabinetTodoFacts): List<KabinetTodoDto> {
        val live = f.tasks.filter { !it.cancelled }
        val waiting = live.filter { it.waiting > 0 }
        val late = live.filter { it.late && it.accepted + it.waiting < it.total }
        val soon = live.filter { !it.late && it.accepted + it.waiting < it.total && ChronoUnit.DAYS.between(f.today, LocalDate.parse(it.dueOn)) <= 1 }
        return waiting.take(NAMED).map {
            KabinetTodoDto("task", false, "Проверить отчёты: «${it.title}»", "прислали и ждут ответа: ${it.waiting}", "Проверить", "tasks/${it.id}")
        } +
            late.take(NAMED).map {
                KabinetTodoDto(
                    "task", true, "Просрочено: «${it.title}»",
                    "сдали ${it.accepted + it.waiting} из ${it.total}, срок был ${day(it.dueOn)}", "Кто не сдал", "tasks/${it.id}",
                )
            } + soon.take(NAMED).map {
                KabinetTodoDto(
                    "task", false, "Срок ${if (LocalDate.parse(it.dueOn) == f.today) "сегодня" else "завтра"}: «${it.title}»",
                    "сдали ${it.accepted + it.waiting} из ${it.total}", "Кто не сдал", "tasks/${it.id}",
                )
            }
    }

    private fun reviews(f: KabinetTodoFacts): List<KabinetTodoDto> = if (f.waitingReviews == 0) emptyList() else listOf(
        KabinetTodoDto(
            "review", false,
            "${f.waitingReviews} ${HelperFacts.plural(f.waitingReviews, "плохой отзыв", "плохих отзыва", "плохих отзывов")} в 2ГИС без ответа",
            "за последние 30 дней", "Ответить", "voice?tab=reviews",
        ),
    )

    /** The courses most people still have ahead. */
    private fun course(f: KabinetTodoFacts): List<KabinetTodoDto> =
        f.courses.filter { it.people > it.passed }.sortedByDescending { it.people - it.passed }.take(COURSES_SHOWN).map { course(it, f.today) }

    private fun course(c: KabinetCourseDto, today: LocalDate): KabinetTodoDto {
        val left = c.people - c.passed
        val days = c.dueOn?.let { ChronoUnit.DAYS.between(today, LocalDate.parse(it)) }
        val term = when {
            days == null -> "без срока"
            days < 0 -> "срок был ${day(c.dueOn)}"
            days == 0L -> "срок сегодня"
            else -> "до срока $days ${HelperFacts.plural(days.toInt(), "день", "дня", "дней")}"
        }
        return KabinetTodoDto(
            "course", days != null && days in 0..DUE_SOON_DAYS && left * 2 > c.people,
            "Курс «${c.name}»: не прошли $left из ${c.people}", term, "Кто не прошёл", "learning/${c.id}",
        )
    }

    private fun sales(f: KabinetTodoFacts): List<KabinetTodoDto> {
        val fallen = f.pharmacies.mapNotNull { p ->
            val pct = HelperFacts.pct(p.figures.amount, p.figures.amountBefore) ?: return@mapNotNull null
            if (pct <= -FALL_PCT && p.figures.amountBefore - p.figures.amount >= FALL_TENGE) p to pct else null
        }.sortedBy { (p, _) -> p.figures.amount - p.figures.amountBefore }
        if (fallen.isEmpty()) return emptyList()
        val (worst, pct) = fallen.first()
        val title = if (fallen.size == 1) "№ ${worst.profileId}: продажи ${HelperFacts.signed(pct)} за неделю"
        else "Продажи упали на 20% и больше: ${fallen.size} ${HelperFacts.plural(fallen.size, "аптека", "аптеки", "аптек")}"
        val text = if (fallen.size == 1) where(worst) else "сильнее всех № ${worst.profileId}, ${where(worst)}: ${HelperFacts.signed(pct)}"
        return listOf(KabinetTodoDto("sales", false, title, text, "Посмотреть", if (fallen.size == 1) "pharmacy/${worst.profileId}" else "network?by=pharmacy&sort=change"))
    }

    private fun products(f: KabinetTodoFacts): List<KabinetTodoDto> {
        val lost = f.losses?.takeIf { it.stopped.isNotEmpty() } ?: return emptyList()
        val n = lost.stopped.size
        val worst = lost.stopped.first()
        return listOf(
            KabinetTodoDto(
                "product", false,
                "${if (n == 1) "Перестал продаваться" else "Перестали продаваться"} $n ${HelperFacts.plural(n, "товар", "товара", "товаров")}",
                "теряем около ${HelperFacts.money(lost.stoppedLost)} в неделю, больше всего на «${worst.name}»", "Посмотреть", "products",
            ),
        )
    }

    private fun place(c: KabinetComplaintDto): String =
        listOfNotNull(c.signal.number?.let { "№ $it" }, c.signal.place.ifBlank { null }).joinToString(", ").ifEmpty { "аптека не указана" }

    private fun where(p: KabinetPharmacyDto): String = listOf(p.city, p.address).filter { it.isNotBlank() }.joinToString(", ")

    fun ago(hours: Long): String = when {
        hours < 1 -> "меньше часа"
        hours < 24 -> "$hours ${HelperFacts.plural(hours.toInt(), "час", "часа", "часов")}"
        else -> (hours / 24).let { "$it ${HelperFacts.plural(it.toInt(), "день", "дня", "дней")}" }
    }

    fun day(iso: String): String = LocalDate.parse(iso).let { "%02d.%02d".format(it.dayOfMonth, it.monthValue) }
}
