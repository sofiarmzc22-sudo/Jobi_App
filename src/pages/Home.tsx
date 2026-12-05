import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { useMe, type Me } from '../me'
import { friendlyError, LEGAL_VERSIONS, supabase } from '../supabase'

const ROLE: Record<Me['role'], string> = { OWNER: 'Dueño', MANAGER: 'Encargado', EMPLOYEE: 'Empleado' }

export default function Home() {
  const { session, loading } = useAuth()
  const { me, all, done, choose } = useMe(session?.user.id)
  const [consents, setConsents] = useState<string[] | null>(null)
  const [error, setError] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [busy, setBusy] = useState(false)

  const loadConsents = useCallback(async () => {
    if (!me) return
    setConsents(null)
    const { data, error } = await supabase.from('consent_records').select('consent_type,document_version').eq('employee_id', me.id)
    if (error) setError(friendlyError(error))
    setConsents((data ?? []).map((c) => `${c.consent_type}:${c.document_version}`))
  }, [me])
  useEffect(() => { void loadConsents() }, [loadConsents])

  if (loading || (session && !done)) return <main className="card"><p>Cargando…</p></main>
  if (!session) return <Navigate to="/login" replace />

  async function acceptLegal() {
    if (!me) return
    setBusy(true); setError('')
    for (const [type, version] of Object.entries(LEGAL_VERSIONS)) {
      const { error } = await supabase.rpc('accept_consent', {
        p_employee_id: me.id, p_consent_type: type, p_document_version: version, p_user_agent: navigator.userAgent.slice(0, 300),
      })
      if (error) { setError(friendlyError(error)); setBusy(false); return }
    }
    setBusy(false)
    await loadConsents()
  }

  const signOut = <button className="link" onClick={() => supabase.auth.signOut()}>Cerrar sesión</button>

  if (!me) {
    return (
      <main className="card">
        <h1>Sin negocio asignado</h1>
        <p>Tu cuenta ({session.user.email}) todavía no está vinculada a un negocio. Abre el enlace de invitación que te enviaron.</p>
        {error && <p className="err">{error}</p>}
        {signOut}
      </main>
    )
  }

  const picker = all.length > 1 && (
    <>
      <label htmlFor="biz">Empresa</label>
      <select id="biz" value={me.business_id} onChange={(e) => { choose(e.target.value); setAccepted(false) }}>
        {all.map((e) => <option key={e.business_id} value={e.business_id}>{e.business_name} ({ROLE[e.role]})</option>)}
      </select>
    </>
  )

  if (consents === null) return <main className="card">{picker}<p>Cargando…</p></main>

  const needsLegal = me.role === 'OWNER' &&
    Object.entries(LEGAL_VERSIONS).some(([t, v]) => !consents.includes(`${t}:${v}`))

  if (needsLegal) {
    return (
      <main className="card">
        {picker}
        <h1>Antes de empezar</h1>
        <p>Para usar Jovi en <strong>{me.business_name}</strong> debes aceptar los términos del servicio y el contrato de encargo de datos personales.</p>
        <div className="box"><p>Aquí se mostrarán los textos legales revisados por tu abogado (versiones {LEGAL_VERSIONS.terms_of_service} y {LEGAL_VERSIONS.data_processing_agreement}).</p></div>
        <label className="check">
          <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
          <span>Acepto los términos del servicio y el contrato de encargo de datos personales.</span>
        </label>
        {error && <p className="err" role="alert">{error}</p>}
        <button disabled={!accepted || busy} onClick={acceptLegal}>{busy ? 'Guardando…' : 'Aceptar y continuar'}</button>
        {signOut}
      </main>
    )
  }

  return (
    <main className="card">
      {picker}
      <h1>Hola, {me.full_name}</h1>
      <p>{ROLE[me.role]} en <strong>{me.business_name}</strong></p>
      <div className="box"><p>Conexión con la base de datos correcta. Siguiente paso: empleados y asistencia.</p></div>
      <p><Link to="/mis-registros">Mis registros →</Link></p>
      {me.role === 'EMPLOYEE' && <p>Para registrar tu entrada o salida, escanea el QR de tu sucursal con la cámara de tu celular.</p>}
      {me.role !== 'EMPLOYEE' && <p><Link to="/sucursales">Sucursales y QR →</Link></p>}
      {me.role !== 'EMPLOYEE' && <p><Link to="/empleados">Empleados →</Link></p>}
      {me.role !== 'EMPLOYEE' && <p><Link to="/asistencias">Asistencias y revisión →</Link></p>}
      {me.role !== 'EMPLOYEE' && <p><Link to="/reportes">Reportes en Excel →</Link></p>}
      {error && <p className="err">{error}</p>}
      {signOut}
    </main>
  )
}
