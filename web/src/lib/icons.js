import L from 'leaflet'

// Original pin / badge icons drawn as inline SVG (no external images)
const pinSvg = (fill, glyph, ring = '#fff') => `
<svg xmlns="http://www.w3.org/2000/svg" width="34" height="44" viewBox="0 0 34 44">
  <path d="M17 43c-1-1.8-14-16-14-26a14 14 0 1 1 28 0c0 10-13 24.2-14 26z" fill="${fill}" stroke="${ring}" stroke-width="2"/>
  <text x="17" y="22" text-anchor="middle" font-size="15" font-family="Segoe UI Emoji,Apple Color Emoji,Noto Color Emoji,sans-serif">${glyph}</text>
</svg>`

const cache = new Map()
export function pin(fill, glyph, extraClass = '') {
  const k = fill + glyph + extraClass
  if (!cache.has(k)) {
    cache.set(k, L.divIcon({
      className: `eoc-pin ${extraClass}`, html: pinSvg(fill, glyph), iconSize: [34, 44], iconAnchor: [17, 43], popupAnchor: [0, -38],
    }))
  }
  return cache.get(k)
}

export function badge(text, bg, fg = '#fff', extraClass = '') {
  return L.divIcon({
    className: `eoc-badge ${extraClass}`,
    html: `<span style="background:${bg};color:${fg}">${text}</span>`,
    iconSize: null, iconAnchor: [0, 0],
  })
}

export function dot(fill, size = 12, extraClass = '') {
  return L.divIcon({
    className: `eoc-dot ${extraClass}`,
    html: `<span style="width:${size}px;height:${size}px;background:${fill}"></span>`,
    iconSize: [size, size], iconAnchor: [size / 2, size / 2],
  })
}

export const STATUS_COLOR = { 'วิกฤต': '#dc2626', 'เฝ้าระวัง': '#eab308', 'ปกติ': '#0284c7', 'ข้อมูลเก่า': '#94a3b8', 'ไม่มีข้อมูล': '#94a3b8' }

// facility types -> colour + glyph
export const FACILITY_STYLE = {
  'สสจ.': ['#7c3aed', '🏛️'],
  'สสอ.': ['#0891b2', '🏢'],
  'รพ.': ['#dc2626', '🏥'],
  'รพ.สต.': ['#16a34a', '⚕️'],
  'ศสช.': ['#16a34a', '⚕️'],
  'เอกชน': ['#f59e0b', '🏨'],
}
export const facilityKey = (type) => (['รพ.สต.', 'ศสช.'].includes(type) ? 'รพ.สต.' : FACILITY_STYLE[type] ? type : 'อื่น ๆ')

// rain intensity (mm / 24 h) colours, Thai Meteorological Department bands
export function rainColor(mm) {
  if (mm == null) return '#94a3b8'
  if (mm > 90) return '#7f1d1d'
  if (mm > 35) return '#dc2626'
  if (mm > 10) return '#f59e0b'
  if (mm > 0.1) return '#38bdf8'
  return '#cbd5e1'
}
