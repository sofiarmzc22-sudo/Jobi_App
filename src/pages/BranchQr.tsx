import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { useAuth } from '../auth'
import { useMe } from '../me'
import { friendlyError, supabase } from '../supabase'

// URL pública que se codifica en el QR. Con dominio propio, define VITE_PUBLIC_URL en .env.local.
const PUBLIC_URL = ((import.meta.env.VITE_PUBLIC_URL as string | undefined) || window.location.origin).replace(/\/$/, '')

export default function BranchQr() {
  const { id = '' } = useParams()
  const { session, loading } = useAuth()
  const { me, done } = useMe(session?.user.id)
  const [name, setName] = useState('')
  const [mode, setMode] = useState<'static' | 'dynamic' | null>(null)
  const [svg, setSvg] = useState('')
  const [refreshSeconds, setRefreshSeconds] = useState(120)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const isOwner = me?.role === 'OWNER'

  const render = useCallback(async (code: string) => {
    setSvg(await QRCode.toString(`${PUBLIC_URL}/a/${code}`, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 }))
  }, [])

  const load = useCallback(async () => {
    setError(''); setSvg('')
    const { data: b } = await supabase.from('branches').select('name,qr_mode').eq('id', id).maybeSingle()
    if (!b) { setError('No se encontró la sucursal.'); return }
    setName(b.name); setMode(b.qr_mode)
    if (b.qr_mode === 'static') {
      const { data: t, error } = await supabase.from('branch_qr_tokens').select('token')
        .eq('branch_id', id).eq('kind', 'static').is('revoked_at', null).maybeSingle()
      if (error) { setError(friendlyError(error)); return }
      if (t) await render(t.token)
    }
  }, [id, render])
  useEffect(() => { if (me) void load() }, [me, load])

  // QR dinámico: se pide el código vigente cada 10 s y la imagen solo cambia cuando cambia el código.
  useEffect(() => {
    if (mode !== 'dynamic' || !me) return
    let stop = false
    let last = ''
    async function tick() {
      const { data, error } = await supabase.rpc('current_dynamic_qr', { p_branch_id: id })
      if (stop) return
      if (error) { setError(friendlyError(error)); return }
      setError('')
      const d = data as { code: string; refresh_seconds: number }
      setRefreshSeconds(d.refresh_seconds)
      if (d.code !== last) { last = d.code; await render(d.code) }
    }
    void tick()
    const t = setInterval(() => { void tick() }, 10000)
    return () => { stop = true; clearInterval(t) }
  }, [mode, me, id, render])

  if (loading || (session && !done)) return <main className="card"><p>Cargando…</p></main>
  if (!session) return <Navigate to="/login" replace state={{ from: `/sucursales/${id}/qr` }} />
  if (!me || me.role === 'EMPLOYEE') return <Navigate to="/" replace />

  async function generateStatic() {
    if (svg && !window.confirm('Se generará un QR nuevo y el QR impreso anterior dejará de funcionar. ¿Continuar?')) return
    setBusy(true); setError('')
    const { data, error } = await supabase.rpc('rotate_branch_qr', { p_branch_id: id })
    setBusy(false)
    if (error) { setError(friendlyError(error)); return }
    await render(data as string)
  }

  async function changeMode(next: 'static' | 'dynamic') {
    const msg = next === 'dynamic'
      ? 'El QR que cambia solo se muestra en una pantalla del local (tablet, celular o computadora). El QR impreso actual dejará de funcionar. ¿Continuar?'
      : 'Se generará un QR impreso nuevo. La pantalla con QR que cambia solo dejará de funcionar. ¿Continuar?'
    if (!window.confirm(msg)) return
    setBusy(true); setError('')
    const { error } = await supabase.rpc('set_branch_qr_mode', { p_branch_id: id, p_mode: next })
    setBusy(false)
    if (error) { setError(friendlyError(error)); return }
    await load()
  }

  return (
    <main className="card">
      <p className="no-print"><Link to="/sucursales">← Sucursales</Link></p>
      <h1>{name}</h1>
      {mode === 'static' && (
        <>
          {svg ? (
            <>
              <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />
              <p className="print-only">Escanea este código para registrar tu entrada o salida.</p>
              <p className="no-print">QR impreso: no cambia hasta que lo regeneres. Imprímelo y colócalo en un lugar visible del local. No lo publiques en redes sociales.</p>
              <button className="no-print" onClick={() => window.print()}>Imprimir</button>
            </>
          ) : <p>Esta sucursal aún no tiene QR.</p>}
          {isOwner && (
            <>
              <button className="secondary no-print" disabled={busy} onClick={generateStatic}>{svg ? 'Generar QR nuevo (invalida el anterior)' : 'Generar QR'}</button>
              <button className="link no-print" disabled={busy} onClick={() => changeMode('dynamic')}>Usar QR que cambia solo (en pantalla)</button>
            </>
          )}
        </>
      )}
      {mode === 'dynamic' && (
        <>
          {svg ? <div className="qr qr-big" dangerouslySetInnerHTML={{ __html: svg }} /> : <p>Cargando código…</p>}
          <p>Este código cambia solo cada {Math.round(refreshSeconds / 60 * 10) / 10} min. Deja esta pantalla abierta en el local (con la sesión iniciada) y los empleados lo escanean desde ahí. Una foto vieja del código deja de servir en pocos minutos.</p>
          {isOwner && <button className="link no-print" disabled={busy} onClick={() => changeMode('static')}>Volver a QR impreso</button>}
        </>
      )}
      {error && <p className="err" role="alert">{error}</p>}
    </main>
  )
}
