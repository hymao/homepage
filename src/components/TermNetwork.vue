<template>
  <div class="card">
    <div class="netbar">
      <div class="legend">
        <label
          v-for="(f, key) in FAMILY"
          :key="key"
        >
          <input
            v-model="shown"
            type="checkbox"
            :value="key"
          />
          <i :style="{ background: f.color }" />{{ f.label }}
        </label>
      </div>
      <div
        class="seg"
        role="group"
        aria-label="2D or 3D"
      >
        <button
          type="button"
          :aria-pressed="mode === '2d'"
          @click="mode = '2d'"
        >2D</button>
        <button
          type="button"
          :aria-pressed="mode === '3d'"
          @click="mode = '3d'"
        >3D</button>
      </div>
      <div
        class="seg"
        role="group"
        aria-label="How far to look"
      >
        <button
          type="button"
          :aria-pressed="depth === 1"
          @click="depth = 1"
        >Direct</button>
        <button
          type="button"
          :aria-pressed="depth === 2"
          @click="depth = 2"
        >Two steps</button>
      </div>
    </div>

    <TermNetwork3D
      v-if="mode === '3d'"
      :id="id"
      :depth="depth"
      :shown="shown"
    />
    <div
      v-else
      class="compass"
      :class="{ ready }"
    >
      <svg
        :viewBox="depth === 2 ? '-470 -470 940 940' : `${-W / 2} ${-H / 2} ${W} ${H}`"
        role="img"
        :aria-label="`Terms connected to ${termName(id)}, grouped by kind of relation`"
        @mouseleave="hover = null"
      >
        <!-- sector bands and their titles -->
        <g class="sectors">
          <g
            v-for="s in layout.sectors"
            :key="s.key"
          >
            <path
              :d="s.band"
              :style="{ fill: s.color }"
              class="band"
            />
            <text
              :x="s.tx"
              :y="s.ty"
              :text-anchor="s.anchor"
              class="stitle"
              :style="{ fill: s.color }"
            >{{ s.title }} · {{ s.count }}</text>
          </g>
        </g>

        <!-- second step: small dots outside their first-level term -->
        <g
          v-if="depth === 2"
          class="far"
        >
          <g
            v-for="f in layout.far"
            :key="f.key"
            :style="{ '--x': `${f.x}px`, '--y': `${f.y}px`, '--d': `${f.delay}ms` }"
            class="fly"
          >
            <line
              :x1="f.px - f.x"
              :y1="f.py - f.y"
              x2="0"
              y2="0"
              :style="{ stroke: f.color }"
              class="farline"
            />
            <circle
              r="3.2"
              :style="{ fill: f.color }"
              class="fardot"
              :class="{ on: hover?.key === f.key }"
              @mouseenter="hover = f"
              @click="open(f.id)"
            />
          </g>
        </g>

        <!-- first step -->
        <g>
          <line
            v-for="n in layout.near"
            :key="'l' + n.key"
            x1="0"
            y1="0"
            :x2="n.x"
            :y2="n.y"
            :style="{ stroke: n.color, '--d': `${n.delay}ms` }"
            :class="['spoke', n.dash, { dim: hover && hover.key !== n.key && hover.parent !== n.key }]"
          />
          <g
            v-for="n in layout.near"
            :key="n.key"
            :style="{ '--x': `${n.x}px`, '--y': `${n.y}px`, '--d': `${n.delay}ms` }"
            class="fly node"
            :class="{ dim: hover && hover.key !== n.key && hover.parent !== n.key }"
            @mouseenter="hover = n"
            @click="open(n.id)"
          >
            <circle
              r="6"
              :style="{ stroke: n.color }"
            />
            <text
              :x="n.lx"
              y="4"
              :text-anchor="n.anchor"
              :transform="`rotate(${n.rot})`"
              class="nlabel"
            >{{ n.short }}</text>
          </g>
        </g>

        <!-- the term itself -->
        <g class="centre">
          <circle r="15" />
          <text
            y="34"
            text-anchor="middle"
            class="clabel"
          >{{ termName(id) }}</text>
        </g>
      </svg>

      <div
        v-if="hover"
        class="ntip"
      >
        <b>{{ hover.name }}</b>
        <span>{{ hover.relText }}</span>
      </div>
      <p
        v-if="!layout.near.length"
        class="empty muted"
      >No connections of the kinds selected.</p>
    </div>
    <p
      v-if="mode === '2d'"
      class="nethint"
    >
      Each sector is one kind of relation. Click a term to open it, hover to read the relation.
      <template v-if="layout.hidden">{{ layout.hidden }} more not shown.</template>
    </p>
  </div>
</template>

<script setup>
// The connections of one term, as a compass: one sector per kind of relation (is a, part of, its parts,
// touches, position, kinds of it, other), the term in the middle. "Two steps" adds the next terms as small
// dots just outside each neighbour (a radial tree, no hairball). Plain SVG with CSS animation.
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { termName, termPath } from '../lib/hao.js'
import { FAMILY, SECTORS, neighbours } from '../lib/termLinks.js'
import TermNetwork3D from './TermNetwork3D.vue'

const props = defineProps({ id: { type: String, required: true } })
const router = useRouter()
const depth = ref(1)
const mode = ref('2d')
const hover = ref(null)
const ready = ref(false)

const shown = ref(Object.keys(FAMILY))
const W = 900, H = 760, R = 190, R2 = 262, MAX_NEAR = 90

const short = (s, n = 26) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
const P = (a, r) => [Math.cos(a) * r, Math.sin(a) * r]

const layout = computed(() => {
  const famOf = Object.fromEntries(SECTORS.map((s) => [s.key, s.fam]))
  let all = neighbours(props.id).filter((n) => shown.value.includes(famOf[n.sector]))
  all.sort((a, b) => termName(a.id).localeCompare(termName(b.id)))
  const hidden = Math.max(0, all.length - MAX_NEAR)
  if (hidden) { // keep a fair share of each sector
    const per = {}
    for (const n of all) (per[n.sector] ||= []).push(n)
    const keep = []
    let left = MAX_NEAR
    const groups = Object.values(per).sort((a, b) => a.length - b.length)
    groups.forEach((g, i) => { const k = Math.floor(left / (groups.length - i)); keep.push(...g.slice(0, k)); left -= Math.min(k, g.length) })
    all = keep
  }
  const groups = SECTORS.map((s) => ({ ...s, items: all.filter((n) => n.sector === s.key) })).filter((s) => s.items.length)
  // angle spans: in proportion to the number of terms, with a minimum so small sectors stay readable
  const GAP = 0.09, total = 2 * Math.PI - GAP * groups.length
  const weight = (g) => Math.max(0.35, Math.sqrt(g.items.length))
  const wsum = groups.reduce((s, g) => s + weight(g), 0)
  // start so that the first sector ("is a kind of") is centred on the top
  let a = -Math.PI / 2 - (groups.length ? (weight(groups[0]) / wsum) * total / 2 : 0)
  const sectors = [], near = [], far = []
  let order = 0
  for (const g of groups) {
    const span = (weight(g) / wsum) * total, a0 = a, a1 = a + span
    a = a1 + GAP
    const color = FAMILY[g.fam].color
    // the band: a thin arc just inside the ring
    const [x0, y0] = P(a0, R - 26), [x1, y1] = P(a1, R - 26), [x2, y2] = P(a1, R - 32), [x3, y3] = P(a0, R - 32)
    const big = span > Math.PI ? 1 : 0
    const band = `M${x0},${y0} A${R - 26},${R - 26} 0 ${big} 1 ${x1},${y1} L${x2},${y2} A${R - 32},${R - 32} 0 ${big} 0 ${x3},${y3} Z`
    const mid = (a0 + a1) / 2, [tx, ty] = P(mid, R - 48)
    sectors.push({ key: g.key, title: g.title, count: g.items.length, color, band, tx, ty: ty + 4, anchor: Math.abs(Math.cos(mid)) < 0.3 ? 'middle' : Math.cos(mid) > 0 ? 'end' : 'start' })
    const n = g.items.length
    g.items.forEach((it, i) => {
      const ang = n === 1 ? mid : a0 + (span * (i + 0.5)) / n
      const r = R
      const [x, y] = P(ang, r)
      const right = Math.cos(ang) >= 0
      const name = termName(it.id)
      const node = {
        key: it.id, id: it.id, name, short: short(name), relText: it.text, color, dash: g.dash,
        // labels run along the spoke, outwards, and are flipped on the left so they never read upside down
        x, y, lx: right ? 11 : -11, anchor: right ? 'start' : 'end', rot: (ang * 180) / Math.PI + (right ? 0 : 180),
        delay: Math.min(600, order++ * 12)
      }
      near.push(node)
      if (depth.value === 2) {
        // the next step: up to 6 terms, fanned just outside this neighbour
        const next = neighbours(it.id).filter((m) => m.id !== props.id && shown.value.includes(famOf[m.sector])).slice(0, 6)
        next.forEach((m, j) => {
          const fan = ang + (j - (next.length - 1) / 2) * Math.min(0.05, (span / Math.max(1, n)) / 3)
          const [fx, fy] = P(fan, R2 + 110 + (j % 2) * 16) // beyond the labels
          far.push({ key: `${it.id}>${m.id}`, id: m.id, parent: it.id, name: termName(m.id), relText: m.text, color: FAMILY[famOf[m.sector]].color, x: fx, y: fy, px: x, py: y, delay: 300 + Math.min(600, far.length * 4) })
        })
      }
    })
  }
  return { sectors, near, far, hidden }
})

function open(id) { if (id !== props.id) router.push(termPath(id)) }

// replay the fly-out animation when the term or the options change
watch([() => props.id, depth, shown], async () => { ready.value = false; hover.value = null; await nextTick(); requestAnimationFrame(() => requestAnimationFrame(() => (ready.value = true))) }, { immediate: true })
</script>

<style scoped>
.compass { position: relative; }
.compass svg { width: 100%; height: auto; display: block; overflow: visible; }
.band { opacity: 0.55; }
.stitle { font: 600 11px var(--font-body); text-transform: uppercase; letter-spacing: 0.04em; }
.centre circle { fill: var(--accent); stroke: var(--surface); stroke-width: 3; }
.clabel { font: 700 15px var(--font-display); fill: var(--ink); paint-order: stroke; stroke: var(--surface); stroke-width: 4px; }
.spoke { stroke-width: 1.4; opacity: 0.6; transition: opacity 0.2s, stroke-dashoffset 0.6s; stroke-dasharray: 400; stroke-dashoffset: 400; }
.spoke.dashed { stroke-dasharray: 5 4; }
.spoke.dotted { stroke-dasharray: 1.5 4; }
.compass.ready .spoke { stroke-dashoffset: 0; transition-delay: var(--d); }
.compass.ready .spoke.dashed, .compass.ready .spoke.dotted { stroke-dashoffset: 0; }
.spoke.dim, .node.dim { opacity: 0.18; }
.fly { transform: translate(0, 0) scale(0.2); opacity: 0; transition: transform 0.7s cubic-bezier(.2,.8,.2,1), opacity 0.4s; transition-delay: var(--d); }
.compass.ready .fly { transform: translate(var(--x), var(--y)); opacity: 1; }
.node { cursor: pointer; }
.node circle { fill: var(--surface); stroke-width: 2.2; transition: r 0.15s; }
.node:hover circle { r: 8; fill: var(--accent-soft); }
.nlabel { font: 11.5px var(--font-body); fill: var(--ink); paint-order: stroke; stroke: var(--surface); stroke-width: 3px; }
.node:hover .nlabel { font-weight: 600; }
.farline { stroke-width: 0.8; opacity: 0.35; }
.fardot { cursor: pointer; opacity: 0.8; }
.fardot.on { r: 5; opacity: 1; }
.ntip { position: absolute; left: 12px; top: 8px; max-width: 70%; background: var(--surface); border: 1px solid var(--rule); border-radius: 8px; padding: 6px 10px; box-shadow: 0 4px 14px rgb(0 0 0 / 0.1); pointer-events: none; }
.ntip b { display: block; font-size: 0.95rem; }
.ntip span { font-size: 0.82rem; color: var(--muted); }
.empty { position: absolute; inset: 0; display: grid; place-items: center; margin: 0; }
@media (prefers-reduced-motion: reduce) {
  .fly, .spoke { transition: none; }
}
</style>
