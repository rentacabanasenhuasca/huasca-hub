import Link from 'next/link'
import Image from 'next/image'
import { notFound, redirect } from 'next/navigation'
import { createServiceClient } from '@/lib/supabase/service'
import { isUuid } from '@/lib/is-uuid'
import { parseGuestsFromParams, guestsSummary } from '@/lib/occupancy'
import { getBookingQuote, type QuoteProperty } from '@/lib/booking-quote'
import ReservarClient from './ReservarClient'
import { addonsAvailableFor } from '@/lib/addons'
import { getLang } from '@/lib/i18n-server'
import { lateArrivalNote } from '@/lib/stay-times'
import { tr, withLang, pick } from '@/lib/i18n'

export default async function ReservarPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{
    checkin?: string
    checkout?: string
    adults?: string
    children?: string
    infants?: string
    pets?: string
    carrito?: string
  }>
}) {
  const { id } = await params
  const sp = await searchParams
  const { checkin, checkout } = sp
  const lang = await getLang()
  const t = (es: string, en: string) => tr(lang, es, en)
  const L = (href: string) => withLang(lang, href)
  const supabase = createServiceClient()

  const { data: property } = await supabase
    .from('properties')
    .select(
      'id, host_id, name, slug, capacity, base_occupancy, max_children, max_infants, infants_count_toward_capacity, pet_friendly, weekday_price_mxn, weekend_price_mxn, extra_guest_fee_mxn, pet_fee_mxn, min_nights, booking_mode, partner_id, site_group'
    )
    .eq(isUuid(id) ? 'id' : 'slug', id)
    .eq('status', 'published')
    .maybeSingle()

  if (!property) notFound()
  // Las cabañas "solo por WhatsApp" no se reservan en línea.
  if (property.booking_mode === 'whatsapp') redirect(L(`/cabanas/${property.slug}`))
  if (property.slug !== id) {
    const qs = new URLSearchParams(
      Object.entries(sp).filter(([, v]) => v != null) as [string, string][]
    ).toString()
    redirect(L(`/cabanas/${property.slug}/reservar${qs ? `?${qs}` : ''}`))
  }

  const { data: allAddons } = await supabase
    .from('addons')
    .select('id, name, name_en, description, description_en, price_mxn, unit, max_quantity, min_quantity, photo_url, questions, notice, notice_en, partner_id')
    .eq('host_id', property.host_id)
    .eq('active', true)
    .order('sort_order', { ascending: true })

  // Si un extra tiene restricciones de unidad guardadas, solo se muestra
  // aquí cuando esta propiedad es una de ellas — sin restricciones, aplica
  // a todas (ver /lib/addons.ts, que aplica el mismo criterio al cobrar).
  const addonIds = (allAddons ?? []).map((a) => a.id)
  const { data: restrictions } =
    addonIds.length > 0
      ? await supabase.from('addon_properties').select('addon_id, property_id').in('addon_id', addonIds)
      : { data: [] }

  const restrictedTo = new Map<string, Set<string>>()
  for (const r of restrictions ?? []) {
    if (!restrictedTo.has(r.addon_id)) restrictedTo.set(r.addon_id, new Set())
    restrictedTo.get(r.addon_id)!.add(r.property_id)
  }

  // Con menos de 2 días de anticipación no se ofrecen extras (no alcanzan
  // a prepararse) — ver addonsAvailableFor en /lib/addons.ts.
  const addons = (
    !checkin || !addonsAvailableFor(checkin)
      ? []
      : (allAddons ?? []).filter((a) => {
          // Cabañas de socios: solo los extras de ese socio (los de Huasca
          // Retreats no se ofrecen ahí). Cabañas propias: solo los de Huasca.
          if ((a.partner_id ?? null) !== (property.partner_id ?? null)) return false
          const allowed = restrictedTo.get(a.id)
          return !allowed || allowed.has(property.id)
        })
  ).map(({ name_en, description_en, notice_en, partner_id: _partner, ...a }) => ({
    ...a,
    // En inglés: textos traducidos (si los hay). Las respuestas a las
    // preguntas se guardan igual (valor de la opción), solo cambia la etiqueta.
    name: pick(lang, a.name, name_en),
    description: pick(lang, a.description, description_en) || null,
    notice: pick(lang, a.notice, notice_en) || null,
    questions:
      lang === 'en' && Array.isArray(a.questions)
        ? (a.questions as Record<string, unknown>[]).map((q) => ({
            ...q,
            label: (q.label_en as string) || q.label,
            placeholder: (q.placeholder_en as string) || q.placeholder,
          }))
        : a.questions,
  }))

  const guests = parseGuestsFromParams(sp)

  // Liga de "retomar reserva" de un carrito abandonado: precarga los datos
  // que el huésped ya había llenado (el id del carrito no es adivinable).
  let resumeCart: { id: string; guest_name: string | null; guest_email: string | null; guest_phone: string | null; guest_notes: string | null; guest_birthday: string | null; occasion: string | null } | null = null
  if (sp.carrito && isUuid(sp.carrito)) {
    const { data } = await supabase
      .from('checkout_carts')
      .select('id, guest_name, guest_email, guest_phone, guest_notes, guest_birthday, occasion, stage')
      .eq('id', sp.carrito)
      .eq('property_id', property.id)
      .maybeSingle()
    if (data && data.stage !== 'reservado') resumeCart = data
  }
  const hasSearch = Boolean(checkin && checkout && checkout > checkin)

  const invalid = !hasSearch
    ? t('Faltan las fechas de tu reserva.', 'Your booking dates are missing.')
    : null

  const quote = hasSearch
    ? await getBookingQuote(supabase, property as QuoteProperty, checkin!, checkout!, guests)
    : null

  const problem =
    invalid ??
    (quote && !quote.isFree
      ? t('Estas fechas ya no están disponibles.', 'These dates are no longer available.')
      : quote && !quote.fitsGuests
        ? t('El número de huéspedes no cabe en esta cabaña.', 'This cabin can’t fit that number of guests.')
        : quote && !quote.minNightsOk
          ? t(`Estas fechas requieren mínimo ${quote.minNightsRequired} noches.`, `These dates require a minimum of ${quote.minNightsRequired} nights.`)
          : null)

  return (
    <div className="font-body min-h-full bg-cream">
      <div className="sticky top-4 z-30 px-4">
        <div className="max-w-2xl mx-auto flex items-center justify-between rounded-[28px] border border-stone/10 bg-white/90 backdrop-blur-md pl-5 pr-2.5 py-2 shadow-[0_1px_3px_rgba(16,27,40,0.08)]">
          <Link href={L(`/cabanas/${property.slug}`)} className="text-xs text-stone hover:text-navy-deep transition">
            ← {t('Volver a', 'Back to')} {property.name}
          </Link>
          <Link href={L('/')} aria-label="Huasca Retreats" className="shrink-0">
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

      <main className="max-w-2xl mx-auto px-4 pt-8 pb-16 sm:pt-10">
        <h1 className="font-display text-2xl sm:text-3xl text-navy-deep">{t('Confirma y paga', 'Confirm and pay')}</h1>
        <p className="text-sm text-stone mt-2">{property.name}</p>
        {property.site_group && (
          <p className="mt-1 text-sm font-semibold text-navy-deep">
            📍 {t('Ubicada en ', 'Located at ')}
            {property.site_group}
          </p>
        )}

        {problem ? (
          <div className="mt-8 rounded-3xl border border-burnt-orange/25 bg-white p-6 text-center">
            <p className="text-burnt-orange text-sm">{problem}</p>
            <Link
              href={L(`/cabanas/${property.slug}`)}
              className="mt-4 inline-block rounded-full bg-navy px-5 py-2.5 text-sm font-medium text-cream hover:bg-navy-deep transition"
            >
              {t('Elegir otras fechas', 'Choose other dates')}
            </Link>
          </div>
        ) : (
          <div className="mt-6 rounded-3xl border border-stone/10 bg-white p-5 sm:p-6 shadow-sm">
            <div className="flex justify-between text-sm text-stone pb-4 border-b border-stone/10">
              <span>
                {checkin} → {checkout} · {quote!.nights.length} {quote!.nights.length === 1 ? t('noche', 'night') : t('noches', 'nights')}
              </span>
              <span>{guestsSummary(guests, lang)}</span>
            </div>

            <div className="mb-4 mt-4 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-navy-deep">
              <p className="font-semibold">
                {t(
                  `Estás reservando para ${guests.adults + guests.children} ${guests.adults + guests.children === 1 ? 'persona' : 'personas'}.`,
                  `You are booking for ${guests.adults + guests.children} ${guests.adults + guests.children === 1 ? 'guest' : 'guests'}.`
                )}
              </p>
              <p className="mt-1">
                {t(
                  'Revisa que sea el número total de personas que se van a hospedar: el precio depende de cuántas sean. Si llegan más personas de las reservadas, podría haber cargos extra o problemas con tu reserva.',
                  'Please check this is the total number of people staying: the price depends on how many there are. If more people arrive than booked, there may be extra charges or issues with your booking.'
                )}
              </p>
              <Link
                href={L(`/cabanas/${property.slug}?checkin=${checkin}&checkout=${checkout}&adults=${guests.adults}&children=${guests.children}&infants=${guests.infants}&pets=${guests.pets}`)}
                className="mt-2 inline-block font-medium underline underline-offset-2 hover:text-navy"
              >
                {t('Cambiar número de personas', 'Change number of guests')}
              </Link>
            </div>

            <p className="mb-4 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-navy-deep">
              🕙 {lateArrivalNote(lang === 'en' ? 'en' : 'es')}
            </p>

            {quote!.minGuestsCharged && (
              <p className="mb-4 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-navy-deep">
                {t(
                  `En estas fechas la tarifa mínima de esta cabaña es para ${quote!.minGuestsCharged} personas, aunque vengan menos. El total ya lo incluye.`,
                  `On these dates this cabin’s minimum rate is for ${quote!.minGuestsCharged} guests, even if fewer come. The total already includes it.`
                )}
              </p>
            )}
            <ReservarClient
              propertyId={property.id}
              checkin={checkin!}
              checkout={checkout!}
              guests={guests}
              baseTotal={quote!.total}
              addons={addons ?? []}
              stripePublishableKey={process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ''}
              mercadoPagoPublicKey={process.env.NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY ?? ''}
              resumeCartId={resumeCart?.id}
              petFriendly={property.pet_friendly}
              petFee={Number(property.pet_fee_mxn ?? 0)}
              initialGuestInfo={
                resumeCart
                  ? {
                      name: resumeCart.guest_name ?? '',
                      email: resumeCart.guest_email ?? '',
                      phone: resumeCart.guest_phone ?? '',
                      notes: resumeCart.guest_notes ?? '',
                      birthday: resumeCart.guest_birthday ?? '',
                      occasion: resumeCart.occasion ?? '',
                    }
                  : undefined
              }
            />
          </div>
        )}

        <p className="text-xs text-stone text-center mt-6">
          {t(
            'Tu método de pago se guarda de forma segura para poder cobrar un depósito por daños después de tu estancia, si aplica.',
            'Your payment method is stored securely so a damage deposit can be charged after your stay, if applicable.'
          )}
        </p>
      </main>
    </div>
  )
}
