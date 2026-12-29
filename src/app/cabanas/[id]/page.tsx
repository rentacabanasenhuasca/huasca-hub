import Link from 'next/link'
import Image from 'next/image'
import { notFound, redirect } from 'next/navigation'
import { createServiceClient } from '@/lib/supabase/service'
import { getCabinData, getCabinPreviewData } from '@/lib/cabin-data'
import { createClient as createSessionClient } from '@/lib/supabase/server'
import { ApproveButton } from '@/app/admin/socios/SociosControls'
import { parseGuestsFromParams, fitsProperty, guestsSummary } from '@/lib/occupancy'
import { getBookingQuote } from '@/lib/booking-quote'
import GuestPicker from '@/components/GuestPicker'
import DateRangePicker from '@/components/DateRangePicker'
import PhotoGallery from '@/components/PhotoGallery'
import SiteFooter from '@/components/SiteFooter'
import ScamNotice from '@/components/ScamNotice'
import TrackViewContent from '@/components/TrackViewContent'
import TrackedBookLink from '@/components/TrackedBookLink'
import type { Metadata } from 'next'
import { SITE_URL } from '@/lib/site'
import { todayInMexicoStr } from '@/lib/dates'
import { Suspense } from 'react'
import CabinAvailabilityCalendar from '@/components/CabinAvailabilityCalendar'
import { LANDINGS } from '@/lib/seo-landings'
import HuascaMap from '@/components/HuascaMap'
import { optimizedImage } from '@/lib/media'
import ShareCabinLink from '@/components/ShareCabinLink'
import { formatTime, LATEST_ARRIVAL, lateArrivalNote } from '@/lib/stay-times'
import { getSitePoints } from '@/lib/site-points-cache'
import { otherSites, formatDistance } from '@/lib/sites'
import { getLang } from '@/lib/i18n-server'
import { tr, withLang, langAlternates, pick, type Lang } from '@/lib/i18n'
import { localizedLanding } from '@/lib/seo-landings-en'

// Rasgo principal de la cabaña para el <title> y la descripción (lo que más
// se busca: jacuzzi, techo de cristal, chimenea).
function seoFeatures(name: string, description: string | null, amenities: string[], lang: Lang = 'es') {
  const has = (l: string) => amenities.some((a) => a.toLowerCase() === l.toLowerCase())
  const out: string[] = []
  if (has('Jacuzzi')) out.push(tr(lang, 'jacuzzi privado', 'private hot tub'))
  if (/glasshouse/i.test(name) || /techo de cristal/i.test(description ?? '')) out.push(tr(lang, 'techo de cristal', 'glass roof'))
  if (has('Chimenea interior')) out.push(tr(lang, 'chimenea', 'fireplace'))
  if (has('Fogata / fogatero')) out.push(tr(lang, 'fogata', 'firepit'))
  return out
}

function waLink(phone: string, text: string) {
  const digits = phone.replace(/[^\d]/g, '')
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

const ROOM_TYPE_LABELS: Record<string, string> = {
  recamara: 'Recámara',
  altillo_tapanco: 'Altillo / Tapanco', otro: 'Otro espacio',
}
const ROOM_TYPE_LABELS_EN: Record<string, string> = {
  recamara: 'Bedroom',
  altillo_tapanco: 'Loft', otro: 'Other space',
}
const BED_TYPE_LABELS_EN: Record<string, { singular: string; plural: string }> = {
  individual: { singular: 'single bed', plural: 'single beds' },
  matrimonial: { singular: 'double bed', plural: 'double beds' },
  queen: { singular: 'queen bed', plural: 'queen beds' },
  king: { singular: 'king bed', plural: 'king beds' },
  litera: { singular: 'bunk bed', plural: 'bunk beds' },
  cuna: { singular: 'crib', plural: 'cribs' }, sofa_cama: { singular: 'sofa bed', plural: 'sofa beds' },
}

const BED_TYPE_LABELS: Record<string, { singular: string; plural: string }> = {
  individual: { singular: 'individual', plural: 'individuales' },
  matrimonial: { singular: 'matrimonial', plural: 'matrimoniales' },
  queen: { singular: 'queen', plural: 'queen' },
  king: { singular: 'king', plural: 'king' },
  litera: { singular: 'litera', plural: 'literas' },
  cuna: { singular: 'cuna', plural: 'cunas' }, sofa_cama: { singular: 'sofá cama', plural: 'sofás cama' },
}

function bedLabel(bedType: string, quantity: number, lang: Lang = 'es') {
  if (lang === 'en') {
    const en = BED_TYPE_LABELS_EN[bedType]
    return `${quantity} ${quantity === 1 ? (en?.singular ?? bedType) : (en?.plural ?? bedType)}`
  }
  const labels = BED_TYPE_LABELS[bedType]
  const size = quantity === 1 ? (labels?.singular ?? bedType) : (labels?.plural ?? bedType)
  return `${quantity} cama${quantity === 1 ? '' : 's'} ${size}`
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const lang = await getLang()
  const cabin = await getCabinData(id)
  if (!cabin) return {}
  const property = cabin.property
  const cover = cabin.photos[0] ?? null
  const amenityLabels = ((cabin.propertyAmenities ?? []) as unknown as { amenities: { label: string } | { label: string }[] | null }[])
    .map((r) => (Array.isArray(r.amenities) ? r.amenities[0]?.label : r.amenities?.label))
    .filter((l): l is string => Boolean(l))
  const features = seoFeatures(property.name, property.description, amenityLabels, lang)

  const title =
    lang === 'en'
      ? features.length
        ? `${property.name}: cabin with ${features[0]} in Huasca de Ocampo, Mexico`
        : `${property.name}: cabin in Huasca de Ocampo, Mexico for ${property.capacity} guests`
      : features.length
        ? `${property.name}: cabaña con ${features[0]} en Huasca de Ocampo`
        : `${property.name}: cabaña en Huasca de Ocampo para ${property.capacity} personas`
  const featureText = features.length ? `, ${tr(lang, 'con', 'with')} ${features.join(', ')}` : ''
  const description =
    lang === 'en'
      ? `${property.name}, a forest cabin in Huasca de Ocampo, Hidalgo, Mexico, for up to ${property.capacity} guests${featureText}${property.pet_friendly ? '. Pet friendly' : ''}. From $${Number(property.weekday_price_mxn).toLocaleString('en-US')} MXN per night. Book direct with no fees.`
      : `${property.name}, cabaña en el bosque de Huasca de Ocampo, Hidalgo, para hasta ${property.capacity} huéspedes${featureText}${property.pet_friendly ? '. Pet friendly' : ''}. Desde $${Number(property.weekday_price_mxn).toLocaleString('es-MX')} MXN por noche. Reserva directo y sin comisiones.`

  return {
    title,
    description,
    alternates: langAlternates(lang, `/cabanas/${property.slug}`),
    openGraph: {
      title,
      description,
      url: withLang(lang, `/cabanas/${property.slug}`),
      images: cover?.url ? [{ url: cover.url }] : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: cover?.url ? [cover.url] : undefined,
    },
  }
}

export default async function CabanaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{
    checkin?: string
    checkout?: string
    guests?: string
    adults?: string
    children?: string
    infants?: string
    pets?: string
    vista?: string
  }>
}) {
  const { id } = await params
  const sp = await searchParams
  const { checkin, checkout } = sp
  const lang = await getLang()
  const t = (es: string, en: string) => tr(lang, es, en)
  const L = (href: string) => withLang(lang, href)
  const supabase = createServiceClient()

  // Ficha, fotos, amenidades y camas: en caché 60 s (ver src/lib/cabin-data.ts).
  let cabin = await getCabinData(id)

  // Vista previa (?vista=previa): solo el administrador puede ver una cabaña
  // que todavía no está publicada, para revisar el anuncio antes de aprobarlo.
  let preview: { partnerId: string | null; partnerState: string | null } | null = null
  if (!cabin && sp.vista === 'previa') {
    const session = await createSessionClient()
    const {
      data: { user },
    } = await session.auth.getUser()
    const { data: hostRow } = user
      ? await session.from('hosts').select('id').eq('user_id', user.id).maybeSingle()
      : { data: null }
    if (hostRow) {
      cabin = await getCabinPreviewData(id)
      if (cabin) {
        const { data: extra } = await supabase
          .from('properties')
          .select('partner_id, partner_state')
          .eq('id', cabin.property.id)
          .maybeSingle()
        preview = { partnerId: (extra?.partner_id as string | null) ?? null, partnerState: (extra?.partner_state as string | null) ?? null }
      }
    }
  }
  const property = cabin?.property ?? null

  if (!property) notFound()

  // URLs viejas compartidas con el UUID crudo siguen funcionando (arriba),
  // pero si alguien llega así lo mandamos a la URL bonita con el slug para
  // que eso sea lo que quede indexado y se comparta de aquí en adelante.
  if (!preview && property.slug !== id) redirect(L(`/cabanas/${property.slug}`))

  const { photos, propertyAmenities, propertyBeds, host } = cabin!

  // Lugar de la cabaña (sitio) y a qué distancia quedan los demás, para que
  // nadie rente dos cabañas pensando que están juntas cuando no.
  const siteName = ((property as { site_group?: string | null }).site_group ?? '').trim() || null
  const siteOthers = siteName ? otherSites(siteName, await getSitePoints()) : []

  // En el mapa de la página solo aparece esta cabaña (más los lugares de la zona).
  const mapCabins =
    property.lat != null && property.lng != null
      ? [
          {
            id: property.id as string,
            name: property.name as string,
            slug: property.slug as string,
            lat: Number(property.lat),
            lng: Number(property.lng),
            cover: photos[0]?.url ? optimizedImage(photos[0].url, 256) : null,
            price: property.weekday_price_mxn ? Number(property.weekday_price_mxn) : null,
          },
        ]
      : []

  // Camas agrupadas por espacio: "Recámara 1: 1 cama king, 1 cama individual".
  // Si solo hay una recámara se muestra como "Recámara" a secas.
  const bedRows = (propertyBeds ?? []) as { room_type: string; room_number: number | null; bed_type: string; quantity: number }[]
  const roomNumbers = new Set(bedRows.filter((b) => b.room_type === 'recamara').map((b) => b.room_number ?? 0))
  const bedsByRoom = new Map<string, string[]>()
  for (const b of bedRows) {
    const key =
      b.room_type === 'recamara' && b.room_number && roomNumbers.size > 1
        ? `${t('Recámara', 'Bedroom')} ${b.room_number}`
        : ((lang === 'en' ? ROOM_TYPE_LABELS_EN : ROOM_TYPE_LABELS)[b.room_type] ?? b.room_type)
    const list = bedsByRoom.get(key) ?? []
    list.push(bedLabel(b.bed_type, b.quantity, lang))
    bedsByRoom.set(key, list)
  }

  const guests = parseGuestsFromParams(sp)
  if (!sp.adults && !sp.guests) guests.adults = property.base_occupancy || guests.adults
  const hasSearch = Boolean(checkin && checkout && checkout > checkin)
  // "Solo por WhatsApp": se anuncia pero no se cotiza ni se paga en línea;
  // el huésped pregunta disponibilidad por WhatsApp.
  const whatsappOnly = property.booking_mode === 'whatsapp'
  // Calendario escondido (p. ej. aún no configurado): no se muestra la
  // disponibilidad ni se tachan días en el selector de fechas.
  const hideCalendar = Boolean((property as { hide_calendar?: boolean | null }).hide_calendar)

  let total: number | null = null
  let nights: string[] = []
  let minNightsRequired = property.min_nights
  let isFree = true
  let minNightsOk = true
  let minGuestsCharged: number | null = null
  let petFee = 0

  // Noches ocupadas de los próximos 12 meses, para el calendario de la cabaña.
  const availabilityStart = todayInMexicoStr()
  const availabilityEnd = (() => {
    const d = new Date(`${availabilityStart}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + 365)
    return d.toISOString().slice(0, 10)
  })()
  // Se lanza ya (en paralelo con la cotización) y se espera más abajo.
  const availabilityPromise = Promise.resolve(
    supabase
      .from('blocked_dates')
      .select('date')
      .eq('property_id', property.id)
      .gte('date', availabilityStart)
      .lte('date', availabilityEnd)
  )

  if (hasSearch && !whatsappOnly) {
    const quote = await getBookingQuote(supabase, property, checkin!, checkout!, guests)
    nights = quote.nights
    total = quote.total
    minNightsRequired = quote.minNightsRequired
    minNightsOk = quote.minNightsOk
    isFree = quote.isFree
    minGuestsCharged = quote.minGuestsCharged
    petFee = quote.petFee
  }

  const fitsGuests = fitsProperty(property, guests)
  const { data: availabilityBlocked } = await availabilityPromise

  const amenityGroups = new Map<string, string[]>()
  for (const pa of (propertyAmenities ?? []) as unknown as {
    description: string | null
    description_en?: string | null
    amenities: { label: string; label_en?: string | null; category: string } | null
  }[]) {
    if (!pa.amenities) continue
    const list = amenityGroups.get(pa.amenities.category) ?? []
    const amenityLabel = pick(lang, pa.amenities.label, pa.amenities.label_en)
    const amenityNote = pick(lang, pa.description, pa.description_en)
    list.push(amenityNote ? `${amenityLabel} (${amenityNote})` : amenityLabel)
    amenityGroups.set(pa.amenities.category, list)
  }

  const waText =
    lang === 'en'
      ? whatsappOnly
        ? `Hi, I’d like to know if ${property.name} is available${hasSearch ? ` from ${checkin} to ${checkout} for ${guestsSummary(guests, 'en')}` : ''}.`
        : `Hi, I’m interested in booking ${property.name}${hasSearch ? ` from ${checkin} to ${checkout} for ${guestsSummary(guests, 'en')}` : ''}.`
      : whatsappOnly
        ? `Hola, quiero saber si ${property.name} está disponible${
            hasSearch ? ` del ${checkin} al ${checkout} para ${guestsSummary(guests)}` : ''
          }.`
        : `Hola, me interesa reservar ${property.name}${
            hasSearch ? ` del ${checkin} al ${checkout} para ${guestsSummary(guests)}` : ''
          }.`
  const description = pick(lang, property.description, (property as { description_en?: string | null }).description_en)

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'LodgingBusiness',
    name: property.name,
    description: description || undefined,
    url: `${SITE_URL}${L(`/cabanas/${property.slug}`)}`,
    image: (photos ?? []).map((p) => p.url),
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Huasca de Ocampo',
      addressRegion: 'Hidalgo',
      addressCountry: 'MX',
    },
    petsAllowed: property.pet_friendly,
    numberOfRooms: property.bedrooms,
    amenityFeature: [...amenityGroups.values()].flat().slice(0, 40).map((label) => ({
      '@type': 'LocationFeatureSpecification',
      name: label,
      value: true,
    })),
    occupancy: { '@type': 'QuantitativeValue', maxValue: property.capacity },
    priceRange: `$${property.weekday_price_mxn} - $${property.weekend_price_mxn} MXN`,
    // Precio "desde" como oferta: así la IA puede citar cuánto cuesta.
    ...(property.weekday_price_mxn
      ? {
          makesOffer: {
            '@type': 'Offer',
            url: `${SITE_URL}${L(`/cabanas/${property.slug}`)}`,
            priceCurrency: 'MXN',
            price: Number(property.weekday_price_mxn),
            priceSpecification: {
              '@type': 'UnitPriceSpecification',
              price: Number(property.weekday_price_mxn),
              priceCurrency: 'MXN',
              unitText: t('noche (desde)', 'night (from)'),
            },
          },
        }
      : {}),
    containedInPlace: { '@type': 'Place', name: 'Huasca de Ocampo, Hidalgo, México' },
  }

  return (
    <div className="font-body min-h-full bg-[#f8f6f1] text-navy-deep">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: t('Cabañas en Huasca de Ocampo', 'Cabins in Huasca de Ocampo'), item: `${SITE_URL}${L('/')}` },
              { '@type': 'ListItem', position: 2, name: property.name, item: `${SITE_URL}${L(`/cabanas/${property.slug}`)}` },
            ],
          }),
        }}
      />
      <header className="sticky top-0 z-30 border-b border-stone/15 bg-[#f8f6f1]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-4 px-5 py-2 md:px-10">
          <Link href={L('/')} className="flex items-center gap-3" aria-label="Huasca Retreats">
            <Image src="/logo.png" alt="Huasca Retreats" width={800} height={750} className="h-12 w-auto md:h-14" />
            <span className="font-poster hidden text-lg sm:block">Huasca Retreats</span>
          </Link>
          <nav aria-label={t('Principal', 'Main')} className="flex items-center gap-5 text-[15px] font-medium">
            <Link href={L('/#resultados')} className="hidden hover:underline underline-offset-8 sm:inline">{t('Todas las cabañas', 'All cabins')}</Link>
            <a href="#reservar" className="rounded-md border-[1.5px] border-navy-deep px-4 py-2 font-semibold transition hover:bg-navy-deep hover:text-cream">
              {t('Reservar', 'Book')}
            </a>
          </nav>
        </div>
      </header>
      {preview && (
        <div className="border-b border-gold/40 bg-[#fff6df]">
          <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm md:px-10">
            <p>
              <strong>Vista previa.</strong> Así verá el huésped este anuncio. Todavía no está publicado y solo tú lo puedes ver.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link href={`/admin/propiedades/${property.id}`} className="rounded-full border border-navy-deep/30 px-4 py-1.5 text-xs font-medium hover:bg-navy-deep/5">
                Editar fotos y datos
              </Link>
              {preview.partnerId && preview.partnerState === 'review' && <ApproveButton propertyId={property.id as string} />}
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-[1240px] px-5 pt-8 pb-16 md:px-10 md:pt-10 md:pb-24">
        <TrackViewContent id={property.id} name={property.name} price={property.weekday_price_mxn} />
        <PhotoGallery
          photos={photos ?? []}
          alt={t(`${property.name}, cabaña en Huasca de Ocampo`, `${property.name}, cabin in Huasca de Ocampo`)}
          forSale={Boolean(property.for_sale)}
        />

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[auto_auto_1fr] lg:gap-x-16 lg:gap-y-10">
          <div className="lg:col-start-1 lg:row-start-1">
            <h1 className="font-poster text-[clamp(40px,5vw,64px)] leading-[0.95]">{property.name}</h1>
            {property.admin_rating ? (
              <p className="mt-3 text-[15px] font-semibold">
                <span className="text-gold">★</span> {Number(property.admin_rating).toFixed(1)}{' '}
                <span className="font-normal text-[#6f6d5c]">{t('calificación Huasca Retreats', 'Huasca Retreats rating')}</span>
              </p>
            ) : null}
            <p className="mt-4 text-lg text-[#6f6d5c]">
              {t(
                `Hasta ${property.capacity} huéspedes, ${property.bedrooms} recámaras, ${property.beds} camas y ${property.bathrooms} baños.`,
                `Up to ${property.capacity} guests, ${property.bedrooms} ${Number(property.bedrooms) === 1 ? 'bedroom' : 'bedrooms'}, ${property.beds} ${Number(property.beds) === 1 ? 'bed' : 'beds'} and ${Number(property.bathrooms)} ${Number(property.bathrooms) === 1 ? 'bathroom' : 'bathrooms'}.`
              )}
            </p>
            {property.pet_friendly ? (
              <p className="mt-3 inline-block rounded-full bg-[#e6efe3] px-3 py-1 text-[15px] font-semibold text-[#2f5a2a]">
                {t('🐾 Acepta mascotas', '🐾 Pets welcome')}
                {Number(property.pet_fee_mxn ?? 0) > 0
                  ? t(` · $${Number(property.pet_fee_mxn).toLocaleString('es-MX')} por mascota por estancia`, ` · $${Number(property.pet_fee_mxn).toLocaleString('en-US')} MXN per pet per stay`)
                  : t(' · sin costo', ' · no fee')}
              </p>
            ) : (
              <p className="mt-3 inline-block rounded-full border border-burnt-orange/40 bg-burnt-orange/10 px-3 py-1 text-[15px] font-semibold text-burnt-orange">
                {t('🚫 No se aceptan mascotas', '🚫 No pets allowed')}
              </p>
            )}

            <p className="mt-3 text-[15px] text-[#4f4d40]">
              🕒 {t('Entrada de ', 'Check-in from ')}
              <strong>{formatTime((property.check_in_time as string | null) ?? '15:00', lang)}</strong>
              {t(' a ', ' to ')}
              <strong>{formatTime(LATEST_ARRIVAL, lang)}</strong>
              {t(' · Salida a las ', ' · Check-out by ')}
              <strong>{formatTime((property.check_out_time as string | null) ?? '10:00', lang)}</strong>
            </p>
            <p className="mt-1 text-[14px] text-[#6f6d5c]">{lateArrivalNote(lang === 'en' ? 'en' : 'es')}</p>

            {siteName && (
              <div className="mt-3 rounded-lg border border-[#e6e0d3] bg-white px-4 py-3 text-[15px] leading-snug text-[#4f4d40]">
                <p>
                  📍 {t('Esta cabaña está en ', 'This cabin is at ')}
                  <strong>{siteName}</strong>.{' '}
                  <a href="#ubicacion" className="font-semibold text-navy-deep underline underline-offset-4">{t('Ver mapa', 'See map')}</a>
                </p>
                {siteOthers.length > 0 && (
                  <p className="mt-1 text-[14px] text-[#6f6d5c]">
                    {t(
                      'Nuestras cabañas están en varios lugares de Huasca. Si van a rentar más de una para estar juntos, elijan cabañas de ',
                      'Our cabins are in several places around Huasca. If you are booking more than one to stay together, choose cabins at '
                    )}
                    <strong>{siteName}</strong>
                    {t('. Otros lugares: ', '. Other places: ')}
                    {siteOthers.map((o) => `${o.site} (${formatDistance(o.km, lang === 'en')})`).join(', ')}.
                  </p>
                )}
              </div>
            )}

            <ShareCabinLink title={property.name} en={lang === 'en'} className="mt-4" />

            {bedsByRoom.size > 0 && (
              <div className="mt-3 space-y-0.5 text-[15px] text-[#6f6d5c]">
                {[...bedsByRoom.entries()].map(([room, list]) => (
                  <p key={room}>
                    {room}: {list.join(', ')}
                  </p>
                ))}
              </div>
            )}

          </div>

          {/* En celular: título → calendario → cuadro de fechas, huéspedes y
              reservar → descripción. En computadora el cuadro va a la
              derecha (fijo) y el calendario queda debajo del título. */}
          {!hideCalendar && (
          <div className="lg:col-start-1 lg:row-start-2">
            {/* Todas las cabañas muestran su disponibilidad sincronizada,
                incluidas las que se reservan por WhatsApp. */}
            <div id="disponibilidad" className="scroll-mt-24">
              <h2 className="font-poster mb-6 text-[clamp(30px,3.4vw,40px)] leading-none">{t('Fechas libres', 'Open dates')}</h2>
              {whatsappOnly && (
                <p className="-mt-2 mb-4 text-[15px] text-[#6f6d5c]">
                  {t('Elige tus fechas libres en el calendario y te confirmamos por WhatsApp.', 'Pick open dates on the calendar and we’ll confirm on WhatsApp.')}
                </p>
              )}
              <div className="rounded-lg border border-[#e6e0d3] bg-white p-4 sm:p-6">
                <Suspense fallback={null}>
                  <CabinAvailabilityCalendar
                    blockedDates={(availabilityBlocked ?? []).map((b) => b.date)}
                    today={availabilityStart}
                    windowEnd={availabilityEnd}
                    checkin={hasSearch ? checkin : undefined}
                    checkout={hasSearch ? checkout : undefined}
                  />
                </Suspense>
              </div>
            </div>
          </div>
          )}

          <div id="reservar" className="h-fit scroll-mt-24 rounded-lg border border-[#e6e0d3] bg-white p-5 sm:p-7 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:sticky lg:top-24">
            <ScamNotice phone={host?.phone ?? null} compact />
            {whatsappOnly && (
              <div className="mb-4">
                <p className="text-navy-deep">
                  <span className="text-sm text-stone">{t('Desde ', 'From ')}</span>
                  <span className="text-xl font-semibold">${Math.round(Number(property.weekday_price_mxn)).toLocaleString('es-MX')}</span>
                  <span className="text-sm text-stone">{t(' MXN por noche', ' MXN per night')}</span>
                </p>
                <p className="text-xs text-stone mt-1">{t('Esta cabaña se reserva directo por WhatsApp: pon tus fechas y pregúntanos por disponibilidad.', 'This cabin is booked directly via WhatsApp: add your dates and ask us about availability.')}</p>
              </div>
            )}
            {!whatsappOnly && !hasSearch && (
              <p className="mb-4 text-navy-deep">
                <span className="text-sm text-stone">{t('Desde ', 'From ')}</span>
                <span className="text-xl font-semibold">${Math.round(Number(property.weekday_price_mxn)).toLocaleString('es-MX')}</span>
                <span className="text-sm text-stone">{t(' MXN por noche', ' MXN per night')}</span>
                <span className="mt-1 block text-xs text-stone">{t('Elige tus fechas para ver el precio total.', 'Pick your dates to see the total price.')}</span>
              </p>
            )}
            <form method="get" className="space-y-3">
              {/* key: al elegir fechas en el calendario de "Fechas libres" la
                  URL cambia y este cuadro se vuelve a crear con las nuevas. */}
              <DateRangePicker
                key={`${checkin ?? ''}|${checkout ?? ''}`}
                defaultCheckin={checkin}
                defaultCheckout={checkout}
                blockedDates={hideCalendar ? [] : (availabilityBlocked ?? []).map((b) => b.date)}
              />
              <label className="block">
                <span className="block text-xs font-medium text-stone mb-1">{t('Huéspedes', 'Guests')}</span>
                <GuestPicker defaultGuests={guests} petsAllowed={property.pet_friendly} />
                <span className="mt-1.5 block text-xs text-stone">
                  {t(
                    'Indica el número total de personas. El precio varía según cuántas sean, y si llegan más de las reservadas podría haber cargos extra o problemas con tu reserva.',
                    'Enter the total number of guests. The price depends on how many there are, and if more people arrive than booked there may be extra charges or issues with your booking.'
                  )}
                </span>
              </label>
              {/* Si ya hay una búsqueda con resultado, el total y el botón de
                  "Reservar y pagar" de abajo ya son el CTA principal — este
                  botón queda solo para volver a calcular si cambian fechas o
                  huéspedes, así que se ve secundario en vez de duplicar el
                  mismo llamado a la acción. */}
              <button
                type="submit"
                className={
                  hasSearch
                    ? 'w-full rounded-md border-[1.5px] border-navy-deep px-4 py-3 text-sm font-semibold text-navy-deep hover:bg-navy-deep hover:text-cream transition'
                    : 'w-full rounded-md bg-gold px-4 py-3 text-base font-semibold text-navy-deep hover:bg-gold-light transition'
                }
              >
                {hasSearch ? t('Actualizar fechas', 'Update dates') : whatsappOnly ? t('Agregar fechas al mensaje', 'Add dates to the message') : t('Ver precio', 'See price')}
              </button>
            </form>

            {hasSearch && !whatsappOnly && (
              <div className="mt-5 pt-5 border-t border-stone/10 text-sm">
                {!isFree ? (
                  <p className="text-burnt-orange">
                    {t('Esta cabaña ya no está disponible para esas fechas.', 'This cabin is no longer available on those dates.')}
                  </p>
                ) : guests.pets > 0 && !property.pet_friendly ? (
                  <p className="font-semibold text-burnt-orange">
                    {t('🚫 Esta cabaña no acepta mascotas. Quita la mascota o busca una cabaña pet friendly.', '🚫 This cabin does not allow pets. Remove the pet or look for a pet-friendly cabin.')}
                  </p>
                ) : !fitsGuests ? (
                  <p className="text-burnt-orange">
                    {t(`Esta cabaña admite hasta ${property.capacity} huéspedes.`, `This cabin sleeps up to ${property.capacity} guests.`)}
                  </p>
                ) : !minNightsOk ? (
                  <p className="text-burnt-orange">
                    {t(`Estas fechas requieren mínimo ${minNightsRequired} noches.`, `These dates require a minimum of ${minNightsRequired} nights.`)}
                  </p>
                ) : (
                  <>
                    <div className="flex justify-between text-stone">
                      <span>
                        {nights.length} {nights.length === 1 ? t('noche', 'night') : t('noches', 'nights')} · {guestsSummary(guests, lang)}
                      </span>
                    </div>
                    <div className="flex justify-between text-navy-deep font-semibold text-lg mt-1.5">
                      <span>Total</span>
                      <span>${Math.round(total ?? 0).toLocaleString('es-MX')} MXN</span>
                    </div>
                    {minGuestsCharged && (
                      <p className="mt-1 text-xs text-stone">
                        {t(`En estas fechas la tarifa mínima es para ${minGuestsCharged} personas; el total ya lo incluye.`, `On these dates the minimum rate is for ${minGuestsCharged} guests; the total already includes it.`)}
                      </p>
                    )}
                    {petFee > 0 && (
                      <p className="mt-1 text-xs text-stone">{t(`Incluye $${Math.round(petFee).toLocaleString('es-MX')} por mascota${guests.pets === 1 ? '' : 's'}.`, `Includes $${Math.round(petFee).toLocaleString('en-US')} MXN for ${guests.pets === 1 ? 'your pet' : 'your pets'}.`)}</p>
                    )}
                    <TrackedBookLink
                      href={L(`/cabanas/${property.slug}/reservar?checkin=${checkin}&checkout=${checkout}&adults=${guests.adults}&children=${guests.children}&infants=${guests.infants}&pets=${guests.pets}`)}
                      className="mt-4 block w-full rounded-md bg-gold px-4 py-3 text-center text-base font-semibold text-navy-deep transition hover:bg-gold-light"
                      propertyId={property.id}
                      value={total ?? 0}
                    >
                      {t('Reservar y pagar', 'Book and pay')}
                    </TrackedBookLink>
                  </>
                )}
              </div>
            )}

            <div className="mt-5 pt-5 border-t border-stone/10">
              {host?.phone ? (
                <a
                  href={waLink(host.phone, waText)}
                  target="_blank" rel="noopener noreferrer"
                  className={
                    whatsappOnly
                      ? 'block text-center w-full rounded-md bg-[#25D366] px-4 py-3 text-sm font-semibold text-white hover:opacity-90 transition'
                      : 'block text-center w-full rounded-md bg-navy-deep px-4 py-3 text-sm font-semibold text-cream hover:bg-navy transition'
                  }
                >
                  {whatsappOnly ? t('Consultar disponibilidad por WhatsApp', 'Ask about availability on WhatsApp') : t('Preguntar / reservar por WhatsApp', 'Ask / book via WhatsApp')}
                </a>
              ) : host?.email ? (
                <a
                  href={`mailto:${host.email}?subject=${encodeURIComponent(t('Reserva ', 'Booking ') + property.name)}&body=${encodeURIComponent(waText)}`}
                  className="block w-full rounded-md bg-navy-deep px-4 py-3 text-center text-sm font-semibold text-cream transition hover:bg-navy"
                >
                  {t('Preguntar / reservar por correo', 'Ask / book by email')}
                </a>
              ) : null}
              {!whatsappOnly && (
                <p className="text-xs text-stone text-center mt-2.5">
                  {t('Paga en línea de forma segura con tarjeta, o escríbenos si tienes dudas.', 'Pay securely online by card, or message us if you have questions.')}
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-start-1 lg:row-start-3">
            {description && (
              <p className="max-w-[38em] whitespace-pre-line text-lg leading-[1.75] text-[#4f4d40]">
                {description}
              </p>
            )}

            {amenityGroups.size > 0 && (
              <div className="mt-14">
                <h2 className="font-poster mb-6 text-[clamp(30px,3.4vw,40px)] leading-none">{t('Qué hay aquí', 'What this place offers')}</h2>
                <ul className="grid gap-x-10 sm:grid-cols-2">
                  {[...amenityGroups.values()].flat().map((label, i) => (
                    <li key={i} className="border-b border-[#ddd6c8] py-3 text-[15px]">
                      {label}
                    </li>
                  ))}
                  <li className={`border-b border-[#ddd6c8] py-3 text-[15px] font-semibold ${property.pet_friendly ? 'text-[#2f5a2a]' : 'text-burnt-orange'}`}>
                    {property.pet_friendly ? t('🐾 Se aceptan mascotas', '🐾 Pets welcome') : t('🚫 No se aceptan mascotas', '🚫 No pets allowed')}
                  </li>
                </ul>
              </div>
            )}

            {property.lat != null && property.lng != null && (
              <div id="ubicacion" className="mt-14 scroll-mt-24">
                <h2 className="font-poster mb-3 text-[clamp(30px,3.4vw,40px)] leading-none">{t('Dónde está', 'Where it is')}</h2>
                <p className="mb-5 text-[15px] text-[#6f6d5c]">
                  {siteName && (
                    <>
                      {t('Está en ', 'It is at ')}
                      <strong>{siteName}</strong>
                      {'. '}
                    </>
                  )}
                  {t('A unos minutos del centro de Huasca. Toca los puntos del mapa para ver qué hay cerca.', 'A few minutes from downtown Huasca. Tap the map points to see what’s nearby.')}{' '}
                  <a href={`https://www.google.com/maps/dir/?api=1&destination=${property.lat},${property.lng}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-navy-deep underline underline-offset-4">
                    {t('Cómo llegar en Google Maps', 'Directions in Google Maps')}
                  </a>
                </p>
                <HuascaMap cabins={mapCabins} focusSlug={property.slug} height={380} />
              </div>
            )}

            <div className="mt-14 space-y-1.5 border-t border-[#ddd6c8] pt-8 text-[15px] text-[#6f6d5c]">
              <p>
                {t(
                  `Estancia mínima: ${property.min_nights} noche(s)${property.max_nights ? ` · máxima ${property.max_nights}` : ''}`,
                  `Minimum stay: ${property.min_nights} ${property.min_nights === 1 ? 'night' : 'nights'}${property.max_nights ? ` · maximum ${property.max_nights}` : ''}`
                )}
              </p>
              <p>
                {t('Política de cancelación:', 'Cancellation policy:')}{' '}
                {property.cancellation_policy === 'flexible'
                  ? 'flexible'
                  : property.cancellation_policy === 'estricta'
                    ? t('estricta', 'strict')
                    : t('moderada', 'moderate')}{' '}
                <Link href={L('/politicas')} className="underline underline-offset-2">{t('Ver políticas', 'See policies')}</Link>
              </p>
              {property.max_children != null && (
                <p>{t(`Máximo ${property.max_children} niños (desde 3 años, cuentan como huésped).`, `Maximum ${property.max_children} children (ages 3+, they count as guests).`)}</p>
              )}
              {property.google_maps_link && (
                <p>
                  <a href={property.google_maps_link} target="_blank" rel="noopener noreferrer" className="font-semibold text-navy-deep underline underline-offset-4">
                    {t('Ver ubicación en Google Maps', 'See location in Google Maps')}
                  </a>
                </p>
              )}
            </div>
          </div>

        </div>

        <section className="mt-20">
          <h2 className="font-poster mb-6 text-[clamp(30px,3.4vw,40px)] leading-none">{t('Más cabañas en Huasca', 'More cabins in Huasca')}</h2>
          <div className="flex flex-wrap gap-2">
            {LANDINGS.map((l) => localizedLanding(lang, l)).map((l) => (
              <Link
                key={l.slug}
                href={L(`/${l.slug}`)}
                className="rounded-full border border-[#d6cdbb] px-4 py-2 text-sm font-medium transition hover:border-navy-deep"
              >
                {l.label}
              </Link>
            ))}
          </div>
        </section>
      </main>

      <SiteFooter className="" />
    </div>
  )
}
