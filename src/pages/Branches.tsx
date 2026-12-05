import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../auth'
import LocationPicker, { type LatLng } from '../LocationPicker'
import { useMe } from '../me'
import { friendlyError, supabase } from '../supabase'

type Branch = { id: string; name: string; address: string | null; latitude: number | null; longitude: number | null; geofence_radius_m: number; is_active: boolean; qr_mode: 'static' | 'dynamic' }


// Corregir la ubicación y el radio de una sucursal ya creada (solo dueño). Aplica a registros futuros.
function EditLocation(props: { branch: Branch; onDone: () => void }) {
  const b = props.branch
  const start = b.latitude !== null && b.longitude !== null ? { lat: b.latitude, lng: b.longitude } : null
  const [pos, setPos] = useState<LatLng | null>(start)
  const [focus, setFocus] = useState<LatLng | null>(start)
  const [radius, setRadius] = useState(b.geofence_radius_m)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function locate() {
    if (!navigator.geolocation) { setError('Tu navegador no permite obtener la ubicación.'); return }
    navigator.geolocation.getCurrentPosition(
      (p) => { const ll = { lat: p.coords.latitude, lng: p.coords.longitude }; setPos(ll); setFocus(ll) },
      () => setError('No se pudo obtener la ubicación. Mueve el marcador en el mapa.'),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 })
  }

  async function save() {
    if (!pos) return
    setBusy(true); setError('')
    const { error } = await supabase.from('branches').update({
      latitude: Number(pos.lat.toFixed(6)), longitude: Number(pos.lng.toFixed(6)), geofence_radius_m: radius,
    }).eq('id', b.id)
    setBusy(false)
    if (error) { setError(friendlyError(error)); return }
    props.onDone()
  }

  return (
    <div>
      <p>Mueve el marcador al lugar exacto del local (acerca el mapa con la rueda o con dos dedos). Los registros anteriores no cambian; esto aplica a los siguientes.</p>
      <label htmlFor={`rad-${b.id}`}>Radio permitido</label>
      <select id={`rad-${b.id}`} value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
        {[50, 75, 100, 150].map((r) => <option key={r} value={r}>{r} m</option>)}
      </select>
      <button type="button" className="secondary" onClick={locate}>Usar mi ubicación actual</button>
      <LocationPicker value={pos} radius={radius} focus={focus} onChange={setPos} />
      {error && <p className="err" role="alert">{error}</p>}
      <button disabled={busy || !pos} onClick={save}>{busy ? 'Guardando…' : 'Guardar ubicación'}</button>
      <button className="link" onClick={props.onDone}>Cancelar</button>
    </div>
  )
}

export default function Branches() {
  const { session, loading } = useAuth()
  const { me, done } = useMe(session?.user.id)
  const [list, setList] = useState<Branch[]>([])
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [radius, setRadius] = useState(75)
  const [pos, setPos] = useState<LatLng | null>(null)
  const [focus, setFocus] = useState<LatLng | null>(null)
  const [acc, setAcc] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!me) return
    const { data, error } = await supabase.from('branches')
      .select('id,name,address,latitude,longitude,geofence_radius_m,is_active,qr_mode').eq('business_id', me.business_id).order('created_at')
    if (error) setError(friendlyError(error)); else setList((data ?? []) as Branch[])
  }, [me])
  useEffect(() => { if (me) void load() }, [me, load])

  if (loading || (session && !done)) return <main className="card"><p>Cargando…</p></main>
  if (!session) return <Navigate to="/login" replace />
  if (!me || me.role === 'EMPLOYEE') return <Navigate to="/" replace />

  function locate() {
    setError('')
    if (!navigator.geolocation) { setError('Tu navegador no permite obtener la ubicación.'); return }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const ll = { lat: p.coords.latitude, lng: p.coords.longitude }
        setPos(ll); setFocus(ll); setAcc(p.coords.accuracy)
      },
      () => setError('No se pudo obtener la ubicación. Permite el acceso a la ubicación en el navegador y vuelve a intentar.'),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    )
  }

  async function create(e: FormEvent) {
    e.preventDefault()
    if (!pos || !me) return
    setBusy(true); setError('')
    const { error } = await supabase.from('branches').insert({
      business_id: me.business_id,
      name: name.trim(),
      address: address.trim() || null,
      latitude: Number(pos.lat.toFixed(6)),
      longitude: Number(pos.lng.toFixed(6)),
      geofence_enabled: true,
      geofence_radius_m: radius,
    })
    setBusy(false)
    if (error) { setError(friendlyError(error)); return }
    setName(''); setAddress(''); setPos(null); setFocus(null); setAcc(null)
    await load()
  }

  return (
    <main className="card">
      <p><Link to="/">← Inicio</Link></p>
      <h1>Sucursales</h1>
      <p>{me.business_name}</p>
      {list.length === 0 && <p>Aún no hay sucursales.</p>}
      {list.map((b) => (
        <div className="box" key={b.id}>
          <strong>{b.name}</strong>{!b.is_active && ' (inactiva)'}
          {b.address && <p>{b.address}</p>}
          <p>Radio de registro: {b.geofence_radius_m} m · QR {b.qr_mode === 'dynamic' ? 'que cambia solo (pantalla)' : 'impreso'}</p>
          <Link to={`/sucursales/${b.id}/qr`}>Ver / imprimir QR</Link>
          {me.role === 'OWNER' && (editing === b.id
            ? <EditLocation branch={b} onDone={() => { setEditing(null); void load() }} />
            : <button className="link" onClick={() => setEditing(b.id)}>Corregir ubicación y radio</button>)}
        </div>
      ))}
      {me.role === 'OWNER' && (
        <form onSubmit={create}>
          <h2>Nueva sucursal</h2>
          <label htmlFor="n">Nombre</label>
          <input id="n" type="text" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          <label htmlFor="a">Dirección (opcional)</label>
          <input id="a" type="text" maxLength={300} value={address} onChange={(e) => setAddress(e.target.value)} />
          <label htmlFor="r">Radio permitido para registrar asistencia</label>
          <select id="r" value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
            <option value={50}>50 m</option><option value={75}>75 m (recomendado)</option>
            <option value={100}>100 m</option><option value={150}>150 m</option>
          </select>
          <p>Elige dónde está el local: usa tu ubicación actual, o toca el mapa y arrastra el marcador. El círculo es el radio permitido. La dirección de arriba es solo informativa y no afecta la ubicación.</p>
          <button type="button" className="secondary" onClick={locate}>Usar mi ubicación actual</button>
          <LocationPicker value={pos} radius={radius} focus={focus} onChange={(p) => { setPos(p); setAcc(null) }} />
          {pos && <p className="ok">Ubicación elegida.{acc !== null && ` Precisión del GPS ≈ ${Math.round(acc)} m.`}{acc !== null && acc > 100 && (acc > 1000 ? ' Esta computadora solo da una ubicación aproximada (puede estar a kilómetros). Mueve el marcador al lugar exacto en el mapa.' : ' La precisión es baja; ajusta el marcador en el mapa.')}</p>}
          {!pos && <p>Aún no has elegido la ubicación.</p>}
          {error && <p className="err" role="alert">{error}</p>}
          <button disabled={busy || !pos || !name.trim()}>{busy ? 'Guardando…' : 'Crear sucursal'}</button>
        </form>
      )}
      {me.role !== 'OWNER' && error && <p className="err">{error}</p>}
    </main>
  )
}
