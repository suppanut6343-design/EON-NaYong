import { useEffect, useState } from 'react'
import { supabase, ROLE_TH, fmtTime } from '../lib/supabase'
import { useAuth, can } from '../lib/auth'
import { useLive } from '../lib/useLive'

export default function Settings() {
  const { profile } = useAuth()
  const admin = can(profile, 'admin')
  const [tab, setTab] = useState('eoc')
  const tabs = [['eoc', 'สถานะ EOC'], ...(admin ? [['users', 'ผู้ใช้'], ['facilities', 'หน่วยบริการ'], ['shelters', 'ศูนย์พักพิง'], ['stations', 'สถานีน้ำ-ฝน']] : [])]
  return (
    <main>
      <div className="row">
        <h1>ตั้งค่า</h1><span className="spacer" />
        <div className="seg">{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      </div>
      {tab === 'eoc' && <Eoc />}
      {tab === 'users' && <Users />}
      {tab === 'facilities' && <Crud table="facilities" pk="id" order="id" cols={[
        ['id', 'รหัส', 'text', true], ['name', 'ชื่อ', 'text'], ['type', 'ประเภท', 'text'], ['tambon_code', 'ตำบล', 'tambon'],
        ['lat', 'ละติจูด', 'num'], ['lng', 'ลองจิจูด', 'num'], ['phone', 'โทร', 'text']]} />}
      {tab === 'shelters' && <Crud table="shelters" pk="id" order="name" cols={[
        ['name', 'ชื่อศูนย์', 'text'], ['tambon_code', 'ตำบล', 'tambon'], ['moo', 'หมู่', 'num'], ['capacity', 'ความจุ (คน)', 'num'],
        ['lat', 'ละติจูด', 'num'], ['lng', 'ลองจิจูด', 'num'], ['contact_name', 'ผู้ประสานงาน', 'text'], ['contact_phone', 'โทร', 'text']]} />}
      {tab === 'stations' && <>
        <Crud table="stations" pk="id" order="id" cols={[
          ['id', 'รหัส', 'text', true], ['name', 'ชื่อสถานี', 'text'], ['kind', 'ชนิด (water/rain)', 'text'], ['source_code', 'รหัสต้นทาง', 'text'],
          ['tambon_code', 'ตำบล', 'tambon'], ['lat', 'ละติจูด', 'num'], ['lng', 'ลองจิจูด', 'num'], ['bank_level', 'ตลิ่ง (ม.)', 'num'],
          ['watch_pct', 'เฝ้าระวัง (% ความจุ)', 'num'], ['critical_pct', 'วิกฤต (% ความจุ)', 'num'],
          ['watch_value', 'เฝ้าระวัง (ม. หรือ มม.)', 'num'], ['critical_value', 'วิกฤต (ม. หรือ มม.)', 'num']]} />
        <p className="small muted">สถานีจาก ThaiWater เพิ่มเองอัตโนมัติ · สถานีน้ำ: ใช้ % ความจุลำน้ำ (ค่าตั้งต้น เฝ้าระวัง 80% วิกฤต 100% = ล้นตลิ่ง) หรือระดับน้ำ ม.รทก. ถ้าใส่ไว้ · สถานีฝน: มม./24 ชม. (ค่าตั้งต้น 35 = ฝนตกหนัก, 90 = หนักมาก ตามเกณฑ์กรมอุตุนิยมวิทยา) · ระบบจะไม่เขียนทับเกณฑ์ที่แก้แล้ว</p>
        <ManualReading />
      </>}
    </main>
  )
}

function Eoc() {
  const { data } = useLive(async () => (await supabase.from('eoc_status').select('*').eq('id', 1).single()).data, ['eoc_status'])
  const [f, setF] = useState(null)
  useEffect(() => { if (data) setF(data) }, [data])
  const [msg, setMsg] = useState(null)
  if (!f) return null
  async function save() {
    const { data: u } = await supabase.auth.getUser()
    const { error } = await supabase.from('eoc_status').update({ is_open: f.is_open, level: f.level, note: f.note, set_by: u.user.id, set_at: new Date().toISOString() }).eq('id', 1)
    setMsg(error ? { err: error.message } : { ok: 'บันทึกแล้ว ทุกจอเห็นสถานะใหม่ทันที' })
  }
  return (
    <div className="card grid" style={{ maxWidth: 520 }}>
      <label className="f">สถานะศูนย์
        <select value={f.is_open ? '1' : '0'} onChange={(e) => setF({ ...f, is_open: e.target.value === '1' })}>
          <option value="0">ปิด (ภาวะปกติ)</option><option value="1">เปิด EOC (Activate)</option>
        </select>
      </label>
      <label className="f">ระดับสถานการณ์
        <select value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })}>
          {['ปกติ', 'เฝ้าระวัง', 'เตือนภัย', 'วิกฤต'].map((l) => <option key={l}>{l}</option>)}
        </select>
      </label>
      <label className="f">ข้อความประกาศ<textarea rows="3" value={f.note || ''} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
      <button className="btn primary" onClick={save}>บันทึก</button>
      <span className="small muted">ตั้งค่าล่าสุด {fmtTime(data?.set_at)}</span>
      {msg?.ok && <div className="okmsg">{msg.ok}</div>}{msg?.err && <div className="err">{msg.err}</div>}
    </div>
  )
}

function Users() {
  const [rows, setRows] = useState([])
  const [fac, setFac] = useState([])
  const load = () => supabase.from('profiles').select('*').order('approved').order('created_at', { ascending: false }).then(({ data }) => setRows(data || []))
  useEffect(() => { load(); supabase.from('facilities').select('id,name').then(({ data }) => setFac(data || [])) }, [])
  const upd = (id, patch) => supabase.from('profiles').update(patch).eq('user_id', id).then(({ error }) => { if (error) alert(error.message); load() })
  return (
    <div className="card scroll">
      <p className="small muted">ผู้สมัครใหม่จะรออนุมัติ กำหนดบทบาทและหน่วยงานแล้วกด "อนุมัติ" (คนแรกต้องตั้งเป็นแอดมินผ่าน SQL ดูคู่มือ)</p>
      <table>
        <thead><tr><th>ชื่อ</th><th>โทร</th><th>บทบาท</th><th>หน่วยงาน</th><th>สถานะ</th></tr></thead>
        <tbody>{rows.map((u) => (
          <tr key={u.user_id}>
            <td>{u.full_name || '–'}<br /><span className="small muted">{fmtTime(u.created_at)}</span></td>
            <td className="small">{u.phone}</td>
            <td><select value={u.role} onChange={(e) => upd(u.user_id, { role: e.target.value })}>{Object.entries(ROLE_TH).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
            <td><select value={u.facility_id || ''} onChange={(e) => upd(u.user_id, { facility_id: e.target.value || null })}><option value="">–</option>{fac.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></td>
            <td>{u.approved ? <button className="btn" onClick={() => upd(u.user_id, { approved: false })}>ระงับ</button> : <button className="btn green" onClick={() => upd(u.user_id, { approved: true })}>อนุมัติ</button>}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  )
}

// small editable table for reference data
function Crud({ table, pk, order, cols }) {
  const [rows, setRows] = useState([])
  const [tambons, setTambons] = useState([])
  const [draft, setDraft] = useState({})
  const load = () => supabase.from(table).select(cols.map((c) => c[0]).concat(pk).filter((v, i, a) => a.indexOf(v) === i).join(',')).order(order).then(({ data }) => setRows(data || []))
  useEffect(() => { load(); supabase.from('tambons').select('*').order('code').then(({ data }) => setTambons(data || [])) }, [table]) // eslint-disable-line
  const clean = (o) => Object.fromEntries(cols.map(([k, , t]) => [k, o[k] === '' || o[k] === undefined ? null : t === 'num' ? Number(o[k]) : o[k]]).filter(([k, v]) => v !== null || k in o))
  const saveRow = (r) => supabase.from(table).update(clean(r)).eq(pk, r[pk]).then(({ error }) => { if (error) alert(error.message); load() })
  const add = () => supabase.from(table).insert(clean(draft)).then(({ error }) => { if (error) alert(error.message); else { setDraft({}); load() } })
  const del = (r) => confirm('ลบรายการนี้?') && supabase.from(table).delete().eq(pk, r[pk]).then(({ error }) => { if (error) alert(error.message); load() })
  const cell = (obj, setObj, [k, , t, lockOnEdit], isNew) => t === 'tambon'
    ? <select value={obj[k] || ''} onChange={(e) => setObj({ ...obj, [k]: e.target.value })}><option value="">–</option>{tambons.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</select>
    : <input style={{ width: t === 'num' ? 90 : 140 }} disabled={lockOnEdit && !isNew} value={obj[k] ?? ''} onChange={(e) => setObj({ ...obj, [k]: e.target.value })} />
  return (
    <div className="card scroll" style={{ marginBottom: 14 }}>
      <table>
        <thead><tr>{cols.map((c) => <th key={c[0]}>{c[1]}</th>)}<th /></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r[pk]}>
              {cols.map((c) => <td key={c[0]}>{cell(r, (n) => setRows(rows.map((x, j) => (j === i ? n : x))), c, false)}</td>)}
              <td style={{ whiteSpace: 'nowrap' }}><button className="btn" onClick={() => saveRow(r)}>บันทึก</button> <button className="btn" onClick={() => del(r)}>ลบ</button></td>
            </tr>
          ))}
          <tr>{cols.map((c) => <td key={c[0]}>{cell(draft, setDraft, c, true)}</td>)}<td><button className="btn primary" onClick={add}>+ เพิ่ม</button></td></tr>
        </tbody>
      </table>
    </div>
  )
}

function ManualReading() {
  const [st, setSt] = useState([])
  const [f, setF] = useState({ station_id: '', value: '' })
  const [msg, setMsg] = useState(null)
  useEffect(() => { supabase.from('stations').select('id,name,kind').then(({ data }) => setSt(data || [])) }, [])
  async function save() {
    const s = st.find((x) => x.id === f.station_id); if (!s) return
    const row = { station_id: s.id, observed_at: new Date().toISOString(), [s.kind === 'rain' ? 'rain_24h' : 'water_level']: Number(f.value) }
    const { error } = await supabase.from('readings').insert(row)
    setMsg(error ? { err: error.message } : { ok: 'บันทึกค่าวัดแล้ว ระบบคำนวณโซนเสี่ยงใหม่ให้อัตโนมัติ' })
  }
  return (
    <div className="card">
      <h2>บันทึกค่าวัดด้วยมือ</h2>
      <p className="small muted">ใช้เมื่อสถานีไม่ส่งข้อมูลอัตโนมัติ หรือเจ้าหน้าที่ไปวัดเอง</p>
      <div className="row">
        <select value={f.station_id} onChange={(e) => setF({ ...f, station_id: e.target.value })}><option value="">เลือกสถานี</option>{st.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <input type="number" step="0.01" placeholder="ค่า (ม. หรือ มม.)" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />
        <button className="btn primary" onClick={save} disabled={!f.station_id || f.value === ''}>บันทึก</button>
      </div>
      {msg?.ok && <div className="okmsg" style={{ marginTop: 8 }}>{msg.ok}</div>}{msg?.err && <div className="err" style={{ marginTop: 8 }}>{msg.err}</div>}
    </div>
  )
}
