// Sign in with a username (or email) and password. The email behind a username is looked up
// on the server and never returned, so usernames cannot be used to discover emails.
// Deployed with verify_jwt = false (the caller is not signed in yet).
const SB_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'POST, OPTIONS',
}
const fail = () => Response.json({ error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' }, { status: 400, headers: cors })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405, headers: cors })
  let id = '', password = ''
  try { ({ id, password } = await req.json()) } catch { return fail() }
  id = String(id ?? '').trim().toLowerCase()
  if (!id || !password) return fail()

  let email = id
  if (!id.includes('@')) {
    if (!/^[a-z0-9_.]{3,30}$/.test(id)) return fail()
    const svc = { apikey: SERVICE, authorization: `Bearer ${SERVICE}` }
    const p = await fetch(`${SB_URL}/rest/v1/profiles?select=user_id&username=eq.${encodeURIComponent(id)}`, { headers: svc })
    const rows = p.ok ? await p.json() : []
    if (!rows.length) return fail()
    const u = await fetch(`${SB_URL}/auth/v1/admin/users/${rows[0].user_id}`, { headers: svc })
    if (!u.ok) return fail()
    email = (await u.json()).email
  }

  const t = await fetch(`${SB_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const body = await t.json()
  if (!t.ok) {
    if (body?.error_code === 'email_not_confirmed') return Response.json({ error: 'ยังไม่ได้ยืนยันอีเมล กรุณากดลิงก์ในอีเมลก่อน' }, { status: 400, headers: cors })
    return fail()
  }
  return Response.json({ access_token: body.access_token, refresh_token: body.refresh_token }, { headers: cors })
})
