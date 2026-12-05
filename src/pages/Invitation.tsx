import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import PasswordField, { passwordIsStrong } from '../PasswordField'
import { friendlyError, supabase } from '../supabase'

// Pantalla de invitación: crea la cuenta (si no existe) y vincula al empleado con el token.
export default function Invitation() {
  const { token = '' } = useParams()
  const { session, loading } = useAuth()
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'signup' | 'login'>('signup')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  async function accept() {
    setBusy(true); setError('')
    const { error } = await supabase.rpc('accept_invitation', { p_token: token })
    setBusy(false)
    if (error) { setError(friendlyError(error)); return }
    nav('/', { replace: true })
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(''); setInfo('')
    if (mode === 'signup' && !passwordIsStrong(password)) { setError('La contraseña aún no cumple todos los requisitos.'); setBusy(false); return }
    if (mode === 'signup') {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(), password,
        options: { emailRedirectTo: `${window.location.origin}/invitacion/${token}` },
      })
      if (error) { setError(friendlyError(error)); setBusy(false); return }
      if (!data.session) {
        setInfo('Te enviamos un correo para confirmar tu cuenta. Confírmalo y vuelve a abrir este mismo enlace de invitación.')
        setBusy(false); return
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (error) { setError(friendlyError(error)); setBusy(false); return }
    }
    setBusy(false)
  }

  if (loading) return <main className="card"><p>Cargando…</p></main>

  if (session) {
    return (
      <main className="card">
        <h1>Aceptar invitación</h1>
        <p>Entraste como <strong>{session.user.email}</strong>. La invitación solo funciona si fue enviada a este correo.</p>
        {error && <p className="err" role="alert">{error}</p>}
        <button onClick={accept} disabled={busy}>{busy ? 'Vinculando…' : 'Aceptar invitación'}</button>
        <button className="link" onClick={() => supabase.auth.signOut()}>Usar otro correo</button>
      </main>
    )
  }

  return (
    <main className="card">
      <h1>Te invitaron a Jovi</h1>
      <p>{mode === 'signup' ? 'Crea tu cuenta con el correo al que llegó la invitación.' : 'Entra a tu cuenta para aceptar la invitación.'}</p>
      <form onSubmit={submit}>
        <label htmlFor="email">Correo</label>
        <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <PasswordField id="pw" label="Contraseña" value={password} onChange={setPassword}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} showRules={mode === 'signup'} />
        {error && <p className="err" role="alert">{error}</p>}
        {info && <p className="ok">{info}</p>}
        <button disabled={busy}>{busy ? 'Un momento…' : mode === 'signup' ? 'Crear cuenta' : 'Entrar'}</button>
      </form>
      <button className="link" onClick={() => setMode(mode === 'signup' ? 'login' : 'signup')}>
        {mode === 'signup' ? 'Ya tengo cuenta' : 'Crear cuenta nueva'}
      </button>
    </main>
  )
}
