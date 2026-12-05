import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { useMe } from '../me'
import { fmtTime, REASON_LABEL, REASONS, STATUS_LABEL } from '../labels'
import { friendlyError, supabase } from '../supabase'

type Ev = {
  id: string; event_type: 'in' | 'out'; occurred_at: string; work_date: string; branch_id: string
  effective_status: string; reason_codes: string[]; review_reason_code: string | null; review_note: string | null; note: string | null
}

const fmtDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })

// Tiempo estimado: suma entrada→salida de los registros válidos del día. Es informativo, no es nómina.
function estimate(evs: Ev[]): string | null {
  const valid = evs.filter((e) => e.effective_status === 'valid').sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))
  let ms = 0, start: number | null = null
  for (const e of valid) {
    const t = new Date(e.occurred_at).getTime()
    if (e.event_type === 'in') start = t
    else if (start !== null) { ms += t - start; start = null }
  }
  if (ms <= 0) return null
  const m = Math.round(ms / 60000)
  return `${Math.floor(m / 60)} h ${m % 60} min`
}

export default function MyAttendance() {
  const { session, loading } = useAuth()
  const { me, done } = useMe(session?.user.id)
  const [evs, setEvs] = useState<Ev[]>([])
  const [branches, setBranches] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)

  const load = useCallback(async () => {
    if (!me) return
    const since = new Date(Date.now() - 30 * 86400000).toISOString()
    const [e, b] = await Promise.all([
      supabase.from('attendance_effective')
        .select('id,event_type,occurred_at,work_date,branch_id,effective_status,reason_codes,review_reason_code,review_note,note')
        .eq('employee_id', me.id).gte('occurred_at', since).order('occurred_at', { ascending: false }).limit(300),
      supabase.from('branches').select('id,name').eq('business_id', me.business_id),
    ])
    if (e.error) setError(friendlyError(e.error))
    setEvs((e.data ?? []) as Ev[])
    setBranches(Object.fromEntries((b.data ?? []).map((x) => [x.id, x.name])))
    setReady(true)
  }, [me])
  useEffect(() => { void load() }, [load])

  if (loading || (session && !done)) return <main className="card"><p>Cargando…</p></main>
  if (!session) return <Navigate to="/login" replace />
  if (!me) return <Navigate to="/" replace />

  const days = [...new Set(evs.map((e) => e.work_date))]

  return (
    <main className="card">
      <p><Link to="/">← Inicio</Link></p>
      <h1>Mis registros</h1>
      <p>{me.business_name} · últimos 30 días</p>
      {error && <p className="err" role="alert">{error}</p>}
      {ready && evs.length === 0 && <p>Aún no tienes registros. Escanea el QR de tu sucursal para registrar tu entrada o salida.</p>}
      {days.map((d) => {
        const list = evs.filter((e) => e.work_date === d).sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))
        const total = estimate(list)
        return (
          <div className="box" key={d}>
            <strong>{fmtDate(d)}</strong>
            {total && <p>Tiempo registrado (estimado): {total}</p>}
            <ul className="plain">
              {list.map((e) => (
                <li key={e.id}>
                  {e.event_type === 'in' ? 'Entrada' : 'Salida'} · {fmtTime(e.occurred_at)}{branches[e.branch_id] ? ` · ${branches[e.branch_id]}` : ''}
                  <span className="badge">{STATUS_LABEL[e.effective_status] ?? e.effective_status}</span>
                  {e.effective_status === 'pending_review' && e.reason_codes.length > 0 && (
                    <div className="sub">Tu encargado lo revisará porque: {e.reason_codes.map((c) => REASONS[c] ?? c).join('; ')}.</div>
                  )}
                  {e.review_reason_code && (
                    <div className="sub">Revisión: {REASON_LABEL[e.review_reason_code] ?? e.review_reason_code}{e.review_note ? ` · ${e.review_note}` : ''}</div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )
      })}
      {evs.length === 300 && <p>Se muestran los 300 más recientes.</p>}
      <p className="sub">Si algún registro está mal, avísale a tu encargado: él puede corregirlo dejando constancia. Puedes pedir una copia de todos tus datos a tu empleador.</p>
    </main>
  )
}
