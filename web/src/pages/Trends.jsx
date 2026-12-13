import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase, fmtTime } from '../lib/supabase'
import { useLive } from '../lib/useLive'

const RANGES = [['24 ชม.', 1], ['3 วัน', 3], ['7 วัน', 7], ['30 วัน', 30]]

export default function Trends() {
  const [params] = useSearchParams()
  const [stations, setStations] = useState([])
  const [sid, setSid] = useState(params.get('s') || '')
  const [days, setDays] = useState(7)

  useEffect(() => {
    supabase.from('stations').select('*').order('kind').order('name').then(({ data }) => {
      setStations(data || [])
      if (data?.length) setSid((s) => s || data[0].id)
    })
  }, [])

  const { data: rows } = useLive(async () => {
    if (!sid) return []
    const since = new Date(Date.now() - days * 864e5).toISOString()
    const { data } = await supabase.from('readings').select('observed_at,water_level,rain_24h')
      .eq('station_id', sid).gte('observed_at', since).order('observed_at')
    return data || []
  }, ['readings'], [sid, days])

  const st = stations.find((s) => s.id === sid)
  const key = st?.kind === 'rain' ? 'rain_24h' : 'water_level'
  const unit = st?.kind === 'rain' ? 'มม./24 ชม.' : 'ม.'

  return (
    <main>
      <h1>แนวโน้มระดับน้ำและปริมาณฝน</h1>
      <div className="row" style={{ marginBottom: 12 }}>
        <select value={sid} onChange={(e) => setSid(e.target.value)}>
          {stations.map((s) => <option key={s.id} value={s.id}>{s.kind === 'water' ? '🌊' : '🌧️'} {s.name} (อ.{s.amphoe || '–'})</option>)}
        </select>
        <div className="seg">
          {RANGES.map(([l, d]) => <button key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>{l}</button>)}
        </div>
      </div>
      <div className="card">
        {!rows?.length ? <p className="muted">ยังไม่มีค่าวัดในช่วงเวลานี้</p> :
          <Chart rows={rows} k={key} unit={unit} lines={[
            st?.watch_value != null && { v: Number(st.watch_value), label: 'เฝ้าระวัง', color: '#eab308' },
            st?.critical_value != null && { v: Number(st.critical_value), label: 'วิกฤต', color: '#dc2626' },
            st?.kind === 'water' && st?.watch_value == null && st?.bank_level != null && st?.ground_level != null &&
              { v: +(Number(st.ground_level) + (Number(st.bank_level) - Number(st.ground_level)) * (st.watch_pct ?? 80) / 100).toFixed(2), label: `เฝ้าระวัง ${st.watch_pct ?? 80}%`, color: '#eab308' },
            st?.bank_level != null && { v: Number(st.bank_level), label: 'ตลิ่ง', color: '#64748b' },
          ].filter(Boolean)} />}
        {st && <p className="small muted">หน่วย: {unit} · แหล่งข้อมูล: {st.source}</p>}
      </div>
    </main>
  )
}

function Chart({ rows, k, unit, lines }) {
  const W = 900, H = 320, L = 56, R = 70, T = 16, B = 36
  const pts = rows.filter((r) => r[k] != null).map((r) => ({ t: Date.parse(r.observed_at), v: Number(r[k]) }))
  if (!pts.length) return <p className="muted">ไม่มีค่าวัด</p>
  const vs = [...pts.map((p) => p.v), ...lines.map((l) => l.v)]
  let lo = Math.min(...vs), hi = Math.max(...vs)
  if (lo === hi) { lo -= 1; hi += 1 }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad
  const t0 = pts[0].t, t1 = pts.at(-1).t === t0 ? t0 + 1 : pts.at(-1).t
  const X = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R)
  const Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4)
  const last = pts.at(-1)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label={`กราฟ ${unit}`}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="#e2e8f0" />
          <text x={L - 8} y={Y(v) + 4} fontSize="12" textAnchor="end" fill="#64748b">{v.toFixed(1)}</text>
        </g>
      ))}
      {lines.map((l) => (
        <g key={l.label}>
          <line x1={L} x2={W - R} y1={Y(l.v)} y2={Y(l.v)} stroke={l.color} strokeDasharray="5 4" />
          <text x={W - R + 6} y={Y(l.v) + 4} fontSize="12" fill={l.color}>{l.label} {l.v}</text>
        </g>
      ))}
      <polyline fill="none" stroke="#1f3a8a" strokeWidth="2" points={pts.map((p) => `${X(p.t)},${Y(p.v)}`).join(' ')} />
      <circle cx={X(last.t)} cy={Y(last.v)} r="4" fill="#1f3a8a" />
      <text x={L} y={H - 10} fontSize="12" fill="#64748b">{fmtTime(t0)}</text>
      <text x={W - R} y={H - 10} fontSize="12" fill="#64748b" textAnchor="end">{fmtTime(last.t)} · ล่าสุด {last.v} {unit}</text>
    </svg>
  )
}
