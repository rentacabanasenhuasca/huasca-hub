'use client'

import { startTransition, useActionState, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { uuid } from '@/lib/uuid'
import { savePartnerAddon, setPartnerAddonActive, deletePartnerAddon } from '@/app/socios/extras-actions'

type Addon = {
  id: string
  name: string
  description: string | null
  price: number
  unit: 'flat' | 'per_unit'
  max_quantity: number
  photo_url: string | null
  active: boolean
  in_review: boolean
  property_ids: string[]
}
type Cabin = { id: string; name: string }

const input =
  'w-full rounded-lg border border-stone/30 bg-white px-3 py-2 text-sm text-navy-deep placeholder:text-stone/50 focus:outline-none focus:ring-2 focus:ring-gold'
const label = 'mb-1 block text-xs font-medium text-stone'
const money = (n: number) => `$${Math.round(n).toLocaleString('es-MX')}`

function ExtraForm({ addon, cabins, feePct, onDone }: { addon?: Addon; cabins: Cabin[]; feePct: number; onDone: () => void }) {
  const [state, formAction, pending] = useActionState(savePartnerAddon.bind(null, addon?.id ?? null), { error: null })
  const [unit, setUnit] = useState<'flat' | 'per_unit'>(addon?.unit ?? 'flat')
  const [price, setPrice] = useState(addon ? String(addon.price) : '')
  const [photo, setPhoto] = useState(addon?.photo_url ?? '')
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(
    new Set(addon?.property_ids.length ? addon.property_ids : cabins.length === 1 ? [cabins[0].id] : [])
  )

  useEffect(() => {
    if (state.ok) onDone()
  }, [state, onDone])

  async function upload(file: File | undefined) {
    if (!file) return
    setUploading(true)
    setUploadError(null)
    try {
      const supabase = createClient()
      const ext = file.name.split('.').pop()
      const path = `extras/${uuid()}${ext ? `.${ext}` : ''}`
      const { error } = await supabase.storage.from('property-photos').upload(path, file, { cacheControl: '3600', upsert: false })
      if (error) throw error
      setPhoto(supabase.storage.from('property-photos').getPublicUrl(path).data.publicUrl)
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : 'No se pudo subir la foto.')
    } finally {
      setUploading(false)
    }
  }

  const net = Number(price) > 0 ? Number(price) * (1 - feePct / 100) : 0

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        startTransition(() => formAction(fd))
      }}
      className="space-y-4"
    >
      {state.error && (
        <p className="rounded-lg border border-burnt-orange/30 bg-burnt-orange/10 px-3 py-2 text-sm text-burnt-orange">{state.error}</p>
      )}
      <input type="hidden" name="photo_url" value={photo} />

      <div>
        <span className={label}>Foto del extra</span>
        <div className="flex items-center gap-3">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" className="h-20 w-20 rounded-lg object-cover" />
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded-lg bg-cream text-xs text-stone">Sin foto</div>
          )}
          <label className="cursor-pointer rounded-full border border-stone/30 px-4 py-2 text-sm text-navy-deep hover:border-gold">
            {uploading ? 'Subiendo…' : photo ? 'Cambiar foto' : 'Subir foto'}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
          </label>
        </div>
        {uploadError && <p className="mt-1 text-xs text-burnt-orange">{uploadError}</p>}
      </div>

      <label className="block">
        <span className={label}>Nombre</span>
        <input name="name" defaultValue={addon?.name} className={input} placeholder="Kit de bienvenida, desayuno, decoración romántica…" />
      </label>

      <label className="block">
        <span className={label}>Descripción: qué incluye y condiciones</span>
        <textarea name="description" defaultValue={addon?.description ?? ''} rows={3} className={input} />
      </label>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className={label}>Tu precio (MXN)</span>
          <input name="price" type="number" min={1} value={price} onChange={(e) => setPrice(e.target.value)} className={input} />
          {net > 0 && <span className="mt-1 block text-[11px] text-stone">Recibes {money(net)} completos (sin comisión)</span>}
        </label>
        <label className="block">
          <span className={label}>Se cobra</span>
          <select name="unit" value={unit} onChange={(e) => setUnit(e.target.value as 'flat' | 'per_unit')} className={input}>
            <option value="flat">Una vez por reserva</option>
            <option value="per_unit">Por unidad / persona</option>
          </select>
        </label>
        {unit === 'per_unit' && (
          <label className="block">
            <span className={label}>Máximo por reserva</span>
            <input name="max_quantity" type="number" min={1} max={20} defaultValue={addon?.max_quantity ?? 4} className={input} />
          </label>
        )}
      </div>

      <div>
        <span className={label}>¿En qué cabañas se ofrece?</span>
        <div className="flex flex-wrap gap-2">
          {cabins.map((c) => (
            <label key={c.id} className="flex items-center gap-2 rounded-full border border-stone/25 bg-white px-3 py-1.5 text-sm text-navy-deep">
              <input
                type="checkbox"
                name="property_ids"
                value={c.id}
                checked={selected.has(c.id)}
                onChange={() =>
                  setSelected((s) => {
                    const n = new Set(s)
                    if (n.has(c.id)) n.delete(c.id)
                    else n.add(c.id)
                    return n
                  })
                }
              />
              {c.name}
            </label>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending || uploading}
          className="rounded-full bg-navy px-5 py-2 text-sm font-medium text-cream hover:bg-navy-deep disabled:opacity-50"
        >
          {pending ? 'Guardando…' : addon ? 'Guardar cambios' : 'Enviar a revisión'}
        </button>
        <button type="button" onClick={onDone} className="text-sm text-stone hover:text-navy-deep">
          Cancelar
        </button>
      </div>
    </form>
  )
}

export default function PartnerExtras({ addons, cabins, feePct }: { addons: Addon[]; cabins: Cabin[]; feePct: number }) {
  const [showNew, setShowNew] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const cabinName = new Map(cabins.map((c) => [c.id, c.name]))

  return (
    <div className="mt-6 space-y-4">
      <div className="rounded-xl border border-stone/15 bg-white p-5">
        {showNew ? (
          <ExtraForm cabins={cabins} feePct={feePct} onDone={() => setShowNew(false)} />
        ) : (
          <button onClick={() => setShowNew(true)} className="text-sm font-medium text-gold underline underline-offset-2">
            + Agregar un extra
          </button>
        )}
      </div>

      {addons.length === 0 && !showNew && (
        <div className="rounded-xl border border-dashed border-stone/30 bg-white p-8 text-center text-sm text-stone">
          Todavía no tienes extras.
        </div>
      )}

      {addons.map((a) => (
        <div key={a.id} className="rounded-xl border border-stone/15 bg-white p-4">
          {editing === a.id ? (
            <ExtraForm addon={a} cabins={cabins} feePct={feePct} onDone={() => setEditing(null)} />
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                {a.photo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.photo_url} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
                ) : (
                  <div className="h-14 w-14 shrink-0 rounded-lg bg-cream" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-navy-deep">
                    {a.name}{' '}
                    <span
                      className={`ml-1 rounded-full px-2 py-0.5 text-[11px] ${
                        a.in_review ? 'bg-gold/20 text-navy-deep' : a.active ? 'bg-emerald-100 text-emerald-700' : 'bg-stone/15 text-stone'
                      }`}
                    >
                      {a.in_review ? 'En revisión' : a.active ? 'Publicado' : 'Pausado'}
                    </span>
                  </p>
                  <p className="text-xs text-stone">
                    Tu precio {money(a.price)}
                    {a.unit === 'per_unit' ? ` por unidad (hasta ${a.max_quantity})` : ''} · recibes {money(a.price * (1 - feePct / 100))} ·{' '}
                    {a.property_ids.map((id) => cabinName.get(id) ?? '').filter(Boolean).join(', ')}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-3 text-sm">
                {!a.in_review && (
                  <button onClick={() => setPartnerAddonActive(a.id, !a.active)} className="text-gold underline underline-offset-2">
                    {a.active ? 'Pausar' : 'Publicar'}
                  </button>
                )}
                <button onClick={() => setEditing(a.id)} className="text-gold underline underline-offset-2">
                  Editar
                </button>
                <button
                  onClick={() => {
                    if (confirm(`¿Eliminar el extra "${a.name}"?`)) deletePartnerAddon(a.id)
                  }}
                  className="text-burnt-orange hover:underline"
                >
                  Eliminar
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
