// Air quality near Na Yong for the map and summary page.
// 1) Air4Thai (Pollution Control Department) monitoring stations within RADIUS_KM
// 2) Open-Meteo modelled PM2.5 / PM10 at the district centre (always available)
// Public data, deployed with verify_jwt = false and cached 20 minutes.
const CENTER = { lat: 7.56, lng: 99.71 }
const RADIUS_KM = 150
const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json', 'cache-control': 'public, max-age=1200' }

function km(lat: number, lng: number) {
  const r = Math.PI / 180, dLat = (lat - CENTER.lat) * r, dLng = (lng - CENTER.lng) * r
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat * r) * Math.cos(CENTER.lat * r) * Math.sin(dLng / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(a))
}
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null }

async function air4thai() {
  // Air4Thai's certificate chain currently fails verification; we never disable TLS checks,
  // so stations appear automatically once the server certificate is fixed.
  const urls = ['https://air4thai.pcd.go.th/services/getNewAQI_JSON.php']
  let lastErr = ''
  for (const u of urls) {
    try {
      const r = await fetch(u, { headers: { accept: 'application/json', 'user-agent': 'NaYong-EOC/1.0' }, signal: AbortSignal.timeout(15000) })
      if (!r.ok) { lastErr = `HTTP ${r.status}`; continue }
      const j = await r.json()
      const list: any[] = j?.stations ?? (Array.isArray(j) ? j : [])
      return list.map((s) => {
        const last = s.AQILast ?? s.LastUpdate ?? {}
        const lat = Number(s.lat), lng = Number(s.long ?? s.lng)
        return {
          id: String(s.stationID ?? s.id ?? ''), name: s.nameTH ?? s.nameEN ?? '', area: s.areaTH ?? s.areaEN ?? '',
          lat, lng, km: Number.isFinite(lat) && Number.isFinite(lng) ? Math.round(km(lat, lng)) : null,
          pm25: num(last?.PM25?.value), pm10: num(last?.PM10?.value), aqi: num(last?.AQI?.aqi),
          time: last?.date && last?.time ? `${last.date}T${last.time}:00+07:00` : null,
        }
      }).filter((s) => s.km != null && s.km <= RADIUS_KM).sort((a, b) => a.km! - b.km!)
    } catch (e) { lastErr = String(e) }
  }
  throw new Error(`Air4Thai: ${lastErr}`)
}

async function openMeteo() {
  const u = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${CENTER.lat}&longitude=${CENTER.lng}&current=pm2_5,pm10,us_aqi&hourly=pm2_5&forecast_days=2&timezone=Asia%2FBangkok`
  const r = await fetch(u, { signal: AbortSignal.timeout(15000) })
  if (!r.ok) throw new Error(`Open-Meteo HTTP ${r.status}`)
  const j = await r.json()
  return {
    pm25: num(j.current?.pm2_5), pm10: num(j.current?.pm10), us_aqi: num(j.current?.us_aqi),
    time: j.current?.time ? `${j.current.time}:00+07:00` : null,
    hourly: (j.hourly?.time ?? []).map((t: string, i: number) => ({ t, pm25: num(j.hourly.pm2_5[i]) })),
  }
}

// modelled PM2.5 on a 4 x 4 grid over the district, for the map layer
async function grid() {
  const lats: number[] = [], lngs: number[] = []
  for (const dy of [-0.09, -0.03, 0.03, 0.09]) for (const dx of [-0.1, -0.033, 0.033, 0.1]) {
    lats.push(+(CENTER.lat + dy).toFixed(3)); lngs.push(+(CENTER.lng + dx).toFixed(3))
  }
  const u = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats.join(',')}&longitude=${lngs.join(',')}&current=pm2_5,us_aqi&timezone=Asia%2FBangkok`
  const r = await fetch(u, { signal: AbortSignal.timeout(15000) })
  if (!r.ok) throw new Error(`Open-Meteo grid HTTP ${r.status}`)
  const j = await r.json()
  return (Array.isArray(j) ? j : [j]).map((p: any, i: number) => ({ lat: lats[i], lng: lngs[i], pm25: num(p.current?.pm2_5), us_aqi: num(p.current?.us_aqi) }))
}

Deno.serve(async () => {
  const [st, model, g] = await Promise.allSettled([air4thai(), openMeteo(), grid()])
  return new Response(JSON.stringify({
    stations: st.status === 'fulfilled' ? st.value : [],
    stations_error: st.status === 'rejected' ? String(st.reason?.message ?? st.reason) : null,
    model: model.status === 'fulfilled' ? model.value : null,
    model_error: model.status === 'rejected' ? String(model.reason?.message ?? model.reason) : null,
    grid: g.status === 'fulfilled' ? g.value : [],
    generated_at: new Date().toISOString(),
  }), { headers: cors })
})
