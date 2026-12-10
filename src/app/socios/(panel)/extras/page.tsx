import { requirePartnerAccess, mxn, PARTNER_FEE_PCT } from '@/lib/partners'
import { createServiceClient } from '@/lib/supabase/service'
import PartnerExtras from './PartnerExtras'

export const dynamic = 'force-dynamic'

export default async function SociosExtrasPage() {
  const { partner } = await requirePartnerAccess('can_manage_addons')
  const service = createServiceClient()

  const [{ data: addons }, { data: cabins }] = await Promise.all([
    service
      .from('addons')
      .select('id, name, description, partner_price_mxn, unit, max_quantity, photo_url, active, review_state, addon_properties(property_id)')
      .eq('partner_id', partner.id)
      .order('created_at'),
    service
      .from('properties')
      .select('id, name, partner_fee_pct')
      .eq('partner_id', partner.id)
      .neq('partner_state', 'removed')
      .order('created_at'),
  ])

  const feePct = Number(cabins?.[0]?.partner_fee_pct ?? PARTNER_FEE_PCT)

  // OJO: aquí nunca se muestra el precio que paga el huésped (con el margen
  // de Huasca Retreats), solo el precio del socio y lo que recibe.
  const list = (addons ?? []).map((a) => ({
    id: a.id,
    name: a.name,
    description: a.description,
    price: Number(a.partner_price_mxn ?? 0),
    unit: a.unit as 'flat' | 'per_unit',
    max_quantity: a.max_quantity,
    photo_url: a.photo_url,
    active: a.active,
    in_review: a.review_state === 'en_revision',
    property_ids: ((a.addon_properties as { property_id: string }[] | null) ?? []).map((r) => r.property_id),
  }))

  return (
    <div>
      <h1 className="text-xl font-semibold text-navy-deep">Mis extras</h1>
      <p className="mt-1 text-sm text-stone">
        Ofrece cosas adicionales que el huésped puede agregar al reservar: kit de bienvenida, desayuno, decoración,
        leña, masaje… Tú pones tu precio y lo recibes completo (a los extras no se les cobra comisión), junto con el pago de la
        reserva. Tú te encargas de tenerlo listo para la llegada del huésped.
      </p>
      <p className="mt-2 text-xs text-stone">
        Cada extra nuevo lo revisamos antes de publicarlo. Solo se ofrece en reservas hechas con al menos 2 días de
        anticipación, para que te dé tiempo de prepararlo. Ejemplo: si tu precio es {mxn(1000)}, recibes {mxn(1000)}. También puedes agregar extras a una reserva ya hecha desde Inicio → Reservas → “+ Agregar extra”.
      </p>
      {(cabins ?? []).length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-stone/30 bg-white p-8 text-center text-sm text-stone">
          Primero registra una cabaña; después puedes agregarle extras.
        </div>
      ) : (
        <PartnerExtras addons={list} cabins={(cabins ?? []).map((c) => ({ id: c.id, name: c.name }))} feePct={0} />
      )}
    </div>
  )
}
