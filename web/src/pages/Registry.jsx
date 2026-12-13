import { useEffect, useMemo, useState } from 'react'
import { supabase, fmt, fmtTime } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLive } from '../lib/useLive'
import { parseRegistry } from '../lib/importExcel'

export default function Registry() {
  const { profile } = useAuth()
  const [ref, setRef] = useState({ tambons: [], facilities: [], groups: [] })
  const [tab, setTab] = useState('list')

  useEffect(() => {
    Promise.all([
      supabase.from('tambons').select('*').order('code'),
      supabase.from('facilities').select('id,name').order('name'),
      supabase.from('vulnerable_groups').select('code,name').order('priority'),
    ]).then(([t, f, g]) => setRef({ tambons: t.data || [], facilities: f.data || [], groups: g.data || [] }))
  }, [])

  return (
    <main>
      <div className="row">
        <h1>ทะเบียนกลุ่มเปราะบาง</h1>
        <span className="spacer" />
        <div className="seg">
          <button className={tab === 'list' ? 'on' : ''} onClick={() => setTab('list')}>รายชื่อ</button>
          <button className={tab === 'import' ? 'on' : ''} onClick={() => setTab('import')}>นำเข้า Excel</button>
        </div>
      </div>
      {tab === 'list' ? <List refData={ref} /> : <Import refData={ref} profile={profile} onDone={() => setTab('list')} />}
    </main>
  )
}

function List({ refData }) {
  const [q, setQ] = useState('')
  const [tambon, setTambon] = useState('')
  const { data, error } = useLive(async () => {
    const { data, error } = await supabase.from('vulnerable_people')
      .select('id,facility_id,ref_code,prefix,first_name,last_name,age,house_no,moo,tambon_code,groups,lat,phone,active,updated_at')
      .order('tambon_code').order('moo').limit(5000)
    if (error) throw error
    return data
  }, ['dashboard_ticks'])
  const tName = Object.fromEntries(refData.tambons.map((t) => [t.code, t.name]))
  const gName = Object.fromEntries(refData.groups.map((g) => [g.code, g.name]))
  const rows = useMemo(() => (data || []).filter((p) =>
    (!tambon || p.tambon_code === tambon) &&
    (!q || `${p.first_name} ${p.last_name} ${p.ref_code} ${p.house_no}`.includes(q))), [data, q, tambon])

  async function toggle(p) {
    await supabase.from('vulnerable_people').update({ active: !p.active, updated_at: new Date().toISOString() }).eq('id', p.id)
  }

  if (error) return <div className="err">{error}</div>
  return (
    <div className="card scroll">
      <div className="row" style={{ marginBottom: 10 }}>
        <input placeholder="ค้นหาชื่อ / HN / บ้านเลขที่" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={tambon} onChange={(e) => setTambon(e.target.value)}>
          <option value="">ทุกตำบล</option>
          {refData.tambons.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
        </select>
        <span className="muted small">แสดง {fmt(rows.length)} จาก {fmt(data?.length)} คน (เห็นเฉพาะที่สิทธิ์ของคุณอนุญาต)</span>
      </div>
      <table>
        <thead><tr><th>HN</th><th>ชื่อ-สกุล</th><th className="n">อายุ</th><th>ที่อยู่</th><th>กลุ่ม</th><th>พิกัด</th><th>โทร</th><th>แก้ไขล่าสุด</th><th /></tr></thead>
        <tbody>{rows.map((p) => (
          <tr key={p.id} style={p.active ? null : { opacity: 0.45 }}>
            <td className="small">{p.ref_code}<br /><span className="muted">{p.facility_id}</span></td>
            <td>{p.prefix}{p.first_name} {p.last_name}</td>
            <td className="n">{p.age ?? '–'}</td>
            <td className="small">{p.house_no} ม.{p.moo ?? '–'} ต.{tName[p.tambon_code]}</td>
            <td>{p.groups.map((g) => <span key={g} className="tag">{gName[g] || g}</span>)}</td>
            <td>{p.lat ? '✔' : <span className="z-red small">ไม่มี</span>}</td>
            <td className="small">{p.phone}</td>
            <td className="small muted">{fmtTime(p.updated_at)}</td>
            <td><button className="btn small" onClick={() => toggle(p)}>{p.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}</button></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  )
}

function Import({ refData, profile, onDone }) {
  const [file, setFile] = useState(null)
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const ownFacility = profile.role === 'admin' ? null : profile.facility_id

  async function onFile(e) {
    const f = e.target.files?.[0]; if (!f) return
    setFile(f); setMsg(null)
    const buf = await f.arrayBuffer()
    setRes(parseRegistry(buf, { ...refData, ownFacility }))
  }

  const good = res?.rows.filter((r) => !r.errors.length) || []
  const bad = res?.rows.filter((r) => r.errors.length) || []

  async function commit() {
    setBusy(true); setMsg(null)
    const recs = good.map((r) => r.record)
    for (let i = 0; i < recs.length; i += 500) {
      const { error } = await supabase.from('vulnerable_people').upsert(recs.slice(i, i + 500), { onConflict: 'facility_id,ref_code' })
      if (error) { setMsg({ err: `บันทึกไม่สำเร็จที่แถว ${i + 1}–${i + 500}: ${error.message}` }); setBusy(false); return }
    }
    const facs = [...new Set(recs.map((r) => r.facility_id))]
    await supabase.from('import_batches').insert(facs.map((fid) => ({ facility_id: fid, file_name: file.name, row_count: recs.filter((r) => r.facility_id === fid).length })))
    setMsg({ ok: `นำเข้าแล้ว ${fmt(recs.length)} คน (คนที่มีรหัสอ้างอิงเดิมถูกอัปเดต ไม่สร้างซ้ำ)` })
    setRes(null); setFile(null); setBusy(false)
  }

  return (
    <div className="grid">
      <div className="card">
        <h2>ขั้นตอน</h2>
        <ol className="small">
          <li><a href="./template.xlsx" download="แบบฟอร์มทะเบียนกลุ่มเปราะบาง_นาโยง.xlsx">ดาวน์โหลดแบบฟอร์ม Excel</a> แล้วให้หน่วยบริการกรอก (หนึ่งแถวต่อหนึ่งคน)</li>
          <li>เลือกไฟล์ที่กรอกแล้วด้านล่าง ระบบจะตรวจทุกแถวก่อนบันทึก</li>
          <li>กด "บันทึก" เฉพาะแถวที่ผ่าน แถวที่มีปัญหาให้แก้ในไฟล์แล้วนำเข้าใหม่ (คนเดิมจะถูกอัปเดตตามรหัสอ้างอิง)</li>
        </ol>
        {ownFacility && <p className="small muted">บัญชีของคุณนำเข้าได้เฉพาะหน่วยบริการ {ownFacility}</p>}
        <input type="file" accept=".xlsx,.xls,.csv" onChange={onFile} />
      </div>
      {msg?.ok && <div className="okmsg">{msg.ok} <a href="#/registry" onClick={(e) => { e.preventDefault(); onDone() }}>ดูรายชื่อ</a></div>}
      {msg?.err && <div className="err">{msg.err}</div>}
      {res?.headerErrors?.length > 0 && <div className="err">{res.headerErrors.join(' · ')} — ใช้แบบฟอร์มของระบบ และอย่าเปลี่ยนหัวคอลัมน์</div>}
      {res && !res.headerErrors.length && (
        <div className="card scroll">
          <div className="row">
            <h2 style={{ margin: 0 }}>ตรวจไฟล์ {file?.name}</h2>
            <span className="spacer" />
            <span className="tag st-helped">ผ่าน {fmt(good.length)}</span>
            <span className="tag st-unable">มีปัญหา {fmt(bad.length)}</span>
            <button className="btn green" disabled={!good.length || busy} onClick={commit}>{busy ? 'กำลังบันทึก…' : `บันทึก ${fmt(good.length)} คน`}</button>
          </div>
          {bad.length > 0 && (
            <table style={{ marginTop: 10 }}>
              <thead><tr><th className="n">แถว</th><th>HN</th><th>ชื่อ</th><th>ปัญหา</th></tr></thead>
              <tbody>{bad.map((r) => (
                <tr key={r.line}><td className="n">{r.line}</td><td>{r.record.ref_code}</td><td>{r.record.first_name} {r.record.last_name}</td><td className="z-red small">{r.errors.join(' · ')}</td></tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )}
    </div>
  )
}
