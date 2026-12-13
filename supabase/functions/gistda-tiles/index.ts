// Proxies GISTDA flood map tiles so the API key stays on the server.
// GET /functions/v1/gistda-tiles/{1day|3days|7days|30days}/{z}/{x}/{y}
// Deployed with verify_jwt = false because map tiles are plain <img> requests.
const KEY = Deno.env.get('GISTDA_API_KEY') ?? ''
const PERIODS = new Set(['1day', '3days', '7days', '30days'])

Deno.serve(async (req) => {
  const cors = { 'access-control-allow-origin': '*' }
  const m = new URL(req.url).pathname.match(/gistda-tiles\/(\w+)\/(\d{1,2})\/(\d+)\/(\d+)/)
  if (!m || !PERIODS.has(m[1])) return new Response('bad tile path', { status: 400, headers: cors })
  const [, period, z, x, y] = m
  if (+z < 5 || +z > 18) return new Response('zoom out of range', { status: 400, headers: cors })
  if (!KEY) return new Response('GISTDA_API_KEY not set', { status: 503, headers: cors })
  const r = await fetch(`https://api-gateway.gistda.or.th/api/2.0/resources/maps/flood/${period}/tms/${z}/${x}/${y}?api_key=${encodeURIComponent(KEY)}`)
  if (!r.ok) return new Response(`GISTDA ${r.status}`, { status: 502, headers: cors })
  return new Response(r.body, {
    headers: { ...cors, 'content-type': r.headers.get('content-type') ?? 'image/png', 'cache-control': 'public, max-age=1800' },
  })
})
