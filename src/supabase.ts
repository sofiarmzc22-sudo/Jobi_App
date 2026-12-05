import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const configMissing = !url || !key || url.includes('TU-PROYECTO')

// Solo se usa la clave pública (anon/publishable). NUNCA pongas aquí la service_role.
export const supabase = createClient(url || 'http://localhost', key || 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

// Versiones de los documentos legales que se aceptan (deben coincidir con lo que muestres al usuario).
export const LEGAL_VERSIONS = {
  terms_of_service: 'tos-1',
  data_processing_agreement: 'dpa-1',
} as const

export const ATTENDANCE_CONSENTS = {
  privacy_notice: 'pn-1',
  attendance_method: 'am-1',
} as const

const MESSAGES: Record<string, string> = {
  invalid_invitation: 'El enlace de invitación no es válido, ya se usó o venció. Pide uno nuevo.',
  invitation_email_mismatch: 'Esta invitación es para otro correo. Entra con el correo al que se envió.',
  not_authenticated: 'Tu sesión expiró. Entra de nuevo.',
  forbidden: 'No tienes permiso para hacer esto (¿tu cuenta pertenece a este negocio y está activa?).',
  qr_mode_dynamic: 'Esta sucursal usa el QR que cambia solo.',
  qr_mode_static: 'Esta sucursal usa QR impreso.',
  qr_mode_unchanged: 'La sucursal ya usa ese modo de QR.',
  employee_not_invitable: 'Esta persona ya aceptó su invitación o no se le puede invitar.',
  self_action_not_allowed: 'No puedes revisar tus propios registros; debe hacerlo otra persona.',
  note_required: 'Escribe una nota para rechazar.',
  not_found: 'No se encontró el registro.',
  reason_required: 'Elige un motivo.',
  invalid_reason: 'Ese motivo no corresponde a la decisión elegida.',
  invalid_scope: 'Elige qué quieres descargar.',
  invalid_dates: 'El periodo no es válido.',
  invalid_qr: 'Este QR ya no es válido. Pide al encargado el QR vigente.',
  consent_required: 'Falta aceptar el aviso de privacidad.',
  too_many_attempts: 'Demasiados intentos seguidos. Espera unos minutos.',
}

export function friendlyError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e)
  for (const k of Object.keys(MESSAGES)) if (msg.includes(k)) return MESSAGES[k]
  if (/Invalid login credentials/i.test(msg)) return 'Correo o contraseña incorrectos.'
  if (/Email not confirmed/i.test(msg)) return 'Falta confirmar tu correo. Revisa tu bandeja.'
  if (/password/i.test(msg) && /(weak|should|least|characters|pwned|breach)/i.test(msg)) return 'La contraseña no cumple los requisitos de seguridad. Usa una más larga y variada.'
  if (/already registered|already been registered/i.test(msg)) return 'Ese correo ya tiene cuenta. Usa "Ya tengo cuenta".'
  if (/different from the old password|same_password/i.test(msg)) return 'La contraseña nueva debe ser distinta a la anterior.'
  if (/dynamically imported module|Importing a module script failed|error loading dynamically/i.test(msg)) return 'Hay una versión nueva de la app. Recarga la página (Ctrl + F5) e intenta de nuevo.'
  if (/rate limit/i.test(msg)) return 'Demasiados intentos. Espera unos minutos.'
  // Error no previsto: se muestra un código corto para poder diagnosticarlo (sin datos personales).
  const code = (e as { code?: string })?.code
  return `Ocurrió un error. Intenta de nuevo. (detalle: ${[code, msg].filter(Boolean).join(' · ').slice(0, 160)})`
}
