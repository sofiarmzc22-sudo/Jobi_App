import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

export type LatLng = { lat: number; lng: number }

// Mapa para elegir la ubicación de la sucursal: toca el mapa o arrastra el marcador.
// Usa mapas de OpenStreetMap (sin clave). Para uso comercial intenso conviene cambiar de proveedor más adelante.
export default function LocationPicker(props: {
  value: LatLng | null; radius: number; focus: LatLng | null; onChange: (p: LatLng) => void
}) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const marker = useRef<L.Marker | null>(null)
  const circle = useRef<L.Circle | null>(null)
  const onChange = useRef(props.onChange)
  onChange.current = props.onChange

  useEffect(() => {
    if (!el.current || map.current) return
    const m = L.map(el.current).setView([23.6, -102.5], 5) // centro de México
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '© OpenStreetMap',
    }).addTo(m)
    m.on('click', (e: L.LeafletMouseEvent) => onChange.current({ lat: e.latlng.lat, lng: e.latlng.lng }))
    map.current = m
    return () => { m.remove(); map.current = null; marker.current = null; circle.current = null }
  }, [])

  // Centrar cuando llega una ubicación del GPS
  useEffect(() => {
    if (map.current && props.focus) map.current.setView([props.focus.lat, props.focus.lng], 18)
  }, [props.focus])

  // Dibujar marcador y radio
  useEffect(() => {
    const m = map.current
    if (!m) return
    if (!props.value) {
      marker.current?.remove(); marker.current = null
      circle.current?.remove(); circle.current = null
      return
    }
    const ll: L.LatLngExpression = [props.value.lat, props.value.lng]
    if (!marker.current) {
      marker.current = L.marker(ll, {
        draggable: true,
        icon: L.divIcon({ className: '', html: '<div class="pin"></div>', iconSize: [28, 28], iconAnchor: [14, 28] }),
      }).addTo(m)
      marker.current.on('dragend', () => {
        const p = marker.current!.getLatLng()
        onChange.current({ lat: p.lat, lng: p.lng })
      })
    } else marker.current.setLatLng(ll)
    if (!circle.current) circle.current = L.circle(ll, { radius: props.radius, color: '#0f766e', weight: 2, fillOpacity: 0.15 }).addTo(m)
    else { circle.current.setLatLng(ll); circle.current.setRadius(props.radius) }
  }, [props.value, props.radius])

  return <div ref={el} className="map" role="application" aria-label="Mapa para elegir la ubicación de la sucursal" />
}
