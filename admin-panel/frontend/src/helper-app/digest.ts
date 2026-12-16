// The morning digest of a view as it reads in Telegram (and in the e-mail).

import type { HelperBrief, HelperReport } from './api'
import { growth, money, signed } from './format'

/** How the morning digest of this view reads in Telegram. */
export function telegramText(report: HelperReport, brief: HelperBrief | undefined): string {
  const t = report.totals
  const lines = [
    `☀️ Доброе утро! ${report.scope.title}, ${report.days} дн.`,
    '',
    `Выручка ${money(t.amount)} (${signed(growth(t.amount, t.amountBefore))})`,
    `Промо ${money(t.promoAmount)} (${signed(growth(t.promoAmount, t.promoAmountBefore))})`,
    '',
    brief?.headline ?? '',
    ...(brief?.findings ?? []).slice(0, 3).map((f, i) => `${i + 1}) ${f.title}${f.action ? `: ${f.action}` : ''}`),
    '',
    'Подробно: epharm.inkar.kz/helper',
  ]
  return lines.join('\n')
}
