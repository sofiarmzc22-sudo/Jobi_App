import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../auth'
import PasswordField from '../PasswordField'
import { friendlyError, supabase } from '../supabase'

export default function Login() {
  const { session, loading } = useAuth()
  const loc = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState(() => window.location.hash.includes('otp_expired') ? 'El enlace del correo venció o ya se usó. Pide uno nuevo con "Olvidé mi contraseña".' : '')

  if (!loading && session) return <Navigate to={(loc.state as { from?: string } | null)?.from ?? '/'} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) setError(friendlyError(error))
    setBusy(false)
  }

  async function forgot() {
    setError(''); setInfo('')
    if (!email.trim()) { setError('Escribe tu correo arriba y vuelve a pulsar "Olvidé mi contraseña".'); return }
    setBusy(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin })
    setBusy(false)
    if (error) { setError(friendlyError(error)); return }
    // Mensaje igual exista o no la cuenta, para no revelar quién tiene cuenta.
    setInfo('Si ese correo tiene cuenta, te enviamos un enlace para crear una contraseña nueva. Revisa también spam.')
  }

  return (
    <main className="card">
      <h1>Jovi</h1>
      <p>Entra con tu correo y contraseña.</p>
      <form onSubmit={submit}>
        <label htmlFor="email">Correo</label>
        <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <PasswordField id="pw" label="Contraseña" value={password} onChange={setPassword} autoComplete="current-password" />
        {error && <p className="err" role="alert">{error}</p>}
        {info && <p className="ok" role="status">{info}</p>}
        <button disabled={busy}>{busy ? 'Un momento…' : 'Entrar'}</button>
      </form>
      <button type="button" className="link" disabled={busy} onClick={forgot}>Olvidé mi contraseña</button>
      <p>¿Primera vez? Usa el enlace de invitación que te enviaron.</p>
    </main>
  )
}
