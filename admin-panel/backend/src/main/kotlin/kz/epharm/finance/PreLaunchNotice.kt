package kz.epharm.finance

import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component

/**
 * 03.12.2026, owner: «сейчас у всех людей ноль, и они не понимают… вроде продают». Until ePharm is officially in every
 * pharmacy the bonuses are counted but not credited, so the till window and the cabinet explain the balance instead of
 * showing a bare zero. One switch (`app.bonuses.pre-launch`) for both: at the launch no till release is needed.
 */
@Component
class PreLaunchNotice(@Value("\${app.bonuses.pre-launch:true}") val active: Boolean) {
    val title: String? = TITLE.takeIf { active }
    val text: String? = TEXT.takeIf { active }

    companion object {
        const val TITLE = "Бонусы появятся после запуска ePharm"
        const val TEXT = "Сейчас здесь не настоящая сумма. Ваши продажи и бонусы считаются и никуда не пропадут: на балансе " +
            "они появятся, когда ePharm официально установят во всех аптеках. Извините за временные неудобства."
    }
}
