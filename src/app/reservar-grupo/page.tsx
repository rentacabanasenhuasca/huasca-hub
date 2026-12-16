import type { Metadata } from 'next'
import Link from 'next/link'
import Image from 'next/image'
import { createServiceClient } from '@/lib/supabase/service'
import { getLang } from '@/lib/i18n-server'
import { tr, withLang, money, dateLocale } from '@/lib/i18n'
import { parseGuestsFromParams, guestsSummary } from '@/lib/occupancy'
import { optimizedImage } from '@/lib/media'
import { loadGroupQuote } from './load'
import GroupCheckoutClient from './GroupCheckoutClient'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Reservar cabañas juntas — Huasca Retreats', robots: { index: false, follow: false } }

// Checkout para reservar 2 o 3 cabañas del mismo sitio en un solo pago.
export default async function ReservarGrupoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const sp = await searchParams
  const lang = await getLang()
  const t = (es: string, en: string) => tr(lang, es, en)
  const ids = (sp.ids ?? '').split(',').filter(Boolean)
  const checkin = sp.checkin ?? ''
  const checkout = sp.checkout ?? ''
  const guests = parseGuestsFromParams(sp)
  const supabase = createServiceClient()
  const quote = /^\d{4}-\d{2}-\d{2}$/.test(checkin) && /^\d{4}-\d{2}-\d{2}$/.test(checkout) && checkout > checkin
    ? await loadGroupQuote(supabase, ids, checkin, checkout, guests)
    : ({ ok: false, error: 'Faltan las fechas.' } as const)

  const fmt = (d: string) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString(dateLocale(lang), { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' })

  let covers = new Map<string, string>()
  if (quote.ok) {
    const { data: photos } = await supabase
      .from('property_photos')
      .select('property_id, url, sort_order')
      .in('property_id', quote.cabins.map((c) => c.id))
      .order('sort_order')
    covers = new Map()
    for (const p of photos ?? []) if (!covers.has(p.property_id)) covers.set(p.property_id, p.url)
  }

  return (
    <div className="font-body min-h-full bg-cream">
      <div className="px-4 pt-4">
        <div className="mx-auto flex max-w-3xl justify-center">
          <Link href={withLang(lang, '/')} aria-label="Huasca Retreats">
            <Image src="/logo.png" alt="Huasca Retreats" width={800} height={750} className="h-16 w-auto" />
          </Link>
        </div>
      </div>
      <main className="mx-auto max-w-3xl px-4 py-8 space-y-6">
        <h1 className="font-poster text-3xl text-navy-deep">{t('Reservar cabañas juntas', 'Book cabins together')}</h1>
        {!quote.ok ? (
          <div className="rounded-2xl border border-stone/15 bg-white p-6 space-y-3">
            <p className="text-navy-deep">{quote.error}</p>
            <Link href={withLang(lang, '/')} className="inline-block rounded-full bg-gold px-5 py-2 text-sm font-semibold text-navy-deep">
              {t('Buscar otra vez', 'Search again')}
            </Link>
          </div>
        ) : (
          <>
            <div className="rounded-2xl border border-stone/15 bg-white p-5 space-y-4">
              <p className="text-sm text-stone">
                {fmt(checkin)} → {fmt(checkout)} · {quote.nights} {quote.nights === 1 ? t('noche', 'night') : t('noches', 'nights')} ·{' '}
                {guestsSummary(guests, lang)}
              </p>
              <ul className="space-y-3">
                {quote.cabins.map((c, i) => (
                  <li key={c.id} className="flex items-center gap-3">
                    <div className="h-16 w-20 shrink-0 overflow-hidden rounded-lg bg-[#e9e1d2]">
                      {covers.get(c.id) && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={optimizedImage(covers.get(c.id), 256)} alt={c.name} className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div className="flex-1">
                      <Link href={withLang(lang, `/cabanas/${c.slug}`)} target="_blank" className="font-medium text-navy-deep underline-offset-2 hover:underline">
                        {c.name}
                      </Link>
                      <p className="text-xs text-stone">{guestsSummary(quote.split[i], lang)}</p>
                    </div>
                    <span className="tabular-nums text-navy-deep">{money(lang, quote.totals[i])}</span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-between border-t border-stone/15 pt-3 text-lg font-semibold text-navy-deep">
                <span>Total</span>
                <span>{money(lang, quote.total)} MXN</span>
              </div>
              <p className="text-xs text-stone">
                {t(
                  'Las cabañas están en el mismo lugar. Se pagan juntas y te llega la confirmación de cada una. El reparto de personas es solo para calcular el precio; adentro se acomodan como quieran.',
                  'The cabins are in the same place. You pay for them together and get a confirmation for each. The split of guests is only to calculate the price; you can arrange yourselves however you like.'
                )}
              </p>
            </div>
            <GroupCheckoutClient
              ids={quote.cabins.map((c) => c.id)}
              checkin={checkin}
              checkout={checkout}
              guests={guests}
              total={quote.total}
              publishableKey={process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ''}
            />
          </>
        )}
      </main>
    </div>
  )
}
