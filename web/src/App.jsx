import { HashRouter, NavLink, Navigate, Route, Routes, Link } from 'react-router-dom'
import { AuthProvider, useAuth, can } from './lib/auth'
import { supabase, fmtTime, ROLE_TH } from './lib/supabase'
import { useLive } from './lib/useLive'
import Summary from './pages/Summary'
import MapPage from './pages/MapPage'
import Trends from './pages/Trends'
import Login, { Register, Forgot, ResetPassword, Terms, Privacy } from './pages/Login'
import Registry from './pages/Registry'
import Rescue from './pages/Rescue'
import Shelters from './pages/Shelters'
import Admin from './pages/Admin'

function Header() {
  const { session, profile } = useAuth()
  const staff = can(profile)
  const isAdmin = can(profile, 'admin')
  const { data: pending } = useLive(async () => {
    if (!isAdmin) return 0
    const { count } = await supabase.from('profiles').select('user_id', { count: 'exact', head: true }).eq('approved', false)
    return count || 0
  }, ['profiles'], [isAdmin])
  return (
    <header className="top">
      <div className="top-in">
        <Link to="/" className="brand">
          <span className="logos">
            <img src="./moph-logo.png" alt="ตรากระทรวงสาธารณสุข" onError={(e) => (e.currentTarget.style.display = 'none')} />
            <img src="./nayong-mark.png" alt="โรงพยาบาลนาโยง" />
          </span>
          <span>
            <b>NA YONG EOC</b>
            <small>ศูนย์ปฏิบัติการฉุกเฉิน อำเภอนาโยง จังหวัดตรัง</small>
          </span>
        </Link>
        <nav className="nav">
          <NavLink to="/" end>สรุปผู้บริหาร</NavLink>
          <NavLink to="/map">แผนที่</NavLink>
          <NavLink to="/trends">น้ำ-ฝน</NavLink>
          <span className="sep" />
          {staff && <NavLink to="/rescue">ช่วยเหลือ</NavLink>}
          {can(profile, 'admin', 'executive', 'facility') && <NavLink to="/registry">ทะเบียน</NavLink>}
          {staff && <NavLink to="/shelters">ศูนย์พักพิง</NavLink>}
          {session && <NavLink to="/admin" className="nav-admin">⚙️ การจัดการระบบ{pending > 0 && <span className="badge">{pending}</span>}</NavLink>}
          {session
            ? <>
                <span className="who" title={profile?.role ? ROLE_TH[profile.role] : ''}>👤 {profile?.username || profile?.full_name || session.user.email}</span>
                <a href="#" onClick={(e) => { e.preventDefault(); supabase.auth.signOut() }}>ออกจากระบบ</a>
              </>
            : <NavLink to="/login">เข้าสู่ระบบเจ้าหน้าที่</NavLink>}
        </nav>
      </div>
    </header>
  )
}

function StatusBar() {
  const { data, live } = useLive(async () => {
    const [{ data: e }, { data: t }] = await Promise.all([
      supabase.from('eoc_status').select('*').eq('id', 1).maybeSingle(),
      supabase.from('dashboard_ticks').select('changed_at').order('changed_at', { ascending: false }).limit(1),
    ])
    return { eoc: e, last: t?.[0]?.changed_at }
  }, ['dashboard_ticks', 'eoc_status', 'ingest_log'])
  const e = data?.eoc
  return (
    <div className="wrap-status">
      <div className="statusbar">
        {e && <span className={`pill ${e.is_open ? 'open' : 'closed'}`}>{e.is_open ? '● EOC เปิด' : 'EOC ปิด'}</span>}
        {e && <span className={`pill lv-${e.level}`}>ระดับ: {e.level}</span>}
        {e?.note && <span className="muted">{e.note}</span>}
        <span className="live"><i className={`dot ${live ? 'on' : ''}`} />{live ? 'Realtime' : 'กำลังเชื่อมต่อ…'} · อัปเดตล่าสุด {fmtTime(data?.last)}</span>
      </div>
    </div>
  )
}

function Guard({ roles = [], children }) {
  const { session, profile, loading } = useAuth()
  if (loading) return <main><p className="muted">กำลังโหลด…</p></main>
  if (!session) return <Navigate to="/login" replace />
  const adminPage = roles.includes('admin')
  if (!profile?.approved || (roles.length && !roles.includes(profile.role))) {
    return (
      <main><div className="card prose">
        <h2>{adminPage ? '⚙️ การจัดการระบบ — เฉพาะผู้ดูแลระบบ' : 'ยังไม่มีสิทธิ์เข้าหน้านี้'}</h2>
        <p>บัญชีของคุณ{profile?.approved ? `เป็นบทบาท "${ROLE_TH[profile.role]}"` : 'ยังรอการอนุมัติ'} หน้านี้ใช้ได้เฉพาะ{adminPage ? 'ผู้ดูแลระบบและผู้บริหาร' : 'บทบาทที่ได้รับอนุญาต'}</p>
        <p>ให้ผู้ดูแลระบบ (สสอ.นาโยง) อนุมัติและกำหนดบทบาทในเมนู การจัดการระบบ &gt; อนุมัติ / ผู้ใช้</p>
        {adminPage && <p className="small muted">ตั้งค่าครั้งแรก (ยังไม่มีผู้ดูแลระบบเลย): เจ้าของโปรเจกต์รันคำสั่ง SQL ตั้งแอดมินคนแรกใน Supabase SQL Editor ตามคู่มือ README</p>}
      </div></main>
    )
  }
  return children
}

export default function App() {
  return (
    <AuthProvider>
      <HashRouter>
        <Header />
        <StatusBar />
        <Routes>
          <Route path="/" element={<Summary />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/trends" element={<Trends />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot" element={<Forgot />} />
          <Route path="/reset" element={<ResetPassword />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/rescue" element={<Guard><Rescue /></Guard>} />
          <Route path="/registry" element={<Guard roles={['admin', 'executive', 'facility']}><Registry /></Guard>} />
          <Route path="/shelters" element={<Guard><Shelters /></Guard>} />
          <Route path="/admin" element={<Guard roles={['admin', 'executive']}><Admin /></Guard>} />
          <Route path="/settings" element={<Navigate to="/admin" replace />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
        <div className="foot">EOC อำเภอนาโยง · โรงพยาบาลนาโยง / สำนักงานสาธารณสุขอำเภอนาโยง · หน้าสาธารณะแสดงเฉพาะตัวเลขรวม ไม่แสดงข้อมูลรายบุคคล</div>
      </HashRouter>
    </AuthProvider>
  )
}
