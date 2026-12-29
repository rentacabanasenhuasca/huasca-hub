import Link from 'next/link'
import { requireHost } from '@/lib/hosts'
import { createServiceClient } from '@/lib/supabase/service'
import { todayInMexicoStr } from '@/lib/dates'
import { birthdayLabel, nextBirthday, occasionLabel } from '@/lib/occasions'
import { whatsappDigits } from '@/lib/sale-listings'
import { BIRTHDAY_DISCOUNT_PCT, BIRTHDAY_VALID_DAYS } from '@/lib/birthday-gifts'
import SampleButton from './SampleButton'

export const dynamic = 'force-dynamic'

type Row = {
  id: string
  guest_name: string | null
  guest_email: string | null
  guest_phone: string | null
  guest_notes: string | null
  guest_birthday: string | null
  occasion: string | null
  check_in: string
  check_out: string
  properties: { name: string; host_id: string } | { name: string; host_id: string }[] | null
}

function prop(r: Row) {
  return Array.isArray(r.properties) ? r.properties[0] : r.properties
}

function fmt(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
}

function daysBetween(a: string, b: string) {
  return Math.round((new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86400000)
}

function waLink(phone: string | null, text: string) {
  const digits = whatsappDigits(phone)
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null
}

export default async function CumpleanosPage() {
  const host = await requireHost()
  const service = createServiceClient()
  const today = todayInMexicoStr()

  const { data } = await service
    .from('bookings')
    .select('id, guest_name, guest_email, guest_phone, guest_notes, guest_birthday, occasion, check_in, check_out, properties!inner(name, host_id)')
    .eq('status', 'confirmed')
    .eq('properties.host_id', host.id)
    .or('guest_birthday.not.is.null,occasion.not.is.null')
    .order('check_in', { ascending: false })
  const rows = (data ?? []) as unknown as Row[]

  const { data: giftsData } = await service
    .from('birthday_gifts')
    .select('id, guest_name, guest_email, year, code, sent_at, error, created_at, discount_codes(times_used)')
    .eq('host_id', host.id)
    .order('created_at', { ascending: false })
    .limit(100)
  const gifts = (giftsData ?? []) as unknown as {
    id: string
    guest_name: string | null
    guest_email: string
    year: number
    code: string | null
    sent_at: string | null
    error: string | null
    created_at: string
    discount_codes: { times_used: number } | { times_used: number }[] | null
  }[]
  const giftUsed = (g: (typeof gifts)[number]) => {
    const d = Array.isArray(g.discount_codes) ? g.discount_codes[0] : g.discount_codes
    return (d?.times_used ?? 0) > 0
  }

  // Próximos cumpleaños: una vez por persona (por correo o, si no hay, por
  // nombre), con su reserva más reciente.
  const seen = new Set<string>()
  const birthdays: { row: Row; date: string; inDays: number; staying: Row | null }[] = []
  for (const r of rows) {
    if (!r.guest_birthday) continue
    const key = (r.guest_email || r.guest_name || r.id).toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    const date = nextBirthday(r.guest_birthday, today)
    if (!date) continue
    const inDays = daysBetween(today, date)
    if (inDays > 60) continue
    const staying = rows.find((x) => (x.guest_email || x.guest_name || x.id).toLowerCase() === key && x.check_in <= date && x.check_out > date) ?? null
    birthdays.push({ row: r, date, inDays, staying })
  }
  birthdays.sort((a, b) => a.inDays - b.inDays)

  // Próximas reservas con ocasión especial o con cumpleaños durante la estancia.
  const upcoming = rows
    .filter((r) => r.check_out > today)
    .map((r) => {
      const bday = r.guest_birthday ? nextBirthday(r.guest_birthday, r.check_in) : null
      const bdayInStay = bday != null && bday <= r.check_out
      return { r, bdayInStay }
    })
    .filter(({ r, bdayInStay }) => r.occasion || bdayInStay)
    .sort((a, b) => a.r.check_in.localeCompare(b.r.check_in))

  const card = 'rounded-2xl border border-stone/15 bg-white p-5'

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-navy-deep">Cumpleaños y ocasiones especiales</h1>
        <p className="mt-1 text-sm text-stone">
          Lo que tus huéspedes contaron al reservar: su cumpleaños y si vienen a celebrar algo. Úsalo para tenerles un detalle o mandarles
          felicitaciones.
        </p>
      </div>

      <section className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-medium text-navy-deep">Regalo de cumpleaños automático</h2>
            <p className="mt-1 max-w-[46em] text-sm text-stone">
              El día de su cumpleaños, a las 9 a.m., cada huésped que nos dio su fecha recibe un correo de felicitación con un código personal de{' '}
              {BIRTHDAY_DISCOUNT_PCT}% de descuento. Sirve una sola vez, en tus cabañas (no en las de socios, ni en Casa La Fe y Casa Huasca), para llegadas dentro de los{' '}
              {BIRTHDAY_VALID_DAYS} días siguientes. Te llega un aviso cada vez que se manda.
            </p>
          </div>
          <SampleButton />
        </div>
        {gifts.length > 0 && (
          <ul className="mt-4 space-y-1.5 text-sm">
            {gifts.map((g) => (
              <li key={g.id} className="flex flex-wrap justify-between gap-2 border-t border-stone/10 pt-1.5">
                <span className="text-navy-deep">
                  {g.guest_name ?? g.guest_email} <span className="text-xs text-stone">{g.guest_email}</span>
                </span>
                <span className="text-xs">
                  {g.sent_at ? (
                    <>
                      Enviado {fmt(g.sent_at.slice(0, 10))} · <span className="font-mono">{g.code}</span> ·{' '}
                      {giftUsed(g) ? <span className="text-emerald-700">✅ Ya lo usó</span> : <span className="text-stone">sin usar</span>}
                    </>
                  ) : (
                    <span className="text-burnt-orange">No se pudo enviar{g.error ? `: ${g.error}` : ''}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={card}>
        <h2 className="mb-3 font-medium text-navy-deep">Reservas próximas con algo que celebrar ({upcoming.length})</h2>
        {upcoming.length === 0 ? (
          <p className="text-sm text-stone">Ninguna reserva próxima tiene una ocasión especial todavía.</p>
        ) : (
          <ul className="space-y-3">
            {upcoming.map(({ r, bdayInStay }) => {
              const wa = waLink(r.guest_phone, `Hola ${(r.guest_name ?? '').split(' ')[0]}, te escribimos de Huasca Retreats por tu estancia en ${prop(r)?.name}. 😊`)
              return (
                <li key={r.id} className="border-t border-stone/10 pt-3 text-sm first:border-0 first:pt-0">
                  <p className="font-medium text-navy-deep">
                    {prop(r)?.name} · {fmt(r.check_in)} → {fmt(r.check_out)}
                  </p>
                  <p className="text-navy-deep">
                    {r.guest_name}
                    {r.occasion && <span className="ml-2 rounded-full bg-gold/15 px-2 py-0.5 text-xs">🎉 {occasionLabel(r.occasion)}</span>}
                    {bdayInStay && <span className="ml-2 rounded-full bg-burnt-orange/10 px-2 py-0.5 text-xs text-burnt-orange">🎂 Cumple {birthdayLabel(r.guest_birthday)} durante su estancia</span>}
                  </p>
                  {r.guest_notes && <p className="mt-1 text-xs text-stone">“{r.guest_notes}”</p>}
                  <p className="mt-1 text-xs">
                    {r.guest_phone}
                    {wa && (
                      <a href={wa} target="_blank" rel="noopener noreferrer" className="ml-3 text-navy-deep underline underline-offset-2">
                        Escribir por WhatsApp
                      </a>
                    )}
                  </p>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className={card}>
        <h2 className="mb-3 font-medium text-navy-deep">Cumpleaños en los próximos 60 días ({birthdays.length})</h2>
        {birthdays.length === 0 ? (
          <p className="text-sm text-stone">
            Nadie cumple años en los próximos 60 días. Los cumpleaños se van juntando conforme la gente reserva en el sitio.
          </p>
        ) : (
          <ul className="space-y-3">
            {birthdays.map(({ row: r, date, inDays, staying }) => {
              const first = (r.guest_name ?? '').split(' ')[0]
              const wa = waLink(
                r.guest_phone,
                staying
                  ? `¡Feliz cumpleaños, ${first}! 🎂 Qué gusto que lo celebres con nosotros en Huasca. Que tengas un día increíble.`
                  : `¡Feliz cumpleaños, ${first}! 🎂 Te mandamos un abrazo desde Huasca Retreats. Cuando quieras volver al bosque, aquí te esperamos.`
              )
              return (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 border-t border-stone/10 pt-3 text-sm first:border-0 first:pt-0">
                  <div>
                    <p className="font-medium text-navy-deep">
                      {r.guest_name} · 🎂 {birthdayLabel(r.guest_birthday)}{' '}
                      <span className="text-xs font-normal text-stone">({inDays === 0 ? 'hoy' : inDays === 1 ? 'mañana' : `en ${inDays} días`}, {fmt(date)})</span>
                    </p>
                    <p className="text-xs text-stone">
                      {staying ? (
                        <span className="text-burnt-orange">Ese día está hospedado en {prop(staying)?.name}.</span>
                      ) : (
                        <>Última reserva: {prop(r)?.name}, {fmt(r.check_in)}.</>
                      )}{' '}
                      {r.guest_email}
                    </p>
                  </div>
                  {wa && (
                    <a href={wa} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-navy-deep/30 px-3 py-1.5 text-xs font-medium text-navy-deep hover:bg-navy-deep/5">
                      Felicitar por WhatsApp
                    </a>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <p className="text-xs text-stone">
        Ves también la ocasión y el cumpleaños en el detalle de cada reserva del <Link href="/admin/calendario" className="underline">calendario</Link> y en el correo de
        reserva nueva.
      </p>
    </div>
  )
}
