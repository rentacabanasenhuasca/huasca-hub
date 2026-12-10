import type { Metadata } from 'next'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import { createServiceClient } from '@/lib/supabase/service'
import { getLang } from '@/lib/i18n-server'
import { tr, money } from '@/lib/i18n'
import type { ExtraItem } from '@/lib/booking-extras'
import PayExtrasClient from './PayExtrasClient'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Pagar extras — Huasca Retreats', robots: { index: false, follow: false } }

function fmt(d: string, en: boolean) {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString(en ? 'en-US' : 'es-MX', { day: 'numeric', month: 'long', timeZone: 'UTC' })
}

// Página pública (con el link que se le manda al huésped) para pagar los
// extras que se agregaron a su reserva.
export default async function PagarExtrasPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) notFound()
  const lang = await getLang()
  const en = lang === 'en'
  const t = <T,>(es: T, enText: T) => tr(lang, es, enText)
  const service = createServiceClient()
  const { data: req } = await service
    .from('booking_extra_requests')
    .select('items, total_mxn, status, bookings(guest_name, check_in, check_out, properties(name))')
    .eq('token', token)
    .maybeSingle()
  if (!req) notFound()
  const booking = (Array.isArray(req.bookings) ? req.bookings[0] : req.bookings) as {
    guest_name: string
    check_in: string
    check_out: string
    properties: { name: string } | { name: string }[] | null
  } | null
  const prop = booking ? ((Array.isArray(booking.properties) ? booking.properties[0] : booking.properties) as { name: string } | null) : null
  const items = (req.items as ExtraItem[]) ?? []

  return (
    <main className="min-h-screen bg-cream px-4 py-10">
      <div className="mx-auto max-w-md space-y-5">
        <div className="flex justify-center">
          <Image src="/logo.png" alt="Huasca Retreats" width={800} height={750} className="h-16 w-auto" />
        </div>
        <div className="rounded-2xl border border-stone/15 bg-white p-6 space-y-4">
          <div>
            <h1 className="text-xl font-semibold text-navy-deep">{t('Extras para tu estancia', 'Extras for your stay')}</h1>
            {booking && (
              <p className="text-sm text-stone mt-1">
                {prop?.name} · {fmt(booking.check_in, en)} → {fmt(booking.check_out, en)}
              </p>
            )}
          </div>
          <ul className="divide-y divide-stone/10 text-sm">
            {items.map((i, k) => (
              <li key={k} className="flex justify-between gap-3 py-2">
                <span className="text-navy-deep">
                  {i.quantity} × {i.name}
                </span>
                <span className="tabular-nums">{money(lang, i.subtotal_mxn)}</span>
              </li>
            ))}
          </ul>
          <div className="flex justify-between border-t border-stone/15 pt-3 text-base font-semibold text-navy-deep">
            <span>Total</span>
            <span>{money(lang, Number(req.total_mxn))} MXN</span>
          </div>

          {req.status === 'paid' ? (
            <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              {t('✅ Pagado. ¡Gracias! Ya quedó registrado en tu reserva.', '✅ Paid. Thank you! It’s now part of your booking.')}
            </p>
          ) : req.status === 'cancelled' ? (
            <p className="rounded-xl bg-stone/10 px-4 py-3 text-sm text-stone">
              {t('Este cobro fue cancelado. Si tienes dudas, escríbenos por WhatsApp.', 'This charge was cancelled. If you have questions, message us on WhatsApp.')}
            </p>
          ) : (
            <PayExtrasClient token={token} publishableKey={process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ''} />
          )}
        </div>
      </div>
    </main>
  )
}
