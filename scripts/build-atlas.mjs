// Builds the point atlas for the website: public/data/hao-atlas.json
//
//   node scripts/build-atlas.mjs      (run by `npm run data`, after build-data.mjs)
//
// Input:
//   data/hao-point-atlas.tsv  hand-placed terms (the anchors): hao_id, label, x, y, z, region, placed_by, note
//   public/data/hao.json      the ontology, from build-data.mjs
//
// Every other term is placed automatically, step by step outwards from the anchors, at the weighted
// centre of the already placed terms it is related to in the ontology:
//   part of / has part (weight 3), attached to, continuous with, adjacent to, encircles (2),
//   is a (1, only towards a hand-placed parent), and the BSPO position relations (0.5).
// Terms whose related terms are spread all over the body (general terms such as "cuticle") are left out.
// A small, fixed jitter keeps terms that share a parent from sitting on exactly the same spot.
// These positions are approximate; the anchors are the data, the rest is a first guess.
//
// Body frame: x 0 = front of the head .. 1 = apex of the metasoma; y dorsal (+) / ventral (-);
// z right side (+), 0 = midline. Paired structures are stored on the right side and mirrored on screen.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const hao = JSON.parse(readFileSync(resolve(root, 'public/data/hao.json'), 'utf8'))
const tsv = readFileSync(resolve(root, 'data/hao-point-atlas.tsv'), 'utf8').trim().split(/\r?\n/)
const head = tsv.shift().split('\t')
const REGIONS = ['head', 'antenna', 'mesosoma', 'wings', 'legs', 'metasoma']

const terms = Object.fromEntries(Object.entries(hao.terms).filter(([, t]) => !t.o))
const pos = new Map() // id -> { x, y, z, region, anchor }
for (const line of tsv) {
  const r = Object.fromEntries(line.split('\t').map((v, i) => [head[i], v]))
  if (!terms[r.hao_id]) { console.warn(`Atlas: ${r.hao_id} (${r.label}) is not a current term; skipped`); continue }
  pos.set(r.hao_id, { x: +r.x, y: +r.y, z: +r.z, region: r.region, anchor: 1 })
}

const WEIGHT = {
  'BFO:0000050': 3, 'BFO:0000051': 3,
  'RO:0002371': 2, 'RO:0002150': 2, 'RO:0002220': 2, 'AISM:0000078': 2, 'AISM:0000079': 2,
  'BSPO:0000096': 0.5, 'BSPO:0000097': 0.5, 'BSPO:0000098': 0.5, 'BSPO:0000099': 0.5,
  'BSPO:0000100': 0.5, 'BSPO:0000102': 0.5, 'AISM:0000011': 0.5, 'AISM:0000012': 0.5
}
const SYMMETRIC = new Set(['RO:0002371', 'RO:0002150', 'RO:0002220'])
const links = new Map() // id -> [[otherId, weight]]
const add = (a, b, w) => { if (a !== b && terms[a] && terms[b]) (links.get(a) || links.set(a, []).get(a)).push([b, w]) }
for (const [id, t] of Object.entries(terms)) {
  for (const [r, target] of t.r || []) {
    if (!WEIGHT[r]) continue
    add(id, target, WEIGHT[r])
    if (SYMMETRIC.has(r)) add(target, id, WEIGHT[r])
  }
  for (const parent of t.i || []) add(id, parent, -1) // "is a": used only when the parent is hand-placed
}

// a fixed pseudo-random number per id and salt, in [0, 1)
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296 }

const MAX_SPREAD = 0.2
let round = 0
for (;;) {
  const found = []
  for (const id of Object.keys(terms)) {
    if (pos.has(id)) continue
    // "is a" only counts when the parent itself is hand-placed (a general class has no place of its own)
    const near = (links.get(id) || []).filter(([o, w]) => pos.has(o) && (w > 0 || pos.get(o).anchor)).map(([o, w]) => [o, Math.abs(w)])
    if (!near.length) continue
    let W = 0, x = 0, y = 0, z = 0
    const votes = {}
    for (const [o, w] of near) {
      const p = pos.get(o)
      W += w; x += p.x * w; y += p.y * w; z += p.z * w
      votes[p.region] = (votes[p.region] || 0) + w
    }
    x /= W; y /= W; z /= W
    let spread = 0
    for (const [o, w] of near) { const p = pos.get(o); spread += w * ((p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2) }
    spread = Math.sqrt(spread / W)
    if (spread > MAX_SPREAD) continue
    const region = Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0]
    // jitter: a little offset around the centre, larger when the related terms are spread out
    const r = 0.006 + Math.min(spread, 0.06) * 0.35
    const a = hash(id + 'a') * Math.PI * 2, b = hash(id + 'b') * 2 - 1
    const midline = z < 0.012
    found.push([id, {
      x: x + r * Math.cos(a) * Math.sqrt(1 - b * b),
      y: y + r * Math.sin(a) * Math.sqrt(1 - b * b),
      z: midline ? 0 : Math.max(0.012, z + r * b * 0.6),
      region, anchor: 0
    }])
  }
  if (!found.length) break
  for (const [id, p] of found) pos.set(id, p)
  round++
}

const r3 = (v) => Math.round(v * 1000) / 1000
const points = [...pos.entries()].map(([id, p]) => [id, r3(p.x), r3(p.y), r3(p.z), REGIONS.indexOf(p.region), p.anchor])
writeFileSync(resolve(root, 'public/data/hao-atlas.json'), JSON.stringify({ regions: REGIONS, points }))
const anchors = points.filter((p) => p[5]).length
console.log(`Atlas: ${anchors} hand-placed terms, ${points.length - anchors} placed from their relations (${round} steps) → public/data/hao-atlas.json`)
