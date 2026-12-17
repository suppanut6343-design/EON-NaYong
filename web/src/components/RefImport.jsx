// Excel import / template for reference tables kept by admins: health facilities and shelters
import { useState } from 'react'
import * as XLSX from 'xlsx'
import { supabase, fmt } from '../lib/supabase'

const SPECS = {
  facilities: {
    file: 'แบบฟอร์มหน่วยบริการ_นาโยง.xlsx',
    key: 'id',
    cols: [
      ['id', 'รหัสหน่วยบริการ 5 หลัก*', 'text', '09755'],
      ['hcode9', 'รหัส 9 หลัก', 'text', 'GA0009755'],
      ['name', 'ชื่อหน่วยบริการ*', 'text', 'รพ.สต.ช่อง'],
      ['type', 'ประเภท (รพ. / รพ.สต. / สสอ. / เอกชน / อื่น ๆ)', 'text', 'รพ.สต.'],
      ['tambon_code', 'ตำบล', 'tambon', 'ช่อง'],
      ['moo', 'หมู่', 'int', 3],
      ['lat', 'ละติจูด', 'num', 7.55],
      ['lng', 'ลองจิจูด', 'num', 99.75],
      ['phone', 'โทร', 'text', '075-000000'],
    ],
  },
  shelters: {
    file: 'แบบฟอร์มศูนย์พักพิง_นาโยง.xlsx',
    key: 'name',
    cols: [
      ['name', 'ชื่อศูนย์พักพิง*', 'text', 'โรงเรียนบ้านตัวอย่าง'],
      ['tambon_code', 'ตำบล', 'tambon', 'ละมอ'],
      ['moo', 'หมู่', 'int', 4],
      ['capacity', 'ความจุ (คน)', 'int', 300],
      ['lat', 'ละติจูด', 'num', 7.6],
      ['lng', 'ลองจิจูด', 'num', 99.76],
      ['contact_name', 'ผู้ประสานงาน', 'text', 'นายตัวอย่าง ใจดี'],
      ['contact_phone', 'โทรผู้ประสานงาน', 'text', '08x-xxx-xxxx'],
    ],
  },
}

const norm = (h) => String(h ?? '').replace(/\*/g, '').trim()

export function RefImport({ table, onDone }) {
  const spec = SPECS[table]
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  async function template() {
    const { data } = await supabase.from(table).select(spec.cols.map((c) => c[0]).join(','))
    const { data: tb } = await supabase.from('tambons').select('code,name')
    const tName = Object.fromEntries((tb || []).map((t) => [t.code, t.name]))
    const rows = (data?.length ? data : [Object.fromEntries(spec.cols.map((c) => [c[0], c[3]]))]).map((r) =>
      spec.cols.map(([k, , t]) => (t === 'tambon' ? tName[r[k]] ?? r[k] ?? '' : r[k] ?? '')))
    const ws = XLSX.utils.aoa_to_sheet([spec.cols.map((c) => c[1]), ...rows])
    ws['!cols'] = spec.cols.map((c) => ({ wch: Math.max(12, c[1].length + 2) }))
    const help = XLSX.utils.aoa_to_sheet([
      ['วิธีกรอก'],
      ['• 1 แถว = 1 รายการ · ช่องที่มี * ต้องกรอก'],
      [`• ระบบจับคู่รายการเดิมด้วย "${spec.cols.find((c) => c[0] === spec.key)[1].replace('*', '')}" — ถ้ามีอยู่แล้วจะอัปเดต ถ้าไม่มีจะเพิ่มใหม่`],
      ['• ตำบล ใส่ชื่อ (เช่น ละมอ) หรือรหัส 6 หลัก (เช่น 920803) ก็ได้'],
      ['• พิกัด ใส่เป็นทศนิยม เช่น 7.5689 และ 99.6943 (คัดลอกจาก Google Maps: คลิกขวาที่จุด แล้วกดตัวเลขพิกัด)'],
      ['• ไฟล์นี้ดาวน์โหลดพร้อมข้อมูลปัจจุบันในระบบ แก้ไขแล้วนำเข้ากลับได้เลย'],
    ])
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'ข้อมูล')
    XLSX.utils.book_append_sheet(wb, help, 'คำอธิบาย')
    XLSX.writeFile(wb, spec.file)
  }

  async function upload(file) {
    setBusy(true); setMsg(null)
    try {
      const wb = XLSX.read(await file.arrayBuffer())
      const ws = wb.Sheets['ข้อมูล'] || wb.Sheets[wb.SheetNames[0]]
      const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
      const head = (aoa[0] || []).map(norm)
      const idx = spec.cols.map((c) => head.indexOf(norm(c[1])))
      if (idx[spec.cols.findIndex((c) => c[0] === spec.key)] < 0) throw new Error(`ไม่พบคอลัมน์ "${spec.cols.find((c) => c[0] === spec.key)[1]}" — ใช้แบบฟอร์มที่ดาวน์โหลดจากปุ่มด้านซ้าย`)
      const { data: tb } = await supabase.from('tambons').select('code,name')
      const tCode = Object.fromEntries((tb || []).flatMap((t) => [[t.code, t.code], [t.name, t.code], [`ต.${t.name}`, t.code]]))
      const errors = []
      const rows = []
      aoa.slice(1).forEach((line, n) => {
        if (line.every((v) => String(v).trim() === '')) return
        const r = {}
        spec.cols.forEach(([k, label, t], i) => {
          if (idx[i] < 0) return
          let v = String(line[idx[i]] ?? '').trim()
          if (v === '') { r[k] = null; return }
          if (t === 'num' || t === 'int') {
            const x = Number(v.replace(/,/g, ''))
            if (!Number.isFinite(x)) { errors.push(`แถว ${n + 2}: ${label} "${v}" ไม่ใช่ตัวเลข`); return }
            r[k] = t === 'int' ? Math.round(x) : x
          } else if (t === 'tambon') {
            if (!tCode[v]) { errors.push(`แถว ${n + 2}: ไม่รู้จักตำบล "${v}"`); return }
            r[k] = tCode[v]
          } else r[k] = k === 'id' && /^\d{1,5}$/.test(v) ? v.padStart(5, '0') : v
        })
        if (!r[spec.key] || (table === 'facilities' && !r.name)) { errors.push(`แถว ${n + 2}: ไม่มี ${spec.cols.find((c) => c[0] === (r[spec.key] ? 'name' : spec.key))[1]}`); return }
        if (r.lat != null && (r.lat < 5 || r.lat > 21 || r.lng == null || r.lng < 97 || r.lng > 106)) { errors.push(`แถว ${n + 2}: พิกัดอยู่นอกประเทศไทย (ละติจูดกับลองจิจูดสลับกันหรือไม่?)`); return }
        if (table === 'facilities' && 'lat' in r) r.coord_source = r.lat != null ? 'Excel' : null
        rows.push(r)
      })
      if (errors.length) throw new Error(errors.slice(0, 8).join('\n') + (errors.length > 8 ? `\n…และอีก ${errors.length - 8} รายการ` : ''))
      if (!rows.length) throw new Error('ไม่มีข้อมูลในไฟล์')

      let added = 0, updated = 0
      if (table === 'facilities') {
        const { data: old } = await supabase.from('facilities').select('id,type')
        const oldType = Object.fromEntries((old || []).map((x) => [x.id, x.type]))
        // every row carries the same columns (PostgREST upsert), so a blank type keeps the current one
        const { error } = await supabase.from('facilities').upsert(rows.map((r) => ({ ...r, type: r.type || oldType[r.id] || 'อื่น ๆ' })), { onConflict: 'id' })
        if (error) throw error
        rows.forEach((r) => (r.id in oldType ? updated++ : added++))
      } else {
        const { data: old } = await supabase.from('shelters').select('id,name')
        const byName = Object.fromEntries((old || []).map((x) => [x.name.trim(), x.id]))
        for (const r of rows) {
          const id = byName[r.name]
          const { error } = id ? await supabase.from('shelters').update(r).eq('id', id) : await supabase.from('shelters').insert(r)
          if (error) throw new Error(`${r.name}: ${error.message}`)
          if (id) updated++; else added++
        }
      }
      setMsg({ ok: `นำเข้าแล้ว: เพิ่มใหม่ ${fmt(added)} · อัปเดต ${fmt(updated)} รายการ` })
      onDone?.()
    } catch (e) { setMsg({ err: e.message }) }
    setBusy(false)
  }

  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="row">
        <b>นำเข้าจาก Excel</b>
        <button className="btn" onClick={template}>⬇️ ดาวน์โหลดแบบฟอร์ม (พร้อมข้อมูลปัจจุบัน)</button>
        <label className="btn primary" style={{ cursor: busy ? 'wait' : 'pointer' }}>
          {busy ? 'กำลังนำเข้า…' : '⬆️ เลือกไฟล์ .xlsx เพื่อนำเข้า'}
          <input type="file" accept=".xlsx,.xls" hidden disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f) }} />
        </label>
      </div>
      {msg?.ok && <div className="okmsg small" style={{ marginTop: 8 }}>{msg.ok}</div>}
      {msg?.err && <div className="err small" style={{ marginTop: 8, whiteSpace: 'pre-line' }}>{msg.err}</div>}
    </div>
  )
}
