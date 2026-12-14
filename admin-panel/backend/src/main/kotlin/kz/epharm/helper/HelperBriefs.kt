package kz.epharm.helper

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.sql.Date
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.util.concurrent.ConcurrentHashMap
import org.slf4j.LoggerFactory
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.stereotype.Service

/**
 * The findings at the top of the page. With an AI key the AI writes them from [HelperFacts.facts] and the answer is kept for
 * the view, period and last day of data (one call a day per view); without a key, or when the AI fails, the rules answer.
 */
@Service
class HelperBriefs(
    private val reports: HelperReports,
    private val keys: HelperAiKeys,
    private val transport: HelperAiTransport,
    private val jdbc: NamedParameterJdbcTemplate,
    private val mapper: ObjectMapper,
) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val locks = ConcurrentHashMap<String, Any>()
    var clock: Clock = Clock.systemUTC()

    fun brief(role: HelperRole, id: String?, days: Int, fresh: Boolean): HelperBriefDto {
        val report = reports.report(role, id, days)
        val scope = "${report.scope.role}:${report.scope.id.orEmpty()}"
        val config = keys.config() ?: return rules(report, null)
        val dataTo = LocalDate.parse(report.to)
        val lock = locks.computeIfAbsent("$scope|$days") { Any() }
        synchronized(lock) {
            if (!fresh) stored(scope, days, dataTo)?.let { return it }
            return try {
                val brief = ask(config, report)
                store(scope, days, dataTo, brief)
                brief
            } catch (e: HelperAiException) {
                log.warn("helper: AI brief failed for {}: {}", scope, e.message)
                rules(report, e.message)
            }
        }
    }

    private fun rules(report: HelperReportDto, aiError: String?) = HelperBriefDto(
        engine = "rules",
        headline = HelperFacts.headline(report),
        findings = HelperFacts.rules(report),
        dataTo = report.to,
        generatedAt = Instant.now(clock).toString(),
        aiError = aiError,
    )

    private fun ask(config: HelperAiConfig, report: HelperReportDto): HelperBriefDto {
        val facts = mapper.writerWithDefaultPrettyPrinter().writeValueAsString(HelperFacts.facts(report))
        val answer = transport.complete(config, SYSTEM, "Факты:\n$facts")
        val (headline, findings) = parse(answer, mapper)
        return HelperBriefDto(
            engine = "ai:${config.model}",
            headline = headline.ifBlank { HelperFacts.headline(report) },
            findings = findings,
            dataTo = report.to,
            generatedAt = Instant.now(clock).toString(),
            aiError = null,
        )
    }

    private fun stored(scope: String, days: Int, dataTo: LocalDate): HelperBriefDto? =
        jdbc.query(
            "SELECT payload FROM helper_briefs WHERE scope = :scope AND days = :days AND data_to = :to AND engine <> 'rules'",
            MapSqlParameterSource("scope", scope).addValue("days", days).addValue("to", Date.valueOf(dataTo)),
        ) { rs, _ -> mapper.readValue(rs.getString("payload"), HelperBriefDto::class.java) }.firstOrNull()

    private fun store(scope: String, days: Int, dataTo: LocalDate, brief: HelperBriefDto) {
        jdbc.update(
            """
            INSERT INTO helper_briefs (scope, days, data_to, engine, payload) VALUES (:scope, :days, :to, :engine, CAST(:payload AS jsonb))
            ON CONFLICT (scope, days, data_to) DO UPDATE SET engine = EXCLUDED.engine, payload = EXCLUDED.payload, created_at = now()
            """.trimIndent(),
            MapSqlParameterSource("scope", scope.take(160))
                .addValue("days", days)
                .addValue("to", Date.valueOf(dataTo))
                .addValue("engine", brief.engine.take(120))
                .addValue("payload", mapper.writeValueAsString(brief)),
        )
        jdbc.update("DELETE FROM helper_briefs WHERE data_to < :old", MapSqlParameterSource("old", Date.valueOf(dataTo.minusDays(KEEP_DAYS))))
    }

    companion object {
        const val KEEP_DAYS = 14L
        private val KINDS = setOf("growth", "drop", "gap", "promo", "signal", "trend")
        private val TABS = setOf("pharmacies", "products", "gaps", "promo", "signals")

        val SYSTEM = """
            Ты аналитик розничной аптечной сети INKAR (Казахстан, около 490 аптек). Тебе дают факты о продажах одной группы
            аптек за период против такого же периода до него: всю сеть, дивизион, аптеки одного менеджера (МАС) или одну аптеку.
            Сделай разбор для руководителя этой группы, который прочтёт его за минуту.

            Правила:
            1. От 3 до 5 выводов, самое денежное первым. Каждый вывод про своё, мысли не повторяются.
            2. Только то, что есть в фактах. Цифры бери из фактов как есть, не пересчитывай и не придумывай новых.
            3. Каждый вывод: что случилось (с цифрой), почему это важно и одно конкретное действие: кому, что и где
               (номер аптеки, товар, ФИО менеджера, если он есть в фактах).
            4. Запрещены общие советы без адреса: «усилить работу», «провести анализ», «мотивировать персонал»,
               «обратить внимание», «рассмотреть возможность». Лучше меньше выводов, чем вода.
            5. Если comparison_complete = false, не делай выводов о росте и падении: скажи, что данных за прошлый период не хватает.
            6. «assortment_gaps» это товары, которые продаёт почти вся сеть, а в этих аптеках за 4 недели ни одной продажи.
               «stopped_selling_last_week» это товары, которые продавались и за последнюю неделю пропали: вероятно, кончились.
            7. kind: growth рост, drop просадка, gap товара нет или он пропал, promo промо-товары, signal только жалобы
               покупателей, trend общий итог. tab: где это видно на странице (pharmacies, products, gaps, promo, signals).
            8. Русский язык, коротко и по-деловому, без эмодзи, без длинных тире, без markdown.

            Ответь строго одним JSON без пояснений:
            {"headline": "главное одной фразой, до 90 знаков",
             "findings": [{"kind": "growth|drop|gap|promo|signal|trend", "title": "до 70 знаков", "text": "до 220 знаков",
                           "action": "до 120 знаков", "tab": "pharmacies|products|gaps|promo|signals"}]}
        """.trimIndent()

        /** The headline and findings of an AI answer; [HelperAiException] when it is not the JSON asked for. */
        fun parse(answer: String, mapper: ObjectMapper): Pair<String, List<HelperFindingDto>> {
            val start = answer.indexOf('{')
            val end = answer.lastIndexOf('}')
            if (start < 0 || end <= start) throw HelperAiException("ИИ ответил не в том виде")
            val root: JsonNode = runCatching { mapper.readTree(answer.substring(start, end + 1)) }
                .getOrElse { throw HelperAiException("ИИ ответил не в том виде") }
            val findings = root.path("findings").mapNotNull { node ->
                val title = clean(node.path("title").asText(""), 90)
                val text = clean(node.path("text").asText(""), 300)
                if (title.isEmpty() || text.isEmpty()) return@mapNotNull null
                val kind = node.path("kind").asText("").takeIf { it in KINDS } ?: "trend"
                val tab = node.path("tab").asText("").takeIf { it in TABS } ?: "pharmacies"
                HelperFindingDto(kind, title, text, clean(node.path("action").asText(""), 160), tab)
            }.take(5)
            if (findings.size < 2) throw HelperAiException("ИИ не дал выводов")
            return clean(root.path("headline").asText(""), 120) to findings
        }

        private fun clean(text: String, max: Int): String =
            text.replace('—', '-').replace('–', '-').replace(Regex("\\s+"), " ").trim().let {
                if (it.length <= max) it else it.take(max - 1).trimEnd() + "…"
            }
    }
}
