import {
  Activity,
  ArrowRight,
  BadgePercent,
  MessageSquareWarning,
  PackageSearch,
  RefreshCw,
  Send,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import type { ComponentType } from 'react'
import type { FindingKind, HelperAiStatus, HelperBrief, HelperTab } from './helperApi'

const KIND: Record<FindingKind, { label: string; Icon: ComponentType<{ size?: number }>; cls: string }> = {
  growth: { label: 'Рост', Icon: TrendingUp, cls: 'is-growth' },
  drop: { label: 'Просадка', Icon: TrendingDown, cls: 'is-drop' },
  gap: { label: 'Не хватает', Icon: PackageSearch, cls: 'is-gap' },
  promo: { label: 'Промо', Icon: BadgePercent, cls: 'is-promo' },
  signal: { label: 'Жалобы', Icon: MessageSquareWarning, cls: 'is-signal' },
  trend: { label: 'Итог', Icon: Activity, cls: 'is-trend' },
}

interface Props {
  brief: HelperBrief | undefined
  loading: boolean
  failed: boolean
  ai: HelperAiStatus | null | undefined
  onOpenTab: (tab: HelperTab) => void
  onConnectAi: () => void
  onPreview: () => void
}

/** The first thing on the page: what happened and what to do, 3–5 findings, by the AI or by the rules. */
export function BriefCard({ brief, loading, failed, ai, onOpenTab, onConnectAi, onPreview }: Props) {
  const byAi = brief?.engine.startsWith('ai:')
  return (
    <section className="helper-brief" aria-label="Главное">
      <div className="helper-brief-inner">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-brand-green-700">
            <Sparkles size={15} aria-hidden />
            Главное
          </div>
          {brief && (
            <button type="button" onClick={onPreview} className="helper-link">
              <Send size={14} aria-hidden />
              <span>Как придёт в Telegram</span>
            </button>
          )}
        </div>

        {loading && !brief && (
          <div className="mt-4 space-y-3" aria-busy="true">
            <p className="text-[15px] font-semibold text-ink-700">
              {ai?.connected ? 'ИИ разбирает продажи, это до полуминуты…' : 'Считаем продажи…'}
            </p>
            <div className="helper-skeleton h-6 w-3/4" />
            <div className="grid gap-3 md:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="helper-skeleton h-28" />
              ))}
            </div>
          </div>
        )}
        {failed && !brief && (
          <p className="mt-4 text-[14px] text-ink-600">Не получилось собрать разбор. Цифры ниже по-прежнему верные.</p>
        )}

        {brief && (
          <>
            <h2 className="helper-headline">{brief.headline}</h2>
            <ol className="mt-4 grid gap-3 md:grid-cols-2">
              {brief.findings.map((f, i) => {
                const k = KIND[f.kind] ?? KIND.trend
                return (
                  <li key={`${f.title}-${i}`} className="helper-finding" style={{ animationDelay: `${i * 60}ms` }}>
                    <button type="button" onClick={() => onOpenTab(f.tab)} className="block w-full text-left">
                      <span className={`helper-kind ${k.cls}`}>
                        <k.Icon size={13} />
                        {k.label}
                      </span>
                      <span className="mt-2 block text-[15px] font-bold leading-snug text-ink-900">{f.title}</span>
                      <span className="mt-1 block text-[13px] leading-relaxed text-ink-600">{f.text}</span>
                      {f.action && (
                        <span className="helper-action">
                          <ArrowRight size={14} aria-hidden />
                          <span>{f.action}</span>
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ol>
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-400">
              {byAi ? (
                <span className="inline-flex items-center gap-1">
                  <Sparkles size={12} aria-hidden /> Разбор ИИ · {brief.engine.slice(3)}
                </span>
              ) : (
                <>
                  <span>Выводы по правилам{brief.aiError ? ` (ИИ не ответил: ${brief.aiError})` : ''}</span>
                  {!ai?.connected && (
                    <button type="button" className="helper-link" onClick={onConnectAi}>
                      <RefreshCw size={12} aria-hidden />
                      <span>Подключить ИИ</span>
                    </button>
                  )}
                </>
              )}
              <span>· данные по {new Date(`${brief.dataTo}T00:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</span>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
