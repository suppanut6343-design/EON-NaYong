// Checks every registered house in Na Yong against GISTDA's satellite flood map (default: last 7 days).
// GISTDA publishes flood extent as map tiles (PNG). For each house we read the tile pixel under it;
// a coloured (non-transparent) pixel means water. Flooded houses are stored as small areas in
// flood_areas, which drives the red zone, the "people in flooded area" count and rescue cases.
// Needs secret GISTDA_API_KEY (free at https://api-gateway.gistda.or.th). Runs every 3 hours via pg_cron.
import { decode } from 'npm:fast-png@6'

const KEY = Deno.env.get('GISTDA_API_KEY') ?? ''
const PERIOD = Deno.env.get('GISTDA_FLOOD_PERIOD') ?? '7days'
const Z = 15            // zoom used for the pixel check (~2.4 m per pixel on 512 px tiles)
const RADIUS_PX = 2     // also count water within 2 pixels of the house point
const HALF_M = 15       // size of the stored square around a flooded house (metres, half side)

const SB_URL = Deno.env.get('SUPABASE_URL')!
const SB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const sbHeaders = { apikey: SB_KEY, authorization: `Bearer ${SB_KEY}`, 'content-type': 'application/json' }

async function rpc(fn: string, body: unknown) {
  const res = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: sbHeaders, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`${fn}: ${res.status} ${await res.text()}`)
  return res.json()
}

// Web-Mercator tile + pixel for a point (standard XYZ scheme, the same one the map uses)
function tilePixel(lat: number, lng: number, size: number) {
  const n = 2 ** Z, r = (lat * Math.PI) / 180
  const fx = ((lng + 180) / 360) * n
  const fy = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n
  const x = Math.floor(fx), y = Math.floor(fy)
  return { x, y, px: Math.floor((fx - x) * size), py: Math.floor((fy - y) * size) }
}

function square(lat: number, lng: number) {
  const dLat = HALF_M / 111320, dLng = HALF_M / (111320 * Math.cos((lat * Math.PI) / 180))
  return { type: 'Polygon', coordinates: [[[lng - dLng, lat - dLat], [lng + dLng, lat - dLat], [lng + dLng, lat + dLat], [lng - dLng, lat + dLat], [lng - dLng, lat - dLat]]] }
}

type Img = { width: number; height: number; data: Uint8Array | Uint16Array; channels: number; palette?: number[][] }
function wet(img: Img, px: number, py: number) {
  for (let dy = -RADIUS_PX; dy <= RADIUS_PX; dy++)
    for (let dx = -RADIUS_PX; dx <= RADIUS_PX; dx++) {
      const x = px + dx, y = py + dy
      if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue
      const i = y * img.width + x
      if (img.palette) {
        const p = img.palette[img.data[i]]
        if (p && p.length > 3 && p[3] > 0) return true // only trust palettes that carry transparency
      } else if (img.channels === 4 || img.channels === 2) {
        if (img.data[i * img.channels + img.channels - 1] > 0) return true
      } else return false // no alpha channel: cannot tell water from background, never mark as flooded
    }
  return false
}

Deno.serve(async () => {
  if (!KEY) {
    await rpc('log_ingest_error', { p_source: 'GISTDA', p_message: 'ยังไม่ได้ตั้งค่า GISTDA_API_KEY' }).catch(() => {})
    return Response.json({ ok: false, error: 'GISTDA_API_KEY not set' }, { status: 400 })
  }
  try {
    const res = await fetch(`${SB_URL}/rest/v1/vulnerable_people?select=lat,lng&active=eq.true&lat=not.is.null&lng=not.is.null`, { headers: sbHeaders })
    if (!res.ok) throw new Error(`อ่านพิกัดบ้านไม่ได้: ${res.status}`)
    const houses: { lat: number; lng: number }[] = await res.json()

    // group houses by tile (512 px tiles; recomputed with the real size after the first decode)
    const byTile = new Map<string, { lat: number; lng: number }[]>()
    for (const h of houses) {
      const t = tilePixel(h.lat, h.lng, 512)
      const k = `${t.x}/${t.y}`
      byTile.set(k, [...(byTile.get(k) ?? []), h])
    }

    const geoms: any[] = []
    let failed = 0, lastErr = ''
    const keys = [...byTile.keys()]
    for (let i = 0; i < keys.length; i += 6) {
      await Promise.all(keys.slice(i, i + 6).map(async (k) => {
        try {
          const r = await fetch(`https://api-gateway.gistda.or.th/api/2.0/resources/maps/flood/${PERIOD}/tms/${Z}/${k}?api_key=${encodeURIComponent(KEY)}`)
          if (!r.ok) { failed++; lastErr = `HTTP ${r.status}`; return }
          const img = decode(new Uint8Array(await r.arrayBuffer())) as unknown as Img
          for (const h of byTile.get(k)!) {
            const t = tilePixel(h.lat, h.lng, img.width)
            if (wet(img, t.px, t.py)) geoms.push({ geometry: square(h.lat, h.lng) })
          }
        } catch (e) { failed++; lastErr = String(e) }
      }))
    }
    if (keys.length && failed === keys.length) throw new Error(`อ่านแผนที่น้ำท่วมไม่ได้ (${lastErr})`)
    const msg = `แผนที่น้ำท่วม ${PERIOD}: ตรวจ ${houses.length} บ้าน (${keys.length} แผ่นภาพ) พบในพื้นที่น้ำท่วม ${geoms.length} บ้าน` +
      (failed ? `, อ่านไม่ได้ ${failed} แผ่น (${lastErr})` : '')
    const out = await rpc('ingest_flood', { p_source: 'GISTDA', p_geoms: geoms, p_message: msg })
    return Response.json({ ok: true, houses: houses.length, tiles: keys.length, flooded: geoms.length, failed, ...out })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    await rpc('log_ingest_error', { p_source: 'GISTDA', p_message: msg }).catch(() => {})
    return Response.json({ ok: false, error: msg }, { status: 500 })
  }
})
