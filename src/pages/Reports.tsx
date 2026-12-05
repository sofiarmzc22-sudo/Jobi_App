import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { useMe } from '../me'
import { REASON_LABEL, REASONS, STATUS_LABEL } from '../labels'
import { friendlyError, supabase } from '../supabase'

type Ev = {
  id: string; employee_id: string; branch_id: string; event_type: 'in' | 'out'; source: 'qr_geo' | 'manual'
  occurred_at: string; work_date: string; reason_codes: string[]; distance_m: number | null
  effective_status: string; review_reason_code: string | null; review_note: string | null; note: string | null
}

const TZ = 'America/Mexico_City'
const fmtHour = (iso: string) => new Date(iso).toLocaleTimeString('es-MX', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false })
const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number)
  return { from: `${y}-${pad(m)}-01`, to: ymd(new Date(y, m, 0)) }
}

// Tiempo estimado entrada→salida con registros válidos (informativo; no es nómina).
function estimateMinutes(evs: Ev[]): number {
  const valid = evs.filter((e) => e.effective_status === 'valid').sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))
  let ms = 0, start: number | null = null
  for (const e of valid) {
    const t = new Date(e.occurred_at).getTime()
    if (e.event_type === 'in') start = t
    else if (start !== null) { ms += t - start; start = null }
  }
  return Math.round(ms / 60000)
}
const fmtMin = (m: number) => `${Math.floor(m / 60)}:${pad(m % 60)}`

async function fetchAll(build: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>): Promise<unknown[]> {
  const out: unknown[] = []
  const PAGE = 1000
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1)
    if (error) throw error
    out.push(...(data ?? []))
    if (!data || data.length < PAGE) break
  }
  return out
}

export default function Reports() {
  const { session, loading } = useAuth()
  const { me, done } = useMe(session?.user.id)
  const now = new Date()
  const [scope, setScope] = useState<'employee' | 'branch' | 'all'>('all')
  const [month, setMonth] = useState(`${now.getFullYear()}-${pad(now.getMonth() + 1)}`)
  const [branchId, setBranchId] = useState('')
  const [employeeId, setEmployeeId] = useState('')
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([])
  const [emps, setEmps] = useState<{ id: string; full_name: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  useEffect(() => {
    if (!me) return
    supabase.from('branches').select('id,name').eq('business_id', me.business_id).order('created_at').then(({ data }) => {
      setBranches(data ?? []); if (data?.[0]) setBranchId((v) => v || data[0].id)
    })
    supabase.from('employees').select('id,full_name').eq('business_id', me.business_id).neq('status', 'invited').order('full_name').then(({ data }) => {
      setEmps(data ?? []); if (data?.[0]) setEmployeeId((v) => v || data[0].id)
    })
  }, [me])

  if (loading || (session && !done)) return <main className="card"><p>Cargando…</p></main>
  if (!session) return <Navigate to="/login" replace />
  if (!me || me.role === 'EMPLOYEE') return <Navigate to="/" replace />

  async function generate(e: FormEvent) {
    e.preventDefault()
    if (!me) return
    setBusy(true); setError(''); setInfo('')
    try {
      const { from, to } = monthRange(month)
      // 1) valida alcance y deja constancia en la bitácora
      const { error: le } = await supabase.rpc('log_export', {
        p_business_id: me.business_id, p_scope: scope, p_from: from, p_to: to,
        p_branch_id: scope === 'branch' ? branchId : null, p_employee_id: scope === 'employee' ? employeeId : null,
      })
      if (le) throw le
      // 2) trae los datos (la base solo devuelve lo que tu rol puede ver)
      const rows = (await fetchAll((a, b) => {
        let q = supabase.from('attendance_effective')
          .select('id,employee_id,branch_id,event_type,source,occurred_at,work_date,reason_codes,distance_m,effective_status,review_reason_code,review_note,note')
          .eq('business_id', me.business_id).gte('work_date', from).lte('work_date', to)
          .order('occurred_at', { ascending: true }).order('id', { ascending: true }).range(a, b)
        if (scope === 'branch') q = q.eq('branch_id', branchId)
        if (scope === 'employee') q = q.eq('employee_id', employeeId)
        return q
      })) as Ev[]
      const nameOf = Object.fromEntries(emps.map((x) => [x.id, x.full_name]))
      const brOf = Object.fromEntries(branches.map((x) => [x.id, x.name]))
      const scopeLabel = scope === 'all' ? 'Todas las sucursales' : scope === 'branch' ? `Sucursal: ${brOf[branchId]}` : `Persona: ${nameOf[employeeId]}`

      // 3) arma el Excel (se carga la librería solo al descargar)
      const ExcelJS = (await import('exceljs')).default
      const wb = new ExcelJS.Workbook()
      wb.creator = 'Jovi'; wb.created = new Date()

      const det = wb.addWorksheet('Detalle')
      det.columns = [
        { header: 'Fecha', key: 'f', width: 12 }, { header: 'Empleado', key: 'e', width: 26 }, { header: 'Sucursal', key: 's', width: 20 },
        { header: 'Hora', key: 'h', width: 8 }, { header: 'Tipo', key: 't', width: 10 }, { header: 'Estado', key: 'st', width: 24 },
        { header: 'Origen', key: 'o', width: 12 }, { header: 'Avisos automáticos', key: 'r', width: 40 }, { header: 'Distancia al local (m)', key: 'd', width: 14 },
        { header: 'Motivo de revisión', key: 'm', width: 30 }, { header: 'Nota', key: 'n', width: 36 },
      ]
      for (const r of rows) {
        det.addRow({
          f: r.work_date, e: nameOf[r.employee_id] ?? '', s: brOf[r.branch_id] ?? '', h: fmtHour(r.occurred_at),
          t: r.event_type === 'in' ? 'Entrada' : 'Salida', st: STATUS_LABEL[r.effective_status] ?? r.effective_status,
          o: r.source === 'manual' ? 'Manual' : 'QR + ubicación', r: r.reason_codes.map((c) => REASONS[c] ?? c).join('; '),
          d: r.distance_m === null ? '' : Math.round(r.distance_m),
          m: r.review_reason_code ? (REASON_LABEL[r.review_reason_code] ?? r.review_reason_code) : '', n: [r.review_note, r.note].filter(Boolean).join(' | '),
        })
      }

      const sum = wb.addWorksheet('Resumen por día')
      sum.columns = [
        { header: 'Fecha', key: 'f', width: 12 }, { header: 'Empleado', key: 'e', width: 26 }, { header: 'Sucursal(es)', key: 's', width: 24 },
        { header: 'Primera entrada', key: 'i', width: 14 }, { header: 'Última salida', key: 'o', width: 14 },
        { header: 'Tiempo estimado (h:mm)', key: 'm', width: 18 }, { header: 'En revisión', key: 'p', width: 12 }, { header: 'Rechazados', key: 'v', width: 12 },
      ]
      const groups = new Map<string, Ev[]>()
      for (const r of rows) { const k = `${r.work_date}|${r.employee_id}`; (groups.get(k) ?? groups.set(k, []).get(k)!).push(r) }
      for (const [k, list] of [...groups.entries()].sort()) {
        const [day, emp] = k.split('|')
        const valid = list.filter((x) => x.effective_status === 'valid')
        const ins = valid.filter((x) => x.event_type === 'in'), outs = valid.filter((x) => x.event_type === 'out')
        sum.addRow({
          f: day, e: nameOf[emp] ?? '', s: [...new Set(list.map((x) => brOf[x.branch_id]).filter(Boolean))].join(', '),
          i: ins[0] ? fmtHour(ins[0].occurred_at) : '', o: outs.length ? fmtHour(outs[outs.length - 1].occurred_at) : '',
          m: fmtMin(estimateMinutes(list)), p: list.filter((x) => x.effective_status === 'pending_review').length,
          v: list.filter((x) => x.effective_status === 'voided').length,
        })
      }

      const notes = wb.addWorksheet('Notas')
      notes.columns = [{ width: 28 }, { width: 90 }]
      notes.addRows([
        ['Empresa', me.business_name], ['Alcance', scopeLabel], ['Periodo', `${from} a ${to}`],
        ['Generado', new Date().toLocaleString('es-MX', { timeZone: TZ })], ['Generado por', me.full_name],
        ['Horario', 'Horas en hora de la Ciudad de México. La hora de cada registro la pone el servidor.'],
        ['Estados', '"En revisión" = el sistema detectó algo raro y el encargado aún no decide. "Rechazado" = el encargado lo anuló con un motivo. "Reemplazado" = el empleado reintentó y quedó otro registro.'],
        ['Tiempo estimado', 'Suma de entrada a salida de los registros válidos del día. Es informativo: no considera descansos ni sustituye el cálculo de nómina.'],
        ['Privacidad', 'Este archivo contiene datos personales. Guárdalo y compártelo solo con quien deba verlo.'],
      ])
      for (const ws of [det, sum]) { ws.getRow(1).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }] }
      notes.getColumn(1).font = { bold: true }

      const buf = await wb.xlsx.writeBuffer()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
      const tag = scope === 'all' ? 'todas' : scope === 'branch' ? (brOf[branchId] ?? 'sucursal') : (nameOf[employeeId] ?? 'persona')
      a.download = `asistencias-${tag.replace(/[^A-Za-z0-9]+/g, '-')}-${month}.xlsx`
      a.click(); URL.revokeObjectURL(a.href)
      setInfo(`Listo: ${rows.length} registros en el archivo.`)
    } catch (err) {
      setError(friendlyError(err))
    }
    setBusy(false)
  }

  return (
    <main className="card">
      <p><Link to="/">← Inicio</Link></p>
      <h1>Reportes</h1>
      <p>{me.business_name} · descarga en Excel</p>
      <form onSubmit={generate}>
        <label htmlFor="sc">¿Qué quieres descargar?</label>
        <select id="sc" value={scope} onChange={(e) => setScope(e.target.value as 'employee' | 'branch' | 'all')}>
          <option value="all">Todas las sucursales{me.role === 'MANAGER' ? ' que encargo' : ''}</option>
          <option value="branch">Una sucursal (todos sus empleados)</option>
          <option value="employee">Una persona</option>
        </select>
        {scope === 'branch' && (<>
          <label htmlFor="br">Sucursal</label>
          <select id="br" value={branchId} onChange={(e) => setBranchId(e.target.value)}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        </>)}
        {scope === 'employee' && (<>
          <label htmlFor="em">Persona</label>
          <select id="em" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>{emps.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}</select>
        </>)}
        <label htmlFor="mo">Mes</label>
        <input id="mo" type="month" required value={month} onChange={(e) => setMonth(e.target.value)} />
        {error && <p className="err" role="alert">{error}</p>}
        {info && <p className="ok" role="status">{info}</p>}
        <button disabled={busy || (scope === 'branch' && !branchId) || (scope === 'employee' && !employeeId)}>{busy ? 'Preparando…' : 'Descargar Excel'}</button>
      </form>
      <p className="sub">Cada descarga queda registrada en la bitácora (quién, qué y cuándo). Este archivo contiene datos personales: compártelo solo con quien deba verlo.</p>
    </main>
  )
}
