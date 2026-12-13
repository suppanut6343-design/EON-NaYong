import { useEffect, useMemo, useState } from 'react'
import { supabase, fmt, fmtTime, STATUS_TH } from '../lib/supabase'
import { useLive } from '../lib/useLive'

const ORDER = ['pending', 'to_shelter', 'unable', 'helped', 'at_shelter']

export default function Rescue() {
  const [ref, setRef] = useState({ tambons: [], groups: [], shelters: [] })
  const [filter, setFilter] = useState('pending')
  const [tambon, setTambon] = useState('')

  useEffect(() => {
    Promise.all([
      supabase.from('tambons').select('*').order('code'),
      supabase.from('vulnerable_groups').select('code,name,priority'),
      supabase.from('shelters').select('id,name,is_open').order('name'),
    ]).then(([t, g, s]) => setRef({ tambons: t.data || [], groups: g.data || [], shelters: s.data || [] }))
  }, [])

  const { data, error } = useLive(async () => {
    const { data, error } = await supabase.from('rescue_cases')
      .select('person_id,status,shelter_id,team,note,updated_at,vulnerable_people(prefix,first_name,last_name,house_no,moo,tambon_code,groups,phone,caregiver_name,lat,lng,note)')
      .order('updated_at', { ascending: false })
    if (error) throw error
    return data
  }, ['rescue_cases'])

  const prio = Object.fromEntries(ref.groups.map((g) => [g.code, g.priority]))
  const gName = Object.fromEntries(ref.groups.map((g) => [g.code, g.name]))
  const tName = Object.fromEntries(ref.tambons.map((t) => [t.code, t.name]))
  const counts = useMemo(() => {
    const c = {}; (data || []).forEach((r) => { c[r.status] = (c[r.status] || 0) + 1 }); return c
  }, [data])
  const rows = (data || [])
    .filter((r) => r.vulnerable_people && (!filter || r.status === filter) && (!tambon || r.vulnerable_people.tambon_code === tambon))
    .map((r) => ({ ...r, p: r.vulnerable_people, pr: Math.min(9, ...r.vulnerable_people.groups.map((g) => prio[g] ?? 9)) }))
    .sort((a, b) => a.pr - b.pr)

  async function setStatus(r, status, extra = {}) {
    const { error } = await supabase.from('rescue_cases').update({ status, ...extra, updated_at: new Date().toISOString() }).eq('person_id', r.person_id)
    if (error) alert(error.message)
  }

  if (error) return <main><div className="err">{error}</div></main>
  return (
    <main>
      <h1>ปฏิบัติการช่วยเหลือ</h1>
      <p className="small muted">ระบบสร้างรายการให้อัตโนมัติเมื่อมีกลุ่มเปราะบางเข้าโซนเสี่ยง เรียงคนที่ต้องอพยพก่อน (ติดเตียง ใช้ออกซิเจน ฟอกไต ฯลฯ) ไว้บนสุด การกดสถานะจะขึ้นทุกจอทันที</p>
      <div className="row" style={{ marginBottom: 12 }}>
        <div className="seg">
          {ORDER.map((k) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{STATUS_TH[k]} ({fmt(counts[k])})</button>)}
          <button className={!filter ? 'on' : ''} onClick={() => setFilter('')}>ทั้งหมด ({fmt(data?.length)})</button>
        </div>
        <select value={tambon} onChange={(e) => setTambon(e.target.value)}>
          <option value="">ทุกตำบล</option>
          {ref.tambons.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
        </select>
      </div>
      {rows.length === 0 && <div className="card muted">ไม่มีรายการในสถานะนี้</div>}
      <div className="grid g3">
        {rows.map((r) => (
          <div className="card" key={r.person_id}>
            <div className="row">
              <b>{r.p.prefix}{r.p.first_name} {r.p.last_name}</b>
              <span className="spacer" />
              <span className={`tag st-${r.status}`}>{STATUS_TH[r.status]}</span>
            </div>
            <div className="small">{r.p.house_no} ม.{r.p.moo ?? '–'} ต.{tName[r.p.tambon_code]}</div>
            <div>{r.p.groups.map((g) => <span key={g} className="tag">{gName[g] || g}</span>)}</div>
            {(r.p.phone || r.p.caregiver_name) && <div className="small">ผู้ดูแล {r.p.caregiver_name || '–'} · <a href={`tel:${r.p.phone}`}>{r.p.phone}</a></div>}
            {r.p.note && <div className="small muted">{r.p.note}</div>}
            {r.p.lat && <a className="small" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${r.p.lat},${r.p.lng}`}>นำทางไปบ้าน ↗</a>}
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn green" onClick={() => setStatus(r, 'helped')}>ช่วยแล้ว</button>
              <select value="" onChange={(e) => e.target.value && setStatus(r, e.target.value === 'x' ? 'to_shelter' : 'at_shelter', e.target.value === 'x' ? {} : { shelter_id: Number(e.target.value) })}>
                <option value="">ส่งศูนย์พักพิง…</option>
                <option value="x">รอส่ง (ยังไม่ถึง)</option>
                {ref.shelters.filter((s) => s.is_open).map((s) => <option key={s.id} value={s.id}>ถึงแล้ว: {s.name}</option>)}
              </select>
              <button className="btn red" onClick={() => { const n = prompt('เหตุผลที่ช่วยไม่ได้'); if (n !== null) setStatus(r, 'unable', { note: n }) }}>ช่วยไม่ได้</button>
              {r.status !== 'pending' && <button className="btn" onClick={() => setStatus(r, 'pending')}>ย้อนกลับ</button>}
            </div>
            <div className="small muted" style={{ marginTop: 6 }}>{r.note ? `หมายเหตุ: ${r.note} · ` : ''}อัปเดต {fmtTime(r.updated_at)}</div>
          </div>
        ))}
      </div>
    </main>
  )
}
