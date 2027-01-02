'use client'

import Link from 'next/link'
import { useLang } from '@/components/LangProvider'
import { withLang } from '@/lib/i18n'

// Casilla obligatoria antes de pagar. La fecha, hora y versión aceptada se
// guardan en el servidor (ver saveStripeCheckout en src/lib/stripe-checkout.ts).
export default function PoliciesCheckbox({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const lang = useLang()
  const en = lang === 'en'
  const link = (path: string, text: string) => (
    <Link href={withLang(lang, path)} target="_blank" className="font-medium underline underline-offset-2">
      {text}
    </Link>
  )
  return (
    <label className="flex items-start gap-2 rounded-2xl border-2 border-gold/50 bg-gold/10 p-3 text-sm text-navy-deep">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#a4512f]" />
      <span>
        {en ? 'I have read and accept the ' : 'Leí y acepto el '}
        {link('/reglamento', en ? 'house rules' : 'reglamento')}
        {en ? ', the ' : ', la '}
        {link('/politicas#cancelacion', en ? 'cancellation policy' : 'política de cancelación')}
        {en ? ' and the ' : ' y el '}
        {link('/politicas#privacidad', en ? 'use of my data and payment method' : 'uso de mis datos y mi método de pago')}
        {en ? '. (required)' : '. (obligatorio)'}
      </span>
    </label>
  )
}
