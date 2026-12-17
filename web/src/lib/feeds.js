// Live public feeds that are not stored in the database (fetched on demand, refreshed on a timer)
import { useEffect, useState } from 'react'

const SB = import.meta.env.VITE_SUPABASE_URL
const cache = {}

function useFeed(key, url, everyMs) {
  const [d, setD] = useState(cache[key] || null)
  useEffect(() => {
    let alive = true
    const load = () => fetch(url).then((r) => r.json()).then((j) => { cache[key] = j; if (alive) setD(j) })
      .catch((e) => { if (alive && !cache[key]) setD({ error: e.message }) })
    if (!cache[key]) load()
    const t = setInterval(load, everyMs)
    return () => { alive = false; clearInterval(t) }
  }, [key, url, everyMs])
  return d
}

// Thai Meteorological Department: 7-day forecast for Trang + weather warnings (edge function, 30-min cache)
export const useTmd = () => useFeed('tmd', `${SB}/functions/v1/weather-tmd`, 30 * 60 * 1000)

// Department of Water Resources EWS stations in Na Yong (Cloudflare Worker route on this site, 5-min cache)
export const useEws = () => useFeed('ews', './api/ews', 5 * 60 * 1000)

// static GeoJSON shipped with the site (public/layers)
export function useStaticLayer(name) {
  const [d, setD] = useState(cache[`l:${name}`] || null)
  useEffect(() => {
    if (cache[`l:${name}`]) return
    fetch(`./layers/${name}.geojson`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) { cache[`l:${name}`] = j; setD(j) } }).catch(() => {})
  }, [name])
  return d
}
