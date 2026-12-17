import { useEffect, useMemo, useState } from 'react'
import { supabase, ROLE_TH, fmt, fmtTime } from '../lib/supabase'
import { useAuth, can } from '../lib/auth'
import { useLive } from '../lib/useLive'
import { loadOsmLayers } from '../lib/osm'
import { RefImport } from '../components/RefImport'

const FACILITY_TYPES = ['สสจ.', 'สสอ.', 'รพ.', 'รพ.สต.', 'ศสช.', 'เอกชน', 'อปท.', 'อื่น ๆ']

export default function Admin() {
  const { profile } = useAuth()
  const admin = can(profile, 'admin')
  const sections = [
    ['overview', '📊 ภาพรวมระบบ', true],
    ['users', '👥 อนุมัติ / ผู้ใช้', admin],
    ['eoc', '🚨 สถานะ EOC', true],
    ['facilities', '🏥 หน่วยบริการ', admin],
    ['shelters', '⛺ ศูนย์พักพิง', admin],
    ['stations', '🌊 สถานีน้ำ-ฝน / เกณฑ์', admin],
    ['groups', '♿ ประเภทกลุ่มเปราะบาง', admin],
    ['tambons', '📍 ตำบล', admin],
    ['ingest', '🛰️ การดึงข้อมูลอัตโนมัติ', true],
    ['maplayers', '〰️ ลำน้ำ / เขตการปกครอง', admin],
    ['audit', '📝 บันทึกการแก้ไข', admin],
  ].filter((s) => s[2])
  const [tab, setTab] = useState('overview')
  const [refKey, setRefKey] = useState(0)
  const pending = usePending(admin)

  return (
    <main className="admin">
      <aside className="admin-nav card">
        <div className="admin-head">การจัดการระบบ</div>
        {sections.map(([k, l]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {l}{k === 'users' && pending > 0 && <span className="badge">{pending}</span>}
          </button>
        ))}
      </aside>
      <section className="admin-body">
        {tab === 'overview' && <Overview admin={admin} pending={pending} go={setTab} />}
        {tab === 'users' && <Users />}
        {tab === 'eoc' && <Eoc />}
        {tab === 'facilities' && <Block title="หน่วยบริการ" note="รหัสตามระบบรหัสหน่วยงานบริการสุขภาพ กระทรวงสาธารณสุข (hcode.moph.go.th) — ใช้รหัส 5 หลักในไฟล์ Excel ทะเบียน · ใส่พิกัดเพื่อให้ขึ้นบนแผนที่ (ตอนนี้มีพิกัดเฉพาะ รพ.นาโยง จาก OpenStreetMap)">
          <RefImport table="facilities" onDone={() => setRefKey((k) => k + 1)} />
          <Crud key={`f${refKey}`} table="facilities" pk="id" order="id" cols={[
            ['id', 'รหัส 5 หลัก', 'text', true], ['hcode9', 'รหัส 9 หลัก', 'text'], ['name', 'ชื่อ', 'text'], ['moo', 'หมู่', 'num'], ['type', 'ประเภท', FACILITY_TYPES], ['tambon_code', 'ตำบล', 'tambon'],
            ['lat', 'ละติจูด', 'num'], ['lng', 'ลองจิจูด', 'num'], ['phone', 'โทร', 'text']]} />
        </Block>}
        {tab === 'shelters' && <Block title="ศูนย์พักพิง" note="แผนปี 2569 อำเภอนาโยงมี 13 ศูนย์ ความจุรวม 5,210 คน · การเปิด-ปิดศูนย์และยอดผู้พักทำที่เมนู ศูนย์พักพิง">
          <RefImport table="shelters" onDone={() => setRefKey((k) => k + 1)} />
          <Crud key={`s${refKey}`} table="shelters" pk="id" order="name" cols={[
            ['name', 'ชื่อศูนย์', 'text'], ['tambon_code', 'ตำบล', 'tambon'], ['moo', 'หมู่', 'num'], ['capacity', 'ความจุ (คน)', 'num'],
            ['lat', 'ละติจูด', 'num'], ['lng', 'ลองจิจูด', 'num'], ['contact_name', 'ผู้ประสานงาน', 'text'], ['contact_phone', 'โทร', 'text']]} />
        </Block>}
        {tab === 'stations' && <Block title="สถานีน้ำ-ฝน และเกณฑ์เตือน" note="สถานีจาก ThaiWater เพิ่มเองอัตโนมัติ · น้ำ: % ความจุลำน้ำ (ตั้งต้น เฝ้าระวัง 80 วิกฤต 100 = ล้นตลิ่ง) หรือระดับน้ำ ม.รทก. ถ้าใส่ · ฝน: มม./24 ชม. (ตั้งต้น 35 ฝนตกหนัก, 90 หนักมาก ตามเกณฑ์กรมอุตุนิยมวิทยา) · ระบบไม่เขียนทับเกณฑ์ที่แก้แล้ว">
          <Crud table="stations" pk="id" order="kind" cols={[
            ['id', 'รหัส', 'text', true], ['name', 'ชื่อสถานี', 'text'], ['kind', 'ชนิด', ['water', 'rain']], ['amphoe', 'อำเภอ', 'text'],
            ['lat', 'ละติจูด', 'num'], ['lng', 'ลองจิจูด', 'num'], ['bank_level', 'ตลิ่ง (ม.)', 'num'],
            ['watch_pct', 'เฝ้าระวัง %', 'num'], ['critical_pct', 'วิกฤต %', 'num'],
            ['watch_value', 'เฝ้าระวัง (ม./มม.)', 'num'], ['critical_value', 'วิกฤต (ม./มม.)', 'num']]} />
          <ManualReading />
        </Block>}
        {tab === 'groups' && <Block title="ประเภทกลุ่มเปราะบาง" note="รหัสต้องตรงกับหัวคอลัมน์ [รหัส] ในไฟล์ Excel · ลำดับอพยพ 1 = ต้องอพยพก่อน (เรียงในหน้าช่วยเหลือ)">
          <Crud table="vulnerable_groups" pk="code" order="priority" cols={[['code', 'รหัส', 'text', true], ['name', 'ชื่อกลุ่ม', 'text'], ['priority', 'ลำดับอพยพ', 'num']]} />
        </Block>}
        {tab === 'tambons' && <Block title="ตำบลในอำเภอนาโยง"><Crud table="tambons" pk="code" order="code" cols={[['code', 'รหัสตำบล', 'text', true], ['name', 'ชื่อตำบล', 'text']]} /></Block>}
        {tab === 'ingest' && <Ingest />}
        {tab === 'audit' && <Audit />}
        {tab === 'maplayers' && <MapLayersAdmin />}
      </section>
    </main>
  )
}

function usePending(admin) {
  const { data } = useLive(async () => {
    if (!admin) return 0
    const { count } = await supabase.from('profiles').select('user_id', { count: 'exact', head: true }).eq('approved', false)
    return count || 0
  }, ['profiles'], [admin])
  return data || 0
}

function Block({ title, note, children }) {
  return <div><h1>{title}</h1>{note && <p className="small muted">{note}</p>}{children}</div>
}

function Overview({ admin, pending, go }) {
  const { data } = useLive(async () => {
    const c = (t) => supabase.from(t).select('*', { count: 'exact', head: true }).then((r) => r.count || 0)
    const [fac, sh, st, ing, dash] = await Promise.all([c('facilities'), c('shelters'), c('stations'),
      supabase.rpc('get_ingest_status'), supabase.rpc('get_public_dashboard')])
    return { fac, sh, st, ing: ing.data, dash: dash.data }
  }, ['dashboard_ticks', 'ingest_log'])
  if (!data) return <p className="muted">กำลังโหลด…</p>
  const tiles = [
    admin && ['ผู้ใช้รออนุมัติ', pending, 'users', pending ? 'red' : 'green'],
    ['กลุ่มเปราะบางในทะเบียน', data.dash?.people_total, null, 'blue'],
    ['หน่วยบริการ', data.fac, 'facilities', 'blue'],
    ['ศูนย์พักพิง', data.sh, 'shelters', 'green'],
    ['สถานีน้ำ-ฝน', data.st, 'stations', 'blue'],
    ['ในพื้นที่น้ำท่วมจริง', data.ing?.people_in_flood, 'ingest', data.ing?.people_in_flood ? 'red' : 'green'],
  ].filter(Boolean)
  return (
    <div>
      <h1>ภาพรวมระบบ</h1>
      <div className="grid g3">
        {tiles.map(([l, v, to, c]) => (
          <button key={l} className={`card kpi ${c} tile`} onClick={() => to && go(to)}>
            <div className="lab">{l}</div><div className="val">{fmt(v)}</div>
          </button>
        ))}
      </div>
      {admin && pending > 0 && <div className="err" style={{ marginTop: 14 }}>มีผู้สมัครใหม่ {pending} คนรออนุมัติ <a href="#" onClick={(e) => { e.preventDefault(); go('users') }}>ไปอนุมัติ</a></div>}
    </div>
  )
}

function Users() {
  const [rows, setRows] = useState([])
  const [fac, setFac] = useState([])
  const [show, setShow] = useState('pending')
  const [err, setErr] = useState(null)
  const load = () => supabase.rpc('admin_list_users').then(({ data, error }) => { setErr(error?.message); setRows(data || []) })
  useEffect(() => { load(); supabase.from('facilities').select('id,name').order('name').then(({ data }) => setFac(data || [])) }, [])
  const upd = async (id, patch) => {
    const { error } = await supabase.from('profiles').update(patch).eq('user_id', id)
    if (error) alert(error.message); load()
  }
  const list = rows.filter((u) => show === 'all' || (show === 'pending' ? !u.approved : u.approved))
  const nPending = rows.filter((u) => !u.approved).length
  return (
    <div>
      <h1>อนุมัติ / จัดการผู้ใช้</h1>
      <div className="row" style={{ marginBottom: 10 }}>
        <div className="seg">
          <button className={show === 'pending' ? 'on' : ''} onClick={() => setShow('pending')}>รออนุมัติ ({nPending})</button>
          <button className={show === 'approved' ? 'on' : ''} onClick={() => setShow('approved')}>ใช้งานอยู่ ({rows.length - nPending})</button>
          <button className={show === 'all' ? 'on' : ''} onClick={() => setShow('all')}>ทั้งหมด</button>
        </div>
        <span className="small muted">ตรวจชื่อ หน่วยงาน และบทบาทที่ขอ ก่อนกดอนุมัติ</span>
      </div>
      {err && <div className="err">{err}</div>}
      {list.length === 0 && <div className="card muted">ไม่มีรายการ</div>}
      <div className="grid g2u">
        {list.map((u) => (
          <div key={u.user_id} className="card">
            <div className="row"><b>{u.full_name || '–'}</b><span className="spacer" />
              {u.approved ? <span className="tag st-helped">ใช้งานอยู่</span> : <span className="tag st-pending">รออนุมัติ</span>}</div>
            <div className="small">👤 {u.username || '–'} · ✉️ {u.email} {u.email_confirmed ? '✔' : <span className="z-red">(ยังไม่ยืนยันอีเมล)</span>} · 📞 {u.phone || '–'}</div>
            <div className="small muted">สมัคร {fmtTime(u.created_at)} · ขอบทบาท: {ROLE_TH[u.requested_role] || '–'} · เข้าใช้ล่าสุด {fmtTime(u.last_sign_in)}{u.agreed_at ? ' · ยอมรับข้อกำหนดแล้ว' : ''}</div>
            <div className="row" style={{ marginTop: 8 }}>
              <select value={u.role} onChange={(e) => upd(u.user_id, { role: e.target.value })}>{Object.entries(ROLE_TH).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <select value={u.facility_id || ''} onChange={(e) => upd(u.user_id, { facility_id: e.target.value || null })}><option value="">– หน่วยงาน –</option>{fac.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
              <span className="spacer" />
              {u.approved
                ? <button className="btn" onClick={() => confirm(`ระงับบัญชี ${u.full_name}?`) && upd(u.user_id, { approved: false })}>ระงับ</button>
                : <button className="btn green" onClick={() => upd(u.user_id, { approved: true })}>✔ อนุมัติ</button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function Eoc() {
  const { profile } = useAuth()
  const canEdit = can(profile, 'admin', 'executive')
  const { data } = useLive(async () => (await supabase.from('eoc_status').select('*').eq('id', 1).single()).data, ['eoc_status'])
  const [f, setF] = useState(null)
  const [msg, setMsg] = useState(null)
  useEffect(() => { if (data) setF(data) }, [data])
  if (!f) return null
  async function save() {
    const { data: u } = await supabase.auth.getUser()
    const { error } = await supabase.from('eoc_status').update({ is_open: f.is_open, level: f.level, note: f.note, set_by: u.user.id, set_at: new Date().toISOString() }).eq('id', 1)
    setMsg(error ? { err: error.message } : { ok: 'บันทึกแล้ว ทุกจอเห็นสถานะใหม่ทันที' })
  }
  return (
    <Block title="สถานะ EOC" note="การเปิด EOC (Activate) และระดับสถานการณ์ แสดงบนแถบสถานะของทุกหน้า">
      <div className="card grid" style={{ maxWidth: 560 }}>
        <label className="f">สถานะศูนย์
          <select disabled={!canEdit} value={f.is_open ? '1' : '0'} onChange={(e) => setF({ ...f, is_open: e.target.value === '1' })}>
            <option value="0">ปิด (ภาวะปกติ)</option><option value="1">เปิด EOC (Activate)</option>
          </select>
        </label>
        <label className="f">ระดับสถานการณ์
          <select disabled={!canEdit} value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })}>
            {['ปกติ', 'เฝ้าระวัง', 'เตือนภัย', 'วิกฤต'].map((l) => <option key={l}>{l}</option>)}
          </select>
        </label>
        <label className="f">ข้อความประกาศ<textarea disabled={!canEdit} rows="3" value={f.note || ''} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
        {canEdit && <button className="btn primary" onClick={save}>บันทึก</button>}
        <span className="small muted">ตั้งค่าล่าสุด {fmtTime(data?.set_at)}</span>
        {msg?.ok && <div className="okmsg">{msg.ok}</div>}{msg?.err && <div className="err">{msg.err}</div>}
      </div>
    </Block>
  )
}

function Ingest() {
  const { profile } = useAuth()
  const [busy, setBusy] = useState(null)
  const [res, setRes] = useState(null)
  const { data } = useLive(async () => (await supabase.from('ingest_log').select('*').order('ran_at', { ascending: false }).limit(60)).data, ['ingest_log'])
  async function run(fn) {
    setBusy(fn); setRes(null)
    const { data: d, error } = await supabase.functions.invoke(fn)
    setRes(error ? { err: `${fn}: ${error.message}` } : { ok: `${fn}: ${JSON.stringify(d)}` })
    setBusy(null)
  }
  return (
    <Block title="การดึงข้อมูลอัตโนมัติ" note="ThaiWater ดึงทุก 15 นาที · GISTDA ตรวจบ้านทุกหลังทุก 3 ชั่วโมง · กดปุ่มเพื่อดึงทันที">
      {can(profile, 'admin', 'executive') && (
        <div className="row" style={{ marginBottom: 12 }}>
          <button className="btn primary" disabled={!!busy} onClick={() => run('ingest-thaiwater')}>{busy === 'ingest-thaiwater' ? 'กำลังดึง…' : '🌧️ ดึง ThaiWater ตอนนี้'}</button>
          <button className="btn primary" disabled={!!busy} onClick={() => run('ingest-gistda')}>{busy === 'ingest-gistda' ? 'กำลังตรวจ…' : '🛰️ ตรวจน้ำท่วม GISTDA ตอนนี้'}</button>
        </div>
      )}
      {res?.ok && <div className="okmsg small">{res.ok}</div>}{res?.err && <div className="err small">{res.err}</div>}
      <div className="card scroll" style={{ marginTop: 10 }}>
        <table>
          <thead><tr><th>เวลา</th><th>แหล่ง</th><th>ผล</th><th className="n">สถานี</th><th className="n">ค่าใหม่/พื้นที่</th><th>ข้อความ</th></tr></thead>
          <tbody>{(data || []).map((l) => (
            <tr key={l.id}><td className="small">{fmtTime(l.ran_at)}</td><td>{l.source}</td>
              <td>{l.ok ? <span className="tag st-helped">สำเร็จ</span> : <span className="tag st-unable">ผิดพลาด</span>}</td>
              <td className="n">{l.stations ?? '–'}</td><td className="n">{l.readings ?? '–'}</td><td className="small">{l.message}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </Block>
  )
}

const TABLE_TH = { vulnerable_people: 'ทะเบียนกลุ่มเปราะบาง', rescue_cases: 'การช่วยเหลือ', shelters: 'ศูนย์พักพิง', eoc_status: 'สถานะ EOC' }
const ACTION_TH = { INSERT: 'เพิ่ม', UPDATE: 'แก้ไข', DELETE: 'ลบ' }
function Audit() {
  const [rows, setRows] = useState([])
  const [users, setUsers] = useState({})
  useEffect(() => {
    supabase.from('audit_log').select('*').order('at', { ascending: false }).limit(300).then(({ data }) => setRows(data || []))
    supabase.rpc('admin_list_users').then(({ data }) => setUsers(Object.fromEntries((data || []).map((u) => [u.user_id, u.full_name || u.email]))))
  }, [])
  return (
    <Block title="บันทึกการแก้ไข" note="300 รายการล่าสุด · บันทึกอัตโนมัติทุกครั้งที่มีการเพิ่ม/แก้ไข/ลบข้อมูลสำคัญ">
      <div className="card scroll">
        <table>
          <thead><tr><th>เวลา</th><th>ผู้ทำ</th><th>การกระทำ</th><th>ข้อมูล</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}><td className="small">{fmtTime(r.at)}</td><td>{r.actor ? users[r.actor] || 'ผู้ใช้' : <span className="muted">ระบบอัตโนมัติ</span>}</td>
              <td>{ACTION_TH[r.action] || r.action}</td><td>{TABLE_TH[r.table_name] || r.table_name}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </Block>
  )
}

// editable table for reference data · col = [key, label, type ('text'|'num'|'tambon'|string[]), lockedAfterCreate]
function Crud({ table, pk, order, cols }) {
  const [rows, setRows] = useState([])
  const [tambons, setTambons] = useState([])
  const [draft, setDraft] = useState({})
  const [q, setQ] = useState('')
  const sel = useMemo(() => [...new Set(cols.map((c) => c[0]).concat(pk))].join(','), [cols, pk])
  const load = () => supabase.from(table).select(sel).order(order).order(pk).then(({ data, error }) => { if (error) alert(error.message); setRows(data || []) })
  useEffect(() => { load(); supabase.from('tambons').select('*').order('code').then(({ data }) => setTambons(data || [])) }, [table]) // eslint-disable-line
  const clean = (o) => Object.fromEntries(cols.filter(([k]) => k in o).map(([k, , t]) => [k, o[k] === '' || o[k] === undefined ? null : t === 'num' ? Number(o[k]) : o[k]]))
  const saveRow = (r) => supabase.from(table).update(clean(r)).eq(pk, r[pk]).then(({ error }) => { if (error) alert(error.message); else load() })
  const add = () => supabase.from(table).insert(clean(draft)).then(({ error }) => { if (error) alert(error.message); else { setDraft({}); load() } })
  const del = (r) => confirm('ลบรายการนี้? (ลบแล้วกู้คืนไม่ได้)') && supabase.from(table).delete().eq(pk, r[pk]).then(({ error }) => { if (error) alert(error.message); load() })
  const cell = (obj, setObj, [k, , t, locked], isNew) => {
    const v = obj[k] ?? ''
    const on = (e) => setObj({ ...obj, [k]: e.target.value })
    if (t === 'tambon') return <select value={v} onChange={on}><option value="">–</option>{tambons.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</select>
    if (Array.isArray(t)) return <select value={v} onChange={on}><option value="">–</option>{t.map((x) => <option key={x}>{x}</option>)}</select>
    return <input style={{ width: t === 'num' ? 86 : 150 }} disabled={locked && !isNew} value={v} onChange={on} />
  }
  const shown = rows.filter((r) => !q || JSON.stringify(r).includes(q))
  return (
    <div className="card scroll" style={{ marginBottom: 14 }}>
      <div className="row" style={{ marginBottom: 8 }}><input placeholder="ค้นหา" value={q} onChange={(e) => setQ(e.target.value)} /><span className="small muted">{fmt(shown.length)} รายการ</span></div>
      <table>
        <thead><tr>{cols.map((c) => <th key={c[0]}>{c[1]}</th>)}<th /></tr></thead>
        <tbody>
          <tr className="newrow">{cols.map((c) => <td key={c[0]}>{cell(draft, setDraft, c, true)}</td>)}<td><button className="btn primary" onClick={add}>+ เพิ่ม</button></td></tr>
          {shown.map((r) => (
            <tr key={r[pk]}>
              {cols.map((c) => <td key={c[0]}>{cell(r, (n) => setRows(rows.map((x) => (x[pk] === r[pk] ? n : x))), c, false)}</td>)}
              <td style={{ whiteSpace: 'nowrap' }}><button className="btn" onClick={() => saveRow(r)}>บันทึก</button> <button className="btn" onClick={() => del(r)}>ลบ</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ManualReading() {
  const [st, setSt] = useState([])
  const [f, setF] = useState({ station_id: '', value: '' })
  const [msg, setMsg] = useState(null)
  useEffect(() => { supabase.from('stations').select('id,name,kind').order('name').then(({ data }) => setSt(data || [])) }, [])
  async function save() {
    const s = st.find((x) => x.id === f.station_id); if (!s) return
    const row = { station_id: s.id, observed_at: new Date().toISOString(), [s.kind === 'rain' ? 'rain_24h' : 'water_level']: Number(f.value) }
    const { error } = await supabase.from('readings').insert(row)
    setMsg(error ? { err: error.message } : { ok: 'บันทึกค่าวัดแล้ว ระบบคำนวณโซนเสี่ยงใหม่ให้อัตโนมัติ' })
  }
  return (
    <div className="card">
      <h2>บันทึกค่าวัดด้วยมือ</h2>
      <p className="small muted">ใช้เมื่อสถานีไม่ส่งข้อมูลอัตโนมัติ เช่น ระดับน้ำฝายคลองนางน้อย (ไม่มีในข้อมูลสาธารณะของ ThaiWater) — เพิ่มสถานีในตารางด้านบนก่อน</p>
      <div className="row">
        <select value={f.station_id} onChange={(e) => setF({ ...f, station_id: e.target.value })}><option value="">เลือกสถานี</option>{st.map((s) => <option key={s.id} value={s.id}>{s.kind === 'water' ? '🌊' : '🌧️'} {s.name}</option>)}</select>
        <input type="number" step="0.01" placeholder="ค่า (ม. หรือ มม.)" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />
        <button className="btn primary" onClick={save} disabled={!f.station_id || f.value === ''}>บันทึก</button>
      </div>
      {msg?.ok && <div className="okmsg" style={{ marginTop: 8 }}>{msg.ok}</div>}{msg?.err && <div className="err" style={{ marginTop: 8 }}>{msg.err}</div>}
    </div>
  )
}

function MapLayersAdmin() {
  const [counts, setCounts] = useState({})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const load = () => supabase.rpc('map_layer_counts').then(({ data }) => setCounts(data || {}))
  useEffect(() => { load() }, [])
  async function run() {
    setBusy(true); setMsg({ ok: 'เริ่ม…' })
    try {
      const r = await loadOsmLayers((t) => setMsg({ ok: t }))
      setMsg({ ok: `บันทึกแล้ว: ลำน้ำ ${fmt(r.waterway)} เส้น · เขตอำเภอ ${fmt(r.amphoe)} · เขตตำบล ${fmt(r.tambon)}` })
      load()
    } catch (e) { setMsg({ err: e.message }) }
    setBusy(false)
  }
  const row = (k, l) => <tr><td>{l}</td><td className="n">{fmt(counts[k]?.n)}</td><td className="small">{fmtTime(counts[k]?.updated_at)}</td></tr>
  return (
    <Block title="ลำน้ำ / เขตการปกครอง" note="ลำน้ำ (แม่น้ำ คลอง ลำห้วย) พร้อมทิศทางน้ำไหล และเขตอำเภอ/ตำบล จาก OpenStreetMap ครอบคลุม อ.นาโยง และลุ่มน้ำตรังรอบ ๆ · ข้อมูลเปลี่ยนน้อย โหลดใหม่ปีละไม่กี่ครั้งพอ">
      <div className="card" style={{ maxWidth: 640 }}>
        <table><thead><tr><th>ชั้นข้อมูล</th><th className="n">จำนวน</th><th>โหลดล่าสุด</th></tr></thead>
          <tbody>{row('waterway', 'ลำน้ำ')}{row('amphoe', 'เขตอำเภอ')}{row('tambon', 'เขตตำบล')}</tbody></table>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn primary" disabled={busy} onClick={run}>{busy ? 'กำลังโหลด…' : '⬇️ โหลด/อัปเดตจาก OpenStreetMap'}</button>
        </div>
        <p className="small muted">การโหลดทำผ่านเบราว์เซอร์ของคุณ (เซิร์ฟเวอร์คลาวด์ถูก OpenStreetMap จำกัดการเข้าถึง) ใช้เวลา 10–60 วินาที · ข้อมูล © OpenStreetMap contributors (ODbL)</p>
        {msg?.ok && <div className="okmsg small">{msg.ok}</div>}{msg?.err && <div className="err small">{msg.err}</div>}
      </div>
    </Block>
  )
}
