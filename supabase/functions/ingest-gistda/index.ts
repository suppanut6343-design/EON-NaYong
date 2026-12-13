// Pulls GISTDA satellite flood extent for Na Yong and stores the polygons (flood_areas).
// Needs secret GISTDA_API_KEY (register free at https://api-gateway.gistda.or.th).
// The documented API answers per point, so we sample a grid over the district every few hours.
const API = 'https://api-gateway.gistda.or.th/api/2.0/resources/gi-service/v1.0/disasters'
const PRODUCT = Deno.env.get('GISTDA_FLOOD_PRODUCT') ?? 'flood-extent-1day'
const KEY = Deno.env.get('GISTDA_API_KEY') ?? ''
// bounding box around อ.นาโยง (approximate), grid step in degrees (~2.2 km)
const BBOX = { s: 7.48, n: 7.66, w: 99.62, e: 99.82 }
const STEP = Number(Deno.env.get('GISTDA_GRID_STEP') ?? 0.02)

const SB_URL = Deno.env.get('SUPABASE_URL')!
const SB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

async function rpc(fn: string, body: unknown) {
  const res = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SB_KEY, authorization: `Bearer ${SB_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`${fn}: ${res.status} ${await res.text()}`)
  return res.json()
}

// find every GeoJSON polygon geometry anywhere in a response, with a nearby date if present
function collect(node: any, out: any[], date: string | null = null) {
  if (!node || typeof node !== 'object') return
  const d = node.date ?? node.acquisition_date ?? node.flood_date ?? node.datetime ?? date
  if ((node.type === 'Polygon' || node.type === 'MultiPolygon') && Array.isArray(node.coordinates)) {
    out.push({ geometry: node, observed_at: d && !isNaN(Date.parse(d)) ? new Date(d).toISOString() : null })
    return
  }
  for (const v of Array.isArray(node) ? node : Object.values(node)) collect(v, out, d)
}

Deno.serve(async () => {
  if (!KEY) {
    await rpc('log_ingest_error', { p_source: 'GISTDA', p_message: 'ยังไม่ได้ตั้งค่า GISTDA_API_KEY' }).catch(() => {})
    return Response.json({ ok: false, error: 'GISTDA_API_KEY not set' }, { status: 400 })
  }
  try {
    const points: [number, number][] = []
    for (let lat = BBOX.s; lat <= BBOX.n + 1e-9; lat += STEP)
      for (let lng = BBOX.w; lng <= BBOX.e + 1e-9; lng += STEP) points.push([+lat.toFixed(4), +lng.toFixed(4)])

    const geoms: any[] = [], seen = new Set<string>()
    let failed = 0, lastErr = ''
    for (let i = 0; i < points.length; i += 8) {           // 8 requests at a time
      await Promise.all(points.slice(i, i + 8).map(async ([lat, lon]) => {
        try {
          const r = await fetch(`${API}/${PRODUCT}?lat=${lat}&lon=${lon}&api_key=${encodeURIComponent(KEY)}`,
            { headers: { accept: 'application/json', 'API-Key': KEY } })
          if (!r.ok) { failed++; lastErr = `HTTP ${r.status}`; return }
          const found: any[] = []
          collect(await r.json(), found)
          for (const g of found) {
            const k = JSON.stringify(g.geometry.coordinates).slice(0, 400)
            if (!seen.has(k)) { seen.add(k); geoms.push(g) }
          }
        } catch (e) { failed++; lastErr = String(e) }
      }))
    }
    if (failed === points.length) throw new Error(`ทุกคำขอล้มเหลว (${lastErr})`)
    const out = await rpc('ingest_flood', {
      p_source: 'GISTDA', p_geoms: geoms,
      p_message: `${PRODUCT}: ตรวจ ${points.length} จุด, พบ ${geoms.length} พื้นที่${failed ? `, ล้มเหลว ${failed} (${lastErr})` : ''}`,
    })
    return Response.json({ ok: true, points: points.length, failed, ...out })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    await rpc('log_ingest_error', { p_source: 'GISTDA', p_message: msg }).catch(() => {})
    return Response.json({ ok: false, error: msg }, { status: 500 })
  }
})
