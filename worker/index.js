// Cloudflare Worker for eon-nayong: serves the web app (static assets) and a small live-data API.
//   GET /api/ews  → Department of Water Resources Early Warning System (ews.dwr.go.th) readings for the
//                   3 flash-flood / landslide warning stations in Na Yong, read from the public
//                   "ข้อมูลตรวจวัด รายจังหวัด" page every 5 minutes (edge cache).
// The EWS server does not answer requests from the database's cloud region, so this runs on Cloudflare.

const EWS_PAGES = [
  'https://ews.dwr.go.th/ews/province-data?FilterProvince=' + encodeURIComponent('ตรัง'),
  'https://ews1.dwr.go.th/ews/province-data?FilterProvince=' + encodeURIComponent('ตรัง'),
]
const AMPHOE = 'นาโยง'
// station positions from the EWS "ข้อมูล พิกัดสถานี ของจังหวัด" page
const COORDS = { STN0113: [7.553455, 99.779176], STN0703: [7.623491, 99.783481], STN1795: [7.539473, 99.752866] }
const TTL = 300

const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const num = (v) => { const n = Number(v); return v !== '' && v != null && Number.isFinite(n) && n > -99 ? n : null }

function parse(html) {
  const rows = []
  for (const tr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...tr[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) => text(m[1]))
    if (cells.length >= 15 && /^STN\d+/.test(cells[1])) rows.push(cells)
  }
  return rows
}

// "17/12/69 21:15 น." (Buddhist year, Thai time) → ISO with +07:00
function when(s) {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+(\d{1,2}):(\d{2})/.exec(s || '')
  if (!m) return null
  let y = Number(m[3]); if (y < 100) y += 2500; if (y > 2400) y -= 543
  const p = (x) => String(x).padStart(2, '0')
  return `${y}-${p(m[2])}-${p(m[1])}T${p(m[4])}:${m[5]}:00+07:00`
}

async function ews() {
  let last = ''
  for (const url of EWS_PAGES) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'NaYong-EOC/1.0' }, signal: AbortSignal.timeout(15000) })
      if (!r.ok) { last = `HTTP ${r.status}`; continue }
      const rows = parse(await r.text())
      if (!rows.length) { last = 'no rows'; continue }
      const stations = rows.filter((c) => c[4] === AMPHOE).map((c) => ({
        id: c[1], name: c[2].replace(/\*$/, ''), tambon: c[3], amphoe: c[4], lat: COORDS[c[1]]?.[0] ?? null, lng: COORDS[c[1]]?.[1] ?? null,
        temp: num(c[6]), rain_15m: num(c[7]), rain_12h: num(c[8]), rain_24h: num(c[9]), rain_07: num(c[10]),
        water_level: num(c[11]), water_level_07: num(c[12]), soil: num(c[13]), time: when(c[14]),
      }))
      return { stations, source: 'กรมทรัพยากรน้ำ ระบบเตือนภัยล่วงหน้า (EWS)', url, fetched_at: new Date().toISOString() }
    } catch (e) { last = String(e) }
  }
  throw new Error(last)
}

const json = (body, status = 200, maxAge = TTL) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${maxAge}`, 'access-control-allow-origin': '*' },
})

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    if (url.pathname === '/api/ews') {
      const cache = caches.default
      const key = new Request(url.origin + '/api/ews')
      const hit = await cache.match(key)
      if (hit) return hit
      try {
        const res = json(await ews())
        ctx.waitUntil(cache.put(key, res.clone()))
        return res
      } catch (e) {
        return json({ stations: [], error: `อ่านข้อมูล EWS ไม่ได้: ${e.message || e}` }, 502, 60)
      }
    }
    if (url.pathname.startsWith('/api/')) return json({ error: 'not found' }, 404, 60)
    return env.ASSETS.fetch(request)
  },
}
