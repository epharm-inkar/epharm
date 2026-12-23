package kz.epharm.dashboard.dto

import java.time.Instant

/** 03.12.2026, Sasha: the report by pharmacist for the period: active days, sales, promo sales, tips. */
data class PharmacistReportDto(
    val from: String,
    val to: String,
    /** The 30 days of the «active days» column: they end on the last day of the period. */
    val activeFrom: String,
    val activeTo: String,
    /** Days of the period whose sales are still being computed. */
    val missingDays: Int,
    val rows: List<PharmacistReportRowDto>,
    /** Receipts and tips whose seller is unknown: part of the network, but of no pharmacist. */
    val unknown: PharmacistReportUnknownDto,
)

data class PharmacistReportRowDto(
    val id: String,
    val name: String,
    val pharmacyName: String,
    val city: String,
    /** Days with a sale, a tip or a cabinet sign-in among the 30. */
    val activeDays: Int,
    /** Refunds are not sales. */
    val receipts: Int,
    val packs: Double,
    val amount: Long,
    val promoPacks: Double,
    val promoAmount: Long,
    val shown: Int,
    /** Tips whose product is in the same receipt. */
    val accepted: Int,
    /** 10.12.2026, Sasha: bonuses earned in the period, whole tenge: what the wallet credited as earned in those days. */
    val bonus: Long = 0,
    /** 23.12.2026, the owner: by division head and network manager (МАС) of the pharmacy of the row. */
    val division: Int? = null,
    val director: String = "",
    val manager: String = "",
)

data class PharmacistReportUnknownDto(val receipts: Int, val amount: Long, val shown: Int, val accepted: Int)

/** One page of everything behind a row: each tip shown and each receipt, the newest first. */
data class PharmacistEventsDto(
    val counts: PharmacistEventCountsDto,
    val page: Int,
    val pageSize: Int,
    val total: Int,
    val entries: List<PharmacistEventDto>,
)

data class PharmacistEventCountsDto(val all: Int, val shown: Int, val accepted: Int, val sales: Int, val promo: Int)

data class PharmacistEventDto(
    /** `tip` or `sale`. */
    val type: String,
    val id: String,
    val at: Instant,
    val pharmacyName: String,
    /** Tip: the price of the offered product; sale: the sum of the receipt. */
    val amount: Long,
    /** Tip: the offered product. */
    val title: String = "",
    /** Tip: what the customer had chosen. */
    val triggerName: String? = null,
    val accepted: Boolean = false,
    val secondsToSale: Int? = null,
    /** Sale: an explicit refund, not counted in the row. */
    val refund: Boolean = false,
    val items: List<PharmacistEventItemDto> = emptyList(),
    /** Sale: the offered products that are in this receipt. */
    val tips: List<String> = emptyList(),
)

data class PharmacistEventItemDto(val name: String, val qty: Double, val total: Long, val promo: Boolean)
