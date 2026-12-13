// Load waterways and administrative boundaries from OpenStreetMap (Overpass API) in the admin's
// browser and save them to the database. Data © OpenStreetMap contributors, ODbL.
// OSM draws waterway lines in the direction the water flows: line direction = flow direction.
import { supabase } from './supabase'

const OVERPASS = 'https://overpass-api.de/api/interpreter'
const AREA = { s: 7.25, w: 99.35, n: 7.90, e: 100.0 } // Na Yong with the Trang river basin around it
const STEP = 0.1625                                   // 4 x 4 tiles: the public server is busy, small queries finish

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function overpass(q, label, onProgress) {
  let last = ''
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const r = await fetch(OVERPASS, { method: 'POST', body: new URLSearchParams({ data: q }) })
      const text = await r.text()
      if (r.ok && text.trim().startsWith('{')) {
        const j = JSON.parse(text)
        if (Array.isArray(j.elements) && !j.remark) return j.elements
        last = j.remark || 'no elements'
      } else last = `HTTP ${r.status}`
    } catch (e) { last = e.message }
    onProgress?.(`${label}: เซิร์ฟเวอร์ไม่ว่าง (${last}) ลองใหม่ครั้งที่ ${attempt + 1}…`)
    await sleep(5000 * attempt)
  }
  throw new Error(`${label}: ${last}`)
}

const line = (g) => g.map((p) => [+p.lon.toFixed(5), +p.lat.toFixed(5)])

async function store(layer, feats, onProgress) {
  let n = 0
  for (let i = 0; i < feats.length; i += 300) {
    const { data, error } = await supabase.rpc('ingest_map_layer', { p_layer: layer, p_features: feats.slice(i, i + 300), p_append: i > 0 })
    if (error) throw new Error(`${layer}: ${error.message}`)
    n += data
    onProgress?.(`${layer}: บันทึก ${Math.min(i + 300, feats.length)} / ${feats.length}`)
  }
  return n
}

export async function loadOsmLayers(onProgress) {
  const byId = new Map()
  const tiles = []
  for (let lat = AREA.s; lat < AREA.n - 1e-9; lat += STEP) for (let lng = AREA.w; lng < AREA.e - 1e-9; lng += STEP) tiles.push([lat, lng])
  for (let i = 0; i < tiles.length; i++) {
    const [s, w] = tiles[i]
    const bb = `${s.toFixed(4)},${w.toFixed(4)},${Math.min(s + STEP, AREA.n).toFixed(4)},${Math.min(w + STEP, AREA.e).toFixed(4)}`
    const label = `ลำน้ำ ส่วนที่ ${i + 1}/${tiles.length}`
    onProgress?.(`${label}: กำลังดึง… (พบแล้ว ${byId.size} เส้น)`)
    for (const w of await overpass(`[out:json][timeout:180];way["waterway"~"^(river|canal|stream)$"](${bb});out geom tags;`, label, onProgress)) byId.set(w.id, w)
  }
  const ways = [...byId.values()]
  const water = ways.filter((w) => w.geometry?.length > 1).map((w) => ({
    id: `w${w.id}`, kind: w.tags?.waterway, name: w.tags?.['name:th'] || w.tags?.name || null, lines: [line(w.geometry)],
  }))
  onProgress?.('ดึงเขตอำเภอ/ตำบล…')
  const bbox = `${AREA.s},${AREA.w},${AREA.n},${AREA.e}`
  const rels = [
    ...(await overpass(`[out:json][timeout:180];rel["boundary"="administrative"]["admin_level"="6"](${bbox});out geom tags;`, 'เขตอำเภอ', onProgress)),
    ...(await overpass(`[out:json][timeout:180];rel["boundary"="administrative"]["admin_level"="8"](${bbox});out geom tags;`, 'เขตตำบล', onProgress)),
  ]
  const toFeat = (r) => ({
    id: `r${r.id}`, kind: r.tags?.admin_level, name: r.tags?.['name:th'] || r.tags?.name || null,
    lines: (r.members || []).filter((m) => m.type === 'way' && m.geometry?.length > 1 && m.role !== 'inner').map((m) => line(m.geometry)),
  })
  const out = {
    waterway: await store('waterway', water, onProgress),
    amphoe: await store('amphoe', rels.filter((r) => r.tags?.admin_level === '6').map(toFeat), onProgress),
    tambon: await store('tambon', rels.filter((r) => r.tags?.admin_level === '8').map(toFeat), onProgress),
  }
  return out
}
