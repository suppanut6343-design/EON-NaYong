import { useState } from 'react'
import { supabase, fmt, fmtTime } from '../lib/supabase'
import { useLive } from '../lib/useLive'
import { useAuth, can } from '../lib/auth'

export default function Shelters() {
  const { profile } = useAuth()
  const edit = can(profile, 'admin', 'executive', 'shelter')
  const { data, error } = useLive(async () => {
    const [s, t] = await Promise.all([
      supabase.from('shelters').select('*').order('tambon_code').order('name'),
      supabase.from('tambons').select('*'),
    ])
    if (s.error) throw s.error
    return { shelters: s.data, tName: Object.fromEntries((t.data || []).map((x) => [x.code, x.name])) }
  }, ['shelters'])

  if (error) return <main><div className="err">{error}</div></main>
  const sh = data?.shelters || []
  return (
    <main>
      <h1>ศูนย์พักพิง</h1>
      {!edit && <p className="small muted">บัญชีของคุณดูได้อย่างเดียว ผู้ดูแลศูนย์/ผู้บริหารเป็นผู้อัปเดต</p>}
      {sh.length === 0 && <div className="card muted">ยังไม่มีศูนย์พักพิง ผู้ดูแลระบบเพิ่มได้ที่เมนู "การจัดการระบบ"</div>}
      <div className="grid g3">
        {sh.map((s) => <ShelterCard key={`${s.id}-${s.updated_at}`} s={s} tName={data.tName} edit={edit} />)}
      </div>
    </main>
  )
}

function ShelterCard({ s, tName, edit }) {
  const [occ, setOcc] = useState(s.occupants)
  const p = s.capacity ? s.occupants / s.capacity : 0
  const save = (patch) => supabase.from('shelters').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', s.id)
    .then(({ error }) => error && alert(error.message))
  return (
    <div className="card">
      <div className="row"><b>{s.name}</b><span className="spacer" />{s.is_open ? <span className="pill open">เปิด</span> : <span className="pill closed">ปิด</span>}</div>
      <div className="small muted">ต.{tName[s.tambon_code] || '–'} {s.moo ? `ม.${s.moo}` : ''} · {s.contact_name} {s.contact_phone && <a href={`tel:${s.contact_phone}`}>{s.contact_phone}</a>}</div>
      <div className="bar" style={{ margin: '10px 0 4px' }}><span style={{ width: `${Math.min(100, 100 * p)}%`, background: p >= 1 ? 'var(--red)' : p >= 0.8 ? 'var(--amber)' : 'var(--ok)' }} /></div>
      <div className="small">ผู้พัก {fmt(s.occupants)} / {fmt(s.capacity)} คน ({Math.round(100 * p)}%)</div>
      {edit && (
        <div className="row" style={{ marginTop: 8 }}>
          <button className={`btn ${s.is_open ? '' : 'green'}`} onClick={() => save({ is_open: !s.is_open })}>{s.is_open ? 'ปิดศูนย์' : 'เปิดศูนย์'}</button>
          <input type="number" min="0" style={{ width: 90 }} value={occ} onChange={(e) => setOcc(e.target.value)} />
          <button className="btn primary" onClick={() => save({ occupants: Number(occ) || 0 })}>บันทึกยอด</button>
        </div>
      )}
      <div className="small muted" style={{ marginTop: 6 }}>อัปเดต {fmtTime(s.updated_at)}</div>
    </div>
  )
}
