import type { Metadata } from 'next'
import Link from 'next/link'
import Image from 'next/image'
import { getLang } from '@/lib/i18n-server'
import { tr, withLang } from '@/lib/i18n'
import FindBookingForm from './FindBookingForm'

export const metadata: Metadata = {
  title: 'Mi reserva — Huasca Retreats',
  description: 'Consulta tu reserva en Huasca Retreats con el correo que usaste al reservar.',
}

// "Mi reserva": el huésped escribe su correo y le mandamos un link para ver
// sus reservas (ver ./actions.ts).
export default async function MiReservaPage() {
  const lang = await getLang()
  const t = (es: string, en: string) => tr(lang, es, en)
  return (
    <div className="font-body min-h-full bg-cream flex flex-col">
      <div className="px-4 pt-4">
        <div className="max-w-md mx-auto flex justify-center">
          <Link href={withLang(lang, '/')} aria-label="Huasca Retreats">
            <Image src="/logo.png" alt="Huasca Retreats" width={800} height={750} className="h-16 w-auto sm:h-20" />
          </Link>
        </div>
      </div>
      <main className="flex-1 flex items-start justify-center px-4 py-10">
        <div className="max-w-md w-full rounded-3xl border border-stone/10 bg-white p-7 shadow-sm space-y-4">
          <h1 className="font-display text-2xl text-navy-deep">{t('Mi reserva', 'My booking')}</h1>
          <p className="text-sm text-stone">
            {t(
              'Escribe el correo con el que reservaste y te mandamos un link para ver tu reserva: cabaña, fechas, huéspedes, extras y total. Desde ahí también puedes pedir que te reenviemos tu confirmación con las instrucciones de llegada.',
              'Enter the email you used to book and we’ll send you a link to see your booking: cabin, dates, guests, extras and total. From there you can also have your confirmation with arrival instructions sent again.'
            )}
          </p>
          <FindBookingForm lang={lang} />
        </div>
      </main>
    </div>
  )
}
