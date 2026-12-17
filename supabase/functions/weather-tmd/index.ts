// Thai Meteorological Department (data.tmd.go.th, open data API):
//  - 7-day forecast for Trang province (WeatherForecast7Days)
//  - current weather warnings / storm announcements (WeatherWarningNews)
// Public data; deployed with verify_jwt = false. Results are kept in memory for 30 minutes
// so page loads don't hit TMD each time (the 7-day file is ~350 KB for the whole country).
const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json', 'cache-control': 'public, max-age=900' }
const TMD = 'https://data.tmd.go.th/api'
// TMD's public example credentials, published on data.tmd.go.th/api/index1.php; override with secrets if TMD issues our own
const UID = Deno.env.get('TMD_UID') ?? 'api'
const UKEY = Deno.env.get('TMD_UKEY') ?? 'api12345'
const TTL = 30 * 60 * 1000
let cache: { at: number; body: string } | null = null

const ent = (s: string) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const tag = (xml: string, name: string) => { const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`)); return m ? ent(m[1]).trim() : null }
const all = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'g'))].map((m) => m[1])
const num = (v: string | null) => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) ? n : null }

async function get(path: string) {
  const r = await fetch(`${TMD}/${path}?uid=${UID}&ukey=${UKEY}`, { headers: { 'user-agent': 'NaYong-EOC/1.0' }, signal: AbortSignal.timeout(20000) })
  if (!r.ok) throw new Error(`TMD ${path} HTTP ${r.status}`)
  return await r.text()
}

async function forecast() {
  const xml = await get('WeatherForecast7Days/v2/')
  const prov = all(xml, 'Province').find((p) => tag(p, 'ProvinceNameEnglish') === 'Trang')
  if (!prov) throw new Error('ไม่พบจังหวัดตรังในพยากรณ์ 7 วัน')
  // each day is a run of sibling tags starting at <ForecastDate>
  const days = prov.split('<ForecastDate>').slice(1).map((chunk) => {
    const c = '<ForecastDate>' + chunk
    const [d, m, y] = (tag(c, 'ForecastDate') ?? '').split('/')
    return {
      date: y ? `${y}-${m}-${d}` : null,
      tmax: num(tag(c, 'MaximumTemperature')), tmin: num(tag(c, 'MinimumTemperature')),
      wind_dir: num(tag(c, 'WindDirection')), wind_kt: num(tag(c, 'WindSpeed')),
      rain_pct: num(tag(c, 'PercentRainCover')),
      desc: tag(c, 'DescriptionThai'), desc_en: tag(c, 'DescriptionEnglish'),
      temp: tag(c, 'TemperatureThai'), wave: tag(c, 'WaveHeightThai'),
    }
  }).filter((x) => x.date).sort((a, b) => a.date!.localeCompare(b.date!))
  return { province: 'ตรัง', issued: tag(xml, 'LastBuildDate'), days }
}

async function warnings() {
  const xml = await get('WeatherWarningNews/v2/')
  const list = all(xml, 'Warning').map((w) => ({
    no: tag(w, 'IssueNo'), title: tag(w, 'TitleThai'), headline: tag(w, 'HeadlineThai'),
    description: tag(w, 'DescriptionThai'),
    start: tag(w, 'EffectStartDate'), end: tag(w, 'EffectEndDate'), announced: tag(w, 'AnnounceDate'),
    url: tag(w, 'WebUrlThai'),
  }))
  const now = Date.now()
  return list.map((w) => {
    const text = `${w.title ?? ''} ${w.headline ?? ''} ${w.description ?? ''}`
    const end = w.end ? Date.parse(w.end.replace(' ', 'T') + '+07:00') : NaN
    return {
      ...w,
      active: !Number.isFinite(end) || end >= now,
      // mentions Trang, the south's west (Andaman) coast, or the south as a whole => relevant to Na Yong
      relevant: /ตรัง|ภาคใต้ฝั่งตะวันตก|ฝั่งอันดามัน|ทะเลอันดามัน/.test(text) || /ภาคใต้(?!ฝั่งตะวันออก)/.test(text),
    }
  })
}

Deno.serve(async () => {
  if (cache && Date.now() - cache.at < TTL) return new Response(cache.body, { headers: cors })
  const [f, w] = await Promise.allSettled([forecast(), warnings()])
  const body = JSON.stringify({
    forecast: f.status === 'fulfilled' ? f.value : null,
    forecast_error: f.status === 'rejected' ? String(f.reason?.message ?? f.reason) : null,
    warnings: w.status === 'fulfilled' ? w.value : [],
    warnings_error: w.status === 'rejected' ? String(w.reason?.message ?? w.reason) : null,
    source: 'กรมอุตุนิยมวิทยา (data.tmd.go.th)',
    generated_at: new Date().toISOString(),
  })
  if (f.status === 'fulfilled') cache = { at: Date.now(), body }
  return new Response(body, { headers: cors })
})
