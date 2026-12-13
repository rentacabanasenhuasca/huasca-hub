'use client'

// Formulario del socio para registrar o editar su cabaña: fotos,
// descripción, servicios, ubicación, precio y mínimo de noches. Las fotos se
// suben directo a Storage en la carpeta del socio (partners/<su id>/).
import { startTransition, useActionState, useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { uuid } from '@/lib/uuid'
import BedsEditor, { type BedValue } from '@/components/BedsEditor'

type Result = { error: string | null }
export type Amenity = { id: string; category: string; label: string }
export type PartnerPropertyValues = {
  name: string
  description: string
  location_text: string
  services_text: string
  google_maps_link: string
  arrival_instructions: string
  check_in_time: string
  check_out_time: string
  capacity: number
  bedrooms: number
  beds: number
  bathrooms: number
  pet_friendly: boolean
  min_nights: number
  partner_price_weekday: number | ''
  partner_price_weekend: number | ''
  // Para cuántas personas es el precio base, y cuánto cobra por cada persona
  // extra por noche (0 = mismo precio sin importar cuántos vengan).
  base_guests: number
  extra_guest_fee: number | ''
  // Cobro por mascota, una vez por estancia (0 = sin costo).
  pet_fee: number | ''
  amenity_ids: string[]
  photos: string[]
  bed_rows: BedValue[]
}

const input =
  'w-full rounded-lg border border-stone/30 bg-white px-3 py-2 text-sm text-navy-deep placeholder:text-stone/50 focus:outline-none focus:ring-2 focus:ring-gold'
const label = 'block text-xs font-medium text-stone mb-1'

function money(n: number) {
  return `$${Math.round(n).toLocaleString('es-MX')}`
}

export default function PartnerPropertyForm({
  action,
  userId,
  amenities,
  initial,
  feePct,
  submitLabel,
  draftKey,
  draftNotBefore = 0,
}: {
  action: (prev: Result, formData: FormData) => Promise<Result>
  userId: string
  amenities: Amenity[]
  initial: PartnerPropertyValues
  feePct: number
  submitLabel: string
  // Solo en "Registrar mi cabaña": guarda lo escrito en el navegador para que
  // no se pierda si cierra la página o se le acaba la batería.
  draftKey?: string
  // Borradores anteriores a esta fecha (ms) ya se usaron en otra cabaña.
  draftNotBefore?: number
}) {
  const [state, formAction, pending] = useActionState(action, { error: null })
  const [saved, setSaved] = useState(false)
  const wasPending = useRef(false)
  useEffect(() => {
    if (wasPending.current && !pending && !state.error) setSaved(true)
    wasPending.current = pending
  }, [pending, state.error])
  const [photos, setPhotos] = useState<string[]>(initial.photos)
  const [uploading, setUploading] = useState(0)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [weekday, setWeekday] = useState<number | ''>(initial.partner_price_weekday)
  const [weekend, setWeekend] = useState<number | ''>(initial.partner_price_weekend)
  const [extraFee, setExtraFee] = useState<number | ''>(initial.extra_guest_fee)
  const [pets, setPets] = useState<boolean>(initial.pet_friendly)
  const formRef = useRef<HTMLFormElement>(null)

  // Borrador: al abrir la página se vuelve a llenar con lo que había escrito.
  useEffect(() => {
    if (!draftKey || !formRef.current) return
    let draft: Record<string, unknown> | null = null
    try {
      draft = JSON.parse(window.localStorage.getItem(draftKey) || 'null')
    } catch {
      draft = null
    }
    if (!draft || Number(draft._ts || 0) < draftNotBefore) return
    const form = formRef.current
    for (const [key, value] of Object.entries(draft)) {
      if (key === '_ts' || key === 'photo_url' || key === 'pet_friendly' || key === 'partner_price_weekday' || key === 'partner_price_weekend' || key === 'extra_guest_fee') continue
      const values = Array.isArray(value) ? value.map(String) : [String(value)]
      form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(`[name="${key}"]`).forEach((el) => {
        if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = values.includes(el.value) || values.includes('on')
        else if (!(el instanceof HTMLInputElement && el.type === 'hidden')) el.value = values[0] ?? ''
      })
    }
    if (typeof draft.partner_price_weekday === 'string' && draft.partner_price_weekday) setWeekday(Number(draft.partner_price_weekday))
    if (typeof draft.partner_price_weekend === 'string' && draft.partner_price_weekend) setWeekend(Number(draft.partner_price_weekend))
    if (typeof draft.extra_guest_fee === 'string' && draft.extra_guest_fee) setExtraFee(Number(draft.extra_guest_fee))
    setPets(draft.pet_friendly === 'on')
    if (Array.isArray(draft.photo_url)) {
      const saved = draft.photo_url.map(String).filter((u) => u.includes(`/partners/${userId}/`))
      setPhotos((prev) => [...prev, ...saved.filter((u) => !prev.includes(u))])
    }
  }, [draftKey, draftNotBefore, userId])

  function saveDraft() {
    if (!draftKey || !formRef.current) return
    const data = new FormData(formRef.current)
    const out: Record<string, string | string[] | number> = { _ts: Date.now() }
    for (const key of new Set(data.keys())) {
      const all = data.getAll(key).map(String)
      out[key] = key === 'amenity_ids' || key === 'photo_url' ? all : all[0]
    }
    try {
      window.localStorage.setItem(draftKey, JSON.stringify(out))
    } catch {
      /* sin espacio: no pasa nada */
    }
  }

  // Las fotos cambian por estado, no por un input: también se guardan.
  useEffect(() => {
    saveDraft()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photos, weekday, weekend, extraFee])

  // Si se guardó bien, el borrador ya no hace falta.
  useEffect(() => {
    if (saved && draftKey) window.localStorage.removeItem(draftKey)
  }, [saved, draftKey])

  async function upload(files: FileList | null) {
    if (!files || files.length === 0) return
    setUploadError(null)
    const supabase = createClient()
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) {
        setUploadError('Solo se pueden subir imágenes.')
        continue
      }
      if (file.size > 12 * 1024 * 1024) {
        setUploadError(`"${file.name}" pesa más de 12 MB.`)
        continue
      }
      setUploading((n) => n + 1)
      try {
        const ext = file.name.split('.').pop()
        const path = `partners/${userId}/${uuid()}${ext ? `.${ext}` : ''}`
        const { error } = await supabase.storage.from('property-photos').upload(path, file, { cacheControl: '3600', upsert: false })
        if (error) throw error
        const { data } = supabase.storage.from('property-photos').getPublicUrl(path)
        setPhotos((prev) => [...prev, data.publicUrl])
      } catch (e) {
        setUploadError(e instanceof Error ? e.message : 'No se pudo subir la foto.')
      } finally {
        setUploading((n) => n - 1)
      }
    }
  }

  function move(i: number, delta: number) {
    setPhotos((prev) => {
      const next = [...prev]
      const j = i + delta
      if (j < 0 || j >= next.length) return prev
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  }

  const byCategory = amenities.reduce<Record<string, Amenity[]>>((acc, a) => {
    ;(acc[a.category] ??= []).push(a)
    return acc
  }, {})

  const net = (p: number | '') => (p ? Math.round(p * (1 - feePct / 100)) : 0)

  return (
    <form
      ref={formRef}
      // Se envía a mano (sin action=) para que, si falta algún dato, el
      // formulario NO se vacíe: React borra los campos al usar action=.
      onSubmit={(e) => {
        e.preventDefault()
        setSaved(false)
        const data = new FormData(e.currentTarget)
        startTransition(() => formAction(data))
      }}
      onInput={saveDraft}
      onChange={saveDraft}
      className="space-y-6"
    >
      <section className="rounded-2xl border border-stone/15 bg-white p-5 space-y-4">
        <h2 className="font-medium text-navy-deep">Tu espacio</h2>
        <div>
          <label className={label}>Nombre de la cabaña *</label>
          <input name="name" defaultValue={initial.name} required className={input} placeholder="Cabaña El Encino" />
        </div>
        <div>
          <label className={label}>Descripción *</label>
          <textarea
            name="description"
            defaultValue={initial.description}
            required
            rows={6}
            className={input}
            placeholder="Cuéntale al huésped cómo es tu espacio, qué lo hace especial y qué incluye."
          />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className={label}>Huéspedes máx.</label>
            <input type="number" name="capacity" min={1} defaultValue={initial.capacity} className={input} />
          </div>
          <div>
            <label className={label}>Recámaras</label>
            <input type="number" name="bedrooms" min={0} defaultValue={initial.bedrooms} className={input} />
          </div>
          <div>
            <label className={label}>Camas</label>
            <input type="number" name="beds" min={0} defaultValue={initial.beds} className={input} />
          </div>
          <div>
            <label className={label}>Baños</label>
            <input type="number" name="bathrooms" min={0} step={0.5} defaultValue={initial.bathrooms} className={input} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-navy-deep">
          <input type="checkbox" name="pet_friendly" checked={pets} onChange={(e) => setPets(e.target.checked)} /> Acepto mascotas
        </label>
        {pets && (
          <div className="max-w-xs">
            <label className={label}>Cobro por mascota, por estancia</label>
            <input type="number" name="pet_fee" min={0} step={50} placeholder="0" defaultValue={initial.pet_fee} className={input} />
            <p className="mt-1 text-[11px] text-stone">Se cobra una vez por cada mascota, sin importar las noches. Déjalo en 0 si no cobras.</p>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-stone/15 bg-white p-5 space-y-3">
        <div>
          <h2 className="font-medium text-navy-deep">Cuartos y camas</h2>
          <p className="text-xs text-stone mt-1">
            Pon cada cama y en qué recámara está (o si está en un altillo/tapanco), para que el huésped sepa exactamente cómo van a dormir.
            Si una recámara tiene camas distintas (por ejemplo 1 king y 1 individual), agrega una fila por cada tipo y elige la misma
            recámara.
          </p>
        </div>
        <BedsEditor initial={initial.bed_rows} inputClass={input} labelClass={label} />
      </section>

      <section className="rounded-2xl border border-stone/15 bg-white p-5 space-y-4">
        <h2 className="font-medium text-navy-deep">Servicios</h2>
        {Object.entries(byCategory).map(([cat, list]) => (
          <div key={cat}>
            <p className="text-xs font-medium text-stone mb-1.5 capitalize">{cat}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {list.map((a) => (
                <label key={a.id} className="flex items-center gap-2 text-sm text-navy-deep">
                  <input type="checkbox" name="amenity_ids" value={a.id} defaultChecked={initial.amenity_ids.includes(a.id)} />
                  {a.label}
                </label>
              ))}
            </div>
          </div>
        ))}
        <div>
          <label className={label}>Otros servicios (opcional)</label>
          <input
            name="services_text"
            defaultValue={initial.services_text}
            className={input}
            placeholder="Ej. desayuno bajo pedido, fogata, estacionamiento para 2 autos"
          />
        </div>
      </section>

      <section className="rounded-2xl border border-stone/15 bg-white p-5 space-y-4">
        <h2 className="font-medium text-navy-deep">Ubicación</h2>
        <div>
          <label className={label}>¿Dónde está? *</label>
          <input
            name="location_text"
            defaultValue={initial.location_text}
            required
            className={input}
            placeholder="Ej. A 5 min del centro de Huasca, camino a Peña del Aire"
          />
        </div>
        <div>
          <label className={label}>Ubicación exacta en Google Maps *</label>
          <input
            name="google_maps_link"
            defaultValue={initial.google_maps_link}
            required
            className={input}
            placeholder="https://maps.app.goo.gl/…"
          />
          <p className="text-xs text-stone mt-1">
            En Google Maps busca tu cabaña (o pon un pin en la entrada), toca &quot;Compartir&quot; y copia la liga. Debe llevar
            exactamente a la entrada.
          </p>
        </div>
        <div>
          <label className={label}>¿Cómo llegar? *</label>
          <textarea
            name="arrival_instructions"
            defaultValue={initial.arrival_instructions}
            required
            minLength={80}
            rows={6}
            className={input}
            placeholder={
              'Ej. Desde el centro de Huasca toma la carretera a Tulancingo. A 3 km, después de la gasolinera, da vuelta a la derecha en el letrero "Rancho El Ocote". Sigue 800 m de terracería (entra cualquier auto). Portón negro con número 12, a la izquierda. Estacionamiento dentro para 2 autos. Si llegas de noche, el camino no tiene luz: maneja despacio.'
            }
          />
          <p className="text-xs text-stone mt-1">
            Esto le llega al huésped en su correo de confirmación, junto con el botón de Google Maps. Explica la ruta paso a paso con
            referencias claras (desde el centro o la carretera principal), cómo es el camino, cómo identificar la entrada y dónde
            estacionarse. Que pueda llegar sin tener que llamarte.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label}>Hora de entrada (desde) *</label>
            <input type="time" name="check_in_time" defaultValue={initial.check_in_time} required className={input} />
          </div>
          <div>
            <label className={label}>Hora de salida *</label>
            <input type="time" name="check_out_time" defaultValue={initial.check_out_time} required className={input} />
          </div>
          <p className="col-span-2 -mt-1 text-xs text-stone">
            Se muestran en la página de tu cabaña y en el correo de confirmación del huésped.
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-stone/15 bg-white p-5 space-y-4">
        <h2 className="font-medium text-navy-deep">Precio y noches</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={label}>Tu precio por noche, domingo a jueves *</label>
            <input
              type="number"
              name="partner_price_weekday"
              min={300}
              step={50}
              value={weekday}
              onChange={(e) => setWeekday(e.target.value === '' ? '' : Number(e.target.value))}
              required
              className={input}
            />
          </div>
          <div>
            <label className={label}>Tu precio por noche, viernes y sábado *</label>
            <input
              type="number"
              name="partner_price_weekend"
              min={300}
              step={50}
              value={weekend}
              onChange={(e) => setWeekend(e.target.value === '' ? '' : Number(e.target.value))}
              required
              className={input}
            />
          </div>
          <div>
            <label className={label}>Mínimo de noches</label>
            <input type="number" name="min_nights" min={1} max={30} defaultValue={initial.min_nights} className={input} />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={label}>Tu precio por noche incluye hasta… (personas)</label>
            <input type="number" name="base_guests" min={1} max={50} defaultValue={initial.base_guests} className={input} />
            <p className="mt-1 text-[11px] text-stone">Si vienen más personas que esto, se cobra el extra de al lado.</p>
          </div>
          <div>
            <label className={label}>Cobro por cada persona extra, por noche</label>
            <input
              type="number"
              name="extra_guest_fee"
              min={0}
              step={50}
              placeholder="0"
              value={extraFee}
              onChange={(e) => setExtraFee(e.target.value === '' ? '' : Number(e.target.value))}
              className={input}
            />
            <p className="mt-1 text-[11px] text-stone">Déjalo en 0 si el precio es el mismo sin importar cuántos vengan.</p>
          </div>
        </div>
        {(weekday || weekend) && (
          <div className="rounded-xl bg-cream/70 p-3 text-xs text-stone space-y-1">
            {weekday ? (
              <p>
                Entre semana tú recibes <strong className="text-navy-deep">{money(net(weekday))}</strong> por noche.
              </p>
            ) : null}
            {weekend ? (
              <p>
                Fin de semana tú recibes <strong className="text-navy-deep">{money(net(weekend))}</strong> por noche.
              </p>
            ) : null}
            {extraFee ? (
              <p>
                Por cada persona extra tú recibes <strong className="text-navy-deep">{money(net(extraFee))}</strong> por noche.
              </p>
            ) : null}
            <p>Es tu precio menos el {feePct}% de comisión. Huasca Retreats agrega su cargo de plataforma al precio que ve el huésped.</p>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-stone/15 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-medium text-navy-deep">Fotos *</h2>
          <label className="cursor-pointer rounded-lg border border-navy-deep/30 px-3 py-1.5 text-xs font-medium text-navy-deep hover:bg-navy-deep/5">
            {uploading > 0 ? `Subiendo ${uploading}…` : '+ Agregar fotos'}
            <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
          </label>
        </div>
        <p className="text-xs text-stone">Mínimo 3. La primera es la portada. Usa fotos horizontales, con buena luz.</p>
        {uploadError && <p className="text-xs text-burnt-orange">{uploadError}</p>}
        {photos.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {photos.map((url, i) => (
              <div key={url} className="relative rounded-xl overflow-hidden border border-stone/15">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="" className="h-28 w-full object-cover" />
                <input type="hidden" name="photo_url" value={url} />
                {i === 0 && <span className="absolute left-1 top-1 rounded bg-navy-deep/80 px-1.5 text-[10px] text-cream">Portada</span>}
                <div className="flex justify-between bg-white/95 px-1.5 py-1 text-xs">
                  <div className="flex gap-1">
                    <button type="button" onClick={() => move(i, -1)} className="px-1 text-stone hover:text-navy-deep" aria-label="Mover antes">
                      ←
                    </button>
                    <button type="button" onClick={() => move(i, 1)} className="px-1 text-stone hover:text-navy-deep" aria-label="Mover después">
                      →
                    </button>
                  </div>
                  <button type="button" onClick={() => setPhotos((p) => p.filter((u) => u !== url))} className="text-burnt-orange">
                    Quitar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {state.error && <p className="rounded-lg bg-burnt-orange/10 px-3 py-2 text-sm text-burnt-orange">{state.error}</p>}
      {!state.error && saved && <p className="text-sm text-navy-deep">Cambios guardados ✅</p>}
      <button
        type="submit"
        disabled={pending || uploading > 0}
        className="w-full sm:w-auto rounded-full bg-navy-deep px-6 py-2.5 text-sm font-medium text-cream hover:bg-navy-deep/90 disabled:opacity-50"
      >
        {pending ? 'Guardando…' : submitLabel}
      </button>
    </form>
  )
}
