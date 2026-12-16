import { notFound } from 'next/navigation'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { requireHost } from '@/lib/hosts'
import PropertyForm, { type BedRecord } from '../PropertyForm'
import { updateProperty, deleteProperty, duplicateProperty } from '../actions'
import ConfirmSubmitButton from '@/components/ConfirmSubmitButton'
import IcalSources from './IcalSources'
import EmailTemplates from './EmailTemplates'
import ShareCabinLink from '@/components/ShareCabinLink'
import { SITE_URL } from '@/lib/site'

export default async function EditarPropiedadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ error?: string }>
}) {
  const { id } = await params
  const { error: pageError } = await searchParams
  const host = await requireHost()
  const supabase = await createClient()

  const { data: property } = await supabase
    .from('properties')
    .select('*')
    .eq('id', id)
    .eq('host_id', host.id)
    .maybeSingle()

  if (!property) notFound()

  // Nombres de sitio ya usados, para elegirlos al escribir.
  const { data: siteRows } = await supabase.from('properties').select('site_group').eq('host_id', host.id).not('site_group', 'is', null)
  const siteGroups = [...new Set((siteRows ?? []).map((r) => String(r.site_group)).filter(Boolean))].sort()

  const [{ data: amenities }, { data: propertyAmenities }, { data: photos }, { data: beds }, { data: icalSources }, { data: emailTemplates }] =
    await Promise.all([
      supabase.from('amenities').select('id, category, label, sort_order').order('category').order('sort_order'),
      supabase.from('property_amenities').select('amenity_id, description').eq('property_id', id),
      supabase
        .from('property_photos')
        .select('url, category, description')
        .eq('property_id', id)
        .order('sort_order'),
      supabase
        .from('property_beds')
        .select('room_type, room_number, bed_type, quantity')
        .eq('property_id', id)
        .order('sort_order'),
      supabase
        .from('ical_sources')
        .select('id, label, platform, ical_url_import, last_synced_at')
        .eq('property_id', id)
        .order('label'),
      supabase
        .from('email_templates')
        .select('id, name, recipient_type, recipient_emails, subject, body, enabled')
        .eq('property_id', id)
        .order('created_at'),
    ])

  const selectedAmenities = Object.fromEntries(
    (propertyAmenities ?? []).map((pa) => [pa.amenity_id, pa.description])
  )

  const boundUpdate = updateProperty.bind(null, id)
  const boundDelete = deleteProperty.bind(null, id)
  // No usamos .bind aquí como con boundDelete: duplicateProperty puede
  // devolver { error } cuando falla, y el action de un <form> debe regresar
  // void | Promise<void> — este wrapper descarta ese valor para cumplir el
  // tipo (el error, si ocurre, simplemente no se refleja en la UI por ahora).
  async function boundDuplicate() {
    'use server'
    await duplicateProperty(id)
  }

  const hdrs = await headers()
  const requestHost = hdrs.get('host') ?? 'localhost:3000'
  const protocol = hdrs.get('x-forwarded-proto') ?? (requestHost.startsWith('localhost') ? 'http' : 'https')
  const exportUrl = `${protocol}://${requestHost}/api/ical/${id}`

  return (
    <div>
      {pageError === 'reservas' && (
        <p className="mb-4 rounded-lg border border-burnt-orange/30 bg-burnt-orange/10 px-4 py-3 text-sm text-burnt-orange">
          No se puede eliminar: esta propiedad tiene reservas confirmadas por venir. Cancélalas o muévelas a otra cabaña desde el calendario y vuelve a intentarlo.
        </p>
      )}
      {pageError === 'archivar' && (
        <p className="mb-4 rounded-lg border border-burnt-orange/30 bg-burnt-orange/10 px-4 py-3 text-sm text-burnt-orange">
          No se pudo eliminar la propiedad. Intenta de nuevo.
        </p>
      )}
      {property.archived_at && (
        <p className="mb-4 rounded-lg border border-stone/20 bg-cream px-4 py-3 text-sm text-stone">
          Esta propiedad está eliminada (archivada): no aparece en el admin ni en el sitio.
        </p>
      )}
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-navy-deep">{property.name}</h1>
        <div className="flex items-center gap-4">
          <form action={boundDuplicate}>
            <button type="submit" className="text-sm text-gold hover:underline">
              Duplicar propiedad
            </button>
          </form>
          <form action={boundDelete}>
          <ConfirmSubmitButton
            confirmMessage={`¿Seguro que quieres eliminar "${property.name}"? Dejará de aparecer en el admin, el calendario y el sitio. Su historial de reservas y sus fotos se conservan.`}
            className="text-sm text-burnt-orange hover:underline"
          >
            Eliminar propiedad
          </ConfirmSubmitButton>
        </form>
        </div>
      </div>
      {property.status === 'published' && property.slug && (
        <div className="mb-6 rounded-xl border border-stone/15 bg-white p-4">
          <p className="mb-2 text-sm text-stone">
            Link de la cabaña:{' '}
            <a href={`/cabanas/${property.slug}`} target="_blank" rel="noopener noreferrer" className="text-gold underline underline-offset-2">
              {`${SITE_URL}/cabanas/${property.slug}`}
            </a>
          </p>
          <ShareCabinLink
            url={`${SITE_URL}/cabanas/${property.slug}`}
            title={property.name}
            extraLinks={[{ label: '🇺🇸 Copiar link en inglés', url: `${SITE_URL}/en/cabanas/${property.slug}` }]}
          />
        </div>
      )}
      <PropertyForm
        action={boundUpdate}
        amenities={amenities ?? []}
        property={property}
        selectedAmenities={selectedAmenities}
        photos={photos ?? []}
        beds={(beds ?? []) as BedRecord[]}
        submitLabel="Guardar cambios"
        siteGroups={siteGroups}
      />

      <div className="mt-6">
        <IcalSources propertyId={id} sources={icalSources ?? []} exportUrl={exportUrl} />
      </div>

      <div className="mt-6">
        <EmailTemplates propertyId={id} templates={emailTemplates ?? []} />
      </div>
    </div>
  )
}
