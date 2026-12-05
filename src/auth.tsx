import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

type Ctx = { session: Session | null; loading: boolean; recovery: boolean; endRecovery: () => void; linkError: string }
const AuthCtx = createContext<Ctx>({ session: null, loading: true, recovery: false, endRecovery: () => {}, linkError: '' })
export const useAuth = () => useContext(AuthCtx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  // El enlace del correo de "olvidé mi contraseña" trae type=recovery en la dirección.
  const [recovery, setRecovery] = useState(() => window.location.hash.includes('type=recovery'))
  // Si el enlace del correo venció o ya se usó, Supabase lo indica en la dirección (error_code=otp_expired).
  const [linkError] = useState(() => {
    const h = window.location.hash
    if (h.includes('otp_expired')) return 'El enlace del correo venció o ya se usó. Pide uno nuevo con "Olvidé mi contraseña" y ábrelo en cuanto llegue.'
    if (h.includes('error=')) return 'El enlace del correo no funcionó. Pide uno nuevo con "Olvidé mi contraseña".'
    return ''
  })
  useEffect(() => {
    if (linkError) history.replaceState(null, '', window.location.pathname)
  }, [linkError])
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false) })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
    })
    return () => sub.subscription.unsubscribe()
  }, [])
  const endRecovery = () => { setRecovery(false); history.replaceState(null, '', window.location.pathname) }
  return <AuthCtx.Provider value={{ session, loading, recovery, endRecovery, linkError }}>{children}</AuthCtx.Provider>
}
