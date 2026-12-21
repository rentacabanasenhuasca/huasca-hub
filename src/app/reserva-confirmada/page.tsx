// Página de "gracias" / confirmación de reserva — vive en su propia ruta
// (en vez de ser un estado dentro de /cabanas/[id]/reservar) por una razón
// concreta: justo después de pagar, el servidor revalida la disponibilidad
// de esa cabaña (para que el calendario y la propia página de la cabaña se
// actualicen). Si la confirmación se mostrara como un simple estado dentro
// de la página de checkout, ese refresco automático volvía a checar
// disponibilidad, veía las fechas recién bloqueadas por la misma reserva, y
// reemplazaba el "¡Reserva confirmada!" por un falso "ya no disponible" —
// aunque la reserva sí se había guardado bien. Al mandar al huésped a una
// URL aparte, ese refresco ya no la afecta.
//
// De paso, esta es la página ideal para el evento Purchase del Meta Pixel
// (ver <TrackPurchase />) — se dispara aquí y no desde el formulario de
// pago, porque solo se llega a esta URL cuando la reserva ya se guardó de
// verdad (no en intentos fallidos o abandonados).
import Link from 'next/link'
import Image from 'next/image'
import { createServiceClient } from '@/lib/supabase/service'
import TrackPurchase from '@/components/TrackPurchase'
import { getLang } from '@/lib/i18n-server'
import { tr, withLang } from '@/lib/i18n'
import { lateArrivalNote } from '@/lib/stay-times'

export default async function ReservaConfirmadaPage({
  searchParams,
}: {
  searchParams: Promise<{ bookingId?: string }>
}) {
  const { bookingId } = await searchParams
  const lang = await getLang()
  const t = (es: string, en: string) => tr(lang, es, en)
  const supabase = createServiceClient()

  const booking = bookingId
    ? (
        await supabase
          .from('bookings')
          .select('id, guest_name, check_in, check_out, property_id, total_price_mxn, group_booking_id, properties ( name )')
          .eq('id', bookingId)
          .maybeSingle()
      ).data
    : null

  // Reserva de varias cabañas juntas: se muestran todas y el total.
  const groupRows =
    booking?.group_booking_id
      ? (
          await supabase
            .from('bookings')
            .select('total_price_mxn, properties ( name )')
            .eq('group_booking_id', booking.group_booking_id)
            .eq('status', 'confirmed')
        ).data ?? []
      : []
  const groupNames = groupRows
    .map((r) => ((Array.isArray(r.properties) ? r.properties[0] : r.properties) as { name: string } | null)?.name)
    .filter(Boolean)
    .join(' + ')
  const groupTotal = groupRows.reduce((s, r) => s + Number(r.total_price_mxn ?? 0), 0)

  const property = booking
    ? Array.isArray(booking.properties)
      ? booking.properties[0]
      : booking.properties
    : null

  return (
    <div className="font-body min-h-full bg-cream flex flex-col">
      {booking && (
        <TrackPurchase bookingId={booking.id} propertyId={booking.property_id} value={groupRows.length > 1 ? groupTotal : booking.total_price_mxn} />
      )}
      <div className="px-4 pt-4">
        <div className="max-w-md mx-auto flex justify-center">
          <Link href={withLang(lang, '/')} aria-label="Huasca Retreats">
            <Image
              src="/logo.png"
              alt="Huasca Retreats"
              width={800}
              height={750}
              className="h-16 w-auto sm:h-20 drop-shadow-md"
            />
          </Link>
        </div>
      </div>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="max-w-md w-full rounded-3xl border border-stone/10 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-gold/15">
            <svg viewBox="0 0 24 24" className="h-7 w-7 text-gold" fill="none" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <p className="font-display text-2xl text-navy-deep">{t('¡Reserva confirmada!', 'Booking confirmed!')}</p>

          {booking ? (
            <p className="text-sm text-stone mt-3">
              {property?.name ? (
                <>
                  {t('Tu estancia en', 'Your stay at')} <strong className="text-navy-deep">{groupRows.length > 1 ? groupNames : property.name}</strong> {t('del', 'from')}{' '}
                  <strong className="text-navy-deep">{booking.check_in}</strong> {t('al', 'to')}{' '}
                  <strong className="text-navy-deep">{booking.check_out}</strong> {t('quedó lista.', 'is all set.')}
                </>
              ) : (
                t('Tu reserva quedó lista.', 'Your booking is all set.')
              )}{' '}
              {t('Te contactaremos por correo o WhatsApp con los detalles.', 'We’ll contact you by email or WhatsApp with the details.')}
            </p>
          ) : null}
          {booking ? (
            <p className="mt-3 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-navy-deep">
              🕙 {lateArrivalNote(lang === 'en' ? 'en' : 'es')}
            </p>
          ) : (
            <p className="text-sm text-stone mt-3">
              {t('Te esperamos pronto. Te contactaremos por correo o WhatsApp con los detalles de tu reserva.', 'See you soon. We’ll contact you by email or WhatsApp with your booking details.')}
            </p>
          )}

          <Link
            href={withLang(lang, '/')}
            className="mt-6 inline-block rounded-full bg-navy px-5 py-2.5 text-sm font-medium text-cream hover:bg-navy-deep transition"
          >
            {t('Volver al inicio', 'Back to home')}
          </Link>
          <p className="mt-4 text-xs text-stone">
            {t('Puedes consultar tu reserva cuando quieras en ', 'You can check your booking anytime at ')}
            <Link href={withLang(lang, '/mi-reserva')} className="underline underline-offset-2">
              huascaretreats.com/mi-reserva
            </Link>
          </p>
        </div>
      </main>
    </div>
  )
}
