import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, fmt, fmtTime, STATUS_TH } from '../lib/supabase'
import { useLive } from '../lib/useLive'
import { useAir, pmBand } from '../components/MapLayers'

// approximate centre of Na Yong district, used only for the weather forecast
const NAYONG = { lat: 7.56, lng: 99.71 }

export default function Summary() {
  const [tambon, setTambon] = useState('')
  const { data: d, error } = useLive(async () => {
    const [{ data, error }, ing] = await Promise.all([
      supabase.rpc('get_public_dashboard', { p_tambon: tambon || null }),
      supabase.rpc('get_ingest_status'),
    ])
    if (error) throw error
    return { ...data, ingest: ing.data }
  }, ['dashboard_ticks', 'ingest_log'], [tambon])

  if (error) return <main><div className="err">โหลดข้อมูลไม่ได้: {error}</div></main>
  if (!d) return <main><p className="muted">กำลังโหลดข้อมูล…</p></main>

  const risk = (d.zone?.red || 0) + (d.zone?.yellow || 0)
  const r = d.rescue || {}
  const done = (r.helped || 0) + (r.at_shelter || 0) + (r.to_shelter || 0)
  const pct = risk ? Math.round((100 * done) / risk) : 0
  const sh = d.shelters || []
  const shOpen = sh.filter((s) => s.is_open)
  const occ = shOpen.reduce((a, s) => a + s.occupants, 0)
  const cap = sh.reduce((a, s) => a + s.capacity, 0)
  const maxG = Math.max(1, ...d.by_group.map((g) => g.n))
  const tName = d.by_tambon.find((t) => t.code === tambon)?.name

  return (
    <main>
      <div className="row">
        <h1>สรุปสถานการณ์ผู้บริหาร {tName ? `· ต.${tName}` : '· อำเภอนาโยง'}</h1>
        <span className="spacer" />
        <select value={tambon} onChange={(e) => setTambon(e.target.value)}>
          <option value="">ทุกตำบล</option>
          {d.by_tambon.map((t) => <option key={t.code} value={t.code}>ต.{t.name}</option>)}
        </select>
      </div>

      <section className="grid g4">
        <div className="card kpi blue">
          <div className="lab">กลุ่มเปราะบางทั้งหมด</div>
          <div className="val">{fmt(d.people_total)}</div>
          <div className="sub">มีพิกัด {fmt(d.people_with_coords)} คน</div>
        </div>
        <div className="card kpi red">
          <div className="lab">โซนแดง (≤1 กม. / น้ำท่วมจริง)</div>
          <div className="val">{fmt(d.zone?.red)}</div>
          <div className="sub">เสี่ยงสูง ต้องอพยพก่อน</div>
        </div>
        <div className="card kpi yellow">
          <div className="lab">โซนเหลือง (≤5 กม.)</div>
          <div className="val">{fmt(d.zone?.yellow)}</div>
          <div className="sub">เฝ้าระวัง</div>
        </div>
        <div className="card kpi green">
          <div className="lab">ศูนย์พักพิงเปิด</div>
          <div className="val">{fmt(shOpen.length)} / {fmt(sh.length)}</div>
          <div className="sub">ผู้พักอยู่ {fmt(occ)} คน · รองรับรวม {fmt(cap)} คน</div>
        </div>
      </section>

      <section className="card" style={{ marginTop: 14 }}>
        <div className="row">
          <h2 style={{ margin: 0 }}>ความคืบหน้าการช่วยเหลือ (เฉพาะคนในโซนเสี่ยง)</h2>
          <span className="spacer" />
          <b>{pct}%</b>
        </div>
        <div className="bar" style={{ margin: '10px 0' }}>
          <span style={{ width: `${risk ? (100 * done) / risk : 0}%`, background: 'var(--ok)' }} />
          <span style={{ width: `${risk ? (100 * (r.unable || 0)) / risk : 0}%`, background: 'var(--red)' }} />
        </div>
        <div className="row small">
          {['pending', 'helped', 'to_shelter', 'at_shelter', 'unable'].map((k) => (
            <span key={k} className={`tag st-${k}`}>{STATUS_TH[k]} {fmt(r[k])}</span>
          ))}
          <span className="muted">จากทั้งหมด {fmt(risk)} คน</span>
        </div>
      </section>

      <section className="grid g2" style={{ marginTop: 14 }}>
        <div className="card scroll">
          <h2>รายตำบล</h2>
          <table>
            <thead><tr><th>ตำบล</th><th className="n">กลุ่มเปราะบาง</th><th className="n">แดง</th><th className="n">เหลือง</th><th className="n">ช่วยแล้ว</th><th className="n">ศูนย์พักพิง (เปิด/ทั้งหมด)</th><th className="n">ผู้พัก / ความจุ</th></tr></thead>
            <tbody>
              {d.by_tambon.map((t) => (
                <tr key={t.code} style={tambon && tambon !== t.code ? { opacity: 0.4 } : null}>
                  <td>{t.name}</td>
                  <td className="n">{fmt(t.people)}</td>
                  <td className="n z-red">{t.red ? fmt(t.red) : '–'}</td>
                  <td className="n z-yellow">{t.yellow ? fmt(t.yellow) : '–'}</td>
                  <td className="n">{fmt(t.helped)}</td>
                  <td className="n">{t.shelters_open} / {t.shelters}</td>
                  <td className="n">{fmt(t.occupants)} / {fmt(t.capacity)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h2>กลุ่มเปราะบางตามประเภท</h2>
          {d.by_group.filter((g) => g.n > 0).length === 0 && <p className="muted small">ยังไม่มีข้อมูลทะเบียน นำเข้าได้ที่เมนู "ทะเบียน"</p>}
          {d.by_group.filter((g) => g.n > 0).map((g) => (
            <div className="gbar" key={g.code}>
              <span>{g.name}</span>
              <span className="track"><span style={{ width: `${(100 * g.n) / maxG}%` }} /></span>
              <span className="n" style={{ textAlign: 'right' }}>{fmt(g.n)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="grid g2" style={{ marginTop: 14 }}>
        <Stations stations={d.stations} />
        <div className="grid">
          <Forecast />
          <Air />
          <Ingest ing={d.ingest} />
        </div>
      </section>

      <section className="grid g2" style={{ marginTop: 14 }}>
        <div className="card scroll">
          <h2>หน่วยบริการที่มีผู้เปราะบางในโซนเสี่ยง</h2>
          <table>
            <thead><tr><th>หน่วยบริการ</th><th className="n">ในทะเบียน</th><th className="n">ในโซนเสี่ยง</th></tr></thead>
            <tbody>{d.by_facility.filter((f) => f.people > 0).map((f) => (
              <tr key={f.id}><td>{f.name}</td><td className="n">{fmt(f.people)}</td><td className="n">{fmt(f.at_risk)}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <div className="card scroll">
          <h2>ศูนย์พักพิง</h2>
          {sh.length === 0 ? <p className="muted small">ยังไม่ได้บันทึกศูนย์พักพิง (เพิ่มได้ที่เมนู "การจัดการระบบ")</p> : (
            <table>
              <thead><tr><th>ศูนย์</th><th>สถานะ</th><th className="n">ผู้พัก / ความจุ</th></tr></thead>
              <tbody>{sh.map((s) => {
                const p = s.capacity ? s.occupants / s.capacity : 0
                return (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td>{s.is_open ? <span className="pill open">เปิด</span> : <span className="muted small">ปิด</span>}</td>
                    <td className="n" style={{ color: p >= 1 ? 'var(--red)' : p >= 0.8 ? 'var(--amber)' : undefined }}>{fmt(s.occupants)} / {fmt(s.capacity)}</td>
                  </tr>
                )
              })}</tbody>
            </table>
          )}
        </div>
      </section>
      <p className="small muted">ข้อมูล ณ {fmtTime(d.generated_at)} · หน้านี้อัปเดตเองเมื่อข้อมูลในระบบเปลี่ยน</p>
    </main>
  )
}

function Forecast() {
  const [f, setF] = useState(null)
  const [err, setErr] = useState(null)
  useEffect(() => {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${NAYONG.lat}&longitude=${NAYONG.lng}&daily=precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min&timezone=Asia%2FBangkok&forecast_days=3`
    fetch(u).then((r) => r.json()).then(setF).catch((e) => setErr(e.message))
  }, [])
  return (
    <div className="card">
      <h2>พยากรณ์อากาศ 3 วัน (อ.นาโยง)</h2>
      {err && <p className="muted small">โหลดพยากรณ์ไม่ได้</p>}
      {!f && !err && <p className="muted small">กำลังโหลด…</p>}
      {f?.daily && (
        <table>
          <thead><tr><th>วัน</th><th className="n">ฝน (มม.)</th><th className="n">โอกาสฝน</th><th className="n">อุณหภูมิ</th></tr></thead>
          <tbody>{f.daily.time.map((t, i) => (
            <tr key={t}>
              <td>{new Date(t).toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' })}</td>
              <td className="n" style={{ color: f.daily.precipitation_sum[i] >= 35 ? 'var(--red)' : undefined }}>{f.daily.precipitation_sum[i]}</td>
              <td className="n">{f.daily.precipitation_probability_max[i]}%</td>
              <td className="n">{Math.round(f.daily.temperature_2m_min[i])}–{Math.round(f.daily.temperature_2m_max[i])}°</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <p className="small muted">ที่มา: <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a></p>
    </div>
  )
}

function Ingest({ ing }) {
  if (!ing) return null
  const tw = ing.thaiwater, gi = ing.gistda
  return (
    <div className="card">
      <h2>ข้อมูลอัตโนมัติ</h2>
      <table>
        <tbody>
          <tr>
            <td>ThaiWater (น้ำ-ฝน)<br /><span className="small muted">ดึงทุก 15 นาที</span></td>
            <td>{tw ? (tw.ok ? <span className="tag st-helped">ปกติ</span> : <span className="tag st-unable">ผิดพลาด</span>) : <span className="muted small">ยังไม่เคยดึง</span>}</td>
            <td className="small">{fmtTime(ing.thaiwater_ok)}{tw && !tw.ok && <><br /><span className="z-red">{tw.message}</span></>}</td>
          </tr>
          <tr>
            <td>GISTDA น้ำท่วมจากดาวเทียม<br /><span className="small muted">ตรวจบ้านทุกหลังทุก 3 ชั่วโมง (ข้อมูล 7 วัน)</span></td>
            <td>{gi ? (gi.ok ? <span className="tag st-helped">ปกติ</span> : <span className="tag st-pending">รอตั้งค่า</span>) : <span className="muted small">ยังไม่เคยดึง</span>}</td>
            <td className="small">{gi ? fmtTime(gi.ran_at) : '–'}{gi?.message && <><br /><span className="muted">{gi.message}</span></>}</td>
          </tr>
        </tbody>
      </table>
      <div className="row" style={{ marginTop: 8 }}>
                <span className={`tag ${ing.people_in_flood ? 'st-unable' : ''}`}>กลุ่มเปราะบางในพื้นที่น้ำท่วมจริง {fmt(ing.people_in_flood)} คน</span>
      </div>
      <p className="small muted">ที่มา: <a href="https://www.thaiwater.net/" target="_blank" rel="noreferrer">คลังข้อมูลน้ำแห่งชาติ (ThaiWater)</a> · <a href="https://www.gistda.or.th/" target="_blank" rel="noreferrer">GISTDA</a></p>
    </div>
  )
}

function Air() {
  const a = useAir()
  const m = a?.model
  const [c, l] = pmBand(m?.pm25)
  const st = a?.stations?.[0]
  return (
    <div className="card">
      <h2>คุณภาพอากาศ (PM2.5)</h2>
      {!a && <p className="muted small">กำลังโหลด…</p>}
      {m && (
        <div className="row">
          <div style={{ background: c, color: '#fff', borderRadius: 12, padding: '8px 14px', textAlign: 'center', minWidth: 90 }}>
            <div style={{ fontSize: 26, fontWeight: 700 }}>{m.pm25}</div><div className="small">µg/m³</div>
          </div>
          <div className="small">
            <b>{l}</b> (เกณฑ์ PM2.5 กรมควบคุมมลพิษ)<br />
            PM10 {m.pm10 ?? '–'} µg/m³ · ค่าจากแบบจำลองที่ อ.นาโยง<br />
            สูงสุดใน 24 ชม. ข้างหน้า {Math.max(...(m.hourly || []).filter((h) => h.t >= new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 13)).slice(0, 24).map((h) => h.pm25 ?? 0))} µg/m³
          </div>
        </div>
      )}
      {st && <p className="small">สถานีตรวจวัดใกล้สุด: {st.name} ({st.km} กม.) PM2.5 {st.pm25 ?? '–'}</p>}
      <p className="small muted">ที่มา: Open-Meteo (CAMS){a?.stations?.length ? ', Air4Thai' : ''} · {fmtTime(m?.time)} · ดูบนแผนที่ได้ที่ชั้น "คุณภาพอากาศ"</p>
    </div>
  )
}

// ---------- station boards (same layout as the Trang EOC dashboard) ----------
const WATER_BANDS = [
  ['ล้นตลิ่ง', '#dc2626', 'ระดับน้ำถึง/เกินตลิ่ง — น้ำเริ่มท่วมพื้นที่ริมน้ำ'],
  ['มาก', '#2563eb', 'น้ำมาก ใกล้ตลิ่ง (เกิน 70% ของความจุลำน้ำ) — เฝ้าระวัง'],
  ['ปกติ', '#15803d', '30–70% ของความจุลำน้ำ'],
  ['น้อย', '#eab308', '10–30% ของความจุลำน้ำ'],
  ['น้อยวิกฤต', '#f97316', 'ต่ำกว่า 10% ของความจุลำน้ำ — เสี่ยงขาดแคลนน้ำ'],
]
function waterBand(s) {
  const lv = s.situation_level
  const p = s.pct_bank
  const i = lv ? { 5: 0, 4: 1, 3: 2, 2: 3, 1: 4 }[lv]
    : p == null ? null : p > 100 ? 0 : p > 70 ? 1 : p > 30 ? 2 : p > 10 ? 3 : 4
  return i == null ? null : WATER_BANDS[i]
}
// rain colours by Thai Meteorological Department 24-hour bands
function rainStyle(mm) {
  if (mm == null) return ['#f1f5f9', '#64748b']
  if (mm > 90) return ['#dc2626', '#fff']
  if (mm > 35) return ['#fcd34d', '#78350f']
  if (mm > 10) return ['#93c5fd', '#1e3a8a']
  if (mm > 0) return ['#bfdbfe', '#1e3a8a']
  return ['#f1f5f9', '#334155']
}
function when(t) {
  if (!t) return '–'
  const d = new Date(t), now = new Date()
  const hm = d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === now.toDateString() ? hm : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${hm}`
}
function groupByAmphoe(list) {
  const g = {}
  list.forEach((s) => { (g[s.amphoe || 'อื่น ๆ'] ||= []).push(s) })
  return Object.entries(g)
}

function Stations({ stations }) {
  const rain = stations.filter((s) => s.kind === 'rain').sort((a, b) => a.stale - b.stale || (b.rain_24h ?? -1) - (a.rain_24h ?? -1))
  const water = stations.filter((s) => s.kind === 'water').sort((a, b) => a.stale - b.stale || (b.pct_bank ?? 0) - (a.pct_bank ?? 0))
  const trend = (s) => <Link className="trend-btn" to={`/trends?s=${encodeURIComponent(s.id)}`} title="ดูกราฟย้อนหลัง">📈</Link>
  return (
    <div className="grid">
      <div className="card">
        <div className="row"><h2 style={{ margin: 0 }}>🌧️ ปริมาณฝนสะสม 24 ชม. (มม.)</h2><span className="spacer" /><span className="small muted">ThaiWater</span></div>
        {groupByAmphoe(rain).map(([amp, list]) => (
          <div className="st-group" key={amp}>
            <div className="st-head"><b>อ.{amp}</b><span className="muted">{list.length} สถานี</span></div>
            {list.map((s) => {
              const [bg, fg] = rainStyle(s.rain_24h == null ? null : Number(s.rain_24h))
              return (
                <div className={`st-row ${s.stale ? 'stale' : ''}`} key={s.id}>
                  <span className="st-name">{s.name}</span>
                  <span className="st-time">{when(s.observed_at)}</span>
                  <span className="st-val" style={{ background: bg, color: fg }}>{s.rain_24h != null ? Number(s.rain_24h).toFixed(1) : '–'}</span>
                  <span className="st-gap" />
                  {trend(s)}
                </div>
              )
            })}
          </div>
        ))}
        <p className="small muted">สี: ฟ้าอ่อน ฝนเล็กน้อย (≤10) · ฟ้า ปานกลาง (10–35) · เหลือง หนัก (35–90) · แดง หนักมาก (&gt;90) · แถวสีจาง = ไม่อัปเดตเกิน 6 ชม.</p>
      </div>
      <div className="card">
        <div className="row"><h2 style={{ margin: 0 }}>🌊 ระดับน้ำ (ม.รทก.)</h2><span className="spacer" /><span className="small muted">ThaiWater</span></div>
        <div className="band-legend">
          {WATER_BANDS.map(([l, c, d]) => <span key={l}><b style={{ background: c }}>{l}</b> {d}</span>)}
          <span className="small muted">ตัวเลข = ระดับน้ำ (ม.รทก.) · (วงเล็บ) = ห่างตลิ่งกี่เมตร, มี + = เกินตลิ่ง · แถวสีจาง = ข้อมูลไม่อัปเดตเกิน 6 ชม.</span>
        </div>
        {water.length === 0 && <p className="muted small">ไม่มีสถานีวัดระดับน้ำ</p>}
        {groupByAmphoe(water).map(([amp, list]) => (
          <div className="st-group" key={amp}>
            <div className="st-head"><b>อ.{amp}</b><span className="muted">{list.length} สถานี</span></div>
            {list.map((s) => {
              const band = waterBand(s)
              const gap = s.below_bank
              return (
                <div className={`st-row ${s.stale ? 'stale' : ''}`} key={s.id}>
                  <span className="st-name">{s.name}</span>
                  <span className="st-time">{when(s.observed_at)}</span>
                  <span className="st-val" style={{ background: band?.[1] || '#f1f5f9', color: band ? '#fff' : '#334155' }} title={band?.[0]}>{s.water_level != null ? Number(s.water_level).toFixed(2) : '–'}</span>
                  <span className="st-gap">{gap != null ? (gap < 0 ? `(+${Math.abs(gap).toFixed(2)})` : `(${Number(gap).toFixed(2)})`) : ''}</span>
                  {trend(s)}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
