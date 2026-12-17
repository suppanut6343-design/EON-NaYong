import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { MapContainer, TileLayer, Marker, Circle, Popup, GeoJSON, Tooltip, useMap } from 'react-leaflet'
import { supabase, fmt, fmtTime, STATUS_TH } from '../lib/supabase'
import { useLive } from '../lib/useLive'
import { useAuth, can } from '../lib/auth'
import { pin, dot, STATUS_COLOR, FACILITY_STYLE, facilityKey, rainColor } from '../lib/icons'
import { WaterLayer, BoundaryLayer, AirLayer, LandslideLayer, EwsLayer } from '../components/MapLayers'

const CENTER = [7.56, 99.71]
const ALERT = ['เฝ้าระวัง', 'วิกฤต']
const SB = import.meta.env.VITE_SUPABASE_URL

const BASES = {
  road: ['🗺️ แผนที่ถนน', 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', '© OpenStreetMap'],
  terrain: ['⛰️ แผนที่ภูมิประเทศ', 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', 'Tiles © Esri'],
  sat: ['🛰️ ภาพดาวเทียม', 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', 'Imagery © Esri'],
}

const DEFAULT_ON = {
  red: true, yellow: true, 'สสจ.': false, 'สสอ.': true, 'รพ.': true, 'รพ.สต.': true, 'เอกชน': false, 'อื่น ๆ': false,
  people: true, gistda: true, peopleFlood: true, radar: true, water: true, rain: true, shelters: true,
  rivers: true, arrows: true, amphoe: true, tambon: true, air: false,
  ews: true, slideHaz: true, slideSus: false,
}

function loadPrefs() {
  try { return { ...DEFAULT_ON, ...JSON.parse(localStorage.getItem('nyeoc-map') || '{}') } } catch { return DEFAULT_ON }
}

function distM(a, b) {
  const R = 6371000, r = Math.PI / 180
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}

export default function MapPage() {
  const { profile } = useAuth()
  const staff = can(profile)
  const [on, setOn] = useState(loadPrefs)
  const [base, setBase] = useState('terrain')
  const [mode, setMode] = useState('all')           // 'risk' | 'all'
  const [shelterMode, setShelterMode] = useState('all') // 'near' | 'all'
  const [panel, setPanel] = useState(true)
  const toggle = (k) => setOn((o) => { const n = { ...o, [k]: !o[k] }; try { localStorage.setItem('nyeoc-map', JSON.stringify(n)) } catch { /* private mode */ } return n })

  const { data, live } = useLive(async () => {
    const [dash, fac, groups, flood] = await Promise.all([
      supabase.rpc('get_public_dashboard'),
      supabase.from('facilities').select('id,name,type,lat,lng,phone'),
      supabase.from('vulnerable_groups').select('code,name,priority'),
      supabase.rpc('get_flood_geojson'),
    ])
    let people = []
    if (staff) {
      const { data: p } = await supabase.from('vulnerable_people')
        .select('id,prefix,first_name,last_name,house_no,moo,groups,lat,lng,phone,caregiver_name,rescue_cases(status)')
        .eq('active', true).not('lat', 'is', null)
      people = p || []
    }
    return { dash: dash.data, facilities: fac.data || [], groups: groups.data || [], people, flood: flood.data }
  }, staff ? ['dashboard_ticks', 'rescue_cases', 'readings', 'shelters'] : ['dashboard_ticks', 'readings', 'shelters'], [staff])

  const stations = useMemo(() => (data?.dash?.stations || []).filter((s) => s.lat && s.lng), [data])
  const alerts = stations.filter((s) => ALERT.includes(s.status))
  const floodPolys = data?.flood?.features || []
  const zoneOf = (p) => {
    let best = Infinity
    alerts.forEach((s) => { best = Math.min(best, distM(p, s)) })
    return best <= 1000 ? 'red' : best <= 5000 ? 'yellow' : null
  }
  const gName = Object.fromEntries((data?.groups || []).map((g) => [g.code, g.name]))
  const people = (data?.people || []).map((p) => ({ ...p, zone: zoneOf(p) }))
  const shelters = (data?.dash?.shelters || []).filter((s) => s.lat && s.lng)
  const nearRisk = (s) => alerts.some((a) => distM(s, a) <= 5000) ||
    floodPolys.some((f) => { const c = f.geometry.coordinates.flat(2); return distM(s, { lat: c[1], lng: c[0] }) <= 5000 })
  const sheltersNear = shelters.filter(nearRisk)
  const shownShelters = shelterMode === 'near' ? sheltersNear : shelters
  const risky = mode === 'risk'

  const facCount = {}
  ;(data?.facilities || []).forEach((f) => { const k = facilityKey(f.type); facCount[k] = (facCount[k] || 0) + 1 })

  return (
    <div className="mapwrap">
      <MapContainer center={CENTER} zoom={11} className="bigmap" zoomControl preferCanvas>
        <TileLayer key={base} url={BASES[base][1]} attribution={`${BASES[base][2]} · ขอบเขตการปกครอง © กรมการปกครอง/OpenGISData-Thailand (CC BY 4.0) · ลำน้ำ © OpenStreetMap · ดินถล่ม © กรมทรัพยากรธรณี`} />
        <BoundaryLayer amphoe={on.amphoe} tambon={on.tambon} />
        {on.rivers && <WaterLayer arrows={on.arrows} />}
        {(on.slideSus || on.slideHaz) && <LandslideLayer susceptibility={on.slideSus} hazard={on.slideHaz} />}
        {on.air && <AirLayer />}
        {on.ews && !risky && <EwsLayer />}
        {on.radar && <Radar />}
        {on.gistda && <TileLayer url={`${SB}/functions/v1/gistda-tiles/7days/{z}/{x}/{y}`} minZoom={5} opacity={0.85} zIndex={5} attribution="น้ำท่วม © GISTDA" />}

        {alerts.map((s) => (
          <Fragment key={`z-${s.id}`}>
            {on.yellow && <Circle center={[s.lat, s.lng]} radius={5000} pathOptions={{ color: '#eab308', weight: 2, dashArray: '6 6', fillOpacity: 0.06 }} />}
            {on.red && <Circle center={[s.lat, s.lng]} radius={1000} pathOptions={{ color: '#dc2626', weight: 2, fillOpacity: 0.15 }} />}
          </Fragment>
        ))}

        {on.peopleFlood && floodPolys.length > 0 && (
          <GeoJSON key={JSON.stringify(data.flood).length} data={data.flood} style={{ color: '#b91c1c', weight: 2, fillColor: '#dc2626', fillOpacity: 0.55 }}
            onEachFeature={(f, l) => l.bindPopup(`🚨 บ้านกลุ่มเปราะบางในพื้นที่น้ำท่วม (GISTDA)<br/>${fmtTime(f.properties.observed_at)}`)} />
        )}

        {(data?.facilities || []).filter((f) => f.lat && on[facilityKey(f.type)] && !risky).map((f) => {
          const [c, g] = FACILITY_STYLE[facilityKey(f.type)] || ['#475569', '🏥']
          return (
            <Marker key={f.id} position={[f.lat, f.lng]} icon={pin(c, g)}>
              <Popup><b>{f.name}</b><br />{f.type}{f.phone && <><br />📞 <a href={`tel:${f.phone}`}>{f.phone}</a></>}</Popup>
            </Marker>
          )
        })}

        {on.shelters && shownShelters.filter((s) => !risky || nearRisk(s)).map((s) => {
          const pct = s.capacity ? s.occupants / s.capacity : 0
          const c = !s.is_open ? '#64748b' : pct >= 1 ? '#dc2626' : pct >= 0.8 ? '#f59e0b' : '#16a34a'
          return (
            <Marker key={`s-${s.id}`} position={[s.lat, s.lng]} icon={pin(c, '⛺')}>
              <Popup><b>⛺ {s.name}</b><br />{s.is_open ? 'เปิด' : 'ปิด'} · ผู้พัก {fmt(s.occupants)} / {fmt(s.capacity)} คน</Popup>
            </Marker>
          )
        })}

        {stations.filter((s) => (s.kind === 'water' ? on.water : on.rain) && (!risky || ALERT.includes(s.status))).map((s) => {
          const water = s.kind === 'water'
          const value = water ? (s.water_level != null ? `${Number(s.water_level).toFixed(2)} ม.` : '–') : (s.rain_24h != null ? `${s.rain_24h} มม.` : '–')
          const icon = water ? pin(STATUS_COLOR[s.status] || '#0284c7', '🌊', ALERT.includes(s.status) ? 'pulse' : '')
            : dot(rainColor(s.rain_24h == null ? null : Number(s.rain_24h)), 16, ALERT.includes(s.status) ? 'pulse' : '')
          return (
            <Marker key={s.id} position={[s.lat, s.lng]} icon={icon}>
              <Tooltip permanent direction={water ? 'bottom' : 'right'} offset={water ? [0, 2] : [8, 0]} className="val-tip">{value}</Tooltip>
              <Popup>
                <b>{water ? '🌊' : '🌧️'} {s.name}</b><br />
                {water ? <>ระดับน้ำ {s.water_level ?? '–'} ม.รทก. · ตลิ่ง {s.bank_level ?? '–'} ม.{s.pct_bank != null && <> · {s.pct_bank}% ความจุ</>}</>
                  : <>ฝนสะสม 24 ชม. {s.rain_24h ?? '–'} มม.</>}<br />
                สถานะ: <b style={{ color: STATUS_COLOR[s.status] }}>{s.status}</b> · อ.{s.amphoe || '–'}<br />
                <small>{fmtTime(s.observed_at)} · {s.source}</small><br />
                <Link to="/trends">ดูกราฟย้อนหลัง →</Link>
              </Popup>
            </Marker>
          )
        })}

        {staff && on.people && people.filter((p) => !risky || p.zone || p.rescue_cases?.status).map((p) => {
          const st = p.rescue_cases?.status
          const c = st === 'helped' || st === 'at_shelter' ? '#16a34a' : p.zone === 'red' ? '#dc2626' : p.zone === 'yellow' ? '#eab308' : '#2563eb'
          return (
            <Marker key={p.id} position={[p.lat, p.lng]} icon={pin(c, '♿', p.zone === 'red' && st === 'pending' ? 'pulse' : '')}>
              <Popup>
                <b>{p.prefix}{p.first_name} {p.last_name}</b><br />
                บ้านเลขที่ {p.house_no || '–'} หมู่ {p.moo || '–'}<br />
                {p.groups.map((g) => <span key={g} className="tag">{gName[g] || g}</span>)}<br />
                {p.caregiver_name && <>ผู้ดูแล {p.caregiver_name} </>}{p.phone && <a href={`tel:${p.phone}`}>📞 {p.phone}</a>}<br />
                {st && <span className={`tag st-${st}`}>{STATUS_TH[st]}</span>}{' '}
                <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`}>นำทาง ↗</a>
              </Popup>
            </Marker>
          )
        })}
        <FlyHome />
      </MapContainer>

      {/* top-right: shelter filter */}
      <div className="map-top">
        <span className="small">⛺ ศูนย์พักพิง</span>
        <button className={shelterMode === 'near' ? 'on' : ''} onClick={() => setShelterMode('near')}>ใกล้จุดเสี่ยง ({sheltersNear.length})</button>
        <button className={shelterMode === 'all' ? 'on' : ''} onClick={() => setShelterMode('all')}>ทั้งหมด ({shelters.length})</button>
      </div>

      {/* right: layer panel */}
      <div className={`map-panel ${panel ? '' : 'closed'}`}>
        <button className="panel-toggle" onClick={() => setPanel(!panel)} title="ชั้นข้อมูล">{panel ? '›' : '☰'}</button>
        {panel && <div className="panel-in">
          <div className="seg full">
            <button className={risky ? 'on' : ''} onClick={() => setMode('risk')}>🎯 เฉพาะจุดเสี่ยง</button>
            <button className={!risky ? 'on' : ''} onClick={() => setMode('all')}>🗺️ แสดงทั้งหมด</button>
          </div>
          <div className="small muted">{risky ? `แสดงเฉพาะสถานีเฝ้าระวัง ${alerts.length} แห่ง และสิ่งที่อยู่ใกล้` : 'แสดงหมุดทุกจุด'} · <i className={`dot ${live ? 'on' : ''}`} /> {live ? 'Realtime' : 'กำลังเชื่อมต่อ'}</div>
          <hr />
          {Object.entries(BASES).map(([k, [l]]) => (
            <label key={k} className="lyr"><input type="radio" name="base" checked={base === k} onChange={() => setBase(k)} />{l}</label>
          ))}
          <hr />
          <label className="lyr"><input type="checkbox" checked={on.red} onChange={() => toggle('red')} /><span style={{ color: '#dc2626', fontWeight: 600 }}>◎ พื้นที่เสี่ยง (แดง 1 กม.)</span></label>
          <label className="lyr"><input type="checkbox" checked={on.yellow} onChange={() => toggle('yellow')} /><span style={{ color: '#a16207', fontWeight: 600 }}>◌ พื้นที่เฝ้าระวัง (เหลือง 5 กม.)</span></label>
          {['สสจ.', 'สสอ.', 'รพ.', 'รพ.สต.', 'เอกชน', 'อื่น ๆ'].map((k) => (
            <label key={k} className="lyr"><input type="checkbox" checked={!!on[k]} onChange={() => toggle(k)} />{(FACILITY_STYLE[k] || ['', '🏥'])[1]} {k} <span className="muted small">({facCount[k] || 0})</span></label>
          ))}
          <label className="lyr"><input type="checkbox" checked={on.shelters} onChange={() => toggle('shelters')} />⛺ ศูนย์พักพิง</label>
          {staff
            ? <label className="lyr"><input type="checkbox" checked={on.people} onChange={() => toggle('people')} />♿ กลุ่มเปราะบาง <span className="muted small">({people.length})</span></label>
            : <div className="small muted lyr">♿ กลุ่มเปราะบาง — เฉพาะเจ้าหน้าที่ที่เข้าสู่ระบบ</div>}
          <div className="grp">ข้อมูลดาวเทียม / เรดาร์</div>
          <label className="lyr"><input type="checkbox" checked={on.gistda} onChange={() => toggle('gistda')} />🛰️ น้ำท่วมจากดาวเทียม 7 วัน (GISTDA)</label>
          <label className="lyr"><input type="checkbox" checked={on.peopleFlood} onChange={() => toggle('peopleFlood')} />🚨 กลุ่มเปราะบางในพื้นที่น้ำท่วม <span className="muted small">({floodPolys.length})</span></label>
          <label className="lyr"><input type="checkbox" checked={on.radar} onChange={() => toggle('radar')} />📡 เรดาร์ฝน (เคลื่อนไหว)</label>
          <div className="grp">ลำน้ำ / เขตการปกครอง</div>
          <label className="lyr"><input type="checkbox" checked={on.rivers} onChange={() => toggle('rivers')} />〰️ ลำน้ำ (แม่น้ำ คลอง ลำห้วย)</label>
          <label className="lyr"><input type="checkbox" checked={on.arrows} onChange={() => toggle('arrows')} />➤ ทิศทางน้ำไหล (ต้นน้ำ → ปลายน้ำ)</label>
          <label className="lyr"><input type="checkbox" checked={on.amphoe} onChange={() => toggle('amphoe')} /><span style={{ color: '#dc2626', fontWeight: 600 }}>▭ เขตอำเภอ</span></label>
          <label className="lyr"><input type="checkbox" checked={on.tambon} onChange={() => toggle('tambon')} />┄ เขตตำบล</label>
          <div className="grp">สถานีตรวจวัด (ThaiWater)</div>
          <label className="lyr"><input type="checkbox" checked={on.water} onChange={() => toggle('water')} />🌊 ระดับน้ำ <span className="muted small">({stations.filter((s) => s.kind === 'water').length})</span></label>
          <label className="lyr"><input type="checkbox" checked={on.rain} onChange={() => toggle('rain')} />🌧️ สถานีวัดฝน <span className="muted small">({stations.filter((s) => s.kind === 'rain').length})</span></label>
          <label className="lyr"><input type="checkbox" checked={on.air} onChange={() => toggle('air')} />🌫️ คุณภาพอากาศ PM2.5 รายตำบล (GISTDA)</label>
          <label className="lyr"><input type="checkbox" checked={on.ews} onChange={() => toggle('ews')} /><span className="ews-pin" style={{ fontSize: 10 }}>EWS</span> สถานีเตือนภัยน้ำหลาก-ดินถล่ม (กรมทรัพยากรน้ำ)</label>
          <label className="lyr"><input type="checkbox" checked={on.slideHaz} onChange={() => toggle('slideHaz')} /><span style={{ color: '#7c2d12', fontWeight: 600 }}>⛰️ ตำบลเสี่ยงดินถล่ม-น้ำป่า (กรมทรัพยากรธรณี)</span></label>
          <label className="lyr"><input type="checkbox" checked={on.slideSus} onChange={() => toggle('slideSus')} /><span style={{ color: '#c2410c', fontWeight: 600 }}>▨ พื้นที่อ่อนไหวต่อดินถล่ม (ปานกลาง–สูงมาก)</span></label>
          <div className="legend-mini">
            <span><i style={{ background: '#0284c7' }} />ปกติ</span><span><i style={{ background: '#eab308' }} />เฝ้าระวัง</span>
            <span><i style={{ background: '#dc2626' }} />วิกฤต</span><span><i style={{ background: '#94a3b8' }} />ข้อมูลเก่า</span>
          </div>
        </div>}
      </div>
    </div>
  )
}

function FlyHome() {
  const map = useMap()
  useEffect(() => { const t = setTimeout(() => map.invalidateSize(), 200); return () => clearTimeout(t) }, [map])
  return null
}

// Animated rain radar (RainViewer, last 2 hours in 10-minute frames), with play/pause and a timeline
function Radar() {
  const [frames, setFrames] = useState([])
  const [host, setHost] = useState('')
  const [i, setI] = useState(0)
  const [play, setPlay] = useState(true)
  const timer = useRef(null)

  useEffect(() => {
    let alive = true
    const load = () => fetch('https://api.rainviewer.com/public/weather-maps.json').then((r) => r.json()).then((j) => {
      if (!alive) return
      const f = [...(j.radar?.past || []), ...(j.radar?.nowcast || [])]
      setHost(j.host); setFrames(f); setI(Math.max(0, (j.radar?.past || []).length - 1))
    }).catch(() => {})
    load()
    const t = setInterval(load, 5 * 60 * 1000) // new frames every ~10 minutes
    return () => { alive = false; clearInterval(t) }
  }, [])

  useEffect(() => {
    clearInterval(timer.current)
    if (play && frames.length) timer.current = setInterval(() => setI((x) => (x + 1) % frames.length), 700)
    return () => clearInterval(timer.current)
  }, [play, frames.length])

  if (!frames.length) return null
  const f = frames[i]
  return (
    <>
      {frames.map((fr, k) => (
        <TileLayer key={fr.path} url={`${host}${fr.path}/256/{z}/{x}/{y}/2/1_1.png`} maxNativeZoom={7} maxZoom={19}
          opacity={k === i ? 0.7 : 0} zIndex={4} attribution="Radar © RainViewer" />
      ))}
      <RadarControl frames={frames} i={i} setI={setI} play={play} setPlay={setPlay} t={f.time} />
    </>
  )
}

function RadarControl({ frames, i, setI, play, setPlay, t }) {
  const time = new Date(t * 1000).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
  return (
    <div className="radar-ctl leaflet-control" onMouseDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <div className="row">
        <button className="btn small" onClick={() => setPlay(!play)}>{play ? '⏸' : '▶'}</button>
        <input type="range" min={0} max={frames.length - 1} value={i} onChange={(e) => { setPlay(false); setI(Number(e.target.value)) }} />
        <b className="small">{time} น.</b>
      </div>
      <div className="radar-scale"><span /></div>
      <div className="row small muted" style={{ justifyContent: 'space-between' }}><span>เบา</span><span>ปานกลาง</span><span>หนักมาก</span></div>
    </div>
  )
}
