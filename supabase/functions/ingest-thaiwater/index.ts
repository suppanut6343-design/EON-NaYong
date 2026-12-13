// Pulls the latest water level and 24-hour rainfall from ThaiWater (คลังข้อมูลน้ำแห่งชาติ)
// and stores only stations located in Na Yong district (อ.นาโยง). Runs every 15 minutes via pg_cron.
const TW = 'https://api-v3.thaiwater.net/api/v1/thaiwater30/public'
const PROVINCE = '92' // ตรัง
const CENTER = { lat: 7.56, lng: 99.71 } // approximate centre of อ.นาโยง
const RADIUS_KM = Number(Deno.env.get('NAYONG_RADIUS_KM') ?? 0)

const SB_URL = Deno.env.get('SUPABASE_URL')!
const SB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

function km(lat: number, lng: number) {
  const r = Math.PI / 180, dLat = (lat - CENTER.lat) * r, dLng = (lng - CENTER.lng) * r
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat * r) * Math.cos(CENTER.lat * r) * Math.sin(dLng / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(a))
}
// ThaiWater times are Thai local time without a zone, e.g. "2026-12-12 22:00"
const toIso = (t?: string) => (t ? `${t.replace(' ', 'T')}${t.length <= 16 ? ':00' : ''}+07:00` : null)
const th = (o: any) => o?.th ?? o?.en ?? ''

async function getJson(path: string) {
  const res = await fetch(`${TW}/${path}`, { headers: { accept: 'application/json', 'user-agent': 'NaYong-EOC/1.0' } })
  if (!res.ok) throw new Error(`ThaiWater ${path}: HTTP ${res.status}`)
  return res.json()
}
const rows = (j: any): any[] => j?.waterlevel_data?.data ?? j?.data ?? (Array.isArray(j) ? j : [])

function keep(rec: any) {
  const g = rec.geocode ?? {}, s = rec.station ?? {}
  const lat = Number(s.tele_station_lat), lng = Number(s.tele_station_long)
  const inNaYong = /นาโยง|Na Yong/i.test(`${th(g.amphoe_name)} ${g.amphoe_name?.en ?? ''}`)
  const inTrang = String(g.province_code ?? '') === PROVINCE || /ตรัง|Trang/i.test(`${th(g.province_name)} ${g.province_name?.en ?? ''}`)
  // Na Yong only (set NAYONG_RADIUS_KM > 0 to also include nearby Trang stations)
  return inNaYong || (RADIUS_KM > 0 && inTrang && isFinite(lat) && isFinite(lng) && km(lat, lng) <= RADIUS_KM)
}

async function rpc(fn: string, body: unknown) {
  const res = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SB_KEY, authorization: `Bearer ${SB_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${fn}: ${res.status} ${text}`)
  return text ? JSON.parse(text) : null
}

Deno.serve(async () => {
  try {
    const [wl, rain] = await Promise.all([getJson('waterlevel_load'), getJson('rain_24h')])
    const items: any[] = []
    for (const r of rows(wl).filter(keep)) {
      const s = r.station ?? {}, g = r.geocode ?? {}
      items.push({
        kind: 'water', code: String(s.id), name: th(s.tele_station_name) + (r.river_name ? ` (${r.river_name})` : ''),
        amphoe: th(g.amphoe_name), province_code: String(g.province_code ?? PROVINCE),
        lat: s.tele_station_lat, lng: s.tele_station_long,
        bank: s.min_bank ?? '', ground: s.ground_level ?? '',
        observed_at: toIso(r.waterlevel_datetime), value: r.waterlevel_msl ?? '',
        pct: r.storage_percent ?? '', situation: r.situation_level ?? '',
      })
    }
    for (const r of rows(rain).filter(keep)) {
      const s = r.station ?? {}, g = r.geocode ?? {}
      items.push({
        kind: 'rain', code: String(s.id), name: th(s.tele_station_name),
        amphoe: th(g.amphoe_name), province_code: String(g.province_code ?? PROVINCE),
        lat: s.tele_station_lat, lng: s.tele_station_long,
        observed_at: toIso(r.rainfall_datetime), value: r.rain_24h ?? '',
      })
    }
    const out = await rpc('ingest_thaiwater', { p_items: items })
    return Response.json({ ok: true, matched: items.length, ...out })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    await rpc('log_ingest_error', { p_source: 'ThaiWater', p_message: msg }).catch(() => {})
    return Response.json({ ok: false, error: msg }, { status: 500 })
  }
})
