/**
 * Procedural rose artwork (SVG strings). One generator feeds both the bouquet
 * sprites (stage 3) and the interactive close-up (stage 4), so the rose the
 * visitor picks is exactly the rose she then sees up close.
 */
export interface RosePalette {
  c0: string // light rim
  c1: string // mid tone
  c2: string // deep base
  edge: string
}

export const PALETTES: RosePalette[] = [
  { c0: '#ff7a98', c1: '#d81f4f', c2: '#6f0826', edge: '#4a0518' },
  { c0: '#ffbfd0', c1: '#f0668f', c2: '#9d1448', edge: '#5e0a2c' },
  { c0: '#ffe6ea', c1: '#f6a3ba', c2: '#bf3f6a', edge: '#6e1a38' },
  { c0: '#ec5670', c1: '#a50f33', c2: '#52041a', edge: '#33020f' },
  { c0: '#ffb09a', c1: '#f2557a', c2: '#951846', edge: '#561029' },
]

const R = 92
const LOBE = 'M0 -0.9 C0.32 -1.14 0.96 -0.92 1 -0.2 C1.04 0.5 0.55 1 0 1 C-0.55 1 -1.04 0.5 -1 -0.2 C-0.96 -0.92 -0.32 -1.14 0 -0.9Z'
const RIM = 'M-0.82 -0.62 C-0.58 -1.02 -0.22 -1.1 0 -0.92 C0.22 -1.1 0.58 -1.02 0.82 -0.62'

const LAYERS = [
  { n: 5, d: 0.52, r: 0.5, rot: 0 },
  { n: 5, d: 0.38, r: 0.41, rot: 36 },
  { n: 4, d: 0.24, r: 0.32, rot: 18 },
  { n: 3, d: 0.11, r: 0.21, rot: 52 },
]

/** Deterministic pseudo-random in [0,1) so a rose always looks identical. */
function rnd(seed: number) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

function defs(uid: string, p: RosePalette) {
  const g = (i: number, a: string, b: string, cy = 0.86) =>
    `<radialGradient id="${uid}g${i}" cx="0.5" cy="${cy}" r="0.95"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`
  return g(0, p.c1, p.c0) + g(1, p.c2, p.c1) + g(2, p.c2, p.c1, 0.9) + g(3, p.c2, p.c1, 0.95)
}

/** Petal groups: `<g data-petal=k>` (animatable) → `<g transform>` (placement) → paths. */
function petals(uid: string, p: RosePalette) {
  let out = ''
  let k = 0
  LAYERS.forEach((L, li) => {
    for (let i = 0; i < L.n; i++) {
      const j = rnd(k + 1)
      const a = L.rot + (i * 360) / L.n + (j - 0.5) * 16
      const s = L.r * R * (0.94 + rnd(k + 9) * 0.12)
      const d = L.d * R * (0.96 + rnd(k + 5) * 0.08)
      out +=
        `<g class="rx-petal" data-petal="${k}" data-layer="${li}"><g transform="rotate(${a.toFixed(1)}) translate(0 ${-d.toFixed(1)}) scale(${s.toFixed(1)})">` +
        `<path d="${LOBE}" fill="url(#${uid}g${li})" stroke="${p.edge}" stroke-opacity=".5" stroke-width="1.1" vector-effect="non-scaling-stroke"/>` +
        `<path d="${RIM}" fill="none" stroke="${p.c0}" stroke-opacity="${li === 0 ? 0.55 : 0.4}" stroke-width="1.8" stroke-linecap="round" vector-effect="non-scaling-stroke"/>` +
        `</g></g>`
      k++
    }
  })
  const core = `<path d="M-2 1 a3 3 0 1 1 6 0 a6.5 6.5 0 1 1 -13 0 a10 10 0 1 1 20 -1" fill="none" stroke="${p.c0}" stroke-opacity=".5" stroke-width="1.4" stroke-linecap="round"/>`
  return out + core
}

/** Self-contained head-only SVG (for <img> use). */
export function roseHeadSVG(p: RosePalette) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-100 -100 200 200"><defs>${defs('h', p)}</defs>${petals('h', p)}</svg>`
}

/** Inline markup for the interactive close-up (ids are prefixed, no outer <svg>). */
export function roseInline(uid: string, p: RosePalette) {
  return `<defs>${defs(uid, p)}</defs>${petals(uid, p)}`
}

/** Rose on a stem with leaves, for the bouquet. Head centre is at (100,100). */
export function roseSpriteSVG(p: RosePalette, stem: number) {
  const H = 200 + stem
  const y0 = 184
  const leaf = (y: number, dir: number) =>
    `<path d="M100 ${y} C${100 + dir * 18} ${y - 26} ${100 + dir * 52} ${y - 30} ${100 + dir * 62} ${y - 52} C${100 + dir * 40} ${y - 6} ${100 + dir * 22} ${y + 4} 100 ${y}Z" fill="url(#lf)" stroke="#1f4a24" stroke-opacity=".5" stroke-width="1"/>`
  const sepal = (a: number) =>
    `<path transform="rotate(${a} 100 ${y0 - 4})" d="M100 ${y0 - 6} C94 ${y0 + 6} 96 ${y0 + 20} 100 ${y0 + 26} C104 ${y0 + 20} 106 ${y0 + 6} 100 ${y0 - 6}Z" fill="#3c7a3e" stroke="#1f4a24" stroke-opacity=".5" stroke-width="1"/>`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 ${H}">` +
    `<defs>${defs('s', p)}<linearGradient id="lf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5fa152"/><stop offset="1" stop-color="#2c6a33"/></linearGradient>` +
    `<linearGradient id="st" x1="0" x2="1"><stop offset="0" stop-color="#2f6a34"/><stop offset=".5" stop-color="#5a9a4c"/><stop offset="1" stop-color="#2b6330"/></linearGradient></defs>` +
    `<path d="M100 ${y0} C95 ${y0 + stem * 0.35} 106 ${y0 + stem * 0.7} 100 ${H - 2}" fill="none" stroke="url(#st)" stroke-width="7" stroke-linecap="round"/>` +
    leaf(y0 + stem * 0.42, -1) +
    leaf(y0 + stem * 0.66, 1) +
    sepal(-28) + sepal(28) + sepal(0) +
    `<g transform="translate(100 100)">${petals('s', p)}</g></svg>`
  )
}

export const toDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

/** A single loose petal shape, used for floating particles. */
export const PETAL_PATH = 'M0 -1 C0.55 -0.9 0.95 -0.3 0.8 0.3 C0.65 0.85 0.2 1.1 0 1.1 C-0.2 1.1 -0.65 0.85 -0.8 0.3 C-0.95 -0.3 -0.55 -0.9 0 -1Z'
