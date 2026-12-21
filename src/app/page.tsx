import Link from 'next/link'
import Image from 'next/image'
import { createServiceClient } from '@/lib/supabase/service'
import { getHomeCatalog } from '@/lib/home-catalog'
import { recomputeCalendarRange, nightsBetween, isWeekendNight } from '@/lib/calendar'
import { parseGuestsFromParams, fitsProperty, occupantsFor, guestsSummary, type GuestCounts } from '@/lib/occupancy'
import { splitGuests, usefulCombos } from '@/lib/group-split'
import CompactSearchForm from '@/components/CompactSearchForm'
import HeroSearchForm from '@/components/HeroSearchForm'
import ScrollHeader from '@/components/ScrollHeader'
import ShareSearchLink from '@/components/ShareSearchLink'
import ScrollToResults from '@/components/ScrollToResults'
import PublicAvailabilityGrid from '@/components/PublicAvailabilityGrid'
import HeroCarousel from '@/components/HeroCarousel'
import ForSaleBadge from '@/components/ForSaleBadge'
import SiteFooter from '@/components/SiteFooter'
import HuascaMap, { type MapCabin } from '@/components/HuascaMap'
import { ambientFromCabins, resolveHomepagePhotos } from '@/lib/homepage-photos'
import type { Metadata } from 'next'
import { SITE_URL, SITE_NAME, SITE_DESCRIPTION } from '@/lib/site'
import { todayInMexicoStr } from '@/lib/dates'
import { optimizedImage } from '@/lib/media'
import { LANDINGS } from '@/lib/seo-landings'
import { generalFaqs, localizedLanding } from '@/lib/seo-landings-en'
import { getLang } from '@/lib/i18n-server'
import { tr, withLang, langAlternates, dateLocale } from '@/lib/i18n'

// Cuántos días hacia adelante se muestran en el calendario de disponibilidad
// de todas las propiedades, al pie de la página de inicio.
const AVAILABILITY_WINDOW_DAYS = 120

type PublicProperty = {
  id: string
  slug: string
  name: string
  capacity: number
  bedrooms: number
  bathrooms: number
  weekday_price_mxn: number
  weekend_price_mxn: number
  base_occupancy: number
  extra_guest_fee_mxn: number
  pet_fee_mxn?: number | null
  min_nights: number
  pet_friendly: boolean
  max_children: number | null
  max_infants: number | null
  infants_count_toward_capacity: boolean
  admin_rating: number | null
  price_tier: 'accesible' | 'media' | 'lujo' | null
}

// Tipo de propiedad que el huésped puede filtrar (lo define el anfitrión en
// cada anuncio). En la base el nivel más alto se llama 'lujo'; al huésped se
// le muestra como "Premium".
const TIER_PARAM: Record<string, 'accesible' | 'media' | 'lujo'> = { accesible: 'accesible', media: 'media', premium: 'lujo' }


// Portada (diseño 2026, inspirado en hopfarmbeach.com): foto a pantalla
// completa, titulares tipo póster y secciones amplias. La lógica de búsqueda,
// precios y disponibilidad es la misma de siempre.
const HOME_PATH = '/'

const FOUR_CLS = [
  'pr-4 lg:pr-8',
  'border-l border-[#ddd6c8] pl-4 md:pl-8 lg:pr-8',
  'pr-4 lg:border-l lg:border-[#ddd6c8] lg:pl-8 lg:pr-8',
  'border-l border-[#ddd6c8] pl-4 md:pl-8',
]

// Tiempos aproximados en coche desde las cabañas.
const NEARBY: [string, string, string][] = [
  ['Centro de Huasca', 'Huasca town center', '10 min'],
  ['Prismas Basálticos', 'Basaltic Prisms', '15 min'],
  ['Peña del Aire', 'Peña del Aire', '15 min'],
  ['Hacienda Santa María Regla', 'Hacienda Santa María Regla', '15 min'],
  ['Real del Monte', 'Real del Monte', '30 min'],
  ['Ciudad de México', 'Mexico City', '2 h'],
]

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang()
  return {
  title: {
    absolute: tr(
      lang,
      `Cabañas en Huasca de Ocampo con jacuzzi, chimenea y glamping | ${SITE_NAME}`,
      `Cabins in Huasca de Ocampo, Mexico with hot tub, fireplace & glamping | ${SITE_NAME}`
    ),
  },
  description: tr(
    lang,
    'Renta de cabañas en Huasca de Ocampo, Hidalgo, a 2 horas de la CDMX: jacuzzi privado, chimenea, techo de cristal y pet friendly. Reserva directo, sin comisiones.',
    'Forest cabins in Huasca de Ocampo, Hidalgo, 2 hours from Mexico City: private hot tub, fireplace, glass roof and pet friendly. Book direct, no fees.'
  ),
  alternates: langAlternates(lang, '/'),
  }
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{
    checkin?: string
    checkout?: string
    guests?: string
    adults?: string
    children?: string
    infants?: string
    pets?: string
    jacuzzi?: string
    tipo?: string
  }>
}) {
  const sp = await searchParams
  const lang = await getLang()
  const t = (es: string, en: string) => tr(lang, es, en)
  const L = (href: string) => withLang(lang, href)
  const GENERAL_FAQS = generalFaqs(lang)
  const landings = LANDINGS.map((l) => localizedLanding(lang, l))
  const { checkin, checkout } = sp
  const guests = parseGuestsFromParams(sp)
  const hasSearch = Boolean(checkin && checkout && checkout > checkin)
  const jacuzziOnly = sp.jacuzzi === '1'
  const tierFilter = sp.tipo ? (TIER_PARAM[sp.tipo] ?? null) : null

  const supabase = createServiceClient()

  // Cabañas, fotos, portada, etc.: en caché 60 s (ver src/lib/home-catalog.ts).
  const catalog = await getHomeCatalog()
  const properties = catalog.properties
  const typedProperties = (properties ?? []) as unknown as (PublicProperty & { host_id: string; booking_mode: string | null; for_sale: boolean | null; hide_calendar: boolean | null })[]
  const propertyIds = typedProperties.map((p) => p.id)
  const hostId = catalog.hostId
  const hostContact = { phone: catalog.hostPhone }
  const saleCount = catalog.saleCount
  const saleCover = catalog.saleCoverUrl ? { url: catalog.saleCoverUrl } : null
  const photos = catalog.photos

  const coverByProperty = new Map<string, string>()
  for (const photo of photos ?? []) {
    if (!coverByProperty.has(photo.property_id)) coverByProperty.set(photo.property_id, photo.url)
  }

  const jacuzziPropertyIds = new Set<string>(catalog.jacuzziPropertyIds)
  // Cabañas para el mapa (todas las publicadas que tienen ubicación).
  const mapCabins: MapCabin[] = (catalog.properties as { id: string; name: string; slug: string; lat: number | null; lng: number | null; weekday_price_mxn: number | null }[])
    .filter((p) => p.lat != null && p.lng != null)
    .map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      lat: Number(p.lat),
      lng: Number(p.lng),
      cover: coverByProperty.get(p.id) ? optimizedImage(coverByProperty.get(p.id), 256) : null,
      price: p.weekday_price_mxn ? Number(p.weekday_price_mxn) : null,
    }))
  const heroMedia = catalog.heroMedia

  // Calendario de disponibilidad de todas las cabañas (verde/naranja), al
  // pie de la página — independiente de si ya se hizo una búsqueda.
  const availabilityStart = todayInMexicoStr()
  const availabilityEnd = (() => {
    const d = new Date(`${availabilityStart}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + AVAILABILITY_WINDOW_DAYS)
    return d.toISOString().slice(0, 10)
  })()
  const { data: availabilityBlocked } =
    propertyIds.length > 0
      ? await supabase
          .from('blocked_dates')
          .select('property_id, date')
          .in('property_id', propertyIds)
          .gte('date', availabilityStart)
          .lte('date', availabilityEnd)
      : { data: [] as { property_id: string; date: string }[] }

  let nights: string[] = []
  const dayMapByProperty = new Map<string, Map<string, { price_mxn: number; extra_guest_fee_mxn: number; min_nights: number }>>()
  const blockedByProperty = new Map<string, Set<string>>()
  const minGuestsByProperty = new Map<string, Map<string, number>>()

  if (hasSearch && propertyIds.length > 0) {
    nights = nightsBetween(checkin!, checkout!)
    const lastNight = nights[nights.length - 1]
    // Recalcula bajo demanda: garantiza que calendar_days tenga estas
    // fechas aunque el host nunca las haya abierto en su calendario.
    await recomputeCalendarRange(supabase, propertyIds, checkin!, lastNight)

    const [{ data: days }, { data: blocked }, { data: minGuestRows }] = await Promise.all([
      supabase
        .from('calendar_days')
        .select('property_id, date, price_mxn, extra_guest_fee_mxn, min_nights')
        .in('property_id', propertyIds)
        .gte('date', checkin!)
        .lte('date', lastNight),
      supabase
        .from('blocked_dates')
        .select('property_id, date')
        .in('property_id', propertyIds)
        .gte('date', checkin!)
        .lte('date', lastNight),
      supabase
        .from('min_guests_overrides')
        .select('property_id, date, min_guests')
        .in('property_id', propertyIds)
        .gte('date', checkin!)
        .lte('date', lastNight),
    ])

    for (const r of minGuestRows ?? []) {
      if (!minGuestsByProperty.has(r.property_id)) minGuestsByProperty.set(r.property_id, new Map())
      minGuestsByProperty.get(r.property_id)!.set(r.date, Number(r.min_guests))
    }

    for (const d of days ?? []) {
      if (!dayMapByProperty.has(d.property_id)) dayMapByProperty.set(d.property_id, new Map())
      dayMapByProperty.get(d.property_id)!.set(d.date, d)
    }
    for (const b of blocked ?? []) {
      if (!blockedByProperty.has(b.property_id)) blockedByProperty.set(b.property_id, new Set())
      blockedByProperty.get(b.property_id)!.add(b.date)
    }
  }

  // Precio de una cabaña para ciertos huéspedes con las tarifas de esas
  // noches (misma cuenta que getBookingQuote).
  const quoteFor = (property: (typeof typedProperties)[number], g: GuestCounts) => {
    const dayMap = dayMapByProperty.get(property.id)
    const blockedDates = blockedByProperty.get(property.id)
    const occupants = occupantsFor(property, g)
    const minGuestsMap = minGuestsByProperty.get(property.id)
    let total = 0
    let minNightsRequired = property.min_nights
    let isFree = true
    for (const date of nights) {
      if (blockedDates?.has(date)) isFree = false
      const minGuests = Math.min(minGuestsMap?.get(date) ?? 0, property.capacity)
      const extraGuests = Math.max(0, Math.max(occupants, minGuests) - property.base_occupancy)
      const cd = dayMap?.get(date)
      if (cd) {
        total += Number(cd.price_mxn) + Number(cd.extra_guest_fee_mxn) * extraGuests
        minNightsRequired = Math.max(minNightsRequired, cd.min_nights)
      } else {
        const base = isWeekendNight(date) ? property.weekend_price_mxn : property.weekday_price_mxn
        total += Number(base) + Number(property.extra_guest_fee_mxn) * extraGuests
      }
    }
    if (property.pet_friendly && g.pets > 0) total += Number(property.pet_fee_mxn ?? 0) * g.pets
    return { total, isFree, minNightsRequired, minNightsOk: nights.length >= minNightsRequired }
  }

  const results = typedProperties
    .map((property) => {
      const fitsGuests = fitsProperty(property, guests)
      // Las cabañas "solo por WhatsApp" no muestran precio total ni se filtran
      // por disponibilidad: el huésped pregunta por WhatsApp.
      if (!hasSearch) {
        return { property, total: null as number | null, minNightsOk: true, minNightsRequired: 1, fitsGuests, isFree: true }
      }
      if (property.booking_mode === 'whatsapp') {
        // Sin precio en línea, pero sí respetan las fechas ocupadas: si ya
        // está bloqueada en esas fechas, no aparece como disponible.
        // Con el calendario escondido (aún no configurado) no se sabe: se
        // muestra para que pregunten por WhatsApp.
        const taken = blockedByProperty.get(property.id)
        const isFree = property.hide_calendar ? true : !nights.some((d) => taken?.has(d))
        return { property, total: null as number | null, minNightsOk: true, minNightsRequired: 1, fitsGuests, isFree }
      }

      const dayMap = dayMapByProperty.get(property.id)
      const blockedDates = blockedByProperty.get(property.id)
      const occupants = occupantsFor(property, guests)
      const minGuestsMap = minGuestsByProperty.get(property.id)
      let total = 0
      let minNightsRequired = property.min_nights
      let isFree = true

      for (const date of nights) {
        if (blockedDates?.has(date)) isFree = false
        // Cobro mínimo por personas en esa noche (si lo hay).
        const minGuests = Math.min(minGuestsMap?.get(date) ?? 0, property.capacity)
        const extraGuests = Math.max(0, Math.max(occupants, minGuests) - property.base_occupancy)
        const cd = dayMap?.get(date)
        if (cd) {
          total += Number(cd.price_mxn) + Number(cd.extra_guest_fee_mxn) * extraGuests
          minNightsRequired = Math.max(minNightsRequired, cd.min_nights)
        } else {
          const base = isWeekendNight(date) ? property.weekend_price_mxn : property.weekday_price_mxn
          total += Number(base) + Number(property.extra_guest_fee_mxn) * extraGuests
        }
      }
      // Mascotas: una vez por estancia.
      if (property.pet_friendly && guests.pets > 0) total += Number(property.pet_fee_mxn ?? 0) * guests.pets

      return {
        property,
        total,
        minNightsOk: nights.length >= minNightsRequired,
        minNightsRequired,
        fitsGuests,
        isFree,
      }
    })
    // Las cabañas libres que no cumplen el mínimo de noches NO se ocultan:
    // se muestran con la leyenda "Selecciona mínimo N noches" (ver tarjeta).
    .filter((r) => r.fitsGuests && r.isFree)
    .filter((r) => !jacuzziOnly || jacuzziPropertyIds.has(r.property.id))
    .filter((r) => !tierFilter || r.property.price_tier === tierFilter)

    // Barajamos el orden en el que se muestran las tarjetas: sin esto, como la
    // consulta viene ordenada por nombre, propiedades con nombres parecidos
    // (p.ej. las dos "Glasshouse") siempre salían juntas. Fisher-Yates in situ;
    // se recalcula en cada carga de la página (es un Server Component), así
    // que el orden cambia entre visitas pero es el mismo durante una misma carga.
    for (let i = results.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1))
          ;[results[i], results[j]] = [results[j], results[i]]
    }

  // Si el grupo no cabe en ninguna cabaña libre: combinaciones de 2 o 3
  // cabañas del mismo sitio (properties.site_group) para dividirse.
  type GroupCombo = { cabins: (typeof typedProperties)[number][]; split: GuestCounts[]; totals: number[]; total: number }
  let groupCombos: GroupCombo[] = []
  if (hasSearch && results.length === 0 && guests.adults >= 2) {
    const candidates = typedProperties.filter((p) => {
      if (p.booking_mode === 'whatsapp' || !(p as { site_group?: string | null }).site_group) return false
      const q = quoteFor(p, { adults: 1, children: 0, infants: 0, pets: 0 })
      return q.isFree && q.minNightsOk
    }) as ((typeof typedProperties)[number] & { site_group: string | null })[]
    groupCombos = usefulCombos(candidates, guests)
      .map((cabins) => {
        const split = splitGuests(cabins, guests)!
        const totals = cabins.map((c, i) => quoteFor(c, split[i]).total)
        return { cabins, split, totals, total: totals.reduce((s, x) => s + x, 0) }
      })
      .sort((a, b) => a.cabins.length - b.cabins.length || a.total - b.total)
      .slice(0, 6)
  }

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: GENERAL_FAQS.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'LodgingBusiness',
    name: SITE_NAME,
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    image: `${SITE_URL}/logo.png`,
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Huasca de Ocampo',
      addressRegion: 'Hidalgo',
      addressCountry: 'MX',
    },
    // Ubicación (la misma del Perfil de Empresa en Google) y perfiles
    // oficiales: ayudan a Google y a las IAs a unir el sitio con la ficha de
    // Maps y las redes, y a tratarlos como un solo negocio.
    geo: { '@type': 'GeoCoordinates', latitude: 20.198174, longitude: -98.602078 },
    hasMap: 'https://www.google.com/maps/place/?q=place_id:ChIJzQjel0AH0YUR0dDlTAv-Nss',
    sameAs: [
      'https://www.instagram.com/huascaretreats/',
      'https://www.google.com/maps/place/?q=place_id:ChIJzQjel0AH0YUR0dDlTAv-Nss',
    ],
    // Teléfono/WhatsApp del host (de /admin/configuracion): que las IAs y
    // Google puedan dar un dato de contacto al recomendar el lugar.
    ...(hostContact.phone ? { telephone: hostContact.phone } : {}),
    ...(hostContact.phone
      ? {
          contactPoint: {
            '@type': 'ContactPoint',
            contactType: 'reservations',
            telephone: hostContact.phone,
            availableLanguage: ['es', 'en'],
          },
        }
      : {}),
    currenciesAccepted: 'MXN',
    petsAllowed: true,
    makesOffer: typedProperties.map((p) => ({
      '@type': 'Offer',
      name: p.name,
      url: `${SITE_URL}${L(`/cabanas/${p.slug}`)}`,
      priceCurrency: 'MXN',
      price: p.weekday_price_mxn,
    })),
  }

  // Fotos de las secciones (historia, mosaico, cierre): las que el anfitrión
  // eligió en /admin/portada, y las demás salen solas de las fotos de las
  // cabañas.
  const chosenPhotos = catalog.chosenPhotos
  const sectionPhotos = resolveHomepagePhotos(
    ambientFromCabins(typedProperties.map((p) => p.id), photos ?? []),
    heroMedia?.find((m) => m.media_type === 'image')?.url ?? null,
    chosenPhotos ?? []
  )
  const storyPhoto = sectionPhotos.historia
  const mosaic = [sectionPhotos.mosaico_1, sectionPhotos.mosaico_2, sectionPhotos.mosaico_3, sectionPhotos.mosaico_4]
  const closingPhoto = sectionPhotos.cierre
  const qhSlug = LANDINGS.find((l) => l.slug.startsWith('que-hacer'))?.slug

  const searchProps = {
    defaultCheckin: checkin,
    defaultCheckout: checkout,
    defaultGuests: guests,
    defaultJacuzzi: jacuzziOnly,
    defaultTipo: sp.tipo && TIER_PARAM[sp.tipo] ? sp.tipo : '',
    action: `${L(HOME_PATH)}#resultados`,
  }

  const calendarSection = (
    properties && properties.length > 0 && (
      <section id="calendario-disponibilidad" className="mx-auto max-w-[1240px] scroll-mt-24 px-5 pt-14 pb-16 md:px-10 md:pt-20 md:pb-20">
        <div className="mb-10 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <h2 className="font-poster text-[clamp(40px,5vw,64px)] leading-[0.95]">{t('Fechas libres', 'Open dates')}</h2>
          <p className="max-w-[26em] text-[#6f6d5c]">{t('Lo oscuro ya está reservado. Toca una cabaña para ver su calendario completo.', 'Dark days are already booked. Tap a cabin to see its full calendar.')}</p>
        </div>
        <div className="rounded-lg border border-[#e6e0d3] bg-white p-4 sm:p-6">
          <PublicAvailabilityGrid
            properties={typedProperties.filter((p) => !p.hide_calendar).map((p) => ({
              id: p.id,
              slug: p.slug,
              name: p.name,
              cover_photo_url: coverByProperty.get(p.id) ?? null,
              whatsapp: p.booking_mode === 'whatsapp',
            }))}
            windowStart={availabilityStart}
            windowEnd={availabilityEnd}
            blockedDates={availabilityBlocked ?? []}
          />
        </div>
      </section>
    )
  )

  return (
    <div className="font-body min-h-full bg-[#f8f6f1] text-navy-deep">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />

      <ScrollHeader>
        <CompactSearchForm {...searchProps} />
      </ScrollHeader>

      {/* Hero: foto (o video) a todo lo ancho, como hopfarmbeach.com */}
      <section className="relative min-h-[100svh] md:h-[100svh] md:max-h-[940px] md:min-h-[700px] bg-navy-deep text-white">
        <HeroCarousel items={heroMedia ?? []} />

        <header className="relative z-20">
          <div className="flex items-center justify-between gap-6 px-5 py-4 md:px-12 md:py-6">
            <Link href={L('/')} className="flex items-center gap-3">
              <Image src="/logo.png" alt="Huasca Retreats" width={800} height={750} priority className="h-14 w-auto md:h-16" />
              <span className="font-poster hidden text-xl sm:block">Huasca Retreats</span>
            </Link>
            <nav aria-label={t('Principal', 'Main')} className="hidden items-center gap-7 text-[15px] font-medium lg:flex">
              <a href="#resultados" className="hover:underline underline-offset-8">{t('Cabañas', 'Cabins')}</a>
              <a href="#calendario-disponibilidad" className="hover:underline underline-offset-8">{t('Disponibilidad', 'Availability')}</a>
              <a href="#cerca" className="hover:underline underline-offset-8">{t('Qué hay cerca', 'Nearby')}</a>
              <a href="#mapa" className="hover:underline underline-offset-8">{t('Mapa', 'Map')}</a>
              <Link href={L('/extras')} className="hover:underline underline-offset-8">Extras</Link>
              <Link href={L('/blog')} className="hover:underline underline-offset-8">Blog</Link>
              <a href="#preguntas" className="hover:underline underline-offset-8">{t('Preguntas', 'FAQ')}</a>
              {saleCount > 0 && <Link href={L('/en-venta')} className="hover:underline underline-offset-8">{t('Casas en venta', 'Homes for sale')}</Link>}
            </nav>
            <a
              href="#buscar"
              className="rounded-md border-[1.5px] border-white/85 px-5 py-2.5 text-[15px] font-semibold transition hover:bg-white hover:text-navy-deep"
            >
              {t('Reservar', 'Book')}
            </a>
          </div>
        </header>

        <div className="relative z-10 px-5 pt-[18vh] pb-8 md:absolute md:inset-x-0 md:bottom-[170px] md:px-12 md:pt-0 md:pb-0">
          <h1 className="font-poster max-w-[12ch] text-[clamp(52px,7.6vw,116px)] leading-[0.95] drop-shadow-[0_2px_24px_rgba(0,0,0,0.3)]">
            {t('Despierta en el bosque', 'Wake up in the forest')}
          </h1>
          <p className="mt-5 max-w-[30em] text-lg text-white/90 md:text-[19px]">
            {t(
              'Cabañas privadas en Huasca de Ocampo, a dos horas de la Ciudad de México. Busca tus fechas y ve el precio total al instante.',
              'Private cabins in Huasca de Ocampo, two hours from Mexico City. Search your dates and see the total price instantly.'
            )}
          </p>
        </div>

        {/* Sello que gira, como el de Hop Farm (se detiene con "reducir movimiento") */}
        <div className="pointer-events-none absolute bottom-[200px] right-12 z-10 hidden h-[132px] w-[132px] md:block" aria-hidden="true">
          <svg viewBox="0 0 132 132" className="h-full w-full animate-[spin_40s_linear_infinite] motion-reduce:animate-none">
            <defs>
              <path id="sello" d="M66,66 m-52,0 a52,52 0 1,1 104,0 a52,52 0 1,1 -104,0" />
            </defs>
            <circle cx="66" cy="66" r="64" fill="rgba(20,28,21,0.55)" />
            <text className="font-poster" fontSize="12.5" letterSpacing="3" fill="#fff">
              <textPath href="#sello">{t('Huasca de Ocampo · Hidalgo · Pueblo Mágico · ', 'Huasca de Ocampo · Hidalgo · Magic Town · ')}</textPath>
            </text>
          </svg>
          <Image src="/logo.png" alt="" width={800} height={750} className="absolute left-1/2 top-1/2 h-14 w-auto -translate-x-1/2 -translate-y-1/2" />
        </div>

        <div className="relative z-30 px-4 pb-6 md:absolute md:inset-x-12 md:bottom-12 md:px-0 md:pb-0">
          <HeroSearchForm {...searchProps} />
        </div>
      </section>

      {!hasSearch && calendarSection}

      {hasSearch && <ScrollToResults />}
      <main id="resultados" className={`mx-auto max-w-[1240px] scroll-mt-24 px-5 pb-8 md:px-10 md:pb-12 ${hasSearch ? 'pt-14 md:pt-20' : ''}`}>
        {!properties || properties.length === 0 ? (
          <p className="text-stone text-sm">{t('Todavía no hay cabañas publicadas.', 'No cabins published yet.')}</p>
        ) : (
          <>
            <div className="mb-10 flex flex-col gap-4 md:mb-12 md:flex-row md:items-end md:justify-between">
              <h2 className="font-poster text-[clamp(40px,5vw,64px)] leading-[0.95]">
                {hasSearch ? t('Libres en tus fechas', 'Available on your dates') : t('Nuestras cabañas', 'Our cabins')}
              </h2>
              {hasSearch ? (
                <p className="text-[#6f6d5c]">
                  {results.length} {results.length === 1 ? t('opción', 'option') : t('opciones', 'options')} · {nights.length}{' '}
                  {nights.length === 1 ? t('noche', 'night') : t('noches', 'nights')} · {guestsSummary(guests, lang)}
                </p>
              ) : (
                <p className="max-w-[26em] text-[#6f6d5c]">
                  {t('Elige tus fechas arriba y aquí verás cuáles están libres y el total exacto.', 'Pick your dates above to see which cabins are free and the exact total.')}
                </p>
              )}
            </div>
            {hasSearch && (
              <div className="-mt-4 mb-8">
                <ShareSearchLink />
              </div>
            )}
            <div className="grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
              {results.map(({ property, total, minNightsOk, minNightsRequired }) => {
                const query = new URLSearchParams()
                if (checkin) query.set('checkin', checkin)
                if (checkout) query.set('checkout', checkout)
                query.set('adults', String(guests.adults))
                query.set('children', String(guests.children))
                query.set('infants', String(guests.infants))
                query.set('pets', String(guests.pets))

                return (
                  <Link key={property.id} href={L(`/cabanas/${property.slug}?${query.toString()}`)} className="group relative block">
                    <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-[#e9e1d2]">
                      {coverByProperty.get(property.id) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={optimizedImage(coverByProperty.get(property.id), 640)}
                          loading="lazy"
                          alt={property.name}
                          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04] motion-reduce:transition-none"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-xs text-stone">{t('Sin foto', 'No photo')}</div>
                      )}
                      {property.for_sale && <ForSaleBadge en={lang === 'en'} className="top-3 left-3 w-16" />}
                      {jacuzziPropertyIds.has(property.id) && (
                        <span className="absolute bottom-3 left-3 rounded-full bg-white/90 px-2.5 py-1 text-[13px] font-semibold text-navy-deep shadow-sm backdrop-blur-sm">
                          {t('♨ Con jacuzzi', '♨ Hot tub')}
                        </span>
                      )}
                    </div>
                    <div className="mt-5 flex items-baseline justify-between gap-3">
                      <h3 className="font-poster text-2xl leading-none">{property.name}</h3>
                      {property.admin_rating ? (
                        <span className="shrink-0 text-sm font-semibold" aria-label={t(`Calificación ${Number(property.admin_rating).toFixed(1)} de 5`, `Rated ${Number(property.admin_rating).toFixed(1)} out of 5`)}>
                          <span className="text-gold">★</span> {Number(property.admin_rating).toFixed(1)}
                        </span>
                      ) : null}
                    </div>
                    {(property as { site_group?: string | null }).site_group && (
                      <p className="mt-1 text-[14px] font-semibold text-[#4f4d40]">📍 {(property as { site_group?: string | null }).site_group}</p>
                    )}
                    <p className="mt-2 text-[15px] text-[#6f6d5c]">
                      {t(`Hasta ${property.capacity} huéspedes, ${property.bedrooms} recámaras`, `Up to ${property.capacity} guests, ${property.bedrooms} ${property.bedrooms === 1 ? 'bedroom' : 'bedrooms'}`)}
                      {property.pet_friendly ? t(' · 🐾 Acepta mascotas', ' · 🐾 Pets welcome') : t(' · 🚫 Sin mascotas', ' · 🚫 No pets')}
                    </p>
                    <p className="mt-3 font-semibold">
                      {!minNightsOk ? (
                        <span className="text-[#a4512f]">{t(`Selecciona mínimo ${minNightsRequired} noches`, `Minimum ${minNightsRequired} nights`)}</span>
                      ) : total != null ? (
                        <>
                          ${Math.round(total).toLocaleString('es-MX')} MXN{' '}
                          <span className="font-normal text-[#6f6d5c]">
                            {t(
                              `en total por ${nights.length} ${nights.length === 1 ? 'noche' : 'noches'}`,
                              `total for ${nights.length} ${nights.length === 1 ? 'night' : 'nights'}`
                            )}
                          </span>
                        </>
                      ) : (
                        <>
                          {t('Desde', 'From')} ${Number(property.weekday_price_mxn).toLocaleString('es-MX')} MXN{' '}
                          <span className="font-normal text-[#6f6d5c]">{t('por noche', 'per night')}</span>
                        </>
                      )}
                    </p>
                    {property.booking_mode === 'whatsapp' && (
                      <p className="mt-1.5 text-sm font-medium text-[#128C7E]">
                        {hasSearch && !property.hide_calendar
                          ? t('Disponible en tus fechas, se reserva por WhatsApp', 'Available on your dates, book via WhatsApp')
                          : hasSearch
                            ? t('Consulta disponibilidad por WhatsApp', 'Ask about availability on WhatsApp')
                            : t('Se reserva por WhatsApp', 'Booked via WhatsApp')}
                      </p>
                    )}
                  </Link>
                )
              })}
            </div>
            {groupCombos.length > 0 && (
              <div className="space-y-6">
                <div>
                  <h3 className="font-poster text-3xl">{t('Para dividirse en varias cabañas', 'Split across several cabins')}</h3>
                  <p className="mt-2 max-w-2xl text-[#6f6d5c]">
                    {t(
                      `No hay una sola cabaña libre para ${guestsSummary(guests, lang)}, pero pueden quedarse en cabañas juntas, en el mismo lugar, y reservarlas en un solo pago.`,
                      `There’s no single cabin free for ${guestsSummary(guests, lang)}, but you can stay in cabins next to each other and book them in one payment.`
                    )}
                  </p>
                </div>
                <div className="grid gap-6 md:grid-cols-2">
                  {groupCombos.map((combo) => {
                    const q = new URLSearchParams({
                      ids: combo.cabins.map((c) => c.id).join(','),
                      checkin: checkin!,
                      checkout: checkout!,
                      adults: String(guests.adults),
                      children: String(guests.children),
                      infants: String(guests.infants),
                      pets: String(guests.pets),
                    })
                    return (
                      <Link key={combo.cabins.map((c) => c.id).join('-')} href={L(`/reservar-grupo?${q.toString()}`)} className="group block rounded-lg border border-[#e6e0d3] bg-white p-4 hover:border-gold">
                        <div className={`grid gap-1.5 ${combo.cabins.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                          {combo.cabins.map((c) => (
                            <div key={c.id} className="aspect-[4/3] overflow-hidden rounded-md bg-[#e9e1d2]">
                              {coverByProperty.get(c.id) && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={optimizedImage(coverByProperty.get(c.id), 384)} alt={c.name} loading="lazy" className="h-full w-full object-cover" />
                              )}
                            </div>
                          ))}
                        </div>
                        <h4 className="mt-4 font-poster text-xl leading-tight">{combo.cabins.map((c) => c.name).join(' + ')}</h4>
                        {(combo.cabins[0] as { site_group?: string | null } | undefined)?.site_group && (
                          <p className="mt-1 text-[14px] font-semibold text-[#4f4d40]">📍 {t('Todas en ', 'All at ')}{(combo.cabins[0] as { site_group?: string | null }).site_group}</p>
                        )}
                        <ul className="mt-2 space-y-0.5 text-sm text-[#6f6d5c]">
                          {combo.cabins.map((c, i) => (
                            <li key={c.id}>
                              {c.name}: {guestsSummary(combo.split[i], lang)}
                            </li>
                          ))}
                        </ul>
                        <p className="mt-3 font-semibold">
                          ${Math.round(combo.total).toLocaleString('es-MX')} MXN{' '}
                          <span className="font-normal text-[#6f6d5c]">
                            {t(
                              `en total por ${nights.length} ${nights.length === 1 ? 'noche' : 'noches'}`,
                              `total for ${nights.length} ${nights.length === 1 ? 'night' : 'nights'}`
                            )}
                          </span>
                        </p>
                        <span className="mt-3 inline-block rounded-full bg-navy-deep px-4 py-2 text-sm font-semibold text-cream group-hover:bg-navy">
                          {t('Reservar juntas', 'Book together')}
                        </span>
                      </Link>
                    )
                  })}
                </div>
              </div>
            )}
            {hasSearch && results.length === 0 && groupCombos.length === 0 && (() => {
              const fmt = (d: string) =>
                new Date(`${d}T12:00:00Z`).toLocaleDateString(dateLocale(lang), { day: 'numeric', month: 'long', timeZone: 'UTC' })
              const phoneDigits = (hostContact?.phone ?? '').replace(/\D/g, '')
              const waHref = phoneDigits
                ? `https://wa.me/${phoneDigits.length === 10 ? `52${phoneDigits}` : phoneDigits}?text=${encodeURIComponent(
                    t(
                      `Hola, busqué cabaña del ${fmt(checkin!)} al ${fmt(checkout!)} para ${guestsSummary(guests)} y ya no aparece disponibilidad. ¿Me pueden ayudar con alguna opción?`,
                      `Hi, I searched for a cabin from ${fmt(checkin!)} to ${fmt(checkout!)} for ${guestsSummary(guests, 'en')} and nothing is available. Can you help me find an option?`
                    )
                  )}`
                : null
              return (
                <div className="rounded-lg bg-[#e9e1d2] px-6 py-10 text-center sm:px-10">
                  <h3 className="font-poster text-3xl">{t('Esas fechas ya están llenas', 'Those dates are fully booked')}</h3>
                  <p className="mx-auto mt-4 max-w-xl leading-relaxed text-[#6f6d5c]">
                    {t('Del', 'From')} <span className="font-semibold text-navy-deep">{fmt(checkin!)}</span> {t('al', 'to')}{' '}
                    <span className="font-semibold text-navy-deep">{fmt(checkout!)}</span>{' '}
                    {t('ya no hay espacio', 'there is nothing left')}
                    {guests.adults + guests.children > 0 ? ` ${t('para', 'for')} ${guestsSummary(guests, lang)}` : ''}.{' '}
                    {t(
                      'Prueba con otras fechas o escríbenos y te ayudamos a encontrar opción.',
                      'Try other dates or message us and we’ll help you find an option.'
                    )}
                    {jacuzziOnly && t(' También puedes quitar el filtro de jacuzzi para ver más cabañas.', ' You can also remove the hot tub filter to see more cabins.')}
                  </p>
                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    {waHref && (
                      <a href={waHref} target="_blank" rel="noopener noreferrer" className="rounded-md bg-[#25D366] px-5 py-3 text-sm font-semibold text-white hover:opacity-90">
                        {t('Escríbenos por WhatsApp', 'Message us on WhatsApp')}
                      </a>
                    )}
                    <a href="#calendario-disponibilidad" className="rounded-md border-[1.5px] border-navy-deep px-5 py-3 text-sm font-semibold hover:bg-navy-deep hover:text-cream">
                      {t('Ver fechas libres', 'See open dates')}
                    </a>
                  </div>
                </div>
              )
            })()}
          </>
        )}
      </main>

      {hasSearch && calendarSection}

      {/* Cuatro razones */}
      <section className="mx-auto max-w-[1240px] px-5 py-20 md:px-10 md:py-28">
        <div className="grid grid-cols-2 gap-y-10 lg:grid-cols-4">
          {(lang === 'en'
            ? [
                ['Campfire & hot tub', 'Grill and firepit at every cabin. Several have a private hot tub or outdoor wooden tub.'],
                ['Glass roof', 'In the Glasshouses you fall asleep looking at the pine tops and, on clear nights, the stars.'],
                ['Bring your dog', 'Most are pet friendly, with room for your dog to run around.'],
                ['Up to 14 guests', 'From cabins for two to whole houses for family or a group of friends.'],
              ]
            : [
                ['Fogata y jacuzzi', 'Asador y fogata en todas. Varias tienen jacuzzi privado o tina de madera al aire libre.'],
                ['Techo de cristal', 'En las Glasshouse duermes viendo las copas de los pinos y, si está despejado, las estrellas.'],
                ['Trae a tu perro', 'La mayoría son pet friendly, con terreno para que corra sin preocuparte.'],
                ['Hasta 14 personas', 'Hay cabañas para dos y casas completas para la familia o el grupo de amigos.'],
              ]
          ).map(([t, d], i) => (
            <div
              key={t}
              className={FOUR_CLS[i]}
            >
              <h3 className="font-poster text-[22px] leading-none md:text-[28px]">{t}</h3>
              <p className="mt-4 text-[15px] leading-relaxed text-[#6f6d5c] md:text-base">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Historia */}
      <section className="mx-auto grid max-w-[1240px] items-center gap-12 px-5 pb-24 md:grid-cols-2 md:gap-20 md:px-10 md:pb-32">
        <div>
          <h2 className="font-poster text-[clamp(40px,5vw,64px)] leading-[0.95]">{t('Hecho para bajar el ritmo', 'Made for slowing down')}</h2>
          <p className="mt-8 max-w-[34em] text-lg leading-[1.75] text-[#6f6d5c] md:text-[19px]">
            {t(
              'Tomas el café en la terraza con la niebla todavía entre los árboles. Por la tarde visitas los Prismas Basálticos o la Peña del Aire, y en la noche prendes la fogata y no hay más plan que ese.',
              'Coffee on the terrace while the mist still hangs in the trees. In the afternoon you visit the Basaltic Prisms or Peña del Aire, and at night you light the campfire and that’s the whole plan.'
            )}
          </p>
          <p className="mt-5 max-w-[34em] text-lg leading-[1.75] text-[#6f6d5c] md:text-[19px]">
            {t(
              'Reservas directo con nosotros: sin comisiones de intermediarios, con el precio total desde el principio y alguien que te contesta por WhatsApp.',
              'You book directly with us: no middleman fees, the full price upfront and a real person answering you on WhatsApp.'
            )}
          </p>
        </div>
        {storyPhoto && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={optimizedImage(storyPhoto, 1080)} alt="" loading="lazy" className="aspect-[4/5] w-full rounded-md object-cover" />
        )}
      </section>


      {/* Un día en Huasca + mosaico de fotos a todo lo ancho */}
      {mosaic.every(Boolean) && (
        <section aria-labelledby="dia">
          <div className="bg-navy-deep px-5 py-24 text-center md:py-28">
            <h2 id="dia" className="font-poster text-[clamp(44px,5.5vw,72px)] leading-[0.95] text-gold">{t('Un día en Huasca', 'A day in Huasca')}</h2>
            <p className="mt-5 text-lg text-[#e9e1d2]/85 md:text-[19px]">{t('Niebla en la mañana, fogata en la noche.', 'Mist in the morning, campfire at night.')}</p>
          </div>
          <div className="grid bg-navy-deep md:grid-cols-2">
            <div className="grid min-w-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={optimizedImage(mosaic[0]!, 1080)} alt="" loading="lazy" className="aspect-square w-full object-cover" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={optimizedImage(mosaic[1]!, 1080)} alt="" loading="lazy" className="hidden aspect-[1/0.62] w-full object-cover md:block" />
            </div>
            <div className="grid min-w-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={optimizedImage(mosaic[2]!, 1080)} alt="" loading="lazy" className="aspect-[1/0.62] w-full object-cover" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={optimizedImage(mosaic[3]!, 1080)} alt="" loading="lazy" className="hidden aspect-square w-full object-cover md:block" />
            </div>
          </div>
        </section>
      )}

      {/* Qué hay cerca */}
      <section id="cerca" className="scroll-mt-24 bg-[#e9e1d2] py-24 md:py-28">
        <div className="mx-auto grid max-w-[1240px] gap-12 px-5 md:grid-cols-[1fr_1.1fr] md:gap-20 md:px-10">
          <div>
            <h2 className="font-poster text-[clamp(40px,5vw,64px)] leading-[0.95]">{t('Qué hay cerca', 'What’s nearby')}</h2>
            <p className="mt-7 max-w-[28em] text-lg text-[#6f6d5c] md:text-[19px]">
              {t(
                'Huasca fue el primer Pueblo Mágico de México. Todo esto te queda en coche desde la cabaña.',
                'Huasca was Mexico’s first Pueblo Mágico (Magic Town). All of this is a short drive from your cabin.'
              )}
            </p>
            {qhSlug && (
              <Link href={L(`/${qhSlug}`)} className="mt-8 inline-block rounded-md border-[1.5px] border-navy-deep px-6 py-3 font-semibold hover:bg-navy-deep hover:text-cream">
                {t('Qué hacer en Huasca', 'Things to do in Huasca')}
              </Link>
            )}
          </div>
          <ul>
            {NEARBY.map(([place, placeEn, time]) => (
              <li key={place} className="flex justify-between gap-5 border-b border-[#cfc5b0] py-[18px] text-lg">
                <span>{t(place, placeEn)}</span>
                <span className="whitespace-nowrap font-semibold">{time}</span>
              </li>
            ))}
            <li className="pt-4 text-sm text-[#6f6d5c]">{t('Tiempos aproximados en coche.', 'Approximate driving times.')}</li>
          </ul>
        </div>
      </section>

      {/* Mapa de cabañas y lugares */}
      {mapCabins.length > 0 && (
        <section id="mapa" className="mx-auto max-w-[1240px] scroll-mt-24 px-5 pt-24 md:px-10 md:pt-32">
          <h2 className="font-poster text-[clamp(40px,5vw,64px)] leading-[0.95]">{t('Encuentra tu cabaña en el mapa', 'Find your cabin on the map')}</h2>
          <p className="mt-5 mb-10 max-w-[36em] text-lg text-[#6f6d5c] md:text-[19px]">
            {t(
              'Todas nuestras cabañas están a unos minutos del centro de Huasca. Busca la tuya y mira qué te queda cerca, de los Prismas a Mineral del Chico.',
              'All our cabins are a few minutes from downtown Huasca. Find yours and see what’s nearby, from the Prisms to Mineral del Chico.'
            )}
          </p>
          <HuascaMap cabins={mapCabins} />
        </section>
      )}

      {saleCount > 0 && (
        <section className="mx-auto max-w-[1240px] px-5 pt-24 md:px-10 md:pt-32">
          <Link href={L('/en-venta')} className="group grid overflow-hidden rounded-lg bg-navy-deep text-[#f8f6f1] md:grid-cols-[1fr_1.1fr]">
            <div className="flex flex-col justify-center p-8 md:p-14">
              <h2 className="font-poster text-[clamp(34px,3.6vw,46px)] leading-[0.95]">{t('¿Buscas comprar casa en Huasca?', 'Looking to buy a home in Huasca?')}</h2>
              <p className="mt-5 max-w-[26em] text-[#f8f6f1]/80">
                {saleCount === 1
                  ? t('Tenemos una casa en venta en el Pueblo Mágico. Conoce fotos, precio y todos los detalles.', 'We have a home for sale in the Magic Town. See photos, price and all the details.')
                  : t(`Tenemos ${saleCount} casas en venta en el Pueblo Mágico. Conoce fotos, precios y todos los detalles.`, `We have ${saleCount} homes for sale in the Magic Town. See photos, prices and all the details.`)}
              </p>
              <span className="mt-7 inline-block w-fit rounded-md bg-gold px-6 py-3 font-semibold text-navy-deep group-hover:bg-gold-light">
                {t('Ver casas en venta', 'See homes for sale')}
              </span>
            </div>
            {saleCover?.url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={optimizedImage(saleCover.url, 1080)} alt={t('Casa en venta en Huasca de Ocampo', 'Home for sale in Huasca de Ocampo')} loading="lazy" className="h-64 w-full object-cover md:h-full md:min-h-[360px]" />
            )}
          </Link>
        </section>
      )}

      {/* Texto para buscadores + preguntas frecuentes */}
      <section id="preguntas" className="mx-auto grid max-w-[1240px] scroll-mt-24 gap-12 px-5 py-24 md:grid-cols-[1fr_1.4fr] md:gap-20 md:px-10 md:py-32">
        <div>
          <h2 className="font-poster text-[clamp(40px,5vw,64px)] leading-[0.95]">{t('Antes de reservar', 'Before you book')}</h2>
          <h3 className="mt-8 text-lg font-semibold">{t('Hospedaje en Huasca de Ocampo, a 2 horas de la CDMX', 'Lodging in Huasca de Ocampo, 2 hours from Mexico City')}</h3>
          <p className="mt-3 max-w-[30em] leading-relaxed text-[#6f6d5c]">
            {t(
              'Huasca Retreats es renta directa de cabañas en Huasca de Ocampo, Hidalgo, el primer Pueblo Mágico de México. Nuestras cabañas están en el bosque, con privacidad, fogata y asador; algunas tienen jacuzzi privado, chimenea o techo de cristal para dormir viendo las estrellas.',
              'Huasca Retreats rents cabins directly in Huasca de Ocampo, Hidalgo, Mexico’s first Pueblo Mágico. Our cabins are in the forest, private, with a firepit and grill; some have a private hot tub, a fireplace or a glass roof to sleep under the stars.'
            )}
          </p>
          <p className="mt-3 max-w-[30em] leading-relaxed text-[#6f6d5c]">
            {t(
              'Hay opciones para parejas, familias y grupos de hasta 14 personas, y la mayoría son pet friendly. Desde aquí visitas los Prismas Basálticos, la Peña del Aire, el Bosque de las Truchas y las haciendas de Santa María Regla y San Miguel Regla. Reservas directo con nosotros: ves el precio total al instante y pagas en línea, sin comisiones de intermediarios.',
              'There are options for couples, families and groups of up to 14 people, and most are pet friendly. From here you can visit the Basaltic Prisms, Peña del Aire, the Bosque de las Truchas and the Santa María Regla and San Miguel Regla haciendas. You book directly with us: see the total price instantly and pay online, with no middleman fees.'
            )}
          </p>
          <div className="mt-7 flex flex-wrap gap-2.5">
            {landings.map((l) => (
              <Link key={l.slug} href={L(`/${l.slug}`)} className="rounded-full border border-[#d6cdbb] px-4 py-2 text-sm font-medium hover:border-navy-deep">
                {l.label}
              </Link>
            ))}
          </div>
        </div>
        <div className="border-t border-[#ddd6c8]">
          {GENERAL_FAQS.map((f) => (
            <details key={f.q} className="group border-b border-[#ddd6c8] py-6">
              <summary className="flex cursor-pointer list-none justify-between gap-5 text-lg font-semibold">
                {f.q}
                <span className="text-2xl leading-none text-[#a4512f] transition group-open:rotate-45" aria-hidden="true">+</span>
              </summary>
              <p className="mt-3 max-w-[40em] leading-relaxed text-[#6f6d5c]">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Cierre */}
      <section className="relative overflow-hidden bg-navy-deep text-white">
        {closingPhoto && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={optimizedImage(closingPhoto, 1920)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
        )}
        <div className="absolute inset-0 bg-[rgba(12,18,13,0.45)]" />
        <div className="relative flex min-h-[520px] flex-col items-center justify-center gap-6 px-6 py-24 text-center md:min-h-[620px]">
          <h2 className="font-poster text-[clamp(52px,8vw,120px)] leading-[0.95]">{t('Quédate unos días', 'Stay a few days')}</h2>
          <p className="text-lg text-white/90 md:text-[19px]">{t('Elige tus fechas y ve el total al instante.', 'Pick your dates and see the total instantly.')}</p>
          <a href="#buscar" className="rounded-md bg-gold px-8 py-4 text-[17px] font-semibold text-navy-deep hover:bg-gold-light">
            {t('Buscar fechas', 'Search dates')}
          </a>
        </div>
      </section>

      <SiteFooter className="" />
    </div>
  )
}
