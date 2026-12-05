import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { useMe } from '../me'
import { friendlyError, supabase } from '../supabase'

const PUBLIC_URL = ((import.meta.env.VITE_PUBLIC_URL as string | undefined) || window.location.origin).replace(/\/$/, '')

type Emp = { id: string; full_name: string; email: string | null; phone: string | null; role: 'OWNER' | 'MANAGER' | 'EMPLOYEE'; status: 'invited' | 'active' | 'inactive'; user_id: string | null }
type Br = { id: string; name: string }
const ROLE = { OWNER: 'Dueño', MANAGER: 'Encargado', EMPLOYEE: 'Empleado' } as const
const STATUS = { invited: 'Pendiente de aceptar', active: 'Activo', inactive: 'Inactivo' } as const

export default function Employees() {
  const { session, loading } = useAuth()
  const { me, done } = useMe(session?.user.id)
  const [emps, setEmps] = useState<Emp[]>([])
  const [branches, setBranches] = useState<Br[]>([])
  const [assign, setAssign] = useState<Record<string, Set<string>>>({})
  const [link, setLink] = useState<{ empId: string; name: string; url: string } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  // formulario
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState<'EMPLOYEE' | 'MANAGER'>('EMPLOYEE')
  const [picked, setPicked] = useState<Set<string>>(new Set())

  const isOwner = me?.role === 'OWNER'

  const load = useCallback(async () => {
    if (!me) return
    setError('')
    const [e, b, eb] = await Promise.all([
      supabase.from('employees').select('id,full_name,email,phone,role,status,user_id').eq('business_id', me.business_id).order('created_at'),
      supabase.from('branches').select('id,name').eq('business_id', me.business_id).eq('is_active', true).order('created_at'),
      supabase.from('employee_branches').select('employee_id,branch_id').eq('business_id', me.business_id),
    ])
    const err = e.error || b.error || eb.error
    if (err) { setError(friendlyError(err)); return }
    setEmps((e.data ?? []) as Emp[])
    setBranches((b.data ?? []) as Br[])
    const map: Record<string, Set<string>> = {}
    for (const r of eb.data ?? []) (map[r.employee_id] ??= new Set()).add(r.branch_id)
    setAssign(map)
  }, [me])
  useEffect(() => { void load() }, [load])

  if (loading || (session && !done)) return <main className="card"><p>Cargando…</p></main>
  if (!session) return <Navigate to="/login" replace />
  if (!me || me.role === 'EMPLOYEE') return <Navigate to="/" replace />

  async function makeLink(empId: string, empName: string) {
    const { data, error } = await supabase.rpc('create_invitation', { p_employee_id: empId })
    if (error) { setError(friendlyError(error)); return false }
    setCopied(false)
    setLink({ empId, name: empName, url: `${PUBLIC_URL}/invitacion/${data as string}` })
    return true
  }

  async function create(e: FormEvent) {
    e.preventDefault()
    if (!me) return
    setBusy(true); setError(''); setLink(null)
    const { data: ins, error: e1 } = await supabase.from('employees').insert({
      business_id: me.business_id, full_name: name.trim(), email: email.trim().toLowerCase(),
      phone: phone.trim() || null, role,
    }).select('id').single()
    if (e1 || !ins) { setBusy(false); setError(e1?.code === '23505' ? 'Ya existe un empleado con ese correo en esta empresa.' : friendlyError(e1)); return }
    const rows = [...picked].map((branch_id) => ({ employee_id: ins.id, branch_id, business_id: me.business_id, is_primary: false }))
    if (rows.length) {
      const { error: e2 } = await supabase.from('employee_branches').insert(rows)
      if (e2) { setError('El empleado se creó, pero no se pudieron asignar sus sucursales. Asígnalas abajo.'); await load(); setBusy(false); return }
    }
    await makeLink(ins.id, name.trim())
    setName(''); setEmail(''); setPhone(''); setRole('EMPLOYEE'); setPicked(new Set())
    await load()
    setBusy(false)
  }

  async function toggleBranch(emp: Emp, branchId: string, on: boolean) {
    if (!me) return
    setError('')
    const res = on
      ? await supabase.from('employee_branches').insert({ employee_id: emp.id, branch_id: branchId, business_id: me.business_id, is_primary: false })
      : await supabase.from('employee_branches').delete().eq('employee_id', emp.id).eq('branch_id', branchId)
    if (res.error) setError(friendlyError(res.error)); else await load()
  }

  async function setStatus(emp: Emp, status: 'active' | 'inactive' | 'invited') {
    const msg = status === 'inactive'
      ? `¿Desactivar a ${emp.full_name}? Ya no podrá registrar asistencia. Su historial se conserva.`
      : `¿Reactivar a ${emp.full_name}?`
    if (!window.confirm(msg)) return
    setError('')
    const { error } = await supabase.from('employees').update({ status }).eq('id', emp.id)
    if (error) setError(friendlyError(error)); else await load()
  }

  async function exportData(emp: Emp) {
    setError('')
    const { data, error } = await supabase.rpc('export_employee_data', { p_employee_id: emp.id })
    if (error) { setError(friendlyError(error)); return }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `datos-${emp.full_name.replace(/[^A-Za-z0-9]+/g, '-')}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(true) } catch { setCopied(false) }
  }

  const waText = link && `Hola ${link.name}, te invitaron a registrar tu asistencia en ${me.business_name} con Jovi. Crea tu cuenta aquí (el enlace vence en 7 días y solo sirve una vez): ${link.url}`

  return (
    <main className="card">
      <p><Link to="/">← Inicio</Link></p>
      <h1>Empleados</h1>
      <p>{me.business_name}</p>
      {error && <p className="err" role="alert">{error}</p>}

      {link && (
        <div className="box" role="status">
          <p><strong>Enlace de invitación para {link.name}</strong></p>
          <p>Mándaselo por WhatsApp o correo. Solo se muestra ahora; si lo pierdes, genera uno nuevo. Debe crear su cuenta con el correo que registraste.</p>
          <input type="text" readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} aria-label="Enlace de invitación" />
          <button onClick={() => copy(link.url)}>{copied ? '¡Copiado!' : 'Copiar enlace'}</button>
          <a className="btnlink" href={`https://wa.me/?text=${encodeURIComponent(waText ?? '')}`} target="_blank" rel="noreferrer">Enviar por WhatsApp</a>
        </div>
      )}

      {emps.map((emp) => (
        <div className="box" key={emp.id}>
          <strong>{emp.full_name}</strong><span className="badge">{ROLE[emp.role]}</span><span className="badge">{STATUS[emp.status]}</span>
          {emp.email && <p>{emp.email}{emp.phone ? ` · ${emp.phone}` : ''}</p>}
          {emp.role !== 'OWNER' && (
            <fieldset className="brs">
              <legend>Sucursales</legend>
              {branches.length === 0 && <p>No hay sucursales.</p>}
              {branches.map((b) => (
                <label className="check" key={b.id}>
                  <input type="checkbox" disabled={!isOwner} checked={assign[emp.id]?.has(b.id) ?? false}
                    onChange={(ev) => toggleBranch(emp, b.id, ev.target.checked)} />
                  <span>{b.name}</span>
                </label>
              ))}
            </fieldset>
          )}
          {isOwner && <button className="link" onClick={() => exportData(emp)}>Descargar todos sus datos (a petición suya)</button>}
          {isOwner && emp.role !== 'OWNER' && (
            <>
              {emp.status === 'invited' && <button className="secondary" onClick={() => makeLink(emp.id, emp.full_name)}>Generar enlace de invitación nuevo</button>}
              {emp.status !== 'inactive' && <button className="link" onClick={() => setStatus(emp, 'inactive')}>Desactivar</button>}
              {emp.status === 'inactive' && <button className="link" onClick={() => setStatus(emp, emp.user_id ? 'active' : 'invited')}>Reactivar</button>}
            </>
          )}
        </div>
      ))}

      {isOwner && (
        <form onSubmit={create}>
          <h2>Nuevo empleado</h2>
          {branches.length === 0 ? <p>Primero crea una sucursal.</p> : (
            <>
              <label htmlFor="en">Nombre completo</label>
              <input id="en" type="text" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
              <label htmlFor="ee">Correo (con el que creará su cuenta)</label>
              <input id="ee" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              <label htmlFor="ep">Teléfono (opcional)</label>
              <input id="ep" type="text" inputMode="tel" pattern="[0-9+() \-]{7,20}" title="Solo números, +, paréntesis y guiones (7 a 20 caracteres)" value={phone} onChange={(e) => setPhone(e.target.value)} />
              <label htmlFor="er">Puesto en Jovi</label>
              <select id="er" value={role} onChange={(e) => setRole(e.target.value as 'EMPLOYEE' | 'MANAGER')}>
                <option value="EMPLOYEE">Empleado (solo registra su asistencia)</option>
                <option value="MANAGER">Encargado (ve y revisa a su sucursal)</option>
              </select>
              <fieldset className="brs">
                <legend>Sucursales donde trabaja</legend>
                {branches.map((b) => (
                  <label className="check" key={b.id}>
                    <input type="checkbox" checked={picked.has(b.id)} onChange={(ev) => {
                      const s = new Set(picked); if (ev.target.checked) s.add(b.id); else s.delete(b.id); setPicked(s)
                    }} />
                    <span>{b.name}</span>
                  </label>
                ))}
              </fieldset>
              <button disabled={busy || picked.size === 0}>{busy ? 'Creando…' : 'Crear e invitar'}</button>
            </>
          )}
        </form>
      )}
    </main>
  )
}
