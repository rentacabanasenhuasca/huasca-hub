// Dónde NO aplica el regalo de cumpleaños: en las cabañas de socios.
import type { SupabaseClient } from '@supabase/supabase-js'

// Cabañas de socias que no están en el programa de socios (no tienen
// partner_id), así que hay que nombrarlas aquí.
const PARTNER_OWNED_PROPERTY_IDS = new Set([
  'b5bffe48-903d-4819-8526-1711bc996c6f', // Casa La Fe (Alma)
  '608bcc7c-1cb4-4259-bc16-462e9a139cae', // Casa Huasca (Angie)
])

export function birthdayGiftApplies(property: { id: string; partner_id: string | null }) {
  return !property.partner_id && !PARTNER_OWNED_PROPERTY_IDS.has(property.id)
}

// Cabañas publicadas del anfitrión donde sí sirve el código de cumpleaños.
export async function birthdayProperties(supabase: SupabaseClient, hostId: string) {
  const { data, error } = await supabase
    .from('properties')
    .select('id, name, partner_id')
    .eq('host_id', hostId)
    .is('partner_id', null)
    .eq('status', 'published')
    .order('name')
  if (error) throw new Error(error.message)
  return ((data ?? []) as { id: string; name: string; partner_id: string | null }[]).filter(birthdayGiftApplies)
}
