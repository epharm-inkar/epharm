// An opened product (Sasha 17.12.2026): «а он вообще есть в аптеках или нет… по городам… наличие текущее… когда
// последняя продажа… когда я МАС, то каждой конкретной аптеки». One sentence first, then cities down to pharmacies.

import { useEffect } from 'react'
import { useHelperProduct, type HelperProductPharmacy, type HelperView } from '../api'
import { growth, growthColor, money, plural, signed } from '../format'
import { periodText } from '../period'
import { Stack } from '../viz/Charts'
import { AVAILABILITY_LABEL, availability, lastSaleText, packs, stockCities, stockVerdict } from '../stock'

function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function ProductPanel({ view, product, onClose }: { view: HelperView; product: number; onClose: () => void }) {
  const q = useHelperProduct(view, product)
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onClose])
  const r = q.data

  return (
    <>
      <div className="hs-scrim" onMouseDown={onClose} />
      <aside className="hs-panel" role="dialog" aria-modal="true" aria-label={r ? r.name : 'Товар'}>
        <div className="hs-panel-head">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>{r?.name ?? 'Загружаю товар…'}</h2>
            {r && (
              <p className="hs-faint" style={{ marginTop: '0.2em' }}>
                {[r.manufacturer, r.promo ? 'промо-товар' : ''].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          <button className="hs-btn" onClick={onClose} autoFocus>Закрыть</button>
        </div>
        <div className="hs-panel-body">
          {q.isError && (
            <div className="hs-row">
              <span className="hs-down">Не получилось загрузить товар</span>
              <button className="hs-btn" onClick={() => q.refetch()}>Попробовать ещё раз</button>
            </div>
          )}
          {!r && !q.isError && <p className="hs-muted">Смотрю остатки и последние продажи по аптекам…</p>}
          {r && <ProductBody r={r} />}
        </div>
      </aside>
    </>
  )
}

function ProductBody({ r }: { r: NonNullable<ReturnType<typeof useHelperProduct>['data']> }) {
  const verdict = stockVerdict(r)
  const period = periodText(r)
  const g = growth(r.amount, r.amountBefore)
  const flat = r.scope.role === 'manager' || r.scope.role === 'pharmacy'
  const now = today()
  const stockAt = r.stockReadAt ? new Date(r.stockReadAt).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : null

  return (
    <>
      <p className={`hs-verdict ${verdict.kind}`}>{verdict.text}</p>
      <div style={{ marginTop: '1em' }}>
        <Stack
          unit=" апт."
          parts={[
            { label: AVAILABILITY_LABEL.selling, value: verdict.counts.selling, color: 'var(--up)' },
            { label: AVAILABILITY_LABEL.idle, value: verdict.counts.idle, color: 'var(--warn)' },
            { label: AVAILABILITY_LABEL.out, value: verdict.counts.out, color: 'var(--down)' },
            { label: AVAILABILITY_LABEL.never, value: verdict.counts.never, color: '#d0d5dd' },
          ].filter((x) => x.value > 0)}
        />
      </div>

      <div className="hs-section" style={{ marginTop: '1.6em' }}>
        <div className="hs-total">
          <span className="big" style={{ fontSize: '1.8em' }}>{money(r.amount)}</span>
          <span className="chg" style={{ color: growthColor(g), fontSize: '1.1em' }}>{signed(g)}</span>
        </div>
        <p className="hs-total-sub">
          {r.scope.title} · {period.now}, было {money(r.amountBefore)} ({period.before})
        </p>
        <p className="hs-faint" style={{ marginTop: '0.3em' }}>
          {stockAt ? `Остатки из Стандарт-Н на ${stockAt}` : 'Остатки ещё не загружены'} · последняя продажа за три месяца
        </p>
      </div>

      <div className="hs-section" style={{ marginTop: '1.6em' }}>
        <h2 style={{ fontSize: '1.1em', marginBottom: '0.4em' }}>{flat ? 'По аптекам' : 'По городам'}</h2>
        {flat ? (
          <div>{r.pharmacies.map((p) => <PharmacyLine key={p.profileId} p={p} today={now} />)}</div>
        ) : (
          stockCities(r.pharmacies).map((c, i) => (
            <details key={c.city} className="hs-city" open={i === 0 && c.out > 0}>
              <summary>
                <b>{c.city}</b>
                <span className="hs-num" style={{ color: growthColor(growth(c.amount, c.amountBefore)) }}>
                  {signed(growth(c.amount, c.amountBefore))}
                </span>
                <span className="meta">
                  есть в {c.withStock} из {c.list.length} {plural(c.list.length, 'аптеки', 'аптек', 'аптек')}
                  {c.out > 0 ? ` · закончился в ${c.out}` : ''}
                  {c.idle > 0 ? ` · не продаётся в ${c.idle}` : ''}
                </span>
              </summary>
              {c.list.map((p) => <PharmacyLine key={p.profileId} p={p} today={now} />)}
            </details>
          ))
        )}
      </div>
    </>
  )
}

function PharmacyLine({ p, today }: { p: HelperProductPharmacy; today: string }) {
  const a = availability(p)
  return (
    <div className="hs-ph">
      <span className="where">
        № {p.number}
        <span className="hs-muted" style={{ fontWeight: 400 }}> {p.address || p.name}</span>
      </span>
      <span className={`hs-av ${a}`}>{a === 'selling' || a === 'idle' ? packs(p.stock) : AVAILABILITY_LABEL[a]}</span>
      <span className="when">
        последняя продажа {lastSaleText(p.lastSale, today)} · {money(p.amount)}, было {money(p.amountBefore)}
        {p.manager ? ` · МАС ${p.manager}` : ''}
      </span>
    </div>
  )
}
