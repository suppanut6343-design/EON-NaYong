// Summary-page cards for live public feeds: TMD warnings + 7-day forecast, DWR EWS stations, GISTDA PM2.5
import { useState } from 'react'
import { fmtTime } from '../lib/supabase'
import { useTmd, useEws } from '../lib/feeds'
import { useAir, pmBand } from './MapLayers'

const day = (iso) => new Date(`${iso}T00:00:00+07:00`).toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' })
const tmdTime = (s) => (s ? fmtTime(s.replace(' ', 'T') + '+07:00') : '–')

// Weather warnings from the Thai Meteorological Department, shown above everything when one applies to the south
export function WarningBanner() {
  const t = useTmd()
  const [open, setOpen] = useState(null)
  const list = (t?.warnings || []).filter((w) => w.active)
  if (!list.length) return null
  return (
    <section className="warn-banner">
      {list.map((w, i) => (
        <div key={i} className={`warn ${w.relevant ? 'hot' : ''}`}>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <span style={{ fontSize: 20 }}>{w.relevant ? '⚠️' : 'ℹ️'}</span>
            <div style={{ flex: 1 }}>
              <b>ประกาศกรมอุตุนิยมวิทยา{w.relevant ? ' (เกี่ยวข้องภาคใต้/ตรัง)' : ''}:</b> {w.title}
              <div className="small">มีผล {tmdTime(w.start)} ถึง {tmdTime(w.end)}</div>
              {open === i && <p className="small" style={{ whiteSpace: 'pre-line' }}>{w.description || w.headline}</p>}
            </div>
            <button className="btn" onClick={() => setOpen(open === i ? null : i)}>{open === i ? 'ย่อ' : 'อ่าน'}</button>
          </div>
        </div>
      ))}
    </section>
  )
}

export function TmdForecast() {
  const t = useTmd()
  const f = t?.forecast
  return (
    <div className="card">
      <h2>พยากรณ์อากาศ 7 วัน จ.ตรัง (กรมอุตุนิยมวิทยา)</h2>
      {!t && <p className="muted small">กำลังโหลด…</p>}
      {t && !f && <p className="muted small">โหลดพยากรณ์ไม่ได้ {t.forecast_error || t.error || ''}</p>}
      {f && (
        <div className="scroll">
          <table>
            <thead><tr><th>วัน</th><th>สภาพอากาศ</th><th className="n">พื้นที่ฝนตก</th><th className="n">อุณหภูมิ</th><th className="n">ลม</th></tr></thead>
            <tbody>{f.days.map((d) => (
              <tr key={d.date}>
                <td>{day(d.date)}</td>
                <td>{d.desc}</td>
                <td className="n" style={{ color: d.rain_pct >= 60 ? 'var(--red)' : d.rain_pct >= 40 ? 'var(--amber)' : undefined }}>{d.rain_pct ?? '–'}%</td>
                <td className="n">{d.tmin ?? '–'}–{d.tmax ?? '–'}°</td>
                <td className="n">{d.wind_kt != null ? Math.round(d.wind_kt * 1.852) : '–'} กม./ชม.</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <p className="small muted">ที่มา: <a href="https://data.tmd.go.th/" target="_blank" rel="noreferrer">กรมอุตุนิยมวิทยา</a>{f?.issued ? ` · ออกเมื่อ ${tmdTime(f.issued)}` : ''} · "พื้นที่ฝนตก" = ร้อยละของพื้นที่จังหวัดที่คาดว่าจะมีฝน</p>
    </div>
  )
}

export function EwsCard() {
  const e = useEws()
  const st = e?.stations || []
  return (
    <div className="card">
      <h2>สถานีเตือนภัยน้ำหลาก-ดินถล่ม (EWS) ในนาโยง</h2>
      {!e && <p className="muted small">กำลังโหลด…</p>}
      {e?.error && <p className="muted small">{e.error}</p>}
      {st.length > 0 && (
        <div className="scroll">
          <table>
            <thead><tr><th>สถานี</th><th className="n">ฝน 15 นาที</th><th className="n">ฝน 12 ชม.</th><th className="n">ฝน 24 ชม.</th><th className="n">ความชื้นดิน</th><th className="n">ระดับน้ำ</th><th>เวลา</th></tr></thead>
            <tbody>{st.map((s) => (
              <tr key={s.id}>
                <td>{s.name}<br /><span className="small muted">ต.{s.tambon} · {s.id}</span></td>
                <td className="n">{s.rain_15m ?? '–'}</td>
                <td className="n">{s.rain_12h ?? '–'}</td>
                <td className="n" style={{ color: s.rain_24h >= 90 ? 'var(--red)' : s.rain_24h >= 35 ? 'var(--amber)' : undefined }}>{s.rain_24h ?? '–'}</td>
                <td className="n">{s.soil != null ? `${s.soil}%` : '–'}</td>
                <td className="n">{s.water_level != null ? `${s.water_level} ม.` : '–'}</td>
                <td className="small">{fmtTime(s.time)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <p className="small muted">ที่มา: <a href="https://ews.dwr.go.th/" target="_blank" rel="noreferrer">กรมทรัพยากรน้ำ ระบบเตือนภัยล่วงหน้า (EWS)</a> · อัปเดตทุก 5 นาที · ฝนเป็น มม. · ระดับการเตือนภัยทางการให้ดูที่เว็บไซต์ EWS</p>
    </div>
  )
}

export function AirCard() {
  const a = useAir()
  const g = a?.gistda
  const m = a?.model
  const main = g?.amphoe?.pm25 ?? m?.pm25
  const [c, l] = pmBand(main)
  const peak = g?.forecast?.length ? Math.max(...g.forecast.map((x) => x.pm25 ?? 0)) : null
  return (
    <div className="card">
      <h2>คุณภาพอากาศ (PM2.5) รายตำบล</h2>
      {!a && <p className="muted small">กำลังโหลด…</p>}
      {main != null && (
        <div className="row">
          <div style={{ background: c, color: '#fff', borderRadius: 12, padding: '8px 14px', textAlign: 'center', minWidth: 90 }}>
            <div style={{ fontSize: 26, fontWeight: 700 }}>{Math.round(main * 10) / 10}</div><div className="small">µg/m³</div>
          </div>
          <div className="small">
            <b>{l}</b> (เกณฑ์ PM2.5 กรมควบคุมมลพิษ)<br />
            {g?.amphoe ? <>ทั้งอำเภอ เฉลี่ย 24 ชม. {g.amphoe.pm25_24h?.toFixed(1)} µg/m³</> : <>ค่าจากแบบจำลอง</>}
            {peak != null && <><br />คาดการณ์ {g.forecast.length} ชม. ข้างหน้า สูงสุด {peak.toFixed(1)} µg/m³</>}
          </div>
        </div>
      )}
      {g?.tambons?.length > 0 && (
        <table style={{ marginTop: 8 }}>
          <thead><tr><th>ตำบล</th><th className="n">ตอนนี้</th><th className="n">เฉลี่ย 24 ชม.</th><th>ระดับ</th></tr></thead>
          <tbody>{g.tambons.map((t) => {
            const [tc, tl] = pmBand(t.pm25_24h ?? t.pm25)
            return (
              <tr key={t.code}><td>{t.name}</td><td className="n">{t.pm25?.toFixed(1) ?? '–'}</td><td className="n">{t.pm25_24h?.toFixed(1) ?? '–'}</td>
                <td><span className="dot" style={{ background: tc }} /> <span className="small">{tl}</span></td></tr>
            )
          })}</tbody>
        </table>
      )}
      <p className="small muted">
        ที่มา: {g ? <><a href="https://pm25.gistda.or.th/" target="_blank" rel="noreferrer">GISTDA เช็คฝุ่น</a> (ดาวเทียม + สถานีภาคพื้นดิน รายชั่วโมง) · {fmtTime(g.time)}</> : <>Open-Meteo (แบบจำลอง) · {fmtTime(m?.time)}</>}
        {' '}· ดูบนแผนที่ที่ชั้น "คุณภาพอากาศ"
      </p>
    </div>
  )
}
