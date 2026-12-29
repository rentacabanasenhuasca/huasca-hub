'use client'

// Aviso contra estafas: hay gente que manda los links reales del sitio y pide
// que la reserva se le pague a ella. Se ve hasta arriba de todas las páginas
// públicas (franja roja, sin botón de cerrar a propósito) y otra vez en el
// cuadro de reserva de cada cabaña (compact). El teléfono sale de
// /admin/configuracion, igual que el botón flotante de WhatsApp.
import { usePathname } from 'next/navigation'
import { useLang } from '@/components/LangProvider'
import { isTranslatablePath, stripLang } from '@/lib/i18n'
import { trackMetaEvent } from '@/lib/meta-pixel'
import { SITE_URL } from '@/lib/site'

const DOMAIN = SITE_URL.replace(/^https?:\/\/(www\.)?/, '')

/** 5215527327670 → "55 2732 7670" */
function displayPhone(digits: string) {
  const d = digits.slice(-10)
  return d.length === 10 ? `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}` : digits
}

export default function ScamNotice({ phone, compact = false }: { phone: string | null; compact?: boolean }) {
  const pathname = usePathname() || '/'
  const en = useLang() === 'en'
  // En los paneles internos (/admin, /equipo, /socios, /login) no aparece.
  if (!isTranslatablePath(stripLang(pathname))) return null

  const digits = (phone ?? '').replace(/\D/g, '')
  const whatsapp = digits ? (
    <>
      {en ? ' or through our WhatsApp ' : ' o por nuestro WhatsApp '}
      <a
        href={`https://wa.me/${digits}`}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackMetaEvent('Contact')}
        className="whitespace-nowrap font-extrabold underline underline-offset-2"
      >
        {displayPhone(digits)}
      </a>
    </>
  ) : null

  // Versión corta: el cuadro de reserva se queda fijo al bajar en computadora
  // y no debe crecer tanto que esconda el botón de pagar.
  if (compact) {
    return (
      <aside
        aria-label={en ? 'Scam warning' : 'Aviso contra estafas'}
        className="font-body mb-5 rounded-lg border-2 border-[#b3261e] bg-[#fdecea] px-4 py-3 text-sm leading-snug text-[#7a1610]"
      >
        <strong className="font-extrabold">{en ? '⚠️ Beware of scams. ' : '⚠️ Cuidado con las estafas. '}</strong>
        {en ? 'Book only on this website' : 'Reserva solo en este sitio'}
        {whatsapp}. {en ? 'Do not pay anyone else.' : 'No le pagues a nadie más.'}
      </aside>
    )
  }

  return (
    <aside
      aria-label={en ? 'Scam warning' : 'Aviso contra estafas'}
      className="font-body shrink-0 bg-[#b3261e] px-4 py-3 text-center text-[15px] leading-snug text-white sm:px-6 sm:text-base"
    >
      <p className="text-lg font-extrabold sm:text-xl">
        {en ? '⚠️ Beware of scams' : '⚠️ Cuidado con las estafas'}
      </p>
      <p className="mx-auto mt-1 max-w-4xl">
        {en ? 'We only take bookings on this website, ' : 'Solo aceptamos reservas en este sitio, '}
        <strong className="font-extrabold">{DOMAIN}</strong>
        {whatsapp}.{' '}
        {en
          ? 'If someone sent you this link and asks you to book with them or pay them, it is a scam: do not send money.'
          : 'Si alguien te mandó este enlace y te pide que le reserves o le pagues a esa persona, es una estafa: no le deposites.'}
      </p>
    </aside>
  )
}
