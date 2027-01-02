'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { GuestCounts } from '@/lib/occupancy'
import type { GuestInfo } from './booking-finalize'
import { createStripePaymentIntent, finalizeStripeBooking, createMercadoPagoPayment, validateDiscountCodeAction } from './checkout-actions'
import StripePaymentForm from './StripePaymentForm'
import MercadoPagoPaymentForm from './MercadoPagoPaymentForm'
import { trackMetaEvent } from '@/lib/meta-pixel'
import { saveCartAction, markCartAction } from './cart-actions'
import { useLang } from '@/components/LangProvider'
import PoliciesCheckbox from '@/components/PoliciesCheckbox'
import SiteConflictNotice from '@/components/SiteConflictNotice'
import { withLang, errorText } from '@/lib/i18n'

type Provider = 'stripe' | 'mercadopago'

// Mercado Pago apagado: la cuenta no permite guardar la tarjeta (API de
// clientes "UNAUTHORIZED"), y para Huasca es indispensable poder cobrar
// daños/extras después. Con Stripe sí se guarda. Para volver a mostrarlo,
// cambiar a true.
const MERCADOPAGO_ENABLED = false

import type { AddonQuestion } from '@/lib/addons'
import { MONTHS as MONTHS_ES, MONTHS_EN, OCCASIONS, cleanBirthday } from '@/lib/occasions'

export type AddonOption = {
  id: string
  name: string
  description: string | null
  price_mxn: number
  unit: 'flat' | 'per_unit'
  max_quantity: number
  min_quantity: number
  photo_url: string | null
  questions: AddonQuestion[] | null
  notice: string | null
}

export default function ReservarClient({
  propertyId,
  checkin,
  checkout,
  guests,
  baseTotal,
  addons,
  stripePublishableKey,
  mercadoPagoPublicKey,
  resumeCartId,
  initialGuestInfo,
  petFriendly,
  petFee,
}: {
  propertyId: string
  checkin: string
  checkout: string
  guests: GuestCounts
  baseTotal: number
  addons: AddonOption[]
  stripePublishableKey: string
  mercadoPagoPublicKey: string
  // Liga de "retomar reserva" de un carrito abandonado (ver src/lib/carts.ts).
  resumeCartId?: string
  initialGuestInfo?: GuestInfo
  // Pregunta obligatoria de mascotas: en cabañas pet friendly el huésped
  // debe decir si lleva o no (y cuántas, porque puede tener costo); en las
  // que no aceptan, debe confirmar que no llevará.
  petFriendly: boolean
  petFee: number
}) {
  const router = useRouter()
  const lang = useLang()
  const en = lang === 'en'
  const T = (es: string, enText: string) => (en ? enText : es)
  const MONTHS = en ? MONTHS_EN : MONTHS_ES
  const [petsSaidNo, setPetsSaidNo] = useState(false)
  const [petsPickingYes, setPetsPickingYes] = useState(false)
  const [petsUpdating, setPetsUpdating] = useState(false)
  const [noPetsAck, setNoPetsAck] = useState(false)
  // Confirmación obligatoria del total de personas: el precio depende de
  // cuántas sean, y así el huésped no puede decir después que eligió otro número.
  const [guestsAck, setGuestsAck] = useState(false)
  // Reglamento, cancelación y privacidad (obligatorio; se guarda fecha, hora y versión).
  const [policiesAck, setPoliciesAck] = useState(false)
  const totalPeople = guests.adults + guests.children
  useEffect(() => setPetsUpdating(false), [guests.pets, baseTotal])
  const petsAnswered = petFriendly ? guests.pets > 0 || petsSaidNo : noPetsAck
  // Cambiar el número de mascotas recalcula el total en el servidor.
  function setPetsCount(n: number) {
    const qs = new URLSearchParams(window.location.search)
    if (n > 0) qs.set('pets', String(n))
    else qs.delete('pets')
    setPetsUpdating(true)
    router.replace(`${window.location.pathname}?${qs.toString()}`, { scroll: false })
  }
  const [guestInfoState, setGuestInfo] = useState<GuestInfo>(initialGuestInfo ?? { name: '', email: '', phone: '', notes: '' })
  // El idioma viaja con los datos del huésped: así la reserva y sus correos salen en su idioma.
  const guestInfo: GuestInfo = { ...guestInfoState, lang }
  // Cumpleaños: día y mes por separado en pantalla, "MM-DD" al guardar.
  const [birthdayDay, setBirthdayDay] = useState(() => (initialGuestInfo?.birthday ? String(Number(initialGuestInfo.birthday.slice(3, 5))) : ''))
  const [birthdayMonth, setBirthdayMonth] = useState(() => (initialGuestInfo?.birthday ? String(Number(initialGuestInfo.birthday.slice(0, 2))) : ''))
  function setBirthday(day: string, month: string) {
    setBirthdayDay(day)
    setBirthdayMonth(month)
    const value = day && month ? cleanBirthday(`${month}-${day}`) : null
    setGuestInfo((g) => ({ ...g, birthday: value ?? '' }))
  }
  // Id del carrito de este checkout (para recuperar reservas abandonadas).
  const [cartId] = useState(() => resumeCartId ?? crypto.randomUUID())
  const [confirmed, setConfirmed] = useState(false)
  const [provider, setProvider] = useState<Provider | null>(null)
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [loadingProvider, setLoadingProvider] = useState<Provider | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Cantidad elegida por extra (0 = no agregado). Solo se manda
  // {addonId, quantity} al servidor — el precio mostrado aquí es solo para
  // que el huésped vea el total mientras elige; el que realmente se cobra
  // se vuelve a calcular en el servidor a partir del catálogo real.
  const [addonQuantities, setAddonQuantities] = useState<Record<string, number>>({})
  // Respuestas a las preguntas de cada extra (ej. mensaje del letrero).
  const [addonAnswers, setAddonAnswers] = useState<Record<string, Record<string, string>>>({})

  // Cupón de descuento: el huésped escribe un código y lo valida antes de
  // pagar (solo para mostrar el total con descuento) — el monto real
  // siempre se vuelve a calcular en el servidor al cobrar y al confirmar.
  const [couponInput, setCouponInput] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; amount: number; description: string | null } | null>(null)
  const [couponError, setCouponError] = useState<string | null>(null)
  const [checkingCoupon, setCheckingCoupon] = useState(false)

  async function applyCoupon() {
    if (!couponInput.trim()) return
    setCheckingCoupon(true)
    setCouponError(null)
    const result = await validateDiscountCodeAction(propertyId, checkin, checkout, guests, couponInput)
    setCheckingCoupon(false)
    if ('error' in result) {
      setCouponError(errorText(lang, result.error ?? T('Ese código no es válido.', 'That code is not valid.')))
      setAppliedCoupon(null)
      return
    }
    setAppliedCoupon({ code: result.code!, amount: result.discountAmount!, description: result.description ?? null })
  }

  function removeCoupon() {
    setAppliedCoupon(null)
    setCouponInput('')
    setCouponError(null)
  }

  const addonSelections = useMemo(
    () =>
      Object.entries(addonQuantities)
        .filter(([, qty]) => qty > 0)
        .map(([addonId, quantity]) => ({ addonId, quantity, answers: addonAnswers[addonId] ?? {} })),
    [addonQuantities, addonAnswers]
  )

  // Preguntas obligatorias de los extras elegidos que faltan por contestar.
  const missingAddonAnswers = useMemo(
    () =>
      addons
        .filter((a) => (addonQuantities[a.id] ?? 0) > 0)
        .flatMap((a) =>
          (a.questions ?? [])
            .filter((q) => q.required && !(addonAnswers[a.id]?.[q.key] ?? '').trim())
            .map((q) => `${a.name}: ${q.label}`)
        ),
    [addons, addonQuantities, addonAnswers]
  )

  const addonsTotal = useMemo(
    () =>
      addons.reduce((sum, a) => {
        const qty = addonQuantities[a.id] ?? 0
        return sum + a.price_mxn * qty
      }, 0),
    [addons, addonQuantities]
  )

  const total = Math.max(0, baseTotal + addonsTotal - (appliedCoupon?.amount ?? 0))

  function setAddonQty(addon: AddonOption, qty: number) {
    setAddonQuantities((prev) => ({
      ...prev,
      [addon.id]: Math.max(0, Math.min(qty, addon.unit === 'per_unit' ? addon.max_quantity : 1)),
    }))
  }
  // Nota: ya no se guarda un estado local "bookingId" para mostrar la
  // confirmación aquí mismo. En cuanto la reserva se crea, se navega a
  // /reserva-confirmada — ver el comentario en ese archivo para el porqué
  // (si se queda en esta misma página, el refresco automático que dispara
  // el servidor al confirmar hace que esta pantalla "salte" de vuelta a un
  // falso mensaje de "fechas no disponibles").
  const [finalizing, setFinalizing] = useState(false)

  const infoComplete = guestInfo.name.trim().length > 1 && /\S+@\S+\.\S+/.test(guestInfo.email) && guestInfo.phone.trim().length >= 8

  // Carrito abandonado: en cuanto los datos están completos se guardan
  // (con una pausa de 1.5 s para no mandar una petición por cada tecla),
  // y se vuelven a guardar si cambian fechas, extras o cupón. Si el
  // huésped no termina de pagar, a los 20 minutos le llega el aviso al
  // anfitrión y aparece en /admin/carritos.
  const cartPayload = () => ({
    cartId,
    propertyId,
    checkin,
    checkout,
    guests,
    guestInfo,
    addonSelections,
    discountCode: appliedCoupon?.code ?? null,
    quotedTotal: total,
  })
  useEffect(() => {
    if (!infoComplete) return
    const t = setTimeout(() => {
      saveCartAction(cartPayload())
    }, 1500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [infoComplete, guestInfo, addonSelections, appliedCoupon, total])

  async function chooseProvider(next: Provider) {
    trackMetaEvent('AddPaymentInfo', { value: total, currency: 'MXN', content_ids: [propertyId] })
    markCartAction(cartId, 'pago_iniciado', { provider: next })
    setError(null)
    setProvider(next)
    if (next === 'stripe' && !clientSecret) {
      setLoadingProvider('stripe')
      const result = await createStripePaymentIntent({ propertyId, checkin, checkout, guests, guestInfo, addonSelections, discountCode: appliedCoupon?.code }, { policiesAccepted: policiesAck, cartId }).catch(
        (err: unknown) => ({ error: T(`No se pudo iniciar el pago (${err instanceof Error ? err.message : 'error de conexión'}). Intenta de nuevo.`, `The payment could not start (${err instanceof Error ? err.message : 'connection error'}). Please try again.`) })
      )
      setLoadingProvider(null)
      if ('error' in result) {
        setError(errorText(lang, result.error ?? T('Ocurrió un error inesperado.', 'An unexpected error occurred.')))
        setProvider(null)
        return
      }
      setClientSecret(result.clientSecret ?? null)
    }
  }

  async function handleStripeConfirmed(paymentIntentId: string) {
    setFinalizing(true)
    setError(null)
    // Si la acción del servidor falla (conexión, error inesperado), no dejamos
    // la pantalla en "Procesando…": mostramos el error y lo registramos en el
    // carrito para verlo en /admin/carritos.
    const result = await finalizeStripeBooking(paymentIntentId, { propertyId, checkin, checkout, guests, guestInfo, addonSelections, discountCode: appliedCoupon?.code }).catch(
      (err: unknown) => ({
        error: T(`Tu pago se procesó pero no pudimos confirmar la reserva (${err instanceof Error ? err.message : 'error de conexión'}). No vuelvas a pagar: escríbenos por WhatsApp y la confirmamos.`, `Your payment went through but we couldn’t confirm the booking (${err instanceof Error ? err.message : 'connection error'}). Please don’t pay again: message us on WhatsApp and we’ll confirm it.`),
      })
    )
    if ('error' in result) {
      setFinalizing(false)
      setError(errorText(lang, result.error ?? T('Ocurrió un error inesperado.', 'An unexpected error occurred.')))
      markCartAction(cartId, 'pago_rechazado', { error: result.error ?? undefined })
      return
    }
    // No usar setFinalizing(false) aquí: nos vamos de esta página, así que
    // no hace falta (y evita un parpadeo del botón justo antes de navegar).
    await markCartAction(cartId, 'reservado', { bookingId: result.bookingId })
    router.push(withLang(lang, `/reserva-confirmada?bookingId=${result.bookingId}`))
  }

  async function handleMercadoPagoToken(data: {
    token: string
    issuer_id: string
    payment_method_id: string
    installments: number
  }) {
    setFinalizing(true)
    setError(null)
    const result = await createMercadoPagoPayment({
      propertyId,
      checkin,
      checkout,
      guests,
      guestInfo,
      addonSelections,
      discountCode: appliedCoupon?.code,
      token: data.token,
      paymentMethodId: data.payment_method_id,
      issuerId: data.issuer_id,
      installments: data.installments,
    }).catch((err: unknown) => ({
      error: T(`No se pudo procesar el pago con Mercado Pago (${err instanceof Error ? err.message : 'error de conexión'}). Intenta de nuevo o paga con tarjeta (Stripe).`, `Mercado Pago could not process the payment (${err instanceof Error ? err.message : 'connection error'}). Try again or pay by card (Stripe).`),
    }))
    if ('error' in result) {
      setFinalizing(false)
      setError(errorText(lang, result.error ?? T('Ocurrió un error inesperado.', 'An unexpected error occurred.')))
      markCartAction(cartId, 'pago_rechazado', { error: result.error ?? undefined })
      return
    }
    await markCartAction(cartId, 'reservado', { bookingId: result.bookingId })
    router.push(withLang(lang, `/reserva-confirmada?bookingId=${result.bookingId}`))
  }

  return (
    <div className="mt-5 pt-5 border-t border-stone/10 space-y-5">
      {addons.length > 0 && !confirmed && (
        <div className="space-y-3">
          <p className="text-sm font-medium text-navy-deep">{T('Extras opcionales', 'Optional extras')}</p>
          <div className="space-y-2">
            {addons.map((addon) => {
              const qty = addonQuantities[addon.id] ?? 0
              return (
                <div key={addon.id} className="rounded-xl border border-stone/20 p-3">
                  <div className="flex items-center gap-3">
                  {addon.photo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={addon.photo_url} alt="" className="h-12 w-12 rounded-lg object-cover shrink-0" />
                  ) : (
                    <div className="h-12 w-12 rounded-lg bg-cream shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-navy-deep truncate">{addon.name}</p>
                    {addon.description && (
                      <p className="text-xs text-stone">{addon.description}</p>
                    )}
                    <p className="text-xs text-stone mt-0.5">
                      ${addon.price_mxn.toLocaleString('es-MX')} MXN{addon.unit === 'per_unit' ? T(' c/u', ' each') : ''}
                      {addon.unit === 'per_unit' && addon.min_quantity > 1 ? T(` · mínimo ${addon.min_quantity}`, ` · minimum ${addon.min_quantity}`) : ''}
                    </p>
                  </div>
                  {addon.unit === 'flat' ? (
                    <button
                      type="button"
                      onClick={() => setAddonQty(addon, qty > 0 ? 0 : 1)}
                      className={
                        qty > 0
                          ? 'rounded-full bg-navy px-3 py-1.5 text-xs font-medium text-cream shrink-0'
                          : 'rounded-full border border-stone/25 px-3 py-1.5 text-xs font-medium text-navy-deep shrink-0'
                      }
                    >
                      {qty > 0 ? T('Agregado ✓', 'Added ✓') : T('Agregar', 'Add')}
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setAddonQty(addon, qty <= (addon.min_quantity ?? 1) ? 0 : qty - 1)}
                        disabled={qty === 0}
                        className="h-7 w-7 rounded-full border border-stone/25 text-navy-deep disabled:opacity-30"
                      >
                        −
                      </button>
                      <span className="w-4 text-center text-sm text-navy-deep">{qty}</span>
                      <button
                        type="button"
                        onClick={() => setAddonQty(addon, qty === 0 ? Math.max(1, addon.min_quantity ?? 1) : qty + 1)}
                        disabled={qty >= addon.max_quantity}
                        className="h-7 w-7 rounded-full border border-stone/25 text-navy-deep disabled:opacity-30"
                      >
                        +
                      </button>
                    </div>
                  )}
                  </div>
                  {qty > 0 && (addon.notice || (addon.questions ?? []).length > 0) && (
                    <div className="mt-3 space-y-2.5 border-t border-stone/10 pt-3">
                      {addon.notice && (
                        <p className="rounded-lg bg-gold/10 px-3 py-2 text-xs text-navy-deep">⚠️ {addon.notice}</p>
                      )}
                      {(addon.questions ?? []).map((q) => {
                        const value = addonAnswers[addon.id]?.[q.key] ?? ''
                        const setValue = (v: string) =>
                          setAddonAnswers((prev) => ({ ...prev, [addon.id]: { ...(prev[addon.id] ?? {}), [q.key]: v } }))
                        return (
                          <label key={q.key} className="block">
                            <span className="block text-xs font-medium text-navy-deep mb-1">
                              {q.label}
                              {q.required && <span className="text-burnt-orange"> *</span>}
                            </span>
                            {q.type === 'select' ? (
                              <select
                                value={value}
                                onChange={(e) => setValue(e.target.value)}
                                className="w-full rounded-xl border border-stone/25 bg-white px-3 py-2 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
                              >
                                <option value="">{T('Elige una opción…', 'Choose an option…')}</option>
                                {(q.options ?? []).map((o) => (
                                  <option key={o} value={o}>
                                    {o}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                value={value}
                                maxLength={q.maxLength ?? 200}
                                placeholder={q.placeholder}
                                onChange={(e) => setValue(e.target.value)}
                                className="w-full rounded-xl border border-stone/25 px-3 py-2 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
                              />
                            )}
                          </label>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {!confirmed && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-navy-deep">{T('¿Tienes un código de descuento?', 'Have a discount code?')}</p>
          {appliedCoupon ? (
            <div className="flex items-center justify-between rounded-xl border border-gold/40 bg-gold/10 px-3 py-2">
              <div>
                <p className="text-sm font-medium text-navy-deep">
                  {appliedCoupon.code} {T('aplicado', 'applied')} — -${Math.round(appliedCoupon.amount).toLocaleString('es-MX')} MXN
                </p>
                {appliedCoupon.description && <p className="text-xs text-stone">{appliedCoupon.description}</p>}
              </div>
              <button type="button" onClick={removeCoupon} className="text-xs text-stone hover:text-burnt-orange transition shrink-0 ml-2">
                {T('Quitar', 'Remove')}
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                type="text"
                placeholder={T('Código de descuento', 'Discount code')}
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                className="flex-1 rounded-xl border border-stone/25 px-3 py-2.5 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
              />
              <button
                type="button"
                onClick={applyCoupon}
                disabled={checkingCoupon || !couponInput.trim()}
                className="rounded-xl border border-stone/25 px-4 py-2.5 text-sm font-medium text-navy-deep hover:border-gold transition disabled:opacity-40"
              >
                {checkingCoupon ? T('Validando…', 'Checking…') : T('Aplicar', 'Apply')}
              </button>
            </div>
          )}
          {couponError && <p className="text-xs text-burnt-orange">{couponError}</p>}
        </div>
      )}

      <div className="flex justify-between items-baseline pt-2">
        <span className="text-sm text-stone">{T('Total a pagar', 'Total to pay')}</span>
        <span className="font-display text-2xl text-navy-deep">
          ${Math.round(total).toLocaleString('es-MX')} MXN
        </span>
      </div>

      {!confirmed ? (
        <div className="space-y-3">
          <p className="text-sm font-medium text-navy-deep">{T('Tus datos', 'Your details')}</p>
          <input
            type="text"
            placeholder={T('Nombre completo', 'Full name')}
            value={guestInfo.name}
            onChange={(e) => setGuestInfo({ ...guestInfoState, name: e.target.value })}
            className="w-full rounded-xl border border-stone/25 px-3 py-2.5 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
          />
          <input
            type="email"
            placeholder={T('Correo electrónico', 'Email')}
            value={guestInfo.email}
            onChange={(e) => setGuestInfo({ ...guestInfoState, email: e.target.value })}
            className="w-full rounded-xl border border-stone/25 px-3 py-2.5 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
          />
          <input
            type="tel"
            placeholder={T('Teléfono / WhatsApp', 'Phone / WhatsApp (with country code)')}
            value={guestInfo.phone}
            onChange={(e) => setGuestInfo({ ...guestInfoState, phone: e.target.value })}
            className="w-full rounded-xl border border-stone/25 px-3 py-2.5 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
          />
          <SiteConflictNotice
            propertyId={propertyId}
            checkin={checkin}
            checkout={checkout}
            email={guestInfo.email}
            phone={guestInfo.phone}
            en={en}
            searchHref={withLang(lang, `/?checkin=${checkin}&checkout=${checkout}&adults=${guests.adults}&children=${guests.children}&infants=${guests.infants}&pets=${guests.pets}`)}
          />
          <div>
            <label htmlFor="occasion" className="mb-1 block text-xs font-medium text-stone">
              {T('¿Es una ocasión especial? (opcional)', 'Is it a special occasion? (optional)')}
            </label>
            <select
              id="occasion"
              value={guestInfo.occasion ?? ''}
              onChange={(e) => setGuestInfo({ ...guestInfoState, occasion: e.target.value })}
              className="w-full rounded-xl border border-stone/25 bg-white px-3 py-2.5 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
            >
              <option value="">{T('No, solo vengo a descansar', 'No, just here to relax')}</option>
              {OCCASIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {en ? o.label_en : o.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <p className="mb-1 text-xs font-medium text-stone">{T('Tu cumpleaños (opcional)', 'Your birthday (optional)')}</p>
            <div className="grid grid-cols-[90px_1fr] gap-2">
              <select
                aria-label={T('Día de tu cumpleaños', 'Birthday day')}
                value={birthdayDay}
                onChange={(e) => setBirthday(e.target.value, birthdayMonth)}
                className="w-full rounded-xl border border-stone/25 bg-white px-3 py-2.5 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
              >
                <option value="">{T('Día', 'Day')}</option>
                {Array.from({ length: 31 }, (_, i) => String(i + 1)).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                aria-label={T('Mes de tu cumpleaños', 'Birthday month')}
                value={birthdayMonth}
                onChange={(e) => setBirthday(birthdayDay, e.target.value)}
                className="w-full rounded-xl border border-stone/25 bg-white px-3 py-2.5 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
              >
                <option value="">{T('Mes', 'Month')}</option>
                {MONTHS.map((m, i) => (
                  <option key={m} value={String(i + 1)}>
                    {m.charAt(0).toUpperCase() + m.slice(1)}
                  </option>
                ))}
              </select>
            </div>
            <p className="mt-1 text-[11px] text-stone">{T('Si nos visitas cerca de tu cumpleaños, queremos tenerte un detalle.', 'If you visit us around your birthday, we’d love to have a little something for you.')}</p>
          </div>
          {petFriendly ? (
            <div className="rounded-2xl border-2 border-gold/50 bg-gold/5 p-3">
              <p className="text-sm font-semibold text-navy-deep">{T('¿Viajas con mascotas? (obligatorio)', 'Are you bringing pets? (required)')}</p>
              <p className="mt-0.5 text-xs text-stone">
                {petFee > 0
                  ? T(`Esta cabaña acepta mascotas con un costo de $${petFee.toLocaleString('es-MX')} por mascota por estancia.`, `This cabin welcomes pets for $${petFee.toLocaleString('en-US')} MXN per pet per stay.`)
                  : T('Esta cabaña acepta mascotas sin costo, pero necesitamos saber si vienen.', 'This cabin welcomes pets at no cost, but we need to know if they’re coming.')}{' '}
                {T('Las mascotas no registradas no están permitidas.', 'Unregistered pets are not allowed.')}
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPetsSaidNo(true)
                    setPetsPickingYes(false)
                    if (guests.pets > 0) setPetsCount(0)
                  }}
                  className={`rounded-xl border px-3 py-2 text-sm font-medium transition ${petsSaidNo && guests.pets === 0 ? 'border-navy bg-navy text-cream' : 'border-stone/25 bg-white text-navy-deep hover:border-gold'}`}
                >
                  {T('No llevo mascotas', 'No pets')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPetsSaidNo(false)
                    setPetsPickingYes(true)
                  }}
                  className={`rounded-xl border px-3 py-2 text-sm font-medium transition ${guests.pets > 0 || petsPickingYes ? 'border-navy bg-navy text-cream' : 'border-stone/25 bg-white text-navy-deep hover:border-gold'}`}
                >
                  {T('Sí, llevo mascota', 'Yes, bringing a pet')}
                </button>
              </div>
              {(guests.pets > 0 || petsPickingYes) && (
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-xs text-stone">{T('¿Cuántas?', 'How many?')}</span>
                  {[1, 2, 3].map((n) => (
                    <button
                      key={n}
                      type="button"
                      disabled={petsUpdating}
                      onClick={() => setPetsCount(n)}
                      className={`h-9 w-9 rounded-full border text-sm font-medium transition ${guests.pets === n ? 'border-navy bg-navy text-cream' : 'border-stone/25 bg-white text-navy-deep hover:border-gold'}`}
                    >
                      {n}
                    </button>
                  ))}
                  {petsUpdating && <span className="text-xs text-stone">{T('Actualizando total…', 'Updating total…')}</span>}
                </div>
              )}
              {guests.pets > 0 && petFee > 0 && (
                <p className="mt-2 text-xs font-medium text-navy-deep">
                  {T(
                    `Incluido en el total: $${(petFee * guests.pets).toLocaleString('es-MX')} por ${guests.pets} ${guests.pets === 1 ? 'mascota' : 'mascotas'}.`,
                    `Included in the total: $${(petFee * guests.pets).toLocaleString('en-US')} MXN for ${guests.pets} ${guests.pets === 1 ? 'pet' : 'pets'}.`
                  )}
                </p>
              )}
            </div>
          ) : (
            <label className="flex items-start gap-2 rounded-2xl border-2 border-burnt-orange/40 bg-burnt-orange/5 p-3 text-sm text-navy-deep">
              <input type="checkbox" checked={noPetsAck} onChange={(e) => setNoPetsAck(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#a4512f]" />
              <span>
                <b>{T('🚫 Esta cabaña no acepta mascotas.', '🚫 This cabin does not allow pets.')}</b>{' '}
                {T('Confirmo que no llevaré mascotas. (obligatorio)', 'I confirm I will not bring pets. (required)')}
              </span>
            </label>
          )}
          <label className="flex items-start gap-2 rounded-2xl border-2 border-gold/50 bg-gold/10 p-3 text-sm text-navy-deep">
            <input type="checkbox" checked={guestsAck} onChange={(e) => setGuestsAck(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#a4512f]" />
            <span>
              {T(
                `Confirmo que en total seremos ${totalPeople} ${totalPeople === 1 ? 'persona' : 'personas'} (${guests.adults} ${guests.adults === 1 ? 'adulto' : 'adultos'}${guests.children > 0 ? ` y ${guests.children} ${guests.children === 1 ? 'niño' : 'niños'}` : ''}${guests.infants > 0 ? `, más ${guests.infants} ${guests.infants === 1 ? 'bebé' : 'bebés'}` : ''}). Entiendo que el precio depende del número de personas. (obligatorio)`,
                `I confirm we will be ${totalPeople} ${totalPeople === 1 ? 'guest' : 'guests'} in total (${guests.adults} ${guests.adults === 1 ? 'adult' : 'adults'}${guests.children > 0 ? ` and ${guests.children} ${guests.children === 1 ? 'child' : 'children'}` : ''}${guests.infants > 0 ? `, plus ${guests.infants} ${guests.infants === 1 ? 'infant' : 'infants'}` : ''}). I understand the price depends on the number of guests. (required)`
              )}
            </span>
          </label>
          <textarea
            placeholder={
              guestInfo.occasion
                ? T('Cuéntanos de la celebración: de quién es, qué te gustaría… (opcional)', 'Tell us about the celebration: who it’s for, what you’d like… (optional)')
                : T('¿Algo que quieras comentarnos? (opcional)', 'Anything you’d like to tell us? (optional)')
            }
            value={guestInfo.notes}
            onChange={(e) => setGuestInfo({ ...guestInfoState, notes: e.target.value })}
            rows={2}
            className="w-full rounded-xl border border-stone/25 px-3 py-2.5 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
          />
          <PoliciesCheckbox checked={policiesAck} onChange={setPoliciesAck} />
          <button
            onClick={() => {
              trackMetaEvent('InitiateCheckout', { value: total, currency: 'MXN', content_ids: [propertyId] })
              saveCartAction(cartPayload())
              setConfirmed(true)
            }}
            disabled={!infoComplete || missingAddonAnswers.length > 0 || !petsAnswered || !guestsAck || !policiesAck || petsUpdating}
            className="w-full rounded-full bg-navy px-4 py-2.5 text-sm font-medium text-cream hover:bg-navy-deep transition disabled:opacity-40"
          >
            {T('Continuar al pago', 'Continue to payment')}
          </button>
          {infoComplete && !petsAnswered && (
            <p className="text-xs text-burnt-orange text-center">
              {petFriendly ? T('Indica si viajas con mascotas para continuar.', 'Tell us whether you’re bringing pets to continue.') : T('Confirma que no llevarás mascotas para continuar.', 'Confirm you won’t bring pets to continue.')}
            </p>
          )}
          {infoComplete && petsAnswered && !guestsAck && (
            <p className="text-xs text-burnt-orange text-center">
              {T('Confirma el número total de personas para continuar.', 'Confirm the total number of guests to continue.')}
            </p>
          )}
          {infoComplete && petsAnswered && guestsAck && !policiesAck && (
            <p className="text-xs text-burnt-orange text-center">
              {T('Acepta el reglamento y las políticas para continuar.', 'Accept the house rules and policies to continue.')}
            </p>
          )}
          {missingAddonAnswers.length > 0 && (
            <p className="text-xs text-burnt-orange text-center">
              {T('Completa los datos de tu extra arriba — falta:', 'Complete your extra’s details above — missing:')} {missingAddonAnswers[0].split(': ').slice(1).join(': ')}
            </p>
          )}
          <p className="text-[11px] text-stone text-center">
            {T('Guardamos tus datos solo para dar seguimiento a tu reserva.', 'We only keep your details to follow up on your booking.')}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Al editar se empieza un pago nuevo: el anterior quedó con los
              datos y el total de antes. Mientras se confirma uno ya cobrado,
              no se puede volver atrás. */}
          <button
            disabled={finalizing}
            onClick={() => {
              setConfirmed(false)
              setProvider(null)
              setClientSecret(null)
            }}
            className="text-xs text-stone hover:text-navy-deep transition">
            ← {T('Editar mis datos', 'Edit my details')}
          </button>

          {!provider && (
            <div className={`grid gap-3 ${MERCADOPAGO_ENABLED ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <button
                onClick={() => chooseProvider('stripe')}
                disabled={loadingProvider !== null}
                className="rounded-2xl border border-stone/20 px-4 py-4 text-sm font-medium text-navy-deep hover:border-gold hover:bg-gold/5 transition disabled:opacity-50"
              >
                {loadingProvider === 'stripe' ? T('Cargando…', 'Loading…') : T('Pagar con tarjeta (Stripe)', 'Pay by card (Stripe)')}
              </button>
              {MERCADOPAGO_ENABLED && (
                <button
                  onClick={() => chooseProvider('mercadopago')}
                  disabled={loadingProvider !== null}
                  className="rounded-2xl border border-stone/20 px-4 py-4 text-sm font-medium text-navy-deep hover:border-gold hover:bg-gold/5 transition disabled:opacity-50"
                >
                  Mercado Pago
                </button>
              )}
            </div>
          )}

          {provider === 'stripe' && clientSecret && (
            <div>
              <button onClick={() => { setProvider(null); }} className="text-xs text-stone hover:text-navy-deep transition mb-3 inline-block">
                ← {T('Elegir otro método', 'Choose another method')}
              </button>
              <StripePaymentForm
                publishableKey={stripePublishableKey}
                clientSecret={clientSecret}
                onConfirmed={handleStripeConfirmed}
                onError={(msg) => {
                  setError(msg)
                  markCartAction(cartId, 'pago_rechazado', { provider: 'stripe', error: msg })
                }}
              />
            </div>
          )}

          {provider === 'mercadopago' && (
            <div>
              <button onClick={() => setProvider(null)} className="text-xs text-stone hover:text-navy-deep transition mb-3 inline-block">
                ← {T('Elegir otro método', 'Choose another method')}
              </button>
              <MercadoPagoPaymentForm
                publicKey={mercadoPagoPublicKey}
                total={total}
                guestEmail={guestInfo.email}
                onSubmitToken={handleMercadoPagoToken}
                onError={setError}
              />
              {/* Mismo patrón que Stripe: el aviso completo (incluye guardar
                  la tarjeta para cargos futuros por extras/daños) vive en
                  /politicas — aquí solo el link. */}
              <p className="text-xs text-stone mt-3">
                {T('Al reservar, aceptas nuestras', 'By booking, you accept our')}{' '}
                <Link href={withLang(lang, '/politicas')} target="_blank" className="text-gold underline underline-offset-2">
                  {T('políticas', 'policies')}
                </Link>{' '}
                {T('y el', 'and')}{' '}
                <Link href={withLang(lang, '/reglamento')} target="_blank" className="text-gold underline underline-offset-2">
                  {T('reglamento', 'house rules')}
                </Link>
                .
              </p>
            </div>
          )}

          {finalizing && <p className="text-sm text-stone text-center">{T('Confirmando tu reserva…', 'Confirming your booking…')}</p>}
        </div>
      )}

      {error && <p className="text-sm text-burnt-orange">{error}</p>}
    </div>
  )
}
