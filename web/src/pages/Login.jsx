import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase, ROLE_TH } from '../lib/supabase'
import { useAuth } from '../lib/auth'

const REQUESTABLE = ['facility', 'field', 'shelter', 'executive'] // admin is granted, never requested
const ROLE_HINT = {
  facility: '🏥 เจ้าหน้าที่หน่วยบริการ (รพ./รพ.สต.) — ดูแลทะเบียนกลุ่มเปราะบาง',
  field: '🚑 ทีมภาคสนาม / อปพร. — อัปเดตการช่วยเหลือ',
  shelter: '⛺ ผู้ดูแลศูนย์พักพิง — เปิด-ปิดศูนย์ ยอดผู้พัก',
  executive: '📊 ผู้บริหาร — ดูภาพรวม เปิด-ปิด EOC',
}

function Logos({ size = 72 }) {
  return (
    <div className="auth-logos">
      <img src="./moph-logo.png" alt="ตรากระทรวงสาธารณสุข" style={{ height: size }} onError={(e) => (e.currentTarget.style.display = 'none')} />
      <img src="./nayong-mark.png" alt="โรงพยาบาลนาโยง" style={{ height: size }} />
    </div>
  )
}

function Shell({ children }) {
  return <div className="auth-bg"><div className="auth-card">{children}</div></div>
}

export default function Login() {
  const { session, profile } = useAuth()
  const nav = useNavigate()
  const [id, setId] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => { if (session && profile?.approved) nav('/') }, [session, profile, nav])

  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr(null)
    try {
      const { data, error } = await supabase.functions.invoke('login', { body: { id, password } })
      if (error) {
        let msg = 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'
        try { msg = (await error.context.json()).error || msg } catch { /* keep default */ }
        throw new Error(msg)
      }
      const { error: e2 } = await supabase.auth.setSession(data)
      if (e2) throw e2
    } catch (x) { setErr(x.message) }
    setBusy(false)
  }

  if (session && profile && !profile.approved) {
    return (
      <Shell>
        <Logos />
        <h2 className="auth-title">รออนุมัติสิทธิ์</h2>
        <p className="center">บัญชี <b>{profile.username || session.user.email}</b> สมัครแล้ว ผู้ดูแลระบบ (สสอ.นาโยง) ต้องอนุมัติก่อนใช้งาน</p>
        <p className="center small muted">บทบาทที่ขอ: {ROLE_TH[profile.requested_role || profile.role]}</p>
        <button className="btn wide" onClick={() => supabase.auth.signOut()}>ออกจากระบบ</button>
      </Shell>
    )
  }

  return (
    <Shell>
      <form onSubmit={submit} className="grid">
        <Logos />
        <div className="center">
          <div className="auth-title">NA YONG EOC</div>
          <div className="muted">ระบบศูนย์ปฏิบัติการฉุกเฉิน อำเภอนาโยง</div>
        </div>
        <label className="iconfield"><span>👤</span><input required placeholder="ชื่อผู้ใช้ หรือ อีเมล" autoComplete="username" value={id} onChange={(e) => setId(e.target.value)} /></label>
        <label className="iconfield"><span>🔒</span><input required type="password" placeholder="รหัสผ่าน" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {err && <div className="err">{err}</div>}
        <button className="btn primary wide big" disabled={busy}>{busy ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ'}</button>
        <div className="two">
          <Link className="btn outline" to="/map">🗺️ แผนที่</Link>
          <Link className="btn outline" to="/">📈 สรุปสถานการณ์</Link>
        </div>
        <div className="row small" style={{ justifyContent: 'space-between' }}>
          <Link to="/register"><b>สมัครสมาชิก</b></Link>
          <Link to="/forgot" className="muted">ลืมรหัสผ่าน?</Link>
        </div>
        <div className="center small muted"><Link to="/privacy">นโยบายความเป็นส่วนตัว</Link> · <Link to="/terms">ข้อกำหนดการใช้งาน</Link></div>
      </form>
    </Shell>
  )
}

export function Register() {
  const [f, setF] = useState({ full_name: '', phone: '', email: '', requested_role: 'facility', facility_id: '', username: '', password: '', confirm: '', agreed: false })
  const [facilities, setFacilities] = useState([])
  const [userOk, setUserOk] = useState(null)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  useEffect(() => { supabase.from('facilities').select('id,name,type').order('name').then(({ data }) => setFacilities(data || [])) }, [])
  useEffect(() => {
    const u = f.username.trim().toLowerCase()
    if (!u) { setUserOk(null); return }
    const t = setTimeout(() => supabase.rpc('username_available', { p_username: u }).then(({ data }) => setUserOk(!!data)), 350)
    return () => clearTimeout(t)
  }, [f.username])

  async function submit(e) {
    e.preventDefault(); setMsg(null)
    if (f.password !== f.confirm) return setMsg({ err: 'รหัสผ่านทั้งสองช่องไม่ตรงกัน' })
    if (!userOk) return setMsg({ err: 'ชื่อผู้ใช้นี้ใช้ไม่ได้ (a-z, 0-9, _ . ยาว 3–30 ตัว และต้องไม่ซ้ำ)' })
    if (!f.agreed) return setMsg({ err: 'กรุณายอมรับข้อกำหนดการใช้งานและนโยบายความเป็นส่วนตัว' })
    setBusy(true)
    const { error } = await supabase.auth.signUp({
      email: f.email, password: f.password,
      options: {
        emailRedirectTo: window.location.origin + window.location.pathname,
        data: { full_name: f.full_name, phone: f.phone, facility_id: f.facility_id, username: f.username.trim().toLowerCase(), requested_role: f.requested_role, agreed: true },
      },
    })
    setBusy(false)
    setMsg(error ? { err: error.message } : { ok: 'ลงทะเบียนแล้ว กรุณากดลิงก์ยืนยันในอีเมล จากนั้นรอผู้ดูแลระบบอนุมัติ' })
  }

  return (
    <Shell>
      <form onSubmit={submit} className="grid">
        <div className="center" style={{ fontSize: 44 }}>👤➕</div>
        <div className="center"><div className="auth-title">สมัครสมาชิกใหม่</div><div className="muted">ระบบ EOC อำเภอนาโยง</div></div>
        <label className="f">ชื่อ-นามสกุล<span className="iconfield"><span>🪪</span><input required placeholder="เช่น นายสมชาย ใจดี" value={f.full_name} onChange={set('full_name')} /></span></label>
        <div className="two">
          <label className="f">เบอร์โทรศัพท์<span className="iconfield"><span>📞</span><input required inputMode="tel" placeholder="08x-xxxxxxx" value={f.phone} onChange={set('phone')} /></span></label>
          <label className="f">อีเมล<span className="iconfield"><span>✉️</span><input required type="email" placeholder="email@example.com" value={f.email} onChange={set('email')} /></span></label>
        </div>
        <label className="f">ระดับสิทธิ์ที่ขอ (Role)
          <span className="iconfield"><span>🧑‍💼</span>
            <select value={f.requested_role} onChange={set('requested_role')}>{REQUESTABLE.map((r) => <option key={r} value={r}>{ROLE_HINT[r]}</option>)}</select>
          </span>
        </label>
        <label className="f">หน่วยงาน
          <span className="iconfield"><span>🏥</span>
            <select required value={f.facility_id} onChange={set('facility_id')}>
              <option value="">— เลือกหน่วยงาน —</option>
              {facilities.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </span>
        </label>
        <hr />
        <label className="f">Username
          <span className="iconfield"><span>👤</span><input required placeholder="ภาษาอังกฤษตัวเล็ก ตัวเลข _ ." autoComplete="username" value={f.username} onChange={set('username')} /></span>
          {userOk === true && <span className="small" style={{ color: 'var(--ok)' }}>✔ ใช้ชื่อนี้ได้</span>}
          {userOk === false && <span className="small z-red">ชื่อนี้ใช้ไม่ได้หรือมีคนใช้แล้ว</span>}
        </label>
        <div className="two">
          <label className="f">รหัสผ่าน<span className="iconfield"><span>🔒</span><input required type="password" minLength={8} autoComplete="new-password" value={f.password} onChange={set('password')} /></span></label>
          <label className="f">ยืนยันรหัสผ่าน<span className="iconfield"><span>✅</span><input required type="password" minLength={8} autoComplete="new-password" value={f.confirm} onChange={set('confirm')} /></span></label>
        </div>
        <label className="row small"><input type="checkbox" checked={f.agreed} onChange={set('agreed')} /> ยอมรับ <Link to="/terms" target="_blank">ข้อกำหนดการใช้งาน</Link> และ <Link to="/privacy" target="_blank">นโยบายความเป็นส่วนตัว</Link></label>
        {msg?.err && <div className="err">{msg.err}</div>}
        {msg?.ok && <div className="okmsg">{msg.ok}</div>}
        <button className="btn primary wide big" disabled={busy || !!msg?.ok}>{busy ? 'กำลังส่ง…' : '✈️ ลงทะเบียน'}</button>
        <div className="center small"><Link to="/login">มีบัญชีแล้ว? เข้าสู่ระบบ</Link></div>
      </form>
    </Shell>
  )
}

export function Forgot() {
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState(null)
  async function submit(e) {
    e.preventDefault()
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + window.location.pathname })
    setMsg(error ? { err: error.message } : { ok: 'ถ้าอีเมลนี้มีในระบบ จะได้รับลิงก์ตั้งรหัสผ่านใหม่ภายในไม่กี่นาที' })
  }
  return (
    <Shell>
      <form onSubmit={submit} className="grid">
        <Logos size={56} />
        <div className="center auth-title">ลืมรหัสผ่าน</div>
        <label className="iconfield"><span>✉️</span><input required type="email" placeholder="อีเมลที่ใช้สมัคร" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {msg?.err && <div className="err">{msg.err}</div>}{msg?.ok && <div className="okmsg">{msg.ok}</div>}
        <button className="btn primary wide big">ส่งลิงก์ตั้งรหัสผ่านใหม่</button>
        <div className="center small"><Link to="/login">กลับไปเข้าสู่ระบบ</Link></div>
      </form>
    </Shell>
  )
}

export function ResetPassword() {
  const [p, setP] = useState('')
  const [msg, setMsg] = useState(null)
  async function submit(e) {
    e.preventDefault()
    const { error } = await supabase.auth.updateUser({ password: p })
    setMsg(error ? { err: 'ลิงก์หมดอายุหรือไม่ถูกต้อง กรุณาขอลิงก์ใหม่' } : { ok: 'ตั้งรหัสผ่านใหม่แล้ว' })
  }
  return (
    <Shell>
      <form onSubmit={submit} className="grid">
        <div className="center auth-title">ตั้งรหัสผ่านใหม่</div>
        <label className="iconfield"><span>🔒</span><input required type="password" minLength={8} placeholder="รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)" value={p} onChange={(e) => setP(e.target.value)} /></label>
        {msg?.err && <div className="err">{msg.err}</div>}{msg?.ok && <div className="okmsg">{msg.ok} <Link to="/">ไปหน้าแรก</Link></div>}
        <button className="btn primary wide big">บันทึก</button>
      </form>
    </Shell>
  )
}

export function Terms() {
  return (
    <main><div className="card prose">
      <h1>ข้อกำหนดการใช้งาน</h1>
      <ol>
        <li>ระบบ EOC อำเภอนาโยง ใช้เพื่อการเตรียมพร้อมและตอบโต้ภาวะฉุกเฉินด้านสาธารณสุขในอำเภอนาโยงเท่านั้น</li>
        <li>บัญชีผู้ใช้เป็นของบุคคล ห้ามให้ผู้อื่นใช้ร่วม ผู้ใช้รับผิดชอบทุกการกระทำที่เกิดจากบัญชีของตน</li>
        <li>ใช้ข้อมูลรายบุคคลเฉพาะเพื่อการช่วยเหลือ ห้ามคัดลอก เผยแพร่ หรือใช้เพื่อวัตถุประสงค์อื่น</li>
        <li>ข้อมูลน้ำ-ฝนและภาพดาวเทียมมาจากหน่วยงานภายนอก (ThaiWater, GISTDA, Open-Meteo, RainViewer) อาจล่าช้าหรือคลาดเคลื่อน ใช้ประกอบการตัดสินใจร่วมกับข้อมูลภาคสนาม</li>
        <li>ผู้ดูแลระบบอาจระงับบัญชีที่ใช้งานไม่เหมาะสม และระบบบันทึกประวัติการแก้ไขข้อมูล</li>
      </ol>
      <p className="small muted">ผู้ดูแลระบบ: สำนักงานสาธารณสุขอำเภอนาโยง / โรงพยาบาลนาโยง</p>
    </div></main>
  )
}

export function Privacy() {
  return (
    <main><div className="card prose">
      <h1>นโยบายความเป็นส่วนตัว</h1>
      <p>ระบบเก็บข้อมูลส่วนบุคคลตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 เพื่อการป้องกันหรือระงับอันตรายต่อชีวิต ร่างกาย หรือสุขภาพ และเพื่อประโยชน์สาธารณะด้านสาธารณสุข</p>
      <h2>ข้อมูลที่เก็บ</h2>
      <ul>
        <li><b>ผู้ใช้ระบบ:</b> ชื่อ เบอร์โทร อีเมล หน่วยงาน และประวัติการใช้งาน</li>
        <li><b>กลุ่มเปราะบาง:</b> ชื่อ ที่อยู่ พิกัดบ้าน กลุ่มสุขภาพ ผู้ดูแลและเบอร์ติดต่อ — ไม่เก็บเลขบัตรประชาชน</li>
      </ul>
      <h2>ใครเห็นข้อมูล</h2>
      <ul>
        <li>ประชาชนทั่วไปเห็นเฉพาะตัวเลขรวม ไม่เห็นข้อมูลรายบุคคล</li>
        <li>เจ้าหน้าที่เห็นเฉพาะข้อมูลที่จำเป็นตามบทบาท (เช่น รพ.สต. เห็นเฉพาะคนในเขตรับผิดชอบ) บังคับด้วยสิทธิ์ในฐานข้อมูล</li>
      </ul>
      <h2>การติดต่อ</h2>
      <p>ขอดู แก้ไข หรือลบข้อมูล ติดต่อสำนักงานสาธารณสุขอำเภอนาโยง หรือโรงพยาบาลนาโยง</p>
    </div></main>
  )
}
