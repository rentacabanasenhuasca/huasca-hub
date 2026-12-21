import type { Metadata } from 'next'
import Link from 'next/link'
import Image from 'next/image'
import { createServiceClient } from '@/lib/supabase/service'
import { getLang } from '@/lib/i18n-server'
import { tr, withLang, money, dateLocale } from '@/lib/i18n'
import { todayInMexicoStr } from '@/lib/dates'
import { guestsSummary } from '@/lib/occupancy'
import { emailForToken } from '../actions'
import ResendButton from './ResendButton'
import { formatTime, LATEST_ARRIVAL, lateArrivalNote } from '@/lib/stay-times'
import GuestExtras from './GuestExtras'
import { addonsAvailableFor } from '@/lib/addons'
import { eligibleAddonsForBooking, type EligibleAddon } from '@/lib/booking-extras'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Mi reserva — Huasca Retreats', robots: { index: false, follow: false } }

function likeEscape(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`)
}

// Reservas del huésped, con el link que le llegó a su correo.
export default async function MiReservaTokenPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const lang = await getLang()
  const t = (es: string, en: string) => tr(lang, es, en)
  const L = (href: string) => withLang(lang, href)
  const email = await emailForToken(token)

  const shell = (children: React.ReactNode) => (
    <div className="font-body min-h-full bg-cream flex flex-col">
      <div className="px-4 pt-4">
        <div className="max-w-xl mx-auto flex justify-center">
          <Link href={L('/')} aria-label="Huasca Retreats">
            <Image src="/logo.png" alt="Huasca Retreats" width={800} height={750} className="h-16 w-auto sm:h-20" />
          </Link>
        </div>
      </div>
      <main className="flex-1 px-4 py-10">
        <div className="mx-auto max-w-xl space-y-4">{children}</div>
      </main>
    </div>
  )

  if (!email) {
    return shell(
      <div className="rounded-3xl border border-stone/10 bg-white p-7 text-center shadow-sm space-y-3">
        <p className="text-navy-deep">{t('Este link ya venció o no es válido.', 'This link has expired or is not valid.')}</p>
        <Link href={L('/mi-reserva')} className="inline-block rounded-full bg-gold px-5 py-2 text-sm font-semibold text-navy-deep">
          {t('Pedir un link nuevo', 'Get a new link')}
        </Link>
      </div>
    )
  }

  const service = createServiceClient()
  const since = (() => {
    const d = new Date(`${todayInMexicoStr()}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() - 120)
    return d.toISOString().slice(0, 10)
  })()
  const { data: bookings } = await service
    .from('bookings')
    .select(
      'id, guest_name, check_in, check_out, adults, children, infants, pets_count, status, total_price_mxn, properties(id, host_id, partner_id, name, slug, google_maps_link, check_in_time, check_out_time, site_group)'
    )
    .ilike('guest_email', likeEscape(email))
    .gte('check_out', since)
    .order('check_in', { ascending: true })
  const ids = (bookings ?? []).map((b) => b.id as string)
  const { data: addons } =
    ids.length > 0
      ? await service.from('booking_addons').select('booking_id, name, quantity, subtotal_mxn').in('booking_id', ids)
      : { data: [] as { booking_id: string; name: string; quantity: number; subtotal_mxn: number }[] }

  // Extras que se le pueden ofrecer a cada reserva próxima (2+ días antes de
  // llegar): del socio en cabañas de socio, de Huasca en las propias.
  const offers = new Map<string, EligibleAddon[]>()
  for (const b of bookings ?? []) {
    const p = (Array.isArray(b.properties) ? b.properties[0] : b.properties) as { id: string; host_id: string; partner_id: string | null } | null
    if (!p || b.status !== 'confirmed' || !addonsAvailableFor(b.check_in as string)) continue
    const list = await eligibleAddonsForBooking(p)
    if (list.length > 0) offers.set(b.id as string, list)
  }

  const fmt = (d: string) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString(dateLocale(lang), { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  const today = todayInMexicoStr()

  return shell(
    <>
      <div>
        <h1 className="font-display text-2xl text-navy-deep">{t('Mi reserva', 'My booking')}</h1>
        <p className="text-sm text-stone mt-1">{email}</p>
      </div>
      {(bookings ?? []).length === 0 && (
        <p className="rounded-2xl border border-stone/10 bg-white p-5 text-sm text-stone">
          {t('No encontramos reservas recientes con este correo.', 'We couldn’t find recent bookings with this email.')}
        </p>
      )}
      {(() => {
        // Varias reservas activas en lugares distintos: avisarlo arriba.
        const sites = new Set(
          (bookings ?? [])
            .filter((b) => b.status === 'confirmed' && (b.check_out as string) >= today)
            .map((b) => {
              const pp = (Array.isArray(b.properties) ? b.properties[0] : b.properties) as { site_group?: string | null } | null
              return (pp?.site_group ?? '').trim()
            })
            .filter(Boolean)
        )
        if (sites.size < 2) return null
        return (
          <p className="rounded-2xl border border-burnt-orange/40 bg-burnt-orange/10 px-4 py-3 text-sm text-navy-deep">
            {t(
              `⚠️ Tus reservas están en lugares distintos (${[...sites].join(' y ')}). No están juntas: revisa la ubicación de cada una. Si querías que estuvieran en el mismo lugar, escríbenos por WhatsApp.`,
              `⚠️ Your bookings are in different places (${[...sites].join(' and ')}). They are not next to each other: check each location. If you wanted them in the same place, message us on WhatsApp.`
            )}
          </p>
        )
      })()}
      {(bookings ?? []).map((b) => {
        const p = (Array.isArray(b.properties) ? b.properties[0] : b.properties) as {
          name: string
          slug: string
          google_maps_link: string | null
          site_group?: string | null
        } | null
        const nights = Math.round(
          (new Date(`${b.check_out}T00:00:00Z`).getTime() - new Date(`${b.check_in}T00:00:00Z`).getTime()) / 86400000
        )
        const cancelled = b.status !== 'confirmed'
        const past = (b.check_out as string) < today
        const items = (addons ?? []).filter((a) => a.booking_id === b.id)
        return (
          <div key={b.id} className="rounded-3xl border border-stone/10 bg-white p-6 shadow-sm space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-display text-xl text-navy-deep">{p?.name ?? ''}</p>
                {p?.site_group && <p className="text-sm font-semibold text-navy-deep">📍 {p.site_group}</p>}
                <p className="text-xs text-stone">
                  {t('Reserva', 'Booking')} #{String(b.id).slice(0, 8).toUpperCase()} · {b.guest_name}
                </p>
              </div>
              {cancelled ? (
                <span className="rounded-full bg-stone/15 px-2.5 py-1 text-xs text-stone">{t('Cancelada', 'Cancelled')}</span>
              ) : past ? (
                <span className="rounded-full bg-stone/15 px-2.5 py-1 text-xs text-stone">{t('Terminada', 'Completed')}</span>
              ) : (
                <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-700">✓ {t('Confirmada', 'Confirmed')}</span>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-stone">{t('Llegada', 'Check-in')}</dt>
                <dd className="text-navy-deep">{fmt(b.check_in as string)}</dd>
                <dd className="text-xs text-stone">{t('de ', 'from ')}{formatTime((p as { check_in_time?: string | null } | null)?.check_in_time ?? '15:00', lang)}{t(' a ', ' to ')}{formatTime(LATEST_ARRIVAL, lang)}</dd>
              </div>
              <div>
                <dt className="text-xs text-stone">{t('Salida', 'Check-out')}</dt>
                <dd className="text-navy-deep">{fmt(b.check_out as string)}</dd>
                <dd className="text-xs text-stone">{t('a más tardar a las ', 'by ')}{formatTime((p as { check_out_time?: string | null } | null)?.check_out_time ?? '10:00', lang)}</dd>
              </div>
              <div>
                <dt className="text-xs text-stone">{t('Noches', 'Nights')}</dt>
                <dd className="text-navy-deep">{nights}</dd>
              </div>
              <div>
                <dt className="text-xs text-stone">{t('Huéspedes', 'Guests')}</dt>
                <dd className="text-navy-deep">
                  {guestsSummary(
                    { adults: Number(b.adults ?? 0), children: Number(b.children ?? 0), infants: Number(b.infants ?? 0), pets: Number(b.pets_count ?? 0) },
                    lang
                  )}
                </dd>
              </div>
            </dl>
            {items.length > 0 && (
              <div className="text-sm">
                <p className="text-xs text-stone mb-1">Extras</p>
                <ul className="space-y-0.5">
                  {items.map((a, i) => (
                    <li key={i} className="flex justify-between text-navy-deep">
                      <span>
                        {a.quantity > 1 ? `${a.quantity} × ` : ''}
                        {a.name}
                      </span>
                      <span className="tabular-nums">{money(lang, Number(a.subtotal_mxn))}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex justify-between border-t border-stone/10 pt-3 font-semibold text-navy-deep">
              <span>{t('Total pagado', 'Total paid')}</span>
              <span>{money(lang, Number(b.total_price_mxn ?? 0))} MXN</span>
            </div>
            {offers.get(b.id as string) && (
              <GuestExtras
                token={token}
                bookingId={b.id as string}
                lang={lang}
                addons={offers.get(b.id as string)!.map((a) => ({
                  id: a.id,
                  name: a.name,
                  description: a.description,
                  unit: a.unit,
                  min_quantity: a.min_quantity,
                  max_quantity: a.max_quantity,
                  price: a.guest_price,
                  photo_url: a.photo_url,
                }))}
              />
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              {p?.slug && (
                <Link href={L(`/cabanas/${p.slug}`)} className="rounded-full border border-stone/25 px-3.5 py-1.5 text-xs font-medium text-navy-deep hover:border-gold">
                  {t('Ver la cabaña', 'See the cabin')}
                </Link>
              )}
              {!cancelled && !past && p?.google_maps_link && (
                <a href={p.google_maps_link} target="_blank" rel="noopener noreferrer" className="rounded-full border border-stone/25 px-3.5 py-1.5 text-xs font-medium text-navy-deep hover:border-gold">
                  {t('Cómo llegar', 'Directions')}
                </a>
              )}
              {!cancelled && !past && <ResendButton token={token} bookingId={b.id as string} lang={lang} />}
            </div>
          </div>
        )
      })}
      <p className="text-center text-xs text-stone">
        {t('¿Necesitas cambiar algo? Escríbenos por WhatsApp con tu número de reserva.', 'Need to change something? Message us on WhatsApp with your booking number.')}{' '}
        <Link href={L('/politicas')} className="underline underline-offset-2">
          {t('Políticas', 'Policies')}
        </Link>
      </p>
    </>
  )
}
