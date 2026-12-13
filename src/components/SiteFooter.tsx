import Link from 'next/link'
import Image from 'next/image'
import { LANDINGS } from '@/lib/seo-landings'
import { localizedLanding } from '@/lib/seo-landings-en'
import { getLang } from '@/lib/i18n-server'
import { tr, withLang } from '@/lib/i18n'

// Footer compartido de las páginas públicas (diseño 2026): franja verde
// bosque con logo y tres columnas de links.
export default async function SiteFooter({ className = 'mt-16' }: { className?: string }) {
  const lang = await getLang()
  const t = (es: string, en: string) => tr(lang, es, en)
  const L = (href: string) => withLang(lang, href)
  const link = 'opacity-80 hover:opacity-100 hover:underline underline-offset-2'
  return (
    <footer className={`${className} bg-navy-deep pb-10 pt-20 text-[#e9e1d2]`}>
      <div className="mx-auto max-w-[1240px] px-5 md:px-10">
        <div className="grid grid-cols-2 gap-12 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div className="col-span-2 md:col-span-1">
            <Link href={L('/')} aria-label="Huasca Retreats">
              <Image src="/logo.png" alt="Huasca Retreats" width={800} height={750} className="h-24 w-auto" />
            </Link>
            <p className="mt-5 max-w-[20em] text-[15px] opacity-75">
              {t('Cabañas en el bosque de Huasca de Ocampo, Hidalgo. Reserva directo con nosotros.', 'Forest cabins in Huasca de Ocampo, Hidalgo, Mexico. Book directly with us.')}
            </p>
          </div>
          <div>
            <h4 className="font-poster mb-5 text-xl text-gold">{t('Hospédate', 'Stay')}</h4>
            <ul className="grid gap-2.5 text-[15px]">
              <li><Link href={L('/#resultados')} className={link}>{t('Todas las cabañas', 'All cabins')}</Link></li>
              <li><Link href={L('/#calendario-disponibilidad')} className={link}>{t('Disponibilidad', 'Availability')}</Link></li>
              <li><Link href={L('/extras')} className={link}>Extras</Link></li>
              <li><Link href={L('/blog')} className={link}>{t('Blog y guías', 'Blog & guides')}</Link></li>
              <li><Link href={L('/en-venta')} className={link}>{t('Casas en venta', 'Homes for sale')}</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-poster mb-5 text-xl text-gold">{t('Conoce', 'Explore')}</h4>
            <ul className="grid gap-2.5 text-[15px]">
              {LANDINGS.map((l) => localizedLanding(lang, l)).map((l) => (
                <li key={l.slug}><Link href={L(`/${l.slug}`)} className={link}>{l.label}</Link></li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="font-poster mb-5 text-xl text-gold">{t('Información', 'Information')}</h4>
            <ul className="grid gap-2.5 text-[15px]">
              <li><Link href={L('/mi-reserva')} className={link}>{t('Mi reserva', 'My booking')}</Link></li>
              <li><Link href={L('/politicas')} className={link}>{t('Políticas', 'Policies')}</Link></li>
              <li><Link href={L('/reglamento')} className={link}>{t('Reglamento', 'House rules')}</Link></li>
              <li><a href={lang === 'en' ? '/?lang=es' : '/en'} className={link}>{lang === 'en' ? 'Ver en español' : 'View in English'}</a></li>
              {lang === 'es' && <li><Link href="/socios/registro" className={link}>Anuncia tu cabaña</Link></li>}
              {lang === 'es' && <li><Link href="/admin" className={link}>Panel de anfitrión</Link></li>}
            </ul>
          </div>
        </div>
        <div className="mt-16 flex flex-col justify-between gap-2 border-t border-[#e9e1d2]/15 pt-6 text-[13px] opacity-60 sm:flex-row">
          <span>© {new Date().getFullYear()} Huasca Retreats</span>
          <span>Huasca de Ocampo, Hidalgo, {t('México', 'Mexico')}</span>
        </div>
      </div>
    </footer>
  )
}
