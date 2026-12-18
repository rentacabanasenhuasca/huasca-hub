import type { MetadataRoute } from 'next'
import { createServiceClient } from '@/lib/supabase/service'
import { SITE_URL } from '@/lib/site'
import { LANDINGS } from '@/lib/seo-landings'
import { withLang } from '@/lib/i18n'

// Sitemap dinámico: se regenera solo cuando cambian las cabañas publicadas,
// sin tener que tocar código cada vez que se agrega/quita una propiedad.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const supabase = createServiceClient()
  const { data: properties } = await supabase
    .from('properties')
    .select('slug')
    .eq('status', 'published')

  const propertyEntries: MetadataRoute.Sitemap = (properties ?? []).map((p) => ({
    url: `${SITE_URL}/cabanas/${p.slug}`,
    changeFrequency: 'daily',
    priority: 0.8,
  }))

  const { data: saleListings } = await supabase
    .from('sale_listings')
    .select('slug')
    .eq('status', 'published')
  const saleEntries: MetadataRoute.Sitemap = (saleListings ?? []).map((l) => ({
    url: `${SITE_URL}/en-venta/${l.slug}`,
    changeFrequency: 'weekly',
    priority: 0.7,
  }))

  const { data: posts } = await supabase
    .from('blog_posts')
    .select('slug, updated_at')
    .eq('status', 'published')
  const blogEntries: MetadataRoute.Sitemap = (posts ?? []).map((b) => ({
    url: `${SITE_URL}/blog/${b.slug}`,
    lastModified: new Date(b.updated_at),
    changeFrequency: 'monthly',
    priority: 0.7,
  }))

  const spanish: MetadataRoute.Sitemap = [
    {
      url: SITE_URL,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1,
    },
    {
      url: `${SITE_URL}/extras`,
      changeFrequency: 'weekly',
      priority: 0.5,
    },
    {
      url: `${SITE_URL}/politicas`,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${SITE_URL}/reglamento`,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${SITE_URL}/blog`,
      changeFrequency: 'daily' as const,
      priority: 0.8,
    },
    ...blogEntries,
    // Páginas por intención de búsqueda (jacuzzi, glamping, grupos...).
    ...LANDINGS.map((l) => ({
      url: `${SITE_URL}/${l.slug}`,
      changeFrequency: 'weekly' as const,
      priority: 0.9,
    })),
    {
      url: `${SITE_URL}/en-venta`,
      changeFrequency: 'weekly',
      priority: 0.6,
    },
    ...propertyEntries,
    ...saleEntries,
  ]

  // Cada página existe en español y en inglés (/en/...). Listamos las dos y
  // le decimos al buscador que son la misma página en dos idiomas
  // (hreflang), para que Google/Bing —y las IAs que usan esos índices—
  // descubran también la versión en inglés y no las traten como duplicadas.
  return spanish.flatMap((entry) => {
    const path = entry.url.slice(SITE_URL.length) || '/'
    const enUrl = `${SITE_URL}${withLang('en', path)}`
    const alternates = { languages: { 'es-MX': entry.url, en: enUrl, 'x-default': entry.url } }
    return [
      { ...entry, alternates },
      { ...entry, url: enUrl, alternates },
    ]
  })
}
