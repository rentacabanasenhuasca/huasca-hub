import Link from 'next/link'
import Image from 'next/image'
import type { Metadata } from 'next'
import { createServiceClient } from '@/lib/supabase/service'
import { SITE_URL, SITE_NAME } from '@/lib/site'
import { optimizedImage } from '@/lib/media'
import { LANDINGS, getLanding, type LandingProperty } from '@/lib/seo-landings'
import SiteFooter from '@/components/SiteFooter'
import ForSaleBadge from '@/components/ForSaleBadge'
import { generalFaqs, localizedLanding } from '@/lib/seo-landings-en'
import { getLang } from '@/lib/i18n-server'
import { tr, withLang, langAlternates, type Lang } from '@/lib/i18n'

// Página de aterrizaje SEO (ver src/lib/seo-landings.ts). Server component:
// las cabañas se leen en cada visita, así que una propiedad nueva aparece
// sola en las páginas cuyo filtro cumple.

type CardProperty = LandingProperty & {
  id: string
  slug: string
  bedrooms: number
  weekday_price_mxn: number
  booking_mode: string | null
  for_sale: boolean | null
  cover: string | null
}

async function loadProperties(): Promise<CardProperty[]> {
  const supabase = createServiceClient()
  const { data: properties } = await supabase
    .from('properties')
    .select('id, slug, name, description, capacity, bedrooms, pet_friendly, weekday_price_mxn, booking_mode, for_sale')
    .eq('status', 'published')
    .order('name')
  const ids = (properties ?? []).map((p) => p.id)
  if (ids.length === 0) return []

  const [{ data: amenityRows }, { data: photos }] = await Promise.all([
    supabase.from('property_amenities').select('property_id, amenities(label)').in('property_id', ids),
    supabase.from('property_photos').select('property_id, url, sort_order').in('property_id', ids).order('sort_order'),
  ])

  const amenitiesBy = new Map<string, string[]>()
  for (const row of (amenityRows ?? []) as unknown as { property_id: string; amenities: { label: string } | { label: string }[] | null }[]) {
    const a = Array.isArray(row.amenities) ? row.amenities[0] : row.amenities
    if (!a) continue
    const list = amenitiesBy.get(row.property_id) ?? []
    list.push(a.label)
    amenitiesBy.set(row.property_id, list)
  }
  const coverBy = new Map<string, string>()
  for (const ph of photos ?? []) if (!coverBy.has(ph.property_id)) coverBy.set(ph.property_id, ph.url)

  return (properties ?? []).map((p) => ({
    ...p,
    weekday_price_mxn: Number(p.weekday_price_mxn),
    amenities: amenitiesBy.get(p.id) ?? [],
    cover: coverBy.get(p.id) ?? null,
  }))
}

export async function landingMetadata(slug: string): Promise<Metadata> {
  const lang = await getLang()
  const base = getLanding(slug)
  if (!base) return {}
  const landing = localizedLanding(lang, base)
  const properties = await loadProperties()
  const image = properties.filter(landing.filter)[0]?.cover ?? properties[0]?.cover ?? undefined
  return {
    title: landing.title,
    description: landing.description,
    alternates: langAlternates(lang, `/${landing.slug}`),
    openGraph: {
      type: 'website',
      title: `${landing.title} | ${SITE_NAME}`,
      description: landing.description,
      url: withLang(lang, `/${landing.slug}`),
      images: image ? [{ url: image }] : undefined,
    },
    twitter: { card: 'summary_large_image', title: landing.title, description: landing.description, images: image ? [image] : undefined },
  }
}

function highlights(p: CardProperty, lang: Lang): string[] {
  const out: string[] = []
  const has = (l: string) => p.amenities.some((a) => a.toLowerCase() === l.toLowerCase())
  if (has('Jacuzzi')) out.push(tr(lang, 'Jacuzzi', 'Hot tub'))
  if (has('Chimenea interior')) out.push(tr(lang, 'Chimenea', 'Fireplace'))
  if (/cristal/i.test(p.description ?? '') || /glasshouse/i.test(p.name)) out.push(tr(lang, 'Techo de cristal', 'Glass roof'))
  if (has('Fogata / fogatero')) out.push(tr(lang, 'Fogata', 'Firepit'))
  if (p.pet_friendly) out.push('Pet friendly')
  return out.slice(0, 4)
}

export default async function LandingPage({ slug }: { slug: string }) {
  const lang = await getLang()
  const t = (es: string, en: string) => tr(lang, es, en)
  const L = (href: string) => withLang(lang, href)
  const landing = localizedLanding(lang, getLanding(slug)!)
  const all = await loadProperties()
  const matches = all.filter(landing.filter)
  const properties = matches.length > 0 ? matches : all
  const faqs = [...landing.faqs, ...generalFaqs(lang)]
  const related = LANDINGS.filter((l) => l.slug !== landing.slug).map((l) => localizedLanding(lang, l))

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: t('Inicio', 'Home'), item: `${SITE_URL}${L('/')}` },
        { '@type': 'ListItem', position: 2, name: landing.h1, item: `${SITE_URL}${L(`/${landing.slug}`)}` },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: landing.listHeading,
      itemListElement: properties.map((p, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: `${SITE_URL}${L(`/cabanas/${p.slug}`)}`,
        name: p.name,
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqs.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    },
  ]

  return (
    <div className="font-body min-h-full bg-cream">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <div className="sticky top-4 z-30 px-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3 rounded-[28px] border border-stone/10 bg-white/90 backdrop-blur-md px-5 py-2 shadow-[0_1px_3px_rgba(16,27,40,0.08)]">
          <Link href={L('/')} className="text-xs text-stone hover:text-navy-deep transition">
            ← {t('Todas las cabañas', 'All cabins')}
          </Link>
          <Link href={L('/')} aria-label={SITE_NAME}>
            <Image src="/logo.png" alt={`${SITE_NAME} — ${t('cabañas en Huasca de Ocampo', 'cabins in Huasca de Ocampo')}`} width={800} height={750} className="h-16 w-auto sm:h-20" />
          </Link>
        </div>
      </div>

      <header className="max-w-3xl mx-auto px-4 pt-14 sm:pt-20 pb-8 text-center">
        <nav aria-label={t('Migas de pan', 'Breadcrumb')} className="text-xs text-stone mb-4">
          <Link href={L('/')} className="hover:text-navy-deep">{t('Inicio', 'Home')}</Link> <span aria-hidden>›</span> {landing.label}
        </nav>
        <p className="text-xs tracking-[0.3em] uppercase text-gold mb-3">{landing.eyebrow}</p>
        <h1 className="font-display font-black text-3xl sm:text-5xl text-navy-deep leading-tight">{landing.h1}</h1>
        <div className="mt-6 space-y-4 text-left sm:text-center text-stone leading-relaxed">
          {landing.intro.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pb-8">
        <h2 className="font-display text-2xl sm:text-3xl text-navy-deep mb-5">{landing.listHeading}</h2>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {properties.map((p) => {
            const tags = highlights(p, lang)
            return (
              <Link
                key={p.id}
                href={L(`/cabanas/${p.slug}`)}
                className="group relative block rounded-3xl border border-stone/10 bg-white overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-navy-deep/10"
              >
                {p.cover ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={optimizedImage(p.cover, 640)}
                    loading="lazy"
                    alt={t(`${p.name}, cabaña en Huasca de Ocampo`, `${p.name}, cabin in Huasca de Ocampo`)}
                    className="h-52 w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                ) : (
                  <div className="h-52 w-full bg-cream" />
                )}
                {p.for_sale && <ForSaleBadge en={lang === 'en'} className="top-3 left-3 w-16" />}
                <div className="p-5">
                  <h3 className="font-display text-xl text-navy-deep">{p.name}</h3>
                  <p className="text-sm text-stone mt-1.5">
                    {t(
                      `Hasta ${p.capacity} huéspedes · ${p.bedrooms} ${p.bedrooms === 1 ? 'recámara' : 'recámaras'}`,
                      `Up to ${p.capacity} guests · ${p.bedrooms} ${p.bedrooms === 1 ? 'bedroom' : 'bedrooms'}`
                    )}
                  </p>
                  {tags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {tags.map((tag) => (
                        <span key={tag} className="rounded-full bg-cream px-2.5 py-1 text-[11px] text-navy-deep">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="text-sm text-navy-deep mt-4 font-medium">
                    {t('Desde', 'From')} ${p.weekday_price_mxn.toLocaleString('es-MX')} MXN <span className="text-stone font-normal">{t('por noche', 'per night')}</span>
                  </p>
                  {p.booking_mode === 'whatsapp' && (
                    <p className="text-xs text-[#128C7E] mt-1.5 font-medium">{t('Consulta disponibilidad por WhatsApp', 'Ask about availability on WhatsApp')}</p>
                  )}
                </div>
              </Link>
            )
          })}
        </div>

        <section className="mt-14">
          <h2 className="font-display text-2xl sm:text-3xl text-navy-deep mb-5">{t('Preguntas frecuentes', 'Frequently asked questions')}</h2>
          <div className="space-y-3">
            {faqs.map((f) => (
              <details key={f.q} className="rounded-2xl border border-stone/10 bg-white p-4 sm:p-5 group">
                <summary className="cursor-pointer font-medium text-navy-deep list-none flex justify-between gap-3">
                  {f.q}
                  <span className="text-gold group-open:rotate-45 transition">+</span>
                </summary>
                <p className="mt-3 text-sm text-stone leading-relaxed">{f.a}</p>
              </details>
            ))}
          </div>
          <p className="mt-4 text-sm text-stone">
            {t('Consulta también nuestras', 'See also our')}{' '}
            <Link href={L('/politicas')} className="text-gold underline underline-offset-2">{t('políticas', 'policies')}</Link>, {t('el', 'the')}{' '}
            <Link href={L('/reglamento')} className="text-gold underline underline-offset-2">{t('reglamento', 'house rules')}</Link> {t('y los', 'and the')}{' '}
            <Link href={L('/extras')} className="text-gold underline underline-offset-2">extras</Link> {t('para tu estancia.', 'for your stay.')}
          </p>
        </section>

        <section className="mt-14">
          <h2 className="font-display text-xl text-navy-deep mb-4">{t('Explora más cabañas en Huasca de Ocampo', 'Explore more cabins in Huasca de Ocampo')}</h2>
          <div className="flex flex-wrap gap-2">
            {related.map((l) => (
              <Link
                key={l.slug}
                href={L(`/${l.slug}`)}
                className="rounded-full border border-stone/20 bg-white px-4 py-2 text-sm text-navy-deep hover:border-gold transition"
              >
                {l.label}
              </Link>
            ))}
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
