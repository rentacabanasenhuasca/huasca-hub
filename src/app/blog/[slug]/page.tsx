import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import SiteFooter from '@/components/SiteFooter'
import { getPostBySlug, getPublishedPosts, formatPostDate, localizePost } from '@/lib/blog'
import { getLang } from '@/lib/i18n-server'
import { tr, withLang, langAlternates } from '@/lib/i18n'
import { renderMarkdown, readingMinutes } from '@/lib/markdown'
import { optimizedImage } from '@/lib/media'
import { SITE_URL, SITE_NAME } from '@/lib/site'
import BlogHeader from '../BlogHeader'
import ShareButtons from '@/components/ShareButtons'

export const revalidate = 300

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const lang = await getLang()
  const found = await getPostBySlug(slug)
  if (!found) return {}
  const post = localizePost(found, lang)
  return {
    title: post.title,
    description: post.description,
    keywords: post.keywords,
    alternates: langAlternates(lang, `/blog/${post.slug}`),
    openGraph: {
      type: 'article',
      title: post.title,
      description: post.description,
      url: withLang(lang, `/blog/${post.slug}`),
      publishedTime: post.published_at,
      modifiedTime: post.updated_at,
      images: post.cover_url ? [{ url: post.cover_url }] : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title: post.title,
      description: post.description,
      images: post.cover_url ? [post.cover_url] : undefined,
    },
  }
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const lang = await getLang()
  const t = (es: string, en: string) => tr(lang, es, en)
  const L = (h: string) => withLang(lang, h)
  const found = await getPostBySlug(slug)
  if (!found) notFound()
  const post = localizePost(found, lang)

  const others = (await getPublishedPosts())
    .filter((p) => p.id !== post.id)
    .slice(0, 3)
    .map((p) => localizePost(p, lang))
  const postUrl = `${SITE_URL}${L(`/blog/${post.slug}`)}`

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.description,
    image: post.cover_url ? [post.cover_url] : undefined,
    datePublished: post.published_at,
    dateModified: post.updated_at,
    inLanguage: post.translated ? 'en' : 'es-MX',
    keywords: post.keywords.join(', '),
    mainEntityOfPage: postUrl,
    author: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
    publisher: { '@type': 'Organization', name: SITE_NAME, logo: { '@type': 'ImageObject', url: `${SITE_URL}/logo.png` } },
  }

  return (
    <div className="font-body min-h-full bg-[#f8f6f1] text-navy-deep">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <BlogHeader />

      <article className="mx-auto max-w-[760px] px-5 pb-16 pt-10 md:pt-16">
        <nav aria-label={t('Ruta', 'Breadcrumb')} className="text-sm text-[#6f6d5c]">
          <Link href={L('/blog')} className="hover:underline">Blog</Link>
        </nav>
        <h1 className="font-poster mt-4 text-[clamp(36px,5vw,60px)] leading-[0.98]">{post.title}</h1>
        <p className="mt-5 text-[15px] text-[#6f6d5c]">
          {formatPostDate(post.published_at, lang)}, {readingMinutes(post.content_md)} {t('min de lectura', 'min read')}
        </p>
        {post.cover_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={optimizedImage(post.cover_url, 1080)} alt={post.title} fetchPriority="high" className="mt-8 aspect-[16/10] w-full rounded-md object-cover" />
        )}
        {lang === 'en' && !post.translated && (
          <p className="mt-4 rounded-md bg-[#e9e1d2] px-4 py-3 text-sm">This guide is only available in Spanish for now.</p>
        )}
        <div className="mt-6">
          <ShareButtons url={postUrl} title={post.title} />
        </div>
        <div
          className="blog-prose mt-10"
          dangerouslySetInnerHTML={{ __html: renderMarkdown(post.content_md) }}
        />

        <div className="mt-12 border-t border-[#ddd6c8] pt-6">
          <ShareButtons url={postUrl} title={post.title} />
        </div>

        <aside className="mt-10 rounded-lg bg-navy-deep p-8 text-[#f8f6f1] md:p-10">
          <h2 className="font-poster text-[clamp(28px,3vw,38px)] leading-none">{t('Quédate en el bosque', 'Stay in the forest')}</h2>
          <p className="mt-4 max-w-[30em] text-[#f8f6f1]/80">
            {t(
              'Cabañas privadas en Huasca de Ocampo con fogata, asador y algunas con jacuzzi. Reserva directo y ve el precio total al instante.',
              'Private cabins in Huasca de Ocampo with a firepit, grill and some with a hot tub. Book direct and see the total price instantly.'
            )}
          </p>
          <Link href={L('/#buscar')} className="mt-6 inline-block rounded-md bg-gold px-6 py-3 font-semibold text-navy-deep hover:bg-gold-light">
            {t('Ver cabañas disponibles', 'See available cabins')}
          </Link>
        </aside>
      </article>

      {others.length > 0 && (
        <section className="mx-auto max-w-[1240px] px-5 pb-24 md:px-10">
          <h2 className="font-poster mb-8 text-[clamp(28px,3vw,40px)] leading-none">{t('Más guías', 'More guides')}</h2>
          <div className="grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((p) => (
              <Link key={p.id} href={L(`/blog/${p.slug}`)} className="group block">
                <div className="aspect-[4/3] overflow-hidden rounded-md bg-[#e9e1d2]">
                  {p.cover_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={optimizedImage(p.cover_url, 640)} alt="" loading="lazy" className="h-full w-full object-cover" />
                  )}
                </div>
                <h3 className="font-poster mt-4 text-xl leading-none">{p.title}</h3>
              </Link>
            ))}
          </div>
        </section>
      )}

      <SiteFooter className="" />
    </div>
  )
}
