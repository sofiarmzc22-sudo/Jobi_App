import { useCallback, useEffect, useState } from 'react'
import { Navigate, useLocation, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { ATTENDANCE_CONSENTS, friendlyError, supabase } from '../supabase'

type Result = {
  event_id: string; outcome: 'accepted' | 'flagged'; reason_codes: string[]
  occurred_at: string; branch_name: string; was_duplicate: boolean
}


// Mensajes para la persona que registra (segunda persona)
const REASONS: Record<string, string> = {
  branch_not_assigned: 'no estás asignado a esta sucursal',
  no_location: 'no se pudo obtener tu ubicación',
  accuracy_unavailable: 'tu teléfono no reportó la precisión del GPS',
  low_accuracy: 'la precisión de tu GPS es baja',
  outside_radius: 'parece que no estás dentro del local',
  unexpected_sequence: 'el movimiento no corresponde con tu registro anterior (por ejemplo, dos entradas seguidas)',
  shared_device: 'este dispositivo se usó con otra persona hoy',
}

function deviceId(): string | null {
  try {
    let id = localStorage.getItem('jovi_device')
    if (!id) { id = crypto.randomUUID(); localStorage.setItem('jovi_device', id) }
    return id
  } catch { return null }
}

function getPosition(): Promise<GeolocationPosition | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null)
    navigator.geolocation.getCurrentPosition((p) => resolve(p), () => resolve(null),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 })
  })
}

export default function Attend() {
  const { token = '' } = useParams()
  const loc = useLocation()
  const { session, loading } = useAuth()
  const [me, setMe] = useState<{ id: string; full_name: string; branch_name: string } | null>(null)
  const [ctxDone, setCtxDone] = useState(false)
  const [needConsent, setNeedConsent] = useState<boolean | null>(null)
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<{ type: 'in' | 'out'; r: Result } | null>(null)

  const loadConsents = useCallback(async () => {
    if (!me) return
    const { data } = await supabase.from('consent_records').select('consent_type,document_version').eq('employee_id', me.id)
    const have = new Set((data ?? []).map((c) => `${c.consent_type}:${c.document_version}`))
    setNeedConsent(Object.entries(ATTENDANCE_CONSENTS).some(([t, v]) => !have.has(`${t}:${v}`)))
  }, [me])
  useEffect(() => { void loadConsents() }, [loadConsents])

  useEffect(() => {
    if (!session) return
    supabase.rpc('qr_context', { p_token: token }).then(({ data, error }) => {
      if (error) setError(friendlyError(error))
      else { const d = data as { employee_id: string; full_name: string; branch_name: string }; setMe({ id: d.employee_id, full_name: d.full_name, branch_name: d.branch_name }) }
      setCtxDone(true)
    })
  }, [session, token])

  if (loading || (session && !ctxDone)) return <main className="card"><p>Cargando…</p></main>
  if (!session) return <Navigate to="/login" replace state={{ from: loc.pathname }} />
  if (!me) {
    return (
      <main className="card">
        <h1>No se pudo abrir este QR</h1>
        <p className="err" role="alert">{error || 'Este QR no corresponde a tu cuenta.'}</p>
        <p>Si perteneces a este negocio, entra con la cuenta correcta ({session.user.email} está activa ahora).</p>
        <button className="link" onClick={() => supabase.auth.signOut()}>Cerrar sesión</button>
      </main>
    )
  }
  if (needConsent === null) return <main className="card"><p>Cargando…</p></main>

  async function acceptConsents() {
    if (!me) return
    setBusy(true); setError('')
    for (const [type, version] of Object.entries(ATTENDANCE_CONSENTS)) {
      const { error } = await supabase.rpc('accept_consent', {
        p_employee_id: me.id, p_consent_type: type, p_document_version: version, p_user_agent: navigator.userAgent.slice(0, 300),
      })
      if (error) { setError(friendlyError(error)); setBusy(false); return }
    }
    setBusy(false)
    await loadConsents()
  }

  async function record(type: 'in' | 'out') {
    setBusy(true); setError(''); setResult(null)
    const pos = await getPosition()
    const { data, error } = await supabase.rpc('record_attendance', {
      p_token: token, p_event_type: type,
      p_latitude: pos?.coords.latitude ?? null, p_longitude: pos?.coords.longitude ?? null,
      p_accuracy_m: pos?.coords.accuracy ?? null,
      p_device_id: deviceId(), p_user_agent: navigator.userAgent.slice(0, 300),
    })
    setBusy(false)
    if (error) { setError(friendlyError(error)); return }
    setResult({ type, r: data as Result })
  }

  if (needConsent) {
    return (
      <main className="card">
        <h1>Aviso de privacidad</h1>
        <p>Para registrar tu asistencia, Jovi usa tu ubicación solo en el momento de registrar, para comprobar que estás en el local.</p>
        <div className="box"><p>Aquí se mostrará el aviso de privacidad revisado por tu abogado (versión {ATTENDANCE_CONSENTS.privacy_notice}) y la descripción del método de registro (versión {ATTENDANCE_CONSENTS.attendance_method}).</p></div>
        <label className="check">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>He leído el aviso de privacidad y acepto registrar mi asistencia por QR y ubicación.</span>
        </label>
        {error && <p className="err" role="alert">{error}</p>}
        <button disabled={!agree || busy} onClick={acceptConsents}>{busy ? 'Guardando…' : 'Aceptar y continuar'}</button>
      </main>
    )
  }

  const time = result && new Date(result.r.occurred_at).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Mexico_City' })

  return (
    <main className="card">
      <h1>Registrar asistencia</h1>
      <p>Hola, {me.full_name}. Sucursal: <strong>{me.branch_name}</strong>. Elige qué quieres registrar. Si el teléfono lo pide, permite el acceso a tu ubicación.</p>
      <button disabled={busy} onClick={() => record('in')}>{busy ? 'Registrando…' : 'Registrar ENTRADA'}</button>
      <button className="secondary" disabled={busy} onClick={() => record('out')}>Registrar SALIDA</button>
      {error && <p className="err" role="alert">{error}</p>}
      {result && result.r.outcome === 'accepted' && (
        <div className="box" role="status">
          <p className="ok"><strong>{result.type === 'in' ? 'Entrada' : 'Salida'} registrada a las {time}</strong> en {result.r.branch_name}.</p>
          {result.r.was_duplicate && <p>Ya habías registrado esto hace un momento; no se duplicó.</p>}
        </div>
      )}
      {result && result.r.outcome === 'flagged' && (
        <div className="box" role="status">
          <p><strong>Tu registro de las {time} quedó guardado, pero pasa a revisión de tu encargado.</strong></p>
          <ul>{result.r.reason_codes.map((c) => <li key={c}>{REASONS[c] ?? c}</li>)}</ul>
          <p>Si fue un error de ubicación, sal al exterior y vuelve a intentarlo.</p>
        </div>
      )}
    </main>
  )
}
