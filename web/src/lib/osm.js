// Load waterways and administrative boundaries from OpenStreetMap (Overpass API) in the admin's
// browser and save them to the database. Data © OpenStreetMap contributors, ODbL.
// OSM draws waterway lines in the direction the water flows: line direction = flow direction.
import { supabase } from './supabase'

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
const BBOX = '7.25,99.35,7.90,100.00' // south,west,north,east: Na Yong with the Trang river basin around it

async function overpass(q) {
  const errs = []
  for (const u of OVERPASS) {
    try {
      const r = await fetch(u, { method: 'POST', body: new URLSearchParams({ data: q }) })
      const j = await r.json()
      if (Array.isArray(j.elements)) return j.elements
      errs.push(`${u}: ${j.remark || j.error || r.status}`)
    } catch (e) { errs.push(`${u}: ${e.message}`) }
  }
  throw new Error(errs.join(' | '))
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
  onProgress?.('ดึงลำน้ำจาก OpenStreetMap…')
  const ways = await overpass(`[out:json][timeout:90];way["waterway"~"^(river|canal|stream)$"](${BBOX});out geom tags;`)
  const water = ways.filter((w) => w.geometry?.length > 1).map((w) => ({
    id: `w${w.id}`, kind: w.tags?.waterway, name: w.tags?.['name:th'] || w.tags?.name || null, lines: [line(w.geometry)],
  }))
  onProgress?.('ดึงเขตอำเภอ/ตำบลจาก OpenStreetMap…')
  const rels = await overpass(`[out:json][timeout:90];rel["boundary"="administrative"]["admin_level"~"^(6|8)$"](${BBOX});out geom tags;`)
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
