import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import PasswordField, { passwordIsStrong } from '../PasswordField'
import { friendlyError, supabase } from '../supabase'

// Se muestra cuando la persona entra desde el enlace del correo de "olvidé mi contraseña".
export default function ResetPassword() {
  const { session, loading, endRecovery } = useAuth()
  const nav = useNavigate()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (loading) return <main className="card"><p>Cargando…</p></main>
  if (!session) {
    return (
      <main className="card">
        <h1>El enlace no es válido</h1>
        <p>Puede haber vencido o ya se usó. Pide uno nuevo desde "Olvidé mi contraseña".</p>
        <button onClick={() => { endRecovery(); nav('/login', { replace: true }) }}>Ir a iniciar sesión</button>
      </main>
    )
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!passwordIsStrong(pw)) { setError('La contraseña aún no cumple todos los requisitos.'); return }
    if (pw !== pw2) { setError('Las contraseñas no coinciden.'); return }
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password: pw })
    setBusy(false)
    if (error) { setError(friendlyError(error)); return }
    endRecovery()
    nav('/', { replace: true })
  }

  return (
    <main className="card">
      <h1>Nueva contraseña</h1>
      <p>Escribe la contraseña nueva para {session.user.email}.</p>
      <form onSubmit={submit}>
        <PasswordField id="np" label="Contraseña nueva" value={pw} onChange={setPw} autoComplete="new-password" showRules />
        <PasswordField id="np2" label="Repite la contraseña" value={pw2} onChange={setPw2} autoComplete="new-password" />
        {error && <p className="err" role="alert">{error}</p>}
        <button disabled={busy}>{busy ? 'Guardando…' : 'Guardar contraseña'}</button>
      </form>
    </main>
  )
}
