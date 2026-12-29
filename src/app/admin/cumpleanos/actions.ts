'use server'

import { requireHost } from '@/lib/hosts'
import { sendBirthdaySample } from '@/lib/birthday-gifts'

// Manda al anfitrión un correo de muestra del regalo de cumpleaños.
export async function sendBirthdaySampleToMe(): Promise<{ error: string | null; to?: string }> {
  const host = await requireHost()
  if (!host.email) return { error: 'Tu cuenta no tiene correo.' }
  const r = await sendBirthdaySample(host.id as string, host.email as string, String(host.name ?? 'Christian'))
  return r.ok ? { error: null, to: host.email as string } : { error: r.error }
}
