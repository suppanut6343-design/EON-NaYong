import { useEffect, useState } from 'react'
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
        <div className="card scroll">
          <h2>สถานการณ์น้ำและฝน</h2>
          <table>
            <thead><tr><th>สถานี</th><th className="n">ค่าล่าสุด</th><th>% ความจุลำน้ำ</th><th>สถานะ</th><th>เวลา</th></tr></thead>
            <tbody>
              {[...d.stations].filter((s) => s.observed_at).sort((a, b) => (b.amphoe === 'นาโยง') - (a.amphoe === 'นาโยง') || a.kind.localeCompare(b.kind) || (b.rain_24h ?? 0) - (a.rain_24h ?? 0)).map((s) => (
                <tr key={s.id}>
                  <td>{s.kind === 'water' ? '🌊' : '🌧️'} {s.name}<br /><span className="small muted">อ.{s.amphoe || '–'}</span></td>
                  <td className="n">{s.kind === 'water' ? (s.water_level != null ? `${s.water_level} ม.` : '–') : (s.rain_24h != null ? `${s.rain_24h} มม.` : '–')}</td>
                  <td>{s.pct_bank != null ? <div className="bar" title={`${s.pct_bank}% (เฝ้าระวัง ${s.watch_pct}%, วิกฤต ${s.critical_pct}%)`}><span style={{ width: `${Math.min(100, Math.max(0, s.pct_bank))}%`, background: s.pct_bank >= s.critical_pct ? 'var(--red)' : s.pct_bank >= s.watch_pct ? 'var(--yellow)' : 'var(--sky)' }} /></div> : <span className="muted small">–</span>}</td>
                  <td><span className={`pill lv-${['ไม่มีข้อมูล', 'ข้อมูลเก่า'].includes(s.status) ? 'ปกติ' : s.status}`}>{s.status}</span></td>
                  <td className="small muted">{fmtTime(s.observed_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
