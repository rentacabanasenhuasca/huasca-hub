'use client'

// Calendario de precios del socio: selecciona días sueltos, un rango o un
// periodo con ciertos días de la semana, y cambia su precio por noche y/o el
// mínimo de noches de esas fechas.
import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { MinChange, PriceChange } from '../../pricing-actions'

export type PricingDay = {
  date: string
  price: number
  customPrice: boolean
  minNights: number
  customMin: boolean
  busy: boolean
}

type Result = { error: string | null }

const WEEK = ['D', 'L', 'M', 'M', 'J', 'V', 'S']
const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

const input =
  'w-full rounded-lg border border-stone/30 bg-white px-3 py-2 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold'
const btn = 'rounded-lg border border-stone/25 bg-white px-3 py-1.5 text-xs text-navy-deep hover:border-gold disabled:opacity-40'

function money(n: number) {
  return `$${Math.round(n).toLocaleString('es-MX')}`
}
function short(n: number) {
  return n >= 10000 ? `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k` : Math.round(n).toLocaleString('es-MX')
}
function dow(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay()
}
function niceDate(date: string) {
  const d = new Date(`${date}T00:00:00Z`)
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3).toLowerCase()}`
}

export default function PartnerPricing({
  propertyId,
  today,
  days,
  normal,
  minByDay,
  feePct,
  setPricing,
  setMinByDay,
}: {
  propertyId: string
  today: string
  days: PricingDay[]
  normal: { weekday: number; weekend: number; minNights: number }
  minByDay: Record<string, number>
  feePct: number
  setPricing: (propertyId: string, dates: string[], price: PriceChange, min: MinChange) => Promise<Result>
  setMinByDay: (propertyId: string, byDay: Record<string, number | null>) => Promise<Result>
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [rangeMode, setRangeMode] = useState(false)
  const [rangeStart, setRangeStart] = useState<string | null>(null)
  const [monthIdx, setMonthIdx] = useState(0)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  // Panel de cambios
  const [priceMode, setPriceMode] = useState<'keep' | 'fixed' | 'pct' | 'reset'>('fixed')
  const [priceValue, setPriceValue] = useState<number | ''>('')
  const [pctValue, setPctValue] = useState<number | ''>('')
  const [minMode, setMinMode] = useState<'keep' | 'set' | 'reset'>('keep')
  const [minValue, setMinValue] = useState<number | ''>('')

  // Periodo
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState('')
  const [weekdays, setWeekdays] = useState<Set<number>>(new Set([0, 1, 2, 3, 4, 5, 6]))

  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days])
  const allDates = useMemo(() => days.map((d) => d.date), [days])

  const months = useMemo(() => {
    const list: { year: number; month: number }[] = []
    for (const d of days) {
      const y = Number(d.date.slice(0, 4))
      const m = Number(d.date.slice(5, 7))
      if (!list.some((x) => x.year === y && x.month === m)) list.push({ year: y, month: m })
    }
    return list
  }, [days])

  function datesBetween(a: string, b: string) {
    const [s, e] = a <= b ? [a, b] : [b, a]
    return allDates.filter((d) => d >= s && d <= e)
  }

  function tap(date: string) {
    setMsg(null)
    if (rangeMode) {
      if (!rangeStart) {
        setRangeStart(date)
        setSelected((prev) => new Set(prev).add(date))
      } else {
        const range = datesBetween(rangeStart, date)
        setSelected((prev) => {
          const next = new Set(prev)
          range.forEach((d) => next.add(d))
          return next
        })
        setRangeStart(null)
      }
      return
    }
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(date)) next.delete(date)
      else next.add(date)
      return next
    })
  }

  function addPeriod() {
    if (!from || !to) return setMsg({ ok: false, text: 'Elige la fecha de inicio y la de fin del periodo.' })
    if (to < from) return setMsg({ ok: false, text: '"Hasta" no puede ser antes que "Desde".' })
    const range = datesBetween(from, to).filter((d) => weekdays.has(dow(d)))
    if (range.length === 0) return setMsg({ ok: false, text: 'Ese periodo no tiene días con los días de la semana elegidos.' })
    setSelected((prev) => {
      const next = new Set(prev)
      range.forEach((d) => next.add(d))
      return next
    })
    setMsg(null)
    const first = range[0]
    const idx = months.findIndex((m) => m.year === Number(first.slice(0, 4)) && m.month === Number(first.slice(5, 7)))
    if (idx >= 0) setMonthIdx(idx)
  }

  function clearSelection() {
    setSelected(new Set())
    setRangeStart(null)
  }

  const selList = [...selected].sort()

  function save() {
    const price: PriceChange =
      priceMode === 'fixed'
        ? { kind: 'fixed', value: Number(priceValue) }
        : priceMode === 'pct'
          ? { kind: 'pct', value: Number(pctValue) }
          : priceMode === 'reset'
            ? { kind: 'reset' }
            : { kind: 'keep' }
    const min: MinChange = minMode === 'set' ? { kind: 'set', value: Number(minValue) } : minMode === 'reset' ? { kind: 'reset' } : { kind: 'keep' }
    if (price.kind === 'fixed' && priceValue === '') return setMsg({ ok: false, text: 'Escribe tu precio por noche.' })
    if (price.kind === 'pct' && pctValue === '') return setMsg({ ok: false, text: 'Escribe el porcentaje.' })
    if (min.kind === 'set' && minValue === '') return setMsg({ ok: false, text: 'Escribe el mínimo de noches.' })
    startTransition(async () => {
      const r = await setPricing(propertyId, selList, price, min)
      if (r.error) setMsg({ ok: false, text: r.error })
      else {
        setMsg({ ok: true, text: `Listo: se actualizaron ${selList.length} día(s).` })
        clearSelection()
        router.refresh()
      }
    })
  }

  const cur = months[monthIdx]

  return (
    <div className="space-y-4">
      {/* Periodo */}
      <div className="rounded-2xl border border-stone/15 bg-white p-4 space-y-3">
        <p className="text-sm font-medium text-navy-deep">Seleccionar un periodo</p>
        <div className="grid grid-cols-2 gap-3 sm:max-w-md">
          <label>
            <span className="block text-xs text-stone mb-1">Desde</span>
            <input type="date" value={from} min={today} max={allDates[allDates.length - 1]} onChange={(e) => setFrom(e.target.value)} className={input} />
          </label>
          <label>
            <span className="block text-xs text-stone mb-1">Hasta</span>
            <input type="date" value={to} min={from || today} max={allDates[allDates.length - 1]} onChange={(e) => setTo(e.target.value)} className={input} />
          </label>
        </div>
        <div>
          <span className="block text-xs text-stone mb-1">Solo estos días de la semana</span>
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() =>
                  setWeekdays((prev) => {
                    const next = new Set(prev)
                    if (next.has(d)) next.delete(d)
                    else next.add(d)
                    return next
                  })
                }
                className={`rounded-full border px-2.5 py-1 text-xs ${weekdays.has(d) ? 'border-navy-deep bg-navy-deep text-cream' : 'border-stone/25 bg-white text-stone'}`}
              >
                {DAY_NAMES[d].slice(0, 3)}
              </button>
            ))}
          </div>
        </div>
        <button type="button" onClick={addPeriod} className="rounded-lg bg-navy-deep px-4 py-2 text-sm text-cream hover:bg-navy">
          Seleccionar estas fechas
        </button>
      </div>

      {/* Calendario */}
      <div className="rounded-2xl border border-stone/15 bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button type="button" className={btn} disabled={monthIdx === 0} onClick={() => setMonthIdx((i) => i - 1)} aria-label="Mes anterior">
              ←
            </button>
            <p className="min-w-[9rem] text-center text-sm font-semibold text-navy-deep">
              {cur ? `${MONTHS[cur.month - 1]} ${cur.year}` : ''}
            </p>
            <button
              type="button"
              className={btn}
              disabled={monthIdx >= months.length - 1}
              onClick={() => setMonthIdx((i) => i + 1)}
              aria-label="Mes siguiente"
            >
              →
            </button>
          </div>
          <label className="flex items-center gap-2 text-xs text-navy-deep">
            <input
              type="checkbox"
              checked={rangeMode}
              onChange={(e) => {
                setRangeMode(e.target.checked)
                setRangeStart(null)
              }}
            />
            Seleccionar rango (toca el primer y el último día)
          </label>
        </div>
        {rangeMode && rangeStart && <p className="mb-2 text-xs text-gold">Inicio: {niceDate(rangeStart)} — ahora toca el último día.</p>}

        {cur && (
          <div className="grid grid-cols-7 gap-1">
            {WEEK.map((w, i) => (
              <div key={i} className="pb-1 text-center text-[11px] font-medium text-stone">
                {w}
              </div>
            ))}
            {Array.from({ length: new Date(Date.UTC(cur.year, cur.month - 1, 1)).getUTCDay() }).map((_, i) => (
              <div key={`b${i}`} />
            ))}
            {Array.from({ length: new Date(Date.UTC(cur.year, cur.month, 0)).getUTCDate() }).map((_, i) => {
              const date = `${cur.year}-${String(cur.month).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`
              const d = byDate.get(date)
              if (!d)
                return (
                  <div key={date} className="flex aspect-square flex-col items-center justify-start rounded-lg p-1 text-[11px] text-stone/40">
                    {i + 1}
                  </div>
                )
              const sel = selected.has(date)
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => tap(date)}
                  className={`flex min-h-[3.6rem] flex-col items-start justify-between rounded-lg border p-1 text-left transition ${
                    sel
                      ? 'border-navy-deep bg-navy-deep text-cream'
                      : d.busy
                        ? 'border-stone/10 bg-stone/10 text-navy-deep'
                        : 'border-stone/15 bg-white text-navy-deep hover:border-gold'
                  }`}
                >
                  <span className="text-[11px] font-medium">{i + 1}</span>
                  <span className={`text-[11px] font-semibold leading-tight ${!sel && d.customPrice ? 'text-gold' : ''}`}>${short(d.price)}</span>
                  <span className={`text-[10px] leading-tight ${sel ? 'text-cream/80' : d.customMin ? 'text-burnt-orange' : 'text-stone'}`}>
                    {d.minNights}n
                  </span>
                </button>
              )
            })}
          </div>
        )}
        <p className="mt-3 text-[11px] text-stone">
          Cada día muestra tu precio por noche y el mínimo de noches (n). En dorado: precio que cambiaste para esa fecha; en naranja: mínimo
          que cambiaste. Los días en gris ya están ocupados o bloqueados.
        </p>
      </div>

      {msg && (
        <p className={`rounded-xl px-4 py-3 text-sm ${msg.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>
      )}

      {/* Panel de cambios */}
      {selList.length > 0 && (
        <div className="sticky bottom-3 z-20 rounded-2xl border border-navy-deep/20 bg-white p-4 shadow-lg space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-navy-deep">
              {selList.length} día(s) seleccionado(s)
              <span className="ml-2 font-normal text-stone">
                {selList.length === 1 ? niceDate(selList[0]) : `${niceDate(selList[0])} – ${niceDate(selList[selList.length - 1])}`}
              </span>
            </p>
            <button type="button" className={btn} onClick={clearSelection}>
              Quitar selección
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <span className="block text-xs font-medium text-stone">Precio por noche</span>
              <select value={priceMode} onChange={(e) => setPriceMode(e.target.value as typeof priceMode)} className={input}>
                <option value="fixed">Poner un precio fijo</option>
                <option value="pct">Subir o bajar un % sobre mi precio normal</option>
                <option value="reset">Volver a mi precio normal</option>
                <option value="keep">No cambiar el precio</option>
              </select>
              {priceMode === 'fixed' && (
                <>
                  <input
                    type="number"
                    min={300}
                    step={50}
                    placeholder="Tu precio por noche"
                    value={priceValue}
                    onChange={(e) => setPriceValue(e.target.value === '' ? '' : Number(e.target.value))}
                    className={input}
                  />
                  {priceValue !== '' && Number(priceValue) > 0 && (
                    <p className="text-[11px] text-stone">
                      Recibes {money(Number(priceValue) * (1 - feePct / 100))} por noche (después del {feePct}%).
                    </p>
                  )}
                </>
              )}
              {priceMode === 'pct' && (
                <>
                  <input
                    type="number"
                    step={1}
                    placeholder="Ej. 20 para subir 20%, -10 para bajar 10%"
                    value={pctValue}
                    onChange={(e) => setPctValue(e.target.value === '' ? '' : Number(e.target.value))}
                    className={input}
                  />
                  {pctValue !== '' && (
                    <p className="text-[11px] text-stone">
                      Entre semana {money(Math.round((normal.weekday * (1 + Number(pctValue) / 100)) / 10) * 10)} · viernes y sábado{' '}
                      {money(Math.round((normal.weekend * (1 + Number(pctValue) / 100)) / 10) * 10)}
                    </p>
                  )}
                </>
              )}
              {priceMode === 'reset' && (
                <p className="text-[11px] text-stone">
                  {money(normal.weekday)} entre semana y {money(normal.weekend)} viernes y sábado.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-stone">Mínimo de noches</span>
              <select value={minMode} onChange={(e) => setMinMode(e.target.value as typeof minMode)} className={input}>
                <option value="keep">No cambiar el mínimo</option>
                <option value="set">Poner un mínimo para estas fechas</option>
                <option value="reset">Volver a mi mínimo normal</option>
              </select>
              {minMode === 'set' && (
                <input
                  type="number"
                  min={1}
                  max={30}
                  placeholder="Noches mínimas"
                  value={minValue}
                  onChange={(e) => setMinValue(e.target.value === '' ? '' : Number(e.target.value))}
                  className={input}
                />
              )}
              <p className="text-[11px] text-stone">
                El mínimo cuenta según el día de llegada: si pones 2 en sábado, quien llegue en sábado debe quedarse 2 noches.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={save}
            disabled={pending}
            className="w-full rounded-lg bg-gold px-4 py-2.5 text-sm font-semibold text-navy-deep hover:bg-gold-light disabled:opacity-50"
          >
            {pending ? 'Guardando…' : 'Guardar cambios en estas fechas'}
          </button>
        </div>
      )}

      <MinByDayCard propertyId={propertyId} normalMin={normal.minNights} initial={minByDay} save={setMinByDay} />
    </div>
  )
}

function MinByDayCard({
  propertyId,
  normalMin,
  initial,
  save,
}: {
  propertyId: string
  normalMin: number
  initial: Record<string, number>
  save: (propertyId: string, byDay: Record<string, number | null>) => Promise<Result>
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [values, setValues] = useState<Record<string, number | ''>>(() =>
    Object.fromEntries(['0', '1', '2', '3', '4', '5', '6'].map((k) => [k, initial[k] ?? '']))
  )
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  return (
    <div className="rounded-2xl border border-stone/15 bg-white p-4 space-y-3">
      <div>
        <p className="text-sm font-medium text-navy-deep">Mínimo de noches según el día de llegada (siempre)</p>
        <p className="text-xs text-stone mt-1">
          Para todas las fechas, por ejemplo 2 noches si llegan viernes o sábado. Deja vacío el día que use tu mínimo general ({normalMin}{' '}
          {normalMin === 1 ? 'noche' : 'noches'}). Lo que cambies arriba para fechas específicas gana sobre esto.
        </p>
      </div>
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
        {['1', '2', '3', '4', '5', '6', '0'].map((k) => (
          <label key={k}>
            <span className="block text-[11px] text-stone mb-1">{DAY_NAMES[Number(k)]}</span>
            <input
              type="number"
              min={1}
              max={30}
              placeholder={String(normalMin)}
              value={values[k]}
              onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value === '' ? '' : Number(e.target.value) }))}
              className={input}
            />
          </label>
        ))}
      </div>
      {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-700'}`}>{msg.text}</p>}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const byDay = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v === '' ? null : Number(v)]))
            const r = await save(propertyId, byDay)
            setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: 'Guardado.' })
            if (!r.error) router.refresh()
          })
        }
        className="rounded-lg bg-navy-deep px-4 py-2 text-sm text-cream hover:bg-navy disabled:opacity-50"
      >
        {pending ? 'Guardando…' : 'Guardar mínimos por día'}
      </button>
    </div>
  )
}
