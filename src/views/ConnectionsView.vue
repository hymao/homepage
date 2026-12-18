<template>
  <nav
    class="crumbs"
    aria-label="Where this page sits"
  >
    <RouterLink to="/">Home</RouterLink>
  </nav>
  <h1 class="page-title">Connections between ontologies</h1>
  <p class="lede">
    HAO is not built alone: most of its terms are kinds of terms from wider ontologies, like the Insect
    Skeleto-Muscular ontology (AISM) for all insects, Uberon for all animals, and CARO and BFO at the most general
    level. Four ways to see how they connect, from the current release ({{ hao.release || 'release' }},
    {{ hao.version }}).
  </p>

  <div
    class="ont-legend"
    aria-label="Ontologies"
  >
    <span
      v-for="o in ontologies"
      :key="o.key"
      :style="{ '--c': o.color }"
      :title="o.name"
    ><i />{{ o.key }} <small>{{ nf(o.terms) }}</small></span>
  </div>

  <!-- 1. Flow: "is a" links from the specific to the general -->
  <section class="viz">
    <h2 class="sec">1 · From Hymenoptera to all life: the "is a" flow</h2>
    <p class="muted small">
      Each ribbon is a set of terms that are a kind of a term in another ontology; its width is the number of
      links. Read from left (most specific) to right (most general). Hover a ribbon for examples, click it to list
      them.
    </p>
    <div class="card flowcard">
      <svg
        :viewBox="`0 0 ${FW} ${FH}`"
        class="flow"
        role="img"
        aria-label="Flow of is-a links between ontologies"
      >
        <g>
          <path
            v-for="l in flow.links"
            :key="l.key"
            :d="l.d"
            :class="['ribbon', { dim: flowHover && flowHover !== l.key, on: flowPick === l.key }]"
            :style="{ '--c': l.color }"
            @mouseenter="flowHover = l.key"
            @mouseleave="flowHover = null"
            @click="flowPick = flowPick === l.key ? null : l.key"
          ><title>{{ l.from }} → {{ l.to }}: {{ nf(l.n) }} "is a" links</title></path>
        </g>
        <g>
          <g
            v-for="n in flow.nodes"
            :key="n.key"
          >
            <rect
              :x="n.x"
              :y="n.y"
              :width="NW"
              :height="n.h"
              rx="3"
              :style="{ fill: n.color }"
            />
            <text
              :x="n.col === 0 ? n.x - 8 : n.x + NW + 8"
              :y="n.y + n.h / 2"
              :text-anchor="n.col === 0 ? 'end' : 'start'"
              class="nlabel"
            ><tspan font-weight="700">{{ n.key }}</tspan><tspan
              v-if="n.h > 24"
              :x="n.col === 0 ? n.x - 8 : n.x + NW + 8"
              dy="15"
              class="nsub"
            >{{ n.name }}</tspan><tspan
              v-else
              class="nsub"
            > · {{ n.name }}</tspan><title>{{ n.name }}</title></text>
          </g>
        </g>
        <g class="cols">
          <text
            v-for="(c, i) in COLUMNS"
            :key="c"
            :x="colX(i) + NW / 2"
            :y="FH - 6"
            text-anchor="middle"
          >{{ c }}</text>
        </g>
      </svg>
      <div
        v-if="flowInfo"
        class="flowinfo"
      >
        <b>{{ flowInfo.from }} → {{ flowInfo.to }}</b> · {{ nf(flowInfo.n) }} links
        <ul>
          <li
            v-for="[a, b] in flowInfo.examples"
            :key="a + b"
          >
            <RouterLink :to="termPath(a)">{{ termName(a) }}</RouterLink>
            <span class="muted"> is a </span>
            <RouterLink :to="termPath(b)">{{ termName(b) }}</RouterLink>
          </li>
        </ul>
        <p
          v-if="flowInfo.more"
          class="muted small"
        >…and {{ nf(flowInfo.more) }} more.</p>
      </div>
    </div>
  </section>

  <!-- 2. Galaxy: the whole ontology at once, in 3D -->
  <section class="viz">
    <h2 class="sec">2 · The whole ontology at once</h2>
    <p class="muted small">
      Every term is a star, coloured by its ontology; stars sit near what they are a kind of, so families form
      arms, and faint threads are the "is a" links. A picture of the overall structure rather than a chart.
    </p>
    <OntologyGalaxy :colors="galaxyColors" />
  </section>

  <!-- 3. Ladder: one term's ancestry across ontologies -->
  <section class="viz">
    <h2 class="sec">3 · One term, all the way up</h2>
    <p class="muted small">
      Pick a term to see what it is a kind of, step by step, and which ontology each step comes from.
    </p>
    <div class="card">
      <div class="picker">
        <input
          v-model="pickQuery"
          type="search"
          placeholder="Type a term, e.g. mesoscutum"
          autocomplete="off"
          aria-label="Term"
        >
        <div
          v-if="pickResults.length"
          class="results"
        >
          <button
            v-for="r in pickResults"
            :key="r.id"
            type="button"
            @click="pickTerm(r.id)"
          >
            {{ r.label }} <small>{{ r.id }}</small>
          </button>
        </div>
      </div>
      <ol class="ladder">
        <li
          v-for="(level, i) in ladder"
          :key="i"
          :style="{ '--d': `${i * 90}ms` }"
        >
          <span class="step">{{ i === 0 ? 'term' : `${i} up` }}</span>
          <div class="chips">
            <RouterLink
              v-for="id in level"
              :key="id"
              :to="termPath(id)"
              class="lchip"
              :style="{ '--c': colorOf(id) }"
            >
              <i />{{ termName(id) }} <small>{{ id.split(':')[0] }}</small>
            </RouterLink>
          </div>
        </li>
      </ol>
      <p class="muted small">
        Examples:
        <button
          v-for="e in EXAMPLES"
          :key="e"
          type="button"
          class="linklike"
          @click="pickTerm(e)"
        >{{ termName(e) }}</button>
      </p>
    </div>
  </section>

  <!-- 4. Chord: every link between ontologies -->
  <section class="viz">
    <h2 class="sec">4 · Everything that links them</h2>
    <p class="muted small">
      Around the circle, each ontology; the bands join ontologies that point to each other, by "is a" and by
      relations such as part of, quality or position. Hover an ontology or a band.
    </p>
    <div class="card chordcard">
      <svg
        :viewBox="`${-CR - 70} ${-CR - 40} ${2 * CR + 140} ${2 * CR + 80}`"
        class="chord"
        role="img"
        aria-label="Chord diagram of links between ontologies"
        @mouseleave="chordHover = null"
      >
        <g :style="{ transform: `rotate(${spin}deg)`, transition: 'transform 1.2s cubic-bezier(.2,.8,.2,1)' }">
          <path
            v-for="b in chord.bands"
            :key="b.key"
            :d="b.d"
            :class="['band', { dim: chordHover && !b.keys.includes(chordHover) && chordHover !== b.key }]"
            :style="{ '--c': b.color }"
            @mouseenter="chordHover = b.key"
          ><title>{{ b.title }}</title></path>
          <g
            v-for="a in chord.arcs"
            :key="a.key"
            @mouseenter="chordHover = a.key"
          >
            <path
              :d="a.d"
              :style="{ fill: a.color }"
              class="arc"
            />
            <text
              :transform="a.labelT"
              :text-anchor="a.anchor"
              class="clabel"
            >{{ a.key }}</text>
          </g>
        </g>
      </svg>
      <div class="chordinfo">
        <template v-if="chordInfo">
          <b>{{ chordInfo.title }}</b>
          <ul>
            <li
              v-for="r in chordInfo.rows"
              :key="r[0]"
            >{{ r[0] }}: {{ nf(r[1]) }}</li>
          </ul>
        </template>
        <p
          v-else
          class="muted small"
        >Hover the circle to read the numbers.</p>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { hao, relationName, search, termName, termPath } from '../lib/hao.js'
import OntologyGalaxy from '../components/OntologyGalaxy.vue'

const nf = (n) => n.toLocaleString('en-US')
const ONT = {
  HAO: { name: 'Hymenoptera Anatomy Ontology', color: 'var(--accent)' },
  AISM: { name: 'Insect Skeleto-Muscular', color: 'var(--map-1)' },
  UBERON: { name: 'Uberon (animals)', color: 'var(--map-3)' },
  CARO: { name: 'Common Anatomy Reference', color: 'var(--map-2)' },
  BFO: { name: 'Basic Formal Ontology', color: 'var(--muted)' },
  BSPO: { name: 'Spatial (positions)', color: '#8e6cc7' },
  PATO: { name: 'Qualities (PATO)', color: '#c2457a' },
  CL: { name: 'Cell types', color: '#5a8f29' },
  PR: { name: 'Proteins', color: '#a07d3b' }
}
const pre = (id) => id.split(':')[0]
const galaxyColors = Object.fromEntries(Object.entries(ONT).map(([k, o]) => [k, o.color]))
const colorOf = (id) => ONT[pre(id)]?.color || 'var(--muted)'
const current = computed(() => Object.entries(hao.value.terms).filter(([id, t]) => !t.o && ONT[pre(id)]))

const ontologies = computed(() => {
  const n = {}
  for (const [id] of current.value) n[pre(id)] = (n[pre(id)] || 0) + 1
  return Object.keys(ONT).filter((k) => n[k]).map((k) => ({ key: k, ...ONT[k], terms: n[k] }))
})

// every "is a" link that crosses from one ontology to another
const isaLinks = computed(() => {
  const out = {}
  for (const [id, t] of current.value) {
    for (const p of t.i || []) {
      if (!ONT[pre(p)] || pre(p) === pre(id) || hao.value.terms[p]?.o) continue
      const k = `${pre(id)}>${pre(p)}`
      ;(out[k] ||= []).push([id, p])
    }
  }
  return out
})

// ── 1. flow ─────────────────────────────────────────────────────────────────
const FW = 960, FH = 470, NW = 16
const COLUMNS = ['Hymenoptera', 'insects', 'animals & more', 'everything']
const LEVEL = { HAO: 0, AISM: 1, UBERON: 2, BSPO: 2, PATO: 2, CL: 2, PR: 2, CARO: 3, BFO: 3 }
const colX = (i) => 250 + i * ((FW - 440) / 3)
const flowHover = ref(null)
const flowPick = ref(null)
const flow = computed(() => {
  const links = Object.entries(isaLinks.value).map(([k, pairs]) => {
    const [a, b] = k.split('>')
    return { key: k, from: a, to: b, n: pairs.length, pairs }
  }).filter((l) => LEVEL[l.from] < LEVEL[l.to])
  const used = new Set(links.flatMap((l) => [l.from, l.to]))
  const value = {}
  for (const k of used) {
    const out = links.filter((l) => l.from === k).reduce((s, l) => s + l.n, 0)
    const inn = links.filter((l) => l.to === k).reduce((s, l) => s + l.n, 0)
    value[k] = Math.max(out, inn)
  }
  // scale: the fullest column fits the height
  const cols = [0, 1, 2, 3].map((c) => [...used].filter((k) => LEVEL[k] === c).sort((a, b) => value[b] - value[a]))
  const GAP = 26, top = 20, avail = FH - 60
  const scale = Math.min(...cols.filter((c) => c.length).map((c) => (avail - GAP * (c.length - 1)) / c.reduce((s, k) => s + value[k], 0)))
  const nodes = {}
  cols.forEach((c, ci) => {
    const total = c.reduce((s, k) => s + Math.max(value[k] * scale, 4), 0) + GAP * (c.length - 1)
    let y = top + (avail - total) / 2
    for (const k of c) {
      const h = Math.max(value[k] * scale, 4)
      nodes[k] = { key: k, name: ONT[k].name, color: ONT[k].color, col: ci, x: colX(ci), y, h, outY: y, inY: y }
      y += h + GAP
    }
  })
  const drawn = links.sort((a, b) => LEVEL[a.to] - LEVEL[b.to] || b.n - a.n).map((l) => {
    const s = nodes[l.from], t = nodes[l.to], w = Math.max(l.n * scale, 1.5)
    const y0 = s.outY, y1 = t.inY
    s.outY += w; t.inY += w
    const x0 = s.x + NW, x1 = t.x, mx = (x0 + x1) / 2
    const d = `M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1} L${x1},${y1 + w} C${mx},${y1 + w} ${mx},${y0 + w} ${x0},${y0 + w} Z`
    return { ...l, d, color: ONT[l.from].color }
  })
  return { nodes: Object.values(nodes), links: drawn }
})
const flowInfo = computed(() => {
  const k = flowPick.value || flowHover.value
  const l = k && flow.value.links.find((x) => x.key === k)
  if (!l) return null
  const n = flowPick.value === k ? 40 : 6
  return { from: l.from, to: l.to, n: l.n, examples: l.pairs.slice(0, n), more: Math.max(0, l.pairs.length - n) }
})

// ── 2. ladder ───────────────────────────────────────────────────────────────
const EXAMPLES = ['HAO:0000575', 'HAO:0001994', 'HAO:0000217', 'HAO:0000343', 'HAO:0000679']
const picked = ref('HAO:0000575')
const pickQuery = ref('')
const pickResults = computed(() => (pickQuery.value.trim().length < 2 ? [] : search(pickQuery.value, 8)))
function pickTerm(id) { picked.value = id; pickQuery.value = '' }
const ladder = computed(() => {
  const levels = [[picked.value]]
  const seen = new Set(levels[0])
  for (let i = 0; i < 14; i++) {
    const next = []
    for (const id of levels[levels.length - 1]) {
      for (const p of hao.value.terms[id]?.i || []) {
        if (seen.has(p) || !hao.value.terms[p]) continue
        seen.add(p); next.push(p)
      }
    }
    if (!next.length) break
    levels.push(next)
  }
  return levels
})

// ── 3. chord ────────────────────────────────────────────────────────────────
const CR = 230
const chordHover = ref(null)
const spin = ref(-90)
const chord = computed(() => {
  const pairs = {} // "A|B" (sorted) -> { kind: count }
  const add = (a, b, kind) => {
    if (a === b || !ONT[a] || !ONT[b]) return
    const k = [a, b].sort().join('|')
    const m = (pairs[k] ||= {})
    m[kind] = (m[kind] || 0) + 1
  }
  for (const [id, t] of current.value) {
    for (const p of t.i || []) add(pre(id), pre(p), 'is a')
    for (const [r, x] of t.r || []) add(pre(id), pre(x), relationName(r))
  }
  const totals = {}
  for (const [k, m] of Object.entries(pairs)) {
    const n = Object.values(m).reduce((s, v) => s + v, 0)
    for (const o of k.split('|')) totals[o] = (totals[o] || 0) + n
  }
  const keys = Object.keys(ONT).filter((k) => totals[k])
  // arc sizes: square root of the totals, so small ontologies stay visible
  const sz = Object.fromEntries(keys.map((k) => [k, Math.sqrt(totals[k])]))
  const sum = keys.reduce((s, k) => s + sz[k], 0)
  const pad = 0.05, span = 2 * Math.PI - pad * keys.length
  let a = 0
  const arcs = {}
  for (const k of keys) {
    const da = (sz[k] / sum) * span
    arcs[k] = { key: k, a0: a, a1: a + da, cur: a, color: ONT[k].color }
    a += da + pad
  }
  const P = (ang, r) => [Math.cos(ang - Math.PI / 2) * r, Math.sin(ang - Math.PI / 2) * r]
  const arcPath = (a0, a1, r0, r1) => {
    const [x0, y0] = P(a0, r1), [x1, y1] = P(a1, r1), [x2, y2] = P(a1, r0), [x3, y3] = P(a0, r0)
    const big = a1 - a0 > Math.PI ? 1 : 0
    return `M${x0},${y0} A${r1},${r1} 0 ${big} 1 ${x1},${y1} L${x2},${y2} A${r0},${r0} 0 ${big} 0 ${x3},${y3} Z`
  }
  const bands = Object.entries(pairs)
    .map(([k, m]) => ({ k, m, n: Object.values(m).reduce((s, v) => s + v, 0) }))
    .sort((x, y) => y.n - x.n)
    .map(({ k, m, n }) => {
      const [A, B] = k.split('|')
      const wa = ((arcs[A].a1 - arcs[A].a0) * n) / totals[A], wb = ((arcs[B].a1 - arcs[B].a0) * n) / totals[B]
      const a0 = arcs[A].cur, a1 = a0 + wa; arcs[A].cur = a1
      const b0 = arcs[B].cur, b1 = b0 + wb; arcs[B].cur = b1
      const r = CR - 18
      const [p0x, p0y] = P(a0, r), [p1x, p1y] = P(a1, r), [q0x, q0y] = P(b0, r), [q1x, q1y] = P(b1, r)
      const d = `M${p0x},${p0y} A${r},${r} 0 0 1 ${p1x},${p1y} Q0,0 ${q0x},${q0y} A${r},${r} 0 0 1 ${q1x},${q1y} Q0,0 ${p0x},${p0y} Z`
      const big = totals[A] >= totals[B] ? A : B
      const rows = Object.entries(m).sort((x, y) => y[1] - x[1])
      return { key: k, keys: [A, B], d, color: ONT[big].color, n, rows, title: `${A} ↔ ${B}: ${nf(n)} links` }
    })
  const arcList = keys.map((k) => {
    const x = arcs[k], mid = (x.a0 + x.a1) / 2
    const [lx, ly] = P(mid, CR + 14)
    const deg = (mid * 180) / Math.PI
    const flip = deg > 180
    return {
      key: k, color: x.color, d: arcPath(x.a0, x.a1, CR - 14, CR),
      labelT: `translate(${lx},${ly}) rotate(${flip ? deg + 90 : deg - 90})`,
      anchor: flip ? 'end' : 'start', total: totals[k]
    }
  })
  return { arcs: arcList, bands, totals }
})
const chordInfo = computed(() => {
  const k = chordHover.value
  if (!k) return null
  const band = chord.value.bands.find((b) => b.key === k)
  if (band) return { title: band.title, rows: band.rows }
  const rows = chord.value.bands.filter((b) => b.keys.includes(k)).map((b) => [b.keys.find((x) => x !== k) || k, b.n])
  return { title: `${k} (${ONT[k].name}): ${nf(chord.value.totals[k])} links`, rows }
})

onMounted(() => {
  document.title = 'Connections between ontologies · HAO'
  requestAnimationFrame(() => (spin.value = 0)) // the circle turns into place
})
</script>

<style scoped>
.small { font-size: 0.88rem; }
.viz { margin-top: 26px; }
.ont-legend { display: flex; flex-wrap: wrap; gap: 8px 16px; margin: 14px 0 4px; font-size: 0.88rem; }
.ont-legend span { display: inline-flex; align-items: center; gap: 6px; }
.ont-legend i, .lchip i { width: 10px; height: 10px; border-radius: 50%; background: var(--c); display: inline-block; }
.ont-legend small { color: var(--muted); }
.flowcard, .chordcard { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 16px; align-items: start; }
@media (max-width: 900px) { .flowcard, .chordcard { grid-template-columns: 1fr; } }
.flow { width: 100%; height: auto; display: block; }
.ribbon { fill: var(--c); opacity: 0.38; cursor: pointer; transition: opacity 0.2s; }
.ribbon:hover, .ribbon.on { opacity: 0.75; }
.ribbon.dim { opacity: 0.12; }
.nlabel { font: 600 13px var(--font-body); fill: var(--ink); dominant-baseline: middle; }
.nsub { font-weight: 400; font-size: 11px; fill: var(--muted); }
.cols text { font: 11px var(--font-body); fill: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; }
.flowinfo { font-size: 0.88rem; }
.flowinfo ul { padding-left: 18px; margin: 8px 0; }
.flowinfo li { margin: 3px 0; }
.picker { position: relative; max-width: 420px; }
.picker input { width: 100%; padding: 8px 12px; border: 1px solid var(--rule); border-radius: 8px; background: var(--surface); color: var(--ink); font: inherit; }
.results { position: absolute; z-index: 5; left: 0; right: 0; top: 100%; margin-top: 4px; background: var(--surface); border: 1px solid var(--rule); border-radius: 8px; box-shadow: 0 6px 20px rgb(0 0 0 / 0.12); }
.results button { display: block; width: 100%; text-align: left; padding: 7px 12px; border: 0; background: none; font: inherit; color: var(--ink); cursor: pointer; }
.results button:hover { background: var(--chip); }
.results small { color: var(--muted); }
.ladder { list-style: none; padding: 0; margin: 18px 0 8px; }
.ladder li { display: grid; grid-template-columns: 70px 1fr; gap: 12px; align-items: center; padding: 6px 0; position: relative; animation: rise 0.5s both; animation-delay: var(--d); }
.ladder li + li::before { content: '↑'; position: absolute; left: 30px; top: -12px; color: var(--muted); font-size: 0.8rem; }
@keyframes rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .ladder li { animation: none; } }
.step { font-size: 0.75rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; text-align: right; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.lchip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--rule); background: color-mix(in srgb, var(--c) 10%, var(--surface)); color: var(--ink); font-size: 0.9rem; }
.lchip small { color: var(--muted); font-size: 0.72rem; }
.linklike { border: 0; background: none; color: var(--link); cursor: pointer; font: inherit; padding: 0 6px 0 0; }
.chord { width: 100%; max-width: 640px; height: auto; display: block; margin: 0 auto; }
.band { fill: var(--c); opacity: 0.42; transition: opacity 0.2s; cursor: default; }
.band:hover { opacity: 0.8; }
.band.dim { opacity: 0.07; }
.arc { cursor: default; }
.clabel { font: 600 13px var(--font-body); fill: var(--ink); dominant-baseline: middle; }
.chordinfo { font-size: 0.9rem; }
.chordinfo ul { padding-left: 18px; margin: 8px 0; }
</style>
