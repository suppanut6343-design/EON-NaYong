import { useState } from 'react'
import { MapContainer, TileLayer, CircleMarker, Circle, Popup, LayersControl, LayerGroup, GeoJSON } from 'react-leaflet'
import { supabase, fmt, fmtTime, STATUS_TH } from '../lib/supabase'
import { useLive } from '../lib/useLive'
import { useAuth, can } from '../lib/auth'

const CENTER = [7.56, 99.71]
const ALERT = ['เฝ้าระวัง', 'วิกฤต']

function distM(a, b) {
  const R = 6371000, r = Math.PI / 180
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}

export default function MapPage() {
  const { profile } = useAuth()
  const staff = can(profile)
  const [groupFilter, setGroupFilter] = useState('')

  const { data } = useLive(async () => {
    const [dash, fac, groups, flood] = await Promise.all([
      supabase.rpc('get_public_dashboard'),
      supabase.from('facilities').select('id,name,type,lat,lng'),
      supabase.from('vulnerable_groups').select('code,name').order('priority'),
      supabase.rpc('get_flood_geojson'),
    ])
    let people = []
    if (staff) {
      const { data: p } = await supabase.from('vulnerable_people')
        .select('id,prefix,first_name,last_name,house_no,moo,groups,lat,lng,phone,rescue_cases(status)')
        .eq('active', true).not('lat', 'is', null)
      people = p || []
    }
    return { dash: dash.data, facilities: fac.data || [], groups: groups.data || [], people, flood: flood.data }
  }, staff ? ['dashboard_ticks', 'rescue_cases'] : ['dashboard_ticks'], [staff])

  const stations = (data?.dash?.stations || []).filter((s) => s.lat && s.lng)
  const alerts = stations.filter((s) => ALERT.includes(s.status))
  const zoneOf = (p) => {
    let best = Infinity
    alerts.forEach((s) => { best = Math.min(best, distM(p, s)) })
    return best <= 1000 ? 'red' : best <= 5000 ? 'yellow' : null
  }
  const gName = Object.fromEntries((data?.groups || []).map((g) => [g.code, g.name]))
  const people = (data?.people || []).filter((p) => !groupFilter || p.groups.includes(groupFilter))

  return (
    <main>
      <div className="row">
        <h1>แผนที่สถานการณ์</h1>
        <span className="spacer" />
        {staff && (
          <select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}>
            <option value="">ทุกกลุ่มเปราะบาง</option>
            {data?.groups.map((g) => <option key={g.code} value={g.code}>{g.name}</option>)}
          </select>
        )}
      </div>
      {!staff && <p className="small muted">หน้าสาธารณะแสดงสถานี ศูนย์พักพิง และหน่วยบริการ จุดบ้านรายบุคคลแสดงเฉพาะเจ้าหน้าที่ที่เข้าสู่ระบบ</p>}
      <div className="map">
        <MapContainer center={CENTER} zoom={12} style={{ height: '100%' }}>
          <LayersControl position="topright">
            <LayersControl.BaseLayer checked name="แผนที่ถนน">
              <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            </LayersControl.BaseLayer>
            <LayersControl.BaseLayer name="ภาพดาวเทียม">
              <TileLayer attribution="Esri World Imagery" url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" />
            </LayersControl.BaseLayer>

            <LayersControl.Overlay checked name="น้ำท่วมจากดาวเทียม GISTDA (7 วัน)">
              <TileLayer url={`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/gistda-tiles/7days/{z}/{x}/{y}`}
                minZoom={5} opacity={0.85} attribution="น้ำท่วม: GISTDA" />
            </LayersControl.Overlay>

            <LayersControl.Overlay checked name="บ้านในพื้นที่น้ำท่วม">
              <LayerGroup>
                {data?.flood?.features?.length > 0 && (
                  <GeoJSON key={JSON.stringify(data.flood).length} data={data.flood}
                    style={{ color: '#b91c1c', weight: 2, fillColor: '#dc2626', fillOpacity: 0.5 }}
                    onEachFeature={(f, l) => l.bindPopup(`บ้านกลุ่มเปราะบางอยู่ในพื้นที่น้ำท่วม (GISTDA)<br/>${fmtTime(f.properties.observed_at)}`)} />
                )}
              </LayerGroup>
            </LayersControl.Overlay>

            <LayersControl.Overlay checked name="วงรัศมีเสี่ยง 1 / 5 กม.">
              <LayerGroup>
                {alerts.map((s) => (
                  <LayerGroup key={s.id}>
                    <Circle center={[s.lat, s.lng]} radius={5000} pathOptions={{ color: '#eab308', fillOpacity: 0.08, weight: 1 }} />
                    <Circle center={[s.lat, s.lng]} radius={1000} pathOptions={{ color: '#dc2626', fillOpacity: 0.15, weight: 1 }} />
                  </LayerGroup>
                ))}
              </LayerGroup>
            </LayersControl.Overlay>

            <LayersControl.Overlay checked name="สถานีน้ำ-ฝน">
              <LayerGroup>
                {stations.map((s) => (
                  <CircleMarker key={s.id} center={[s.lat, s.lng]} radius={9}
                    pathOptions={{ color: '#fff', weight: 2, fillOpacity: 1, fillColor: s.status === 'วิกฤต' ? '#dc2626' : s.status === 'เฝ้าระวัง' ? '#eab308' : '#1d8fd1' }}>
                    <Popup>
                      <b>{s.name}</b><br />
                      {s.kind === 'water' ? `ระดับน้ำ ${s.water_level ?? '–'} ม.รทก. (ตลิ่ง ${s.bank_level ?? '–'} ม.${s.pct_bank != null ? `, ${s.pct_bank}% ความจุ` : ''})` : `ฝน 24 ชม. ${s.rain_24h ?? '–'} มม. (เฝ้าระวัง ≥${s.watch_value})`}<br />
                      อ.{s.amphoe || '–'} · {s.source}<br />
                      สถานะ: {s.status}<br /><small>{fmtTime(s.observed_at)}</small>
                    </Popup>
                  </CircleMarker>
                ))}
              </LayerGroup>
            </LayersControl.Overlay>

            <LayersControl.Overlay checked name="ศูนย์พักพิง">
              <LayerGroup>
                {(data?.dash?.shelters || []).filter((s) => s.lat).map((s) => (
                  <CircleMarker key={s.id} center={[s.lat, s.lng]} radius={8}
                    pathOptions={{ color: '#15803d', weight: 3, fillColor: s.is_open ? '#22c55e' : '#fff', fillOpacity: 1 }}>
                    <Popup><b>⛺ {s.name}</b><br />{s.is_open ? 'เปิด' : 'ปิด'} · ผู้พัก {fmt(s.occupants)} / {fmt(s.capacity)}</Popup>
                  </CircleMarker>
                ))}
              </LayerGroup>
            </LayersControl.Overlay>

            <LayersControl.Overlay checked name="หน่วยบริการ">
              <LayerGroup>
                {(data?.facilities || []).filter((f) => f.lat).map((f) => (
                  <CircleMarker key={f.id} center={[f.lat, f.lng]} radius={7}
                    pathOptions={{ color: '#16306b', weight: 2, fillColor: '#fff', fillOpacity: 1 }}>
                    <Popup><b>🏥 {f.name}</b><br />{f.type}</Popup>
                  </CircleMarker>
                ))}
              </LayerGroup>
            </LayersControl.Overlay>

            {staff && (
              <LayersControl.Overlay checked name="บ้านกลุ่มเปราะบาง">
                <LayerGroup>
                  {people.map((p) => {
                    const z = zoneOf(p)
                    const st = p.rescue_cases?.status
                    return (
                      <CircleMarker key={p.id} center={[p.lat, p.lng]} radius={5}
                        pathOptions={{ color: '#334155', weight: 1, fillOpacity: 0.9, fillColor: z === 'red' ? '#dc2626' : z === 'yellow' ? '#eab308' : '#64748b' }}>
                        <Popup>
                          <b>{p.prefix}{p.first_name} {p.last_name}</b><br />
                          บ้านเลขที่ {p.house_no || '–'} หมู่ {p.moo || '–'}<br />
                          {p.groups.map((g) => <span key={g} className="tag">{gName[g] || g}</span>)}<br />
                          {p.phone && <>โทร {p.phone}<br /></>}
                          {st && <span className={`tag st-${st}`}>{STATUS_TH[st]}</span>}
                        </Popup>
                      </CircleMarker>
                    )
                  })}
                </LayerGroup>
              </LayersControl.Overlay>
            )}
          </LayersControl>
        </MapContainer>
      </div>
      <div className="legend">
        <span><i style={{ background: '#3b82f6', borderRadius: 2 }} />น้ำท่วมจากดาวเทียม GISTDA 7 วัน</span>
        <span><i style={{ background: '#1d8fd1' }} />สถานีปกติ</span>
        <span><i style={{ background: '#eab308' }} />เฝ้าระวัง / โซนเหลือง 5 กม.</span>
        <span><i style={{ background: '#dc2626' }} />วิกฤต / โซนแดง 1 กม.</span>
        <span><i style={{ background: '#22c55e', border: '2px solid #15803d' }} />ศูนย์พักพิงเปิด</span>
        <span><i style={{ background: '#fff', border: '2px solid #16306b' }} />หน่วยบริการ</span>
        {staff && <span className="muted">จุดบ้านที่แสดง {fmt(people.length)} จุด</span>}
      </div>
    </main>
  )
}
