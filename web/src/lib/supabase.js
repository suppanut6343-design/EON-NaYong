import { createClient } from '@supabase/supabase-js'

// publishable key: safe to ship in the browser, data is protected by row level security
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_KEY,
)

export const STATUS_TH = {
  pending: 'รอช่วยเหลือ',
  helped: 'ช่วยเหลือแล้ว',
  unable: 'ช่วยไม่ได้',
  to_shelter: 'รอส่งศูนย์พักพิง',
  at_shelter: 'ถึงศูนย์พักพิงแล้ว',
}

export const ROLE_TH = {
  admin: 'ผู้ดูแลระบบ',
  executive: 'ผู้บริหาร',
  facility: 'หน่วยบริการ',
  field: 'ทีมภาคสนาม',
  shelter: 'ผู้ดูแลศูนย์พักพิง',
}

export const fmt = (n) => (n ?? 0).toLocaleString('th-TH')

export const fmtTime = (t) =>
  t
    ? new Date(t).toLocaleString('th-TH', {
        day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit',
      }) + ' น.'
    : '—'
