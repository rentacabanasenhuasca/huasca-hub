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

type Provider = 'stripe' | 'mercadopago'

// Mercado Pago apagado: la cuenta no permite guardar la tarjeta (API de
// clientes "UNAUTHORIZED"), y para Huasca es indispensable poder cobrar
// daños/extras después. Con Stripe sí se guarda. Para volver a mostrarlo,
// cambiar a true.
const MERCADOPAGO_ENABLED = false

import type { AddonQuestion } from '@/lib/addons'
import { MONTHS, OCCASIONS, cleanBirthday } from '@/lib/occasions'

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
  const [petsSaidNo, setPetsSaidNo] = useState(false)
  const [petsPickingYes, setPetsPickingYes] = useState(false)
  const [petsUpdating, setPetsUpdating] = useState(false)
  const [noPetsAck, setNoPetsAck] = useState(false)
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
  const [guestInfo, setGuestInfo] = useState<GuestInfo>(initialGuestInfo ?? { name: '', email: '', phone: '', notes: '' })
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
      setCouponError(result.error ?? 'Ese código no es válido.')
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
      const result = await createStripePaymentIntent({ propertyId, checkin, checkout, guests, guestInfo, addonSelections, discountCode: appliedCoupon?.code }).catch(
        (err: unknown) => ({ error: `No se pudo iniciar el pago (${err instanceof Error ? err.message : 'error de conexión'}). Intenta de nuevo.` })
      )
      setLoadingProvider(null)
      if ('error' in result) {
        setError(result.error ?? 'Ocurrió un error inesperado.')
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
        error: `Tu pago se procesó pero no pudimos confirmar la reserva (${err instanceof Error ? err.message : 'error de conexión'}). No vuelvas a pagar: escríbenos por WhatsApp y la confirmamos.`,
      })
    )
    if ('error' in result) {
      setFinalizing(false)
      setError(result.error ?? 'Ocurrió un error inesperado.')
      markCartAction(cartId, 'pago_rechazado', { error: result.error ?? undefined })
      return
    }
    // No usar setFinalizing(false) aquí: nos vamos de esta página, así que
    // no hace falta (y evita un parpadeo del botón justo antes de navegar).
    await markCartAction(cartId, 'reservado', { bookingId: result.bookingId })
    router.push(`/reserva-confirmada?bookingId=${result.bookingId}`)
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
      error: `No se pudo procesar el pago con Mercado Pago (${err instanceof Error ? err.message : 'error de conexión'}). Intenta de nuevo o paga con tarjeta (Stripe).`,
    }))
    if ('error' in result) {
      setFinalizing(false)
      setError(result.error ?? 'Ocurrió un error inesperado.')
      markCartAction(cartId, 'pago_rechazado', { error: result.error ?? undefined })
      return
    }
    await markCartAction(cartId, 'reservado', { bookingId: result.bookingId })
    router.push(`/reserva-confirmada?bookingId=${result.bookingId}`)
  }

  return (
    <div className="mt-5 pt-5 border-t border-stone/10 space-y-5">
      {addons.length > 0 && !confirmed && (
        <div className="space-y-3">
          <p className="text-sm font-medium text-navy-deep">Extras opcionales</p>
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
                      ${addon.price_mxn.toLocaleString('es-MX')} MXN{addon.unit === 'per_unit' ? ' c/u' : ''}
                      {addon.unit === 'per_unit' && addon.min_quantity > 1 ? ` · mínimo ${addon.min_quantity}` : ''}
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
                      {qty > 0 ? 'Agregado ✓' : 'Agregar'}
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
                                <option value="">Elige una opción…</option>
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
          <p className="text-sm font-medium text-navy-deep">¿Tienes un código de descuento?</p>
          {appliedCoupon ? (
            <div className="flex items-center justify-between rounded-xl border border-gold/40 bg-gold/10 px-3 py-2">
              <div>
                <p className="text-sm font-medium text-navy-deep">
                  {appliedCoupon.code} aplicado — -${Math.round(appliedCoupon.amount).toLocaleString('es-MX')} MXN
                </p>
                {appliedCoupon.description && <p className="text-xs text-stone">{appliedCoupon.description}</p>}
              </div>
              <button type="button" onClick={removeCoupon} className="text-xs text-stone hover:text-burnt-orange transition shrink-0 ml-2">
                Quitar
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Código de descuento"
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
                {checkingCoupon ? 'Validando…' : 'Aplicar'}
              </button>
            </div>
          )}
          {couponError && <p className="text-xs text-burnt-orange">{couponError}</p>}
        </div>
      )}

      <div className="flex justify-between items-baseline pt-2">
        <span className="text-sm text-stone">Total a pagar</span>
        <span className="font-display text-2xl text-navy-deep">
          ${Math.round(total).toLocaleString('es-MX')} MXN
        </span>
      </div>

      {!confirmed ? (
        <div className="space-y-3">
          <p className="text-sm font-medium text-navy-deep">Tus datos</p>
          <input
            type="text"
            placeholder="Nombre completo"
            value={guestInfo.name}
            onChange={(e) => setGuestInfo({ ...guestInfo, name: e.target.value })}
            className="w-full rounded-xl border border-stone/25 px-3 py-2.5 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
          />
          <input
            type="email"
            placeholder="Correo electrónico"
            value={guestInfo.email}
            onChange={(e) => setGuestInfo({ ...guestInfo, email: e.target.value })}
            className="w-full rounded-xl border border-stone/25 px-3 py-2.5 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
          />
          <input
            type="tel"
            placeholder="Teléfono / WhatsApp"
            value={guestInfo.phone}
            onChange={(e) => setGuestInfo({ ...guestInfo, phone: e.target.value })}
            className="w-full rounded-xl border border-stone/25 px-3 py-2.5 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
          />
          <div>
            <label htmlFor="occasion" className="mb-1 block text-xs font-medium text-stone">
              ¿Es una ocasión especial? (opcional)
            </label>
            <select
              id="occasion"
              value={guestInfo.occasion ?? ''}
              onChange={(e) => setGuestInfo({ ...guestInfo, occasion: e.target.value })}
              className="w-full rounded-xl border border-stone/25 bg-white px-3 py-2.5 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
            >
              <option value="">No, solo vengo a descansar</option>
              {OCCASIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <p className="mb-1 text-xs font-medium text-stone">Tu cumpleaños (opcional)</p>
            <div className="grid grid-cols-[90px_1fr] gap-2">
              <select
                aria-label="Día de tu cumpleaños"
                value={birthdayDay}
                onChange={(e) => setBirthday(e.target.value, birthdayMonth)}
                className="w-full rounded-xl border border-stone/25 bg-white px-3 py-2.5 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
              >
                <option value="">Día</option>
                {Array.from({ length: 31 }, (_, i) => String(i + 1)).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                aria-label="Mes de tu cumpleaños"
                value={birthdayMonth}
                onChange={(e) => setBirthday(birthdayDay, e.target.value)}
                className="w-full rounded-xl border border-stone/25 bg-white px-3 py-2.5 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
              >
                <option value="">Mes</option>
                {MONTHS.map((m, i) => (
                  <option key={m} value={String(i + 1)}>
                    {m.charAt(0).toUpperCase() + m.slice(1)}
                  </option>
                ))}
              </select>
            </div>
            <p className="mt-1 text-[11px] text-stone">Si nos visitas cerca de tu cumpleaños, queremos tenerte un detalle.</p>
          </div>
          {petFriendly ? (
            <div className="rounded-2xl border-2 border-gold/50 bg-gold/5 p-3">
              <p className="text-sm font-semibold text-navy-deep">¿Viajas con mascotas? (obligatorio)</p>
              <p className="mt-0.5 text-xs text-stone">
                {petFee > 0
                  ? `Esta cabaña acepta mascotas con un costo de $${petFee.toLocaleString('es-MX')} por mascota por estancia.`
                  : 'Esta cabaña acepta mascotas sin costo, pero necesitamos saber si vienen.'}{' '}
                Las mascotas no registradas no están permitidas.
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
                  No llevo mascotas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPetsSaidNo(false)
                    setPetsPickingYes(true)
                  }}
                  className={`rounded-xl border px-3 py-2 text-sm font-medium transition ${guests.pets > 0 || petsPickingYes ? 'border-navy bg-navy text-cream' : 'border-stone/25 bg-white text-navy-deep hover:border-gold'}`}
                >
                  Sí, llevo mascota
                </button>
              </div>
              {(guests.pets > 0 || petsPickingYes) && (
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-xs text-stone">¿Cuántas?</span>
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
                  {petsUpdating && <span className="text-xs text-stone">Actualizando total…</span>}
                </div>
              )}
              {guests.pets > 0 && petFee > 0 && (
                <p className="mt-2 text-xs font-medium text-navy-deep">
                  Incluido en el total: ${(petFee * guests.pets).toLocaleString('es-MX')} por {guests.pets} {guests.pets === 1 ? 'mascota' : 'mascotas'}.
                </p>
              )}
            </div>
          ) : (
            <label className="flex items-start gap-2 rounded-2xl border-2 border-burnt-orange/40 bg-burnt-orange/5 p-3 text-sm text-navy-deep">
              <input type="checkbox" checked={noPetsAck} onChange={(e) => setNoPetsAck(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#a4512f]" />
              <span>
                <b>🚫 Esta cabaña no acepta mascotas.</b> Confirmo que no llevaré mascotas. (obligatorio)
              </span>
            </label>
          )}
          <textarea
            placeholder={
              guestInfo.occasion
                ? 'Cuéntanos de la celebración: de quién es, qué te gustaría… (opcional)'
                : '¿Algo que quieras comentarnos? (opcional)'
            }
            value={guestInfo.notes}
            onChange={(e) => setGuestInfo({ ...guestInfo, notes: e.target.value })}
            rows={2}
            className="w-full rounded-xl border border-stone/25 px-3 py-2.5 text-sm text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold/50"
          />
          <button
            onClick={() => {
              trackMetaEvent('InitiateCheckout', { value: total, currency: 'MXN', content_ids: [propertyId] })
              saveCartAction(cartPayload())
              setConfirmed(true)
            }}
            disabled={!infoComplete || missingAddonAnswers.length > 0 || !petsAnswered || petsUpdating}
            className="w-full rounded-full bg-navy px-4 py-2.5 text-sm font-medium text-cream hover:bg-navy-deep transition disabled:opacity-40"
          >
            Continuar al pago
          </button>
          {infoComplete && !petsAnswered && (
            <p className="text-xs text-burnt-orange text-center">
              {petFriendly ? 'Indica si viajas con mascotas para continuar.' : 'Confirma que no llevarás mascotas para continuar.'}
            </p>
          )}
          {missingAddonAnswers.length > 0 && (
            <p className="text-xs text-burnt-orange text-center">
              Completa los datos de tu extra arriba — falta: {missingAddonAnswers[0].split(': ').slice(1).join(': ')}
            </p>
          )}
          <p className="text-[11px] text-stone text-center">
            Guardamos tus datos solo para dar seguimiento a tu reserva.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <button onClick={() => setConfirmed(false)} className="text-xs text-stone hover:text-navy-deep transition">
            ← Editar mis datos
          </button>

          {!provider && (
            <div className={`grid gap-3 ${MERCADOPAGO_ENABLED ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <button
                onClick={() => chooseProvider('stripe')}
                disabled={loadingProvider !== null}
                className="rounded-2xl border border-stone/20 px-4 py-4 text-sm font-medium text-navy-deep hover:border-gold hover:bg-gold/5 transition disabled:opacity-50"
              >
                {loadingProvider === 'stripe' ? 'Cargando…' : 'Pagar con tarjeta (Stripe)'}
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
                ← Elegir otro método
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
                ← Elegir otro método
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
                Al reservar, aceptas nuestras{' '}
                <Link href="/politicas" target="_blank" className="text-gold underline underline-offset-2">
                  políticas
                </Link>{' '}
                y el{' '}
                <Link href="/reglamento" target="_blank" className="text-gold underline underline-offset-2">
                  reglamento
                </Link>
                .
              </p>
            </div>
          )}

          {finalizing && <p className="text-sm text-stone text-center">Confirmando tu reserva…</p>}
        </div>
      )}

      {error && <p className="text-sm text-burnt-orange">{error}</p>}
    </div>
  )
}
