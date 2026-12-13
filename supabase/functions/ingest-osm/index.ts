// Loads waterways (rivers, canals, streams) and district / sub-district boundaries around Na Yong
// from OpenStreetMap (Overpass API) into map_features. Runs weekly; data © OpenStreetMap contributors (ODbL).
// OSM draws waterway lines in the direction the water flows, so line direction = flow direction.
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
const BBOX = '7.25,99.35,7.90,100.00' // south,west,north,east — Na Yong with Trang river basin context

const SB_URL = Deno.env.get('SUPABASE_URL')!
const SB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

async function overpass(q: string) {
  const errs: string[] = []
  for (const u of OVERPASS) {
    let err = ''
    try {
      const r = await fetch(u, { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'user-agent': 'NaYong-EOC/1.0' }, signal: AbortSignal.timeout(120000) })
      const text = await r.text()
      if (r.ok) {
        try {
          const j = JSON.parse(text)
          if (Array.isArray(j.elements)) return j.elements as any[]
          err = `${u}: ${j.remark ?? 'no elements: ' + text.slice(0, 250)}`
        } catch { err = `${u}: ${text.slice(0, 1500)}` }
      } else err = `${u}: HTTP ${r.status} ${text.slice(0, 1500)}`
    } catch (e) { err = `${u}: ${e}` }
    errs.push(err.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 300))
  }
  throw new Error(errs.join(' | '))
}

async function rpc(fn: string, body: unknown) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: SB_KEY, authorization: `Bearer ${SB_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${await r.text()}`)
  return r.json()
}

const line = (g: any[]) => g.map((p) => [+p.lon.toFixed(5), +p.lat.toFixed(5)])

async function store(layer: string, feats: any[]) {
  let n = 0
  for (let i = 0; i < feats.length; i += 400) n += await rpc('ingest_map_layer', { p_layer: layer, p_features: feats.slice(i, i + 400), p_append: i > 0 })
  return n
}

Deno.serve(async () => {
  try {
    const ways = await overpass(`[out:json][timeout:90];way["waterway"~"^(river|canal|stream)$"](${BBOX});out geom tags;`)
    const water = ways.filter((w) => w.geometry?.length > 1).map((w) => ({
      id: `w${w.id}`, kind: w.tags?.waterway, name: w.tags?.['name:th'] ?? w.tags?.name ?? null, lines: [line(w.geometry)],
    }))

    const rels = await overpass(`[out:json][timeout:90];rel["boundary"="administrative"]["admin_level"~"^(6|8)$"](${BBOX});out geom tags;`)
    const toFeat = (r: any) => ({
      id: `r${r.id}`, kind: r.tags?.admin_level, name: r.tags?.['name:th'] ?? r.tags?.name ?? null,
      lines: (r.members ?? []).filter((m: any) => m.type === 'way' && m.geometry?.length > 1 && m.role !== 'inner').map((m: any) => line(m.geometry)),
    })
    const amphoe = rels.filter((r) => r.tags?.admin_level === '6').map(toFeat)
    const tambon = rels.filter((r) => r.tags?.admin_level === '8').map(toFeat)

    const out = { waterway: await store('waterway', water), amphoe: await store('amphoe', amphoe), tambon: await store('tambon', tambon) }
    await rpc('log_ingest_ok', { p_source: 'OSM', p_count: out.waterway + out.amphoe + out.tambon,
      p_message: `ลำน้ำ ${out.waterway} เส้น, เขตอำเภอ ${out.amphoe}, เขตตำบล ${out.tambon}` }).catch(() => {})
    return Response.json({ ok: true, ...out })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    await rpc('log_ingest_error', { p_source: 'OSM', p_message: msg }).catch(() => {})
    return Response.json({ ok: false, error: msg }, { status: 500 })
  }
})
