import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase, ROLE_TH } from '../lib/supabase'
import { useAuth } from '../lib/auth'

export default function Login() {
  const { session, profile } = useAuth()
  const nav = useNavigate()
  const [mode, setMode] = useState('login')
  const [f, setF] = useState({ email: '', password: '', full_name: '', phone: '', facility_id: '' })
  const [facilities, setFacilities] = useState([])
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  useEffect(() => { supabase.from('facilities').select('id,name').order('name').then(({ data }) => setFacilities(data || [])) }, [])
  useEffect(() => { if (session && profile?.approved) nav('/') }, [session, profile, nav])

  async function submit(e) {
    e.preventDefault(); setBusy(true); setMsg(null)
    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email: f.email, password: f.password })
      if (error) setMsg({ err: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' })
    } else if (mode === 'register') {
      const { error } = await supabase.auth.signUp({
        email: f.email, password: f.password,
        options: { data: { full_name: f.full_name, phone: f.phone, facility_id: f.facility_id } },
      })
      setMsg(error ? { err: error.message } : { ok: 'สมัครแล้ว ตรวจอีเมลเพื่อยืนยัน จากนั้นรอผู้ดูแลระบบ (สสอ.) อนุมัติสิทธิ์' })
    } else {
      const { error } = await supabase.auth.resetPasswordForEmail(f.email, { redirectTo: window.location.origin + window.location.pathname })
      setMsg(error ? { err: error.message } : { ok: 'ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่อีเมลแล้ว' })
    }
    setBusy(false)
  }

  if (session && profile && !profile.approved) {
    return <main><div className="card login-box">
      <h2>รออนุมัติสิทธิ์</h2>
      <p>บัญชี {session.user.email} สมัครแล้ว ผู้ดูแลระบบต้องอนุมัติและกำหนดบทบาทก่อนใช้งาน</p>
      <p className="small muted">บทบาทที่ขอ: {ROLE_TH[profile.role]}</p>
      <button className="btn" onClick={() => supabase.auth.signOut()}>ออกจากระบบ</button>
    </div></main>
  }

  return (
    <main>
      <form className="card login-box grid" onSubmit={submit}>
        <div className="row" style={{ justifyContent: 'center' }}>
          <img src="./moph-logo.png" alt="ตรากระทรวงสาธารณสุข" style={{ height: 64 }} onError={(e) => (e.currentTarget.style.display = 'none')} />
          <img src="./nayong-logo.png" alt="โรงพยาบาลนาโยง" style={{ height: 110 }} />
        </div>
        <h2 style={{ textAlign: 'center' }}>{mode === 'login' ? 'เข้าสู่ระบบเจ้าหน้าที่' : mode === 'register' ? 'สมัครสมาชิก' : 'ลืมรหัสผ่าน'}</h2>
        {mode === 'register' && <>
          <label className="f">ชื่อ-นามสกุล<input required value={f.full_name} onChange={set('full_name')} /></label>
          <label className="f">เบอร์โทร<input value={f.phone} onChange={set('phone')} /></label>
          <label className="f">หน่วยงาน
            <select required value={f.facility_id} onChange={set('facility_id')}>
              <option value="">— เลือก —</option>
              {facilities.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
        </>}
        <label className="f">อีเมล<input type="email" required value={f.email} onChange={set('email')} /></label>
        {mode !== 'forgot' && <label className="f">รหัสผ่าน<input type="password" required minLength={8} value={f.password} onChange={set('password')} /></label>}
        {msg?.err && <div className="err">{msg.err}</div>}
        {msg?.ok && <div className="okmsg">{msg.ok}</div>}
        <button className="btn primary" disabled={busy}>{mode === 'login' ? 'เข้าสู่ระบบ' : mode === 'register' ? 'สมัคร' : 'ส่งลิงก์'}</button>
        <div className="row small" style={{ justifyContent: 'space-between' }}>
          {mode !== 'login' ? <a href="#/login" onClick={(e) => { e.preventDefault(); setMode('login') }}>กลับไปเข้าสู่ระบบ</a>
            : <a href="#/login" onClick={(e) => { e.preventDefault(); setMode('register') }}>สมัครสมาชิก</a>}
          {mode === 'login' && <a href="#/login" onClick={(e) => { e.preventDefault(); setMode('forgot') }}>ลืมรหัสผ่าน?</a>}
        </div>
      </form>
    </main>
  )
}
