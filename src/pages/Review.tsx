import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { useMe } from '../me'
import { APPROVE_REASONS, fmtTime, REASON_LABEL, REASONS, STATUS_LABEL, VOID_REASONS } from '../labels'
import { friendlyError, supabase } from '../supabase'

type Ev = {
  id: string; employee_id: string; branch_id: string; event_type: 'in' | 'out'; source: 'qr_geo' | 'manual'
  occurred_at: string; outcome: string; reason_codes: string[]; distance_m: number | null; accuracy_m: number | null
  latitude: number | null; longitude: number | null; effective_status: string; review_decision: string | null
  review_note: string | null; review_reason_code: string | null; note: string | null
}

function ReviewCard(props: { ev: Ev; who: string; branch: string; onDone: () => void }) {
  const { ev } = props
  const [note, setNote] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const canApprove = APPROVE_REASONS.some(([c]) => c === reason)
  const canVoid = VOID_REASONS.some(([c]) => c === reason)

  async function decide(decision: 'approved' | 'voided') {
    if (!reason) { setError('Elige un motivo de la lista.'); return }
    if (reason === 'other' && note.trim().length < 3) { setError('Con "Otro" escribe una nota (mínimo 3 letras).'); return }
    setBusy(true); setError('')
    const { error } = await supabase.rpc('review_attendance', {
      p_event_id: ev.id, p_decision: decision, p_reason_code: reason, p_note: note.trim() || null,
    })
    setBusy(false)
    if (error) { setError(friendlyError(error)); return }
    props.onDone()
  }

  return (
    <div className="box">
      <strong>{props.who}</strong> · {ev.event_type === 'in' ? 'Entrada' : 'Salida'}
      <p>{fmtTime(ev.occurred_at)} · {props.branch}{ev.source === 'manual' ? ' · captura manual' : ''}</p>
      {ev.reason_codes.length > 0 && <ul>{ev.reason_codes.map((c) => <li key={c}>{REASONS[c] ?? c}</li>)}</ul>}
      {ev.distance_m !== null && <p>Distancia al local: {Math.round(ev.distance_m)} m{ev.accuracy_m !== null ? ` (precisión del GPS ≈ ${Math.round(ev.accuracy_m)} m)` : ''}.
        {ev.latitude !== null && ev.longitude !== null && <> <a target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${ev.latitude}&mlon=${ev.longitude}#map=18/${ev.latitude}/${ev.longitude}`}>Ver en el mapa</a></>}</p>}
      {ev.note && <p>Nota: {ev.note}</p>}
      {ev.effective_status === 'pending_review' ? (
        <>
          <label htmlFor={`r-${ev.id}`}>Motivo</label>
          <select id={`r-${ev.id}`} value={reason} onChange={(e) => { setReason(e.target.value); setError('') }}>
            <option value="">Elige un motivo…</option>
            <optgroup label="Para aprobar">{APPROVE_REASONS.map(([c, l]) => <option key={`a-${c}`} value={c}>{l}</option>)}</optgroup>
            <optgroup label="Para rechazar">{VOID_REASONS.map(([c, l]) => <option key={`v-${c}`} value={c}>{l}</option>)}</optgroup>
          </select>
          <label htmlFor={`n-${ev.id}`}>Nota {reason === 'other' ? '(obligatoria)' : '(opcional)'}</label>
          <input id={`n-${ev.id}`} type="text" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          {error && <p className="err" role="alert">{error}</p>}
          <button disabled={busy || !canApprove} onClick={() => decide('approved')}>Aprobar</button>
          <button className="secondary" disabled={busy || !canVoid} onClick={() => decide('voided')}>Rechazar</button>
          {reason && <p>{canApprove && canVoid ? 'Este motivo sirve para aprobar o rechazar.' : canApprove ? 'Este motivo solo se usa para aprobar.' : 'Este motivo solo se usa para rechazar.'}</p>}
        </>
      ) : (
        <p><span className="badge">{STATUS_LABEL[ev.effective_status] ?? ev.effective_status}</span>{ev.review_reason_code ? ` · ${REASON_LABEL[ev.review_reason_code] ?? ev.review_reason_code}` : ''}{ev.review_note ? ` · ${ev.review_note}` : ''}</p>
      )}
    </div>
  )
}

export default function Review() {
  const { session, loading } = useAuth()
  const { me, done } = useMe(session?.user.id)
  const [tab, setTab] = useState<'pending' | 'all'>('pending')
  const [evs, setEvs] = useState<Ev[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [branches, setBranches] = useState<Record<string, string>>({})
  const [branchFilter, setBranchFilter] = useState('')
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)

  const load = useCallback(async () => {
    if (!me) return
    setError('')
    const since = new Date(Date.now() - 30 * 86400000).toISOString()
    let q = supabase.from('attendance_effective')
      .select('id,employee_id,branch_id,event_type,source,occurred_at,outcome,reason_codes,distance_m,accuracy_m,latitude,longitude,effective_status,review_decision,review_note,review_reason_code,note')
      .eq('business_id', me.business_id).gte('occurred_at', since).order('occurred_at', { ascending: false }).limit(300)
    if (tab === 'pending') q = q.eq('effective_status', 'pending_review')
    if (branchFilter) q = q.eq('branch_id', branchFilter)
    const [e, em, br] = await Promise.all([
      q,
      supabase.from('employees').select('id,full_name').eq('business_id', me.business_id),
      supabase.from('branches').select('id,name').eq('business_id', me.business_id),
    ])
    const err = e.error || em.error || br.error
    if (err) { setError(friendlyError(err)); setReady(true); return }
    setEvs((e.data ?? []) as Ev[])
    setNames(Object.fromEntries((em.data ?? []).map((x) => [x.id, x.full_name])))
    setBranches(Object.fromEntries((br.data ?? []).map((x) => [x.id, x.name])))
    setReady(true)
  }, [me, tab, branchFilter])
  useEffect(() => { void load() }, [load])

  if (loading || (session && !done)) return <main className="card"><p>Cargando…</p></main>
  if (!session) return <Navigate to="/login" replace />
  if (!me || me.role === 'EMPLOYEE') return <Navigate to="/" replace />

  return (
    <main className="card">
      <p><Link to="/">← Inicio</Link></p>
      <h1>Asistencias</h1>
      <p>{me.business_name} · últimos 30 días</p>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'pending'} className={tab === 'pending' ? 'tab on' : 'tab'} onClick={() => setTab('pending')}>Por revisar</button>
        <button role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? 'tab on' : 'tab'} onClick={() => setTab('all')}>Todas</button>
      </div>
      {Object.keys(branches).length > 1 && (
        <select aria-label="Filtrar por sucursal" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
          <option value="">Todas las sucursales</option>
          {Object.entries(branches).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
        </select>
      )}
      {error && <p className="err" role="alert">{error}</p>}
      {ready && evs.length === 0 && <p>{tab === 'pending' ? 'No hay registros por revisar. 🎉' : 'Aún no hay registros en este periodo.'}</p>}
      {evs.map((ev) => (
        <ReviewCard key={ev.id} ev={ev} who={names[ev.employee_id] ?? 'Empleado'} branch={branches[ev.branch_id] ?? ''} onDone={load} />
      ))}
      {evs.length === 300 && <p>Se muestran los 300 más recientes.</p>}
    </main>
  )
}
