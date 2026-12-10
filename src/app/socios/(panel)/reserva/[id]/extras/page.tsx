import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requirePartnerAccess, canSeeProperty } from '@/lib/partners'
import { createServiceClient } from '@/lib/supabase/service'
import { isUuid } from '@/lib/is-uuid'
import { todayInMexicoStr } from '@/lib/dates'
import { SITE_URL } from '@/lib/site'
import { eligiblePartnerAddons, extrasLink, type ExtraItem } from '@/lib/booking-extras'
import { cancelBookingExtraRequest, createBookingExtraRequest } from '../../../../booking-extras-actions'
import BookingExtrasForm, { PendingActions } from './BookingExtrasForm'

export const dynamic = 'force-dynamic'

function fmt(d: string) {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

// Agregar extras a una reserva ya hecha. OJO: aquí solo se muestra el precio
// del socio, nunca el que paga el huésped.
export default async function ReservaExtrasPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await requirePartnerAccess('can_add_booking_extras')
  const { id } = await params
  if (!isUuid(id)) notFound()
  const service = createServiceClient()
  const { data: booking } = await service
    .from('bookings')
    .select('id, property_id, status, check_in, check_out, guest_name, adults, children, lang, properties(name)')
    .eq('id', id)
    .eq('partner_id', access.partner.id)
    .maybeSingle()
  if (!booking || !canSeeProperty(access, booking.property_id as string)) notFound()

  const [addons, { data: requests }] = await Promise.all([
    eligiblePartnerAddons(access.partner.id, booking.property_id as string),
    service
      .from('booking_extra_requests')
      .select('id, token, items, status, paid_at, created_at')
      .eq('booking_id', id)
      .order('created_at', { ascending: false }),
  ])
  const prop = (Array.isArray(booking.properties) ? booking.properties[0] : booking.properties) as { name: string } | null
  const open = booking.status === 'confirmed' && (booking.check_out as string) >= todayInMexicoStr()

  return (
    <div className="space-y-5">
      <Link href="/socios" className="text-xs text-stone hover:text-navy-deep">← Inicio</Link>
      <div>
        <h1 className="text-xl font-semibold text-navy-deep">Agregar extras a una reserva</h1>
        <p className="text-sm text-stone mt-1">
          {prop?.name} · {booking.guest_name} · {fmt(booking.check_in as string)} → {fmt(booking.check_out as string)}
        </p>
      </div>

      {!open ? (
        <p className="rounded-2xl border border-stone/15 bg-white p-5 text-sm text-stone">
          Esta reserva está cancelada o ya terminó, así que ya no se le pueden agregar extras.
        </p>
      ) : addons.length === 0 ? (
        <p className="rounded-2xl border border-stone/15 bg-white p-5 text-sm text-stone">
          Todavía no hay extras aprobados para esta cabaña.{' '}
          {(!access.staff || access.staff.perms.can_manage_addons) && (
            <Link href="/socios/extras" className="text-gold underline underline-offset-2">
              Agregar extras
            </Link>
          )}
        </p>
      ) : (
        <BookingExtrasForm
          bookingId={id}
          addons={addons.map((a) => ({
            id: a.id,
            name: a.name,
            description: a.description,
            unit: a.unit,
            min_quantity: a.min_quantity,
            max_quantity: a.max_quantity,
            price: a.partner_price,
            photo_url: a.photo_url,
          }))}
          create={createBookingExtraRequest}
        />
      )}

      {(requests ?? []).length > 0 && (
        <section className="rounded-2xl border border-stone/15 bg-white p-5 space-y-3">
          <h2 className="font-medium text-navy-deep">Extras de esta reserva</h2>
          <ul className="divide-y divide-stone/10">
            {(requests ?? []).map((r) => {
              const items = (r.items as ExtraItem[]) ?? []
              const partnerTotal = items.reduce((s, i) => s + i.partner_unit_price_mxn * i.quantity, 0)
              return (
                <li key={r.id} className="py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-navy-deep">{items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}</span>
                    {r.status === 'paid' ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">Pagado ✓</span>
                    ) : r.status === 'cancelled' ? (
                      <span className="rounded-full bg-stone/15 px-2 py-0.5 text-xs text-stone">Cancelado</span>
                    ) : (
                      <span className="rounded-full bg-gold/20 px-2 py-0.5 text-xs font-medium text-navy-deep">Esperando pago</span>
                    )}
                  </div>
                  <p className="text-xs text-stone mt-1">
                    Precio del socio: ${partnerTotal.toLocaleString('es-MX')} (se paga completo, sin comisión)
                  </p>
                  {r.status === 'pending' && (
                    <PendingActions
                      requestId={r.id as string}
                      link={extrasLink(SITE_URL, r.token as string, booking.lang as string | null)}
                      cancel={cancelBookingExtraRequest}
                    />
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
