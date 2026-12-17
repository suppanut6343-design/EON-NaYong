import { useEffect, useMemo, useState } from 'react'
import L from 'leaflet'
import { GeoJSON, Marker, Tooltip, CircleMarker, Popup, useMap, useMapEvents } from 'react-leaflet'
import { supabase, fmtTime } from '../lib/supabase'
import { useStaticLayer, useEws } from '../lib/feeds'

const layerCache = {}
export function useMapLayer(name) {  // cached per page load; reload page after admin updates layers
  const [data, setData] = useState(layerCache[name] || null)
  useEffect(() => {
    if (layerCache[name]) return
    // database layer (loaded from OpenStreetMap by an admin) first, then the static file shipped with the site
    supabase.rpc('get_map_layer', { p_layer: name }).then(async ({ data: d }) => {
      if (!d?.features?.length) d = await fetch(`./layers/${name}.geojson`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      if (d) { layerCache[name] = d; setData(d) }
    })
  }, [name])
  return data
}

function useView() {
  const map = useMap()
  const [v, setV] = useState({ z: map.getZoom(), b: map.getBounds() })
  useMapEvents({ moveend: () => setV({ z: map.getZoom(), b: map.getBounds() }), zoomend: () => setV({ z: map.getZoom(), b: map.getBounds() }) })
  return v
}

const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))
const metres = (a, b) => {
  const r = Math.PI / 180, x = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * r), y = b[1] - a[1]
  return Math.sqrt(x * x + y * y) * 111320
}
// points every `step` metres along a line, with the on-screen heading of the line there
function along(coords, step) {
  const out = []
  let acc = step / 2
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1], b = coords[i], d = metres(a, b)
    while (acc <= d && d > 0) {
      const t = acc / d
      const lng = a[0] + (b[0] - a[0]) * t, lat = a[1] + (b[1] - a[1]) * t
      const ang = (Math.atan2(-(mercY(b[1]) - mercY(a[1])) * (180 / Math.PI), b[0] - a[0]) * 180) / Math.PI
      out.push({ lat, lng, ang })
      acc += step
    }
    acc -= d
  }
  return out
}

const WSTYLE = {
  river: { color: '#1565c0', weight: 3.2 },
  canal: { color: '#1e88e5', weight: 2.6 },
  stream: { color: '#42a5f5', weight: 1.6 },
}
const arrowIcon = (ang, color, size) => L.divIcon({
  className: 'flow-arrow', iconSize: [size, size], iconAnchor: [size / 2, size / 2],
  html: `<svg width="${size}" height="${size}" viewBox="0 0 10 10" style="transform:rotate(${ang}deg)"><path d="M1 1 L9 5 L1 9 L3.2 5 Z" fill="${color}"/></svg>`,
})

// Rivers, canals and streams from OpenStreetMap, with flow-direction arrows and river names
export function WaterLayer({ arrows = true, labels = true }) {
  const data = useMapLayer('waterway')
  const { z, b } = useView()
  const geo = useMemo(() => data && (
    <GeoJSON key={data.features.length} data={data} interactive={false}
      style={(f) => ({ ...(WSTYLE[f.properties.kind] || WSTYLE.stream), opacity: 0.9, lineCap: 'round' })} />
  ), [data])

  const marks = useMemo(() => {
    if (!data || !arrows || z < 10) return []
    const pad = b.pad(0.1)
    const out = []
    for (const f of data.features) {
      const k = f.properties.kind
      if (k === 'stream' && z < 12) continue
      const step = (k === 'river' ? 3000 : k === 'canal' ? 2000 : 1500) * (z >= 14 ? 0.35 : z >= 13 ? 0.6 : 1)
      for (const line of f.geometry.coordinates) {
        for (const p of along(line, step)) if (pad.contains([p.lat, p.lng])) out.push({ ...p, k, key: `${f.properties.id}-${out.length}` })
      }
      if (out.length > 900) break
    }
    return out
  }, [data, arrows, z, b])

  const names = useMemo(() => {
    if (!data || !labels || z < 11) return []
    const seen = new Set(), out = []
    for (const f of data.features) {
      const n = f.properties.name
      if (!n || seen.has(n) || (f.properties.kind === 'stream' && z < 13)) continue
      const line = f.geometry.coordinates[0]
      const mid = line[Math.floor(line.length / 2)]
      if (!b.contains([mid[1], mid[0]])) continue
      seen.add(n); out.push({ n, lat: mid[1], lng: mid[0], k: f.properties.kind })
    }
    return out
  }, [data, labels, z, b])

  return (
    <>
      {geo}
      {marks.map((m) => (
        <Marker key={m.key} position={[m.lat, m.lng]} interactive={false} keyboard={false}
          icon={arrowIcon(m.ang, (WSTYLE[m.k] || WSTYLE.stream).color, m.k === 'stream' ? 9 : 12)} />
      ))}
      {names.map((m) => (
        <Marker key={`n-${m.n}`} position={[m.lat, m.lng]} interactive={false} keyboard={false} icon={L.divIcon({ className: 'river-name', html: `<span class="${m.k}">${m.n}</span>`, iconSize: null })} />
      ))}
    </>
  )
}

const AMPHOE_COLORS = ['#7c3aed', '#db2777', '#ea580c', '#16a34a', '#0891b2', '#ca8a04', '#9333ea', '#dc2626', '#2563eb', '#059669']
// District (colour per district, Na Yong highlighted) and sub-district (dashed) boundaries
export function BoundaryLayer({ amphoe = true, tambon = true }) {
  const a = useMapLayer('amphoe')
  const t = useMapLayer('tambon')
  const { z, b } = useView()
  const tLabels = useMemo(() => {
    if (!t || !tambon || z < 12) return []
    return t.features.map((f) => {
      const pts = f.geometry.coordinates.flat()
      const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length, lng = pts.reduce((s, p) => s + p[0], 0) / pts.length
      return { n: f.properties.name, lat, lng }
    }).filter((x) => x.n && b.contains([x.lat, x.lng]))
  }, [t, tambon, z, b])
  return (
    <>
      {tambon && t && <GeoJSON key={`t${t.features.length}`} data={t} interactive={false} style={{ color: '#475569', weight: 1, dashArray: '4 4', opacity: 0.7 }} />}
      {amphoe && a && <GeoJSON key={`a${a.features.length}`} data={a} interactive={false}
        style={(f) => {
          const ny = /นาโยง|Na Yong/i.test(f.properties.name || '')  // Na Yong district in red
          const i = Math.abs([...(f.properties.id || '')].reduce((h, c) => h * 31 + c.charCodeAt(0), 7)) % AMPHOE_COLORS.length
          return { color: ny ? '#dc2626' : AMPHOE_COLORS[i], weight: ny ? 4 : 2.4, opacity: 0.85 }
        }} />}
      {tLabels.map((x) => (
        <Marker key={`tl-${x.n}`} position={[x.lat, x.lng]} interactive={false} keyboard={false} icon={L.divIcon({ className: 'tambon-name', html: `<span>${x.n}</span>`, iconSize: null })} />
      ))}
    </>
  )
}

// PM2.5 bands of the Pollution Control Department (µg/m³, 24-hour average)
export function pmBand(v) {
  if (v == null) return ['#94a3b8', 'ไม่มีข้อมูล']
  if (v <= 15) return ['#3b82f6', 'ดีมาก']
  if (v <= 25) return ['#22c55e', 'ดี']
  if (v <= 37.5) return ['#eab308', 'ปานกลาง']
  if (v <= 75) return ['#f97316', 'เริ่มมีผลกระทบต่อสุขภาพ']
  return ['#dc2626', 'มีผลกระทบต่อสุขภาพ']
}

let airCache = null
export function useAir() {
  const [d, setD] = useState(airCache)
  useEffect(() => {
    let alive = true
    const load = () => fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/air-quality`).then((r) => r.json()).then((j) => { airCache = j; if (alive) setD(j) }).catch(() => {})
    if (!airCache) load()
    const t = setInterval(load, 20 * 60 * 1000)
    return () => { alive = false; clearInterval(t) }
  }, [])
  return d
}

export function AirLayer() {
  const d = useAir()
  const poly = useStaticLayer('nayong_tambon_poly')
  if (!d) return null
  const byCode = Object.fromEntries((d.gistda?.tambons || []).map((t) => [t.code, t]))
  const hasG = poly && Object.keys(byCode).length > 0
  return (
    <>
      {/* GISTDA PM2.5 per sub-district (preferred); modelled grid only when GISTDA is unavailable */}
      {hasG && (
        <GeoJSON key={`pm-${d.gistda.time}`} data={poly}
          style={(f) => { const t = byCode[f.properties.code]; const [c] = pmBand(t?.pm25); return { color: c, weight: 1.5, fillColor: c, fillOpacity: 0.35 } }}
          onEachFeature={(f, layer) => {
            const t = byCode[f.properties.code]; const [, l] = pmBand(t?.pm25)
            layer.bindTooltip(`${f.properties.name}<br/><b>${t?.pm25?.toFixed(1) ?? '–'}</b>`, { permanent: true, direction: 'center', className: 'pm-tip' })
            layer.bindPopup(`<b>ต.${f.properties.name}</b><br/>PM2.5 ตอนนี้ <b>${t?.pm25?.toFixed(1) ?? '–'}</b> µg/m³ · ${l}<br/>เฉลี่ย 24 ชม. ${t?.pm25_24h?.toFixed(1) ?? '–'} µg/m³<br/><small>GISTDA เช็คฝุ่น · ${fmtTime(t?.time)}</small>`)
          }} />
      )}
      {!hasG && (d.grid || []).map((g, i) => {
        const [c, l] = pmBand(g.pm25)
        return (
          <CircleMarker key={`g${i}`} center={[g.lat, g.lng]} radius={16} pathOptions={{ color: c, weight: 1, fillColor: c, fillOpacity: 0.28 }}>
            <Tooltip permanent direction="center" className="pm-tip">{g.pm25 ?? '–'}</Tooltip>
            <Popup>PM2.5 (แบบจำลอง) <b>{g.pm25 ?? '–'}</b> µg/m³ · {l}<br /><small>Open-Meteo / CAMS · {fmtTime(d.model?.time)}</small></Popup>
          </CircleMarker>
        )
      })}
      {(d.stations || []).map((s) => {
        const [c, l] = pmBand(s.pm25)
        return (
          <CircleMarker key={`s${s.id}`} center={[s.lat, s.lng]} radius={11} pathOptions={{ color: '#fff', weight: 2, fillColor: c, fillOpacity: 1 }}>
            <Tooltip permanent direction="right" className="val-tip">PM2.5 {s.pm25 ?? '–'}</Tooltip>
            <Popup><b>{s.name}</b><br />{s.area}<br />PM2.5 {s.pm25 ?? '–'} µg/m³ · {l}{s.aqi != null && <> · AQI {s.aqi}</>}<br /><small>Air4Thai · {fmtTime(s.time)}</small></Popup>
          </CircleMarker>
        )
      })}
    </>
  )
}

// Landslide layers from the Department of Mineral Resources (gis.dmr.go.th), clipped to Na Yong
const SUS = { 3: '#facc15', 4: '#f97316', 5: '#b91c1c' }
export function LandslideLayer({ susceptibility = true, hazard = true }) {
  const sus = useStaticLayer('landslide_susceptibility')
  const haz = useStaticLayer('landslide_hazard_tambon')
  return (
    <>
      {hazard && haz && <GeoJSON data={haz} style={{ color: '#7c2d12', weight: 2.5, dashArray: '8 5', fillColor: '#7c2d12', fillOpacity: 0.06 }}
        onEachFeature={(f, l) => l.bindPopup(`<b>พื้นที่เสี่ยงดินถล่ม-น้ำป่า ต.${f.properties.tambon}</b><br/>${f.properties.risk}<br/><small>กรมทรัพยากรธรณี (สำรวจ ${f.properties.year})</small>`)} />}
      {susceptibility && sus && <GeoJSON data={sus} style={(f) => ({ color: SUS[f.properties.level], weight: 0.5, fillColor: SUS[f.properties.level], fillOpacity: 0.45 })}
        onEachFeature={(f, l) => l.bindPopup(`<b>ความอ่อนไหวต่อดินถล่ม: ${f.properties.name}</b><br/>${f.properties.desc}<br/><small>กรมทรัพยากรธรณี</small>`)} />}
    </>
  )
}

// DWR Early Warning System stations (rain / soil moisture / water level, every 15 minutes)
export function EwsLayer() {
  const e = useEws()
  return (e?.stations || []).filter((s) => s.lat).map((s) => (
    <Marker key={s.id} position={[s.lat, s.lng]} icon={L.divIcon({ className: '', html: `<span class="ews-pin">EWS ${s.rain_24h ?? '–'}</span>`, iconSize: null, iconAnchor: [24, 10] })}>
      <Popup>
        <b>สถานีเตือนภัย {s.name}</b> ({s.id})<br />ต.{s.tambon}<br />
        ฝน 15 นาที {s.rain_15m ?? '–'} · 12 ชม. {s.rain_12h ?? '–'} · 24 ชม. <b>{s.rain_24h ?? '–'}</b> มม.<br />
        ความชื้นในดิน {s.soil ?? '–'}% · ระดับน้ำ {s.water_level ?? '–'} ม. · อุณหภูมิ {s.temp ?? '–'}°<br />
        <small>กรมทรัพยากรน้ำ (EWS) · {fmtTime(s.time)}</small>
      </Popup>
    </Marker>
  ))
}
