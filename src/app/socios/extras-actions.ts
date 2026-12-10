'use server'

// Extras de los socios (ej. kit de bienvenida, desayuno, decoración). El socio
// pone SU precio; el huésped paga ese precio + el margen de Huasca Retreats
// (el mismo % que en sus noches) y al socio se le paga su precio menos su
// comisión — eso lo calcula la base al guardar la reserva (trigger
// booking_addons_add_payout). Un extra nuevo queda oculto hasta que el
// administrador lo revisa y lo muestra en /admin/extras.
import { revalidatePath } from 'next/cache'
import { createServiceClient } from '@/lib/supabase/service'
import { PARTNER_MARKUP_PCT, escapeHtml, guestPrice, notifyAdmin, requirePartnerAccess } from '@/lib/partners'
import { SITE_URL } from '@/lib/site'

type Result = { error: string | null; ok?: boolean }

async function partnerCabins(partnerId: string) {
  const service = createServiceClient()
  const { data } = await service
    .from('properties')
    .select('id, name, host_id, partner_markup_pct')
    .eq('partner_id', partnerId)
    .neq('partner_state', 'removed')
  return data ?? []
}

export async function savePartnerAddon(addonId: string | null, _prev: Result, formData: FormData): Promise<Result> {
  const { partner } = await requirePartnerAccess('can_manage_addons')
  const service = createServiceClient()

  const name = String(formData.get('name') || '').trim().slice(0, 80)
  const description = String(formData.get('description') || '').trim().slice(0, 600) || null
  const price = Number(formData.get('price'))
  const unit = formData.get('unit') === 'per_unit' ? 'per_unit' : 'flat'
  const maxQuantity = unit === 'per_unit' ? Math.min(20, Math.max(1, Math.round(Number(formData.get('max_quantity')) || 1))) : 1
  const photoUrl = String(formData.get('photo_url') || '').trim() || null
  const wanted = formData.getAll('property_ids').map(String)

  if (!name) return { error: 'Ponle un nombre a tu extra.' }
  if (!Number.isFinite(price) || price <= 0) return { error: 'Pon el precio de tu extra (mayor a $0).' }
  if (!photoUrl) return { error: 'Sube una foto de tu extra: así se vende mucho mejor.' }

  const cabins = await partnerCabins(partner.id)
  const chosen = cabins.filter((c) => wanted.includes(c.id))
  if (chosen.length === 0) return { error: 'Elige en cuál de tus cabañas se ofrece este extra.' }

  // Mismo margen que sus noches (si sus cabañas tuvieran márgenes distintos,
  // se usa el mayor para no cobrar de menos en ninguna).
  const markup = Math.max(...chosen.map((c) => Number(c.partner_markup_pct ?? PARTNER_MARKUP_PCT)))
  const payload = {
    name,
    description,
    partner_price_mxn: Math.round(price),
    price_mxn: guestPrice(Math.round(price), markup),
    unit,
    max_quantity: maxQuantity,
    min_quantity: 1,
    photo_url: photoUrl,
  }

  let id = addonId
  let wasActive = false
  if (addonId) {
    const { data: existing } = await service
      .from('addons')
      .select('id, active')
      .eq('id', addonId)
      .eq('partner_id', partner.id)
      .maybeSingle()
    if (!existing) return { error: 'No encontramos ese extra.' }
    wasActive = existing.active
    const { error } = await service.from('addons').update(payload).eq('id', addonId)
    if (error) return { error: `No se pudo guardar: ${error.message}` }
  } else {
    const { data, error } = await service
      .from('addons')
      .insert({
        ...payload,
        host_id: chosen[0].host_id,
        partner_id: partner.id,
        active: false,
        review_state: 'en_revision',
        sort_order: 100,
      })
      .select('id')
      .single()
    if (error || !data) return { error: `No se pudo crear el extra: ${error?.message ?? 'error desconocido'}` }
    id = data.id
  }

  // Siempre restringido a sus cabañas (un extra sin restricción se ofrecería
  // en todas las cabañas del sitio).
  await service.from('addon_properties').delete().eq('addon_id', id!)
  await service.from('addon_properties').insert(chosen.map((c) => ({ addon_id: id!, property_id: c.id })))

  const cabinNames = chosen.map((c) => escapeHtml(c.name)).join(', ')
  const priceLine = `Precio del socio: $${payload.partner_price_mxn}${unit === 'per_unit' ? ` por unidad (hasta ${maxQuantity})` : ''}. El huésped verá: $${payload.price_mxn}.`
  if (!addonId) {
    await notifyAdmin(`Extra nuevo de socio por revisar: ${name}`, [
      `<strong>${escapeHtml(partner.name)}</strong> agregó el extra <strong>${escapeHtml(name)}</strong> para: ${cabinNames}.`,
      priceLine,
      description ? `Descripción: ${escapeHtml(description)}` : '',
      `<img src="${photoUrl}" alt="" style="max-width:320px;border-radius:12px" />`,
      `Está oculto hasta que lo revises. Puedes editarlo y publicarlo con "Mostrar" en <a href="${SITE_URL}/admin/extras">${SITE_URL}/admin/extras</a>.`,
    ].filter(Boolean))
  } else if (wasActive) {
    await notifyAdmin(`Un socio editó su extra: ${name}`, [
      `<strong>${escapeHtml(partner.name)}</strong> guardó cambios en su extra <strong>${escapeHtml(name)}</strong> (${cabinNames}).`,
      priceLine,
      `Puedes revisarlo en <a href="${SITE_URL}/admin/extras">${SITE_URL}/admin/extras</a>.`,
    ])
  }

  revalidatePath('/socios/extras')
  revalidatePath('/admin/extras')
  return { error: null, ok: true }
}

export async function setPartnerAddonActive(addonId: string, active: boolean) {
  const { partner } = await requirePartnerAccess('can_manage_addons')
  const service = createServiceClient()
  const { data } = await service.from('addons').select('id, name, review_state').eq('id', addonId).eq('partner_id', partner.id).maybeSingle()
  if (!data) return
  // Mientras está en revisión, solo el administrador lo puede publicar.
  if (active && data.review_state === 'en_revision') return
  await service.from('addons').update({ active }).eq('id', addonId)
  revalidatePath('/socios/extras')
  revalidatePath('/admin/extras')
}

export async function deletePartnerAddon(addonId: string) {
  const { partner } = await requirePartnerAccess('can_manage_addons')
  const service = createServiceClient()
  await service.from('addons').delete().eq('id', addonId).eq('partner_id', partner.id)
  revalidatePath('/socios/extras')
  revalidatePath('/admin/extras')
}
