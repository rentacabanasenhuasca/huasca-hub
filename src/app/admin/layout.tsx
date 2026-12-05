import Link from 'next/link'
import { requireHost } from '@/lib/hosts'
import { signOut } from '@/app/login/actions'
import NewVersionBanner from '@/components/NewVersionBanner'
import { getBuildId } from '@/lib/build-id'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const host = await requireHost()

  return (
    <div className="min-h-screen bg-cream">
      <header className="bg-navy-deep text-cream">
        <div className="mx-auto max-w-6xl px-4 py-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-gold-light text-[10px] tracking-[0.25em] uppercase">
              Huasca Retreats
            </p>
            <p className="text-sm font-medium">Panel de anfitrión — {host.name}</p>
          </div>
          <nav className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:gap-5 text-xs sm:text-sm">
            <Link href="/admin/propiedades" className="hover:text-gold-light transition">
              Propiedades
            </Link>
            <Link href="/admin/ventas" className="hover:text-gold-light transition">
              En venta
            </Link>
            <Link href="/admin/portada" className="hover:text-gold-light transition">
              Portada
            </Link>
            <Link href="/admin/blog" className="hover:text-gold-light transition">
              Blog
            </Link>
            <Link href="/admin/reglas" className="hover:text-gold-light transition">
              Reglas de precio
            </Link>
            <Link href="/admin/calendario" className="hover:text-gold-light transition">
              Calendario
            </Link>
            <Link href="/admin/huespedes" className="hover:text-gold-light transition">
              Huéspedes
            </Link>
            <Link href="/admin/cumpleanos" className="hover:text-gold-light transition">
              Cumpleaños
            </Link>
            <Link href="/admin/carritos" className="hover:text-gold-light transition">
              Carritos
            </Link>
            <Link href="/admin/equipo" className="hover:text-gold-light transition">
              Equipo
            </Link>
            <Link href="/admin/socios" className="hover:text-gold-light transition">
              Socios
            </Link>
            <Link href="/admin/extras" className="hover:text-gold-light transition">
              Extras
            </Link>
            <Link href="/admin/cupones" className="hover:text-gold-light transition">
              Cupones
            </Link>
            <Link href="/admin/configuracion" className="hover:text-gold-light transition">
              Configuración
            </Link>
            <a
              href="/?preview=huasca2026"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full border border-gold-light px-3 py-1 text-gold-light hover:bg-gold-light hover:text-navy-deep transition"
            >
              Ver sitio
            </a>
            <form action={signOut}>
              <button className="text-stone hover:text-burnt-orange transition">
                Salir
              </button>
            </form>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">{children}</main>
      <NewVersionBanner buildId={getBuildId()} />
    </div>
  )
}
