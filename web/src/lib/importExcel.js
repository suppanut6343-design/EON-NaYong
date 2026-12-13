import * as XLSX from 'xlsx'

// header text (without "*" and "(...)") -> field
const FIELDS = {
  'รหัสหน่วยบริการ': 'facility_id',
  'รหัสอ้างอิง': 'ref_code',
  'คำนำหน้า': 'prefix',
  'ชื่อ': 'first_name',
  'นามสกุล': 'last_name',
  'เพศ': 'sex',
  'อายุ': 'age',
  'บ้านเลขที่': 'house_no',
  'หมู่': 'moo',
  'ตำบล': 'tambon',
  'ชื่อผู้ดูแล': 'caregiver_name',
  'เบอร์โทรติดต่อ': 'phone',
  'ละติจูด': 'lat',
  'ลองจิจูด': 'lng',
  'หมายเหตุ': 'note',
}

const norm = (h) => String(h ?? '').replace(/\*/g, '').replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim()
const str = (v) => (v === null || v === undefined ? '' : String(v).trim())
const num = (v) => { const s = str(v).replace(/,/g, ''); return s === '' ? null : Number(s) }

/**
 * Read the registry template and validate every row.
 * ctx = { tambons: [{code,name}], facilities: [{id}], groups: [{code}], ownFacility: string|null (null = admin) }
 * returns { rows: [{line, record, errors[]}], headerErrors[] }
 */
export function parseRegistry(arrayBuffer, ctx) {
  const wb = XLSX.read(arrayBuffer, { type: 'array' })
  const sheetName = wb.SheetNames.includes('ทะเบียน') ? 'ทะเบียน' : wb.SheetNames[0]
  const grid = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: null, raw: true })
  const header = grid[0] || []
  const colField = {}, colGroup = {}
  const groupCodes = new Set(ctx.groups.map((g) => g.code))
  header.forEach((h, i) => {
    const m = String(h ?? '').match(/\[([A-Z0-9_]+)\]/)
    if (m && groupCodes.has(m[1])) { colGroup[i] = m[1]; return }
    const f = FIELDS[norm(h)]
    if (f) colField[i] = f
  })
  const have = new Set(Object.values(colField))
  const headerErrors = ['facility_id', 'ref_code', 'first_name', 'tambon']
    .filter((f) => !have.has(f))
    .map((f) => `ไม่พบคอลัมน์ "${Object.keys(FIELDS).find((k) => FIELDS[k] === f)}" ในแถวหัวตาราง`)
  if (headerErrors.length) return { rows: [], headerErrors }

  const tambonByName = Object.fromEntries(ctx.tambons.map((t) => [t.name, t.code]))
  const tambonCodes = new Set(ctx.tambons.map((t) => t.code))
  const facilityIds = new Set(ctx.facilities.map((f) => f.id))
  const seen = new Set()
  const rows = []

  for (let r = 1; r < grid.length; r++) {
    const line = grid[r]
    if (!line || line.every((v) => str(v) === '')) continue
    const raw = {}
    Object.entries(colField).forEach(([i, f]) => { raw[f] = line[i] })
    const ref = str(raw.ref_code)
    if (ref.startsWith('ตัวอย่าง')) continue

    const errors = []
    const facility_id = str(raw.facility_id) || ctx.ownFacility || ''
    const tName = str(raw.tambon).replace(/^ต\.\s*|^ตำบล\s*/, '')
    const tambon_code = tambonByName[tName] || (tambonCodes.has(tName) ? tName : null)
    const groups = Object.entries(colGroup).filter(([i]) => str(line[i]) !== '' && str(line[i]) !== '0').map(([, c]) => c)
    const lat = num(raw.lat), lng = num(raw.lng), age = num(raw.age), moo = num(raw.moo)
    const sex = str(raw.sex) || null

    if (!ref) errors.push('ไม่มีรหัสอ้างอิง (HN)')
    if (/^\d{13}$/.test(ref.replace(/-/g, ''))) errors.push('รหัสอ้างอิงเป็นเลขบัตรประชาชน ห้ามใช้ ให้ใช้ HN แทน')
    if (!str(raw.first_name)) errors.push('ไม่มีชื่อ')
    if (!facility_id) errors.push('ไม่มีรหัสหน่วยบริการ')
    else if (!facilityIds.has(facility_id)) errors.push(`ไม่รู้จักรหัสหน่วยบริการ "${facility_id}"`)
    else if (ctx.ownFacility && facility_id !== ctx.ownFacility) errors.push(`นำเข้าได้เฉพาะหน่วยบริการของคุณ (${ctx.ownFacility})`)
    if (!tambon_code) errors.push(`ไม่รู้จักตำบล "${str(raw.tambon)}"`)
    if (sex && !['ชาย', 'หญิง'].includes(sex)) errors.push('เพศต้องเป็น ชาย หรือ หญิง')
    if (age !== null && (!Number.isInteger(age) || age < 0 || age > 130)) errors.push('อายุไม่ถูกต้อง')
    if (moo !== null && (!Number.isInteger(moo) || moo < 1 || moo > 30)) errors.push('หมู่ไม่ถูกต้อง')
    if ((lat === null) !== (lng === null)) errors.push('ใส่พิกัดไม่ครบ (ต้องมีทั้งละติจูดและลองจิจูด)')
    if (lat !== null && (isNaN(lat) || lat < 5 || lat > 21)) errors.push('ละติจูดต้องอยู่ระหว่าง 5–21')
    if (lng !== null && (isNaN(lng) || lng < 97 || lng > 106)) errors.push('ลองจิจูดต้องอยู่ระหว่าง 97–106')
    if (!groups.length) errors.push('ยังไม่ได้เลือกกลุ่มเปราะบาง (ใส่ 1 อย่างน้อยหนึ่งช่อง)')
    const key = `${facility_id}|${ref}`
    if (seen.has(key)) errors.push('รหัสอ้างอิงซ้ำในไฟล์')
    seen.add(key)

    rows.push({
      line: r + 1,
      errors,
      record: {
        facility_id, ref_code: ref,
        prefix: str(raw.prefix) || null,
        first_name: str(raw.first_name),
        last_name: str(raw.last_name) || null,
        sex, age, house_no: str(raw.house_no) || null, moo, tambon_code, groups,
        caregiver_name: str(raw.caregiver_name) || null,
        phone: str(raw.phone) || null,
        lat, lng,
        note: str(raw.note) || null,
        active: true,
        updated_at: new Date().toISOString(),
      },
    })
  }
  return { rows, headerErrors }
}
