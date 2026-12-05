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

  if (!loading && session) return <Navigate to={(loc.state as { from?: string } | null)?.from ?? '/'} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) setError(friendlyError(error))
    setBusy(false)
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
        <button disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
      <p>¿Primera vez? Usa el enlace de invitación que te enviaron.</p>
    </main>
  )
}
