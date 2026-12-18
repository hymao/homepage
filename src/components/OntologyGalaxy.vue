<template>
  <div
    ref="stage"
    class="galaxy"
  >
    <canvas
      ref="canvas"
      role="img"
      :aria-label="`All ${nodes.length} terms as points, coloured by ontology, with their is-a links`"
      @pointerdown="down"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="up"
      @pointerleave="leave"
      @click="click"
      @wheel="wheel"
    />
    <div
      v-if="wheelHint"
      class="wheelhint"
    >Hold Ctrl (⌘ on a Mac) and scroll to zoom</div>
    <div
      v-if="hover"
      class="gtip"
      :style="{ left: `${hover.sx}px`, top: `${hover.sy}px` }"
    >
      <b>{{ hover.name }}</b>
      <span>{{ hover.ont }} · {{ hover.id }}</span>
    </div>
    <p class="ghint">Drag to turn · Ctrl + scroll to zoom · hover a star to light up its "is a" path · click to open it</p>
  </div>
</template>

<script setup>
// The ontology galaxy: every current term as a point in a slowly turning 3D cloud. Each ontology is its own
// cluster (general ontologies on one side, HAO on the other); inside a cluster, terms sit near what they are
// "a kind of", so families form arms. Faint threads are the "is a" links; hovering a point lights its path up.
// A picture of the overall structure, not a chart to read numbers from. Plain canvas.
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { hao, termPath } from '../lib/hao.js'

const props = defineProps({ colors: { type: Object, required: true } }) // ontology prefix -> css colour
const router = useRouter()
const stage = ref(null)
const canvas = ref(null)
const hover = ref(null)
const wheelHint = ref(false)
let wheelTimer = 0
const nodes = shallowRef([])
let edges = []
const fit = { c: [0, 0, 0], r: 1 }
let labels = []
let byId = new Map()

// cluster centres, from the most specific (HAO) to the most general (BFO)
const CENTRE = {
  HAO: [-0.7, 0, 0], AISM: [0.1, 0, 0], UBERON: [0.75, 0.35, 0.1], CARO: [1.0, 0.7, 0.2], BFO: [1.15, 1.0, -0.1],
  BSPO: [0.7, -0.5, 0.35], PATO: [0.5, -0.6, -0.4], CL: [0.95, -0.05, 0.55], PR: [0.9, 0.1, -0.6]
}
const ORDER = ['BFO', 'CARO', 'UBERON', 'PATO', 'BSPO', 'CL', 'PR', 'AISM', 'HAO']

let seed = 11
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const dir = () => { const u = rnd() * 2 - 1, t = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u); return [s * Math.cos(t), u, s * Math.sin(t)] }

function layout() {
  const terms = hao.value.terms
  const pre = (id) => id.split(':')[0]
  const ids = Object.keys(terms).filter((id) => !terms[id].o && CENTRE[pre(id)])
  const count = {}
  for (const id of ids) count[pre(id)] = (count[pre(id)] || 0) + 1
  const R = Object.fromEntries(Object.keys(count).map((o) => [o, 0.05 + Math.sqrt(count[o]) * 0.0062]))
  const pos = new Map(), depth = new Map(), clump = new Map()
  const parentsOf = (id) => (terms[id].i || []).filter((p) => terms[p] && !terms[p].o)
  for (const o of ORDER) {
    const mine = ids.filter((id) => pre(id) === o)
    const set = new Set(mine)
    // roots of this ontology: no parent inside it; place them on the cluster, leaning towards outside parents
    const queue = []
    const groupSize = {}
    for (const id of mine) {
      if (parentsOf(id).some((p) => set.has(p))) continue
      const key = parentsOf(id).find((q) => pos.has(q))
      if (key) groupSize[key] = (groupSize[key] || 0) + 1
    }
    for (const id of mine) {
      const inner = parentsOf(id).filter((p) => set.has(p))
      if (inner.length) continue
      const outer = parentsOf(id).map((p) => pos.get(p)).filter(Boolean)
      const c = CENTRE[o], d = dir()
      let p
      if (outer.length) {
        // terms that are a kind of the same outside term gather in one clump, leaning towards it: the arms
        const key = parentsOf(id).find((q) => pos.has(q))
        const ck = `${o}|${key}`
        const g = clump.get(ck) || clump.set(ck, (() => { const gd = dir(); return c.map((v, k) => v + gd[k] * R[o] * (0.45 + 0.4 * rnd())) })()).get(ck)
        const t = outer[0], spread = R[o] * Math.min(0.55, 0.045 * Math.sqrt(groupSize[key] || 1) + 0.04)
        p = g.map((v, k) => v + (t[k] - v) * 0.1 + d[k] * spread * Math.cbrt(rnd()))
      } else {
        p = c.map((v, k) => v + d[k] * R[o] * (0.35 + 0.65 * Math.cbrt(rnd())))
      }
      pos.set(id, p); depth.set(id, 0); queue.push(id)
    }
    // children follow their parent, closer and closer as the family branches out
    const kids = {}
    for (const id of mine) for (const p of parentsOf(id)) if (set.has(p)) (kids[p] ||= []).push(id)
    while (queue.length) {
      const id = queue.shift()
      for (const k of kids[id] || []) {
        if (pos.has(k)) continue
        const dp = depth.get(id) + 1, d = dir(), r = R[o] * 0.3 / (1 + dp * 0.6) * (0.5 + rnd())
        pos.set(k, pos.get(id).map((v, j) => v + d[j] * r)); depth.set(k, dp); queue.push(k)
      }
    }
    for (const id of mine) if (!pos.has(id)) { const d = dir(); pos.set(id, CENTRE[o].map((v, k) => v + d[k] * R[o])); depth.set(id, 0) }
  }
  const list = ids.map((id) => ({ id, ont: pre(id), name: terms[id].n, p: pos.get(id), twinkle: rnd() * Math.PI * 2 }))
  // centre the cloud and remember its size, so it fits the frame
  const m = [0, 1, 2].map((k) => list.reduce((s, n) => s + n.p[k], 0) / list.length)
  fit.c = m
  fit.r = Math.sqrt(list.reduce((s, n) => s + (n.p[0] - m[0]) ** 2 + (n.p[1] - m[1]) ** 2 + (n.p[2] - m[2]) ** 2, 0) / list.length) * 1.45
  labels = Object.keys(count).map((o) => {
    const mine = list.filter((n) => n.ont === o)
    const c = [0, 1, 2].map((k) => mine.reduce((s, n) => s + n.p[k], 0) / mine.length)
    const top = Math.max(...mine.map((n) => n.p[1]))
    return { o, p: [c[0], Math.min(top, c[1] + R[o] * 0.9) + 0.03, c[2]] }
  })
  byId = new Map(list.map((n) => [n.id, n]))
  edges = []
  for (const n of list) for (const p of parentsOf(n.id)) if (byId.has(p)) edges.push([n, byId.get(p)])
  nodes.value = list
}

// ── view ────────────────────────────────────────────────────────────────────
const view = { yaw: 0.6, pitch: 0.25, zoom: 1 }
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
let spinning = !reduced, drag = null, raf = 0, size = { w: 0, h: 0, dpr: 1 }, projected = [], lit = null, t0 = performance.now()

function project(p) {
  const x0 = (p[0] - fit.c[0]) / fit.r, y0 = (p[1] - fit.c[1]) / fit.r, z0 = (p[2] - fit.c[2]) / fit.r
  const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch)
  const x1 = x0 * cy + z0 * sy, z1 = -x0 * sy + z0 * cy
  const y2 = y0 * cp - z1 * sp, z2 = y0 * sp + z1 * cp
  const f = 2.6 / (2.6 - z2), k = Math.min(size.w, size.h) * 0.46 * f * view.zoom
  return [size.w / 2 + x1 * k, size.h / 2 - y2 * k, z2, f]
}

function lineage(id) {
  const out = new Set([id]), stack = [id]
  while (stack.length) for (const p of hao.value.terms[stack.pop()]?.i || []) if (!out.has(p) && byId.has(p)) { out.add(p); stack.push(p) }
  return out
}

function draw(now) {
  const c = canvas.value
  if (!c || !size.w) return
  const ctx = c.getContext('2d')
  ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0)
  const bg = ctx.createRadialGradient(size.w / 2, size.h / 2, 0, size.w / 2, size.h / 2, Math.max(size.w, size.h) * 0.7)
  bg.addColorStop(0, '#141a2e'); bg.addColorStop(1, '#05070d')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, size.w, size.h)
  const col = {}
  const css = getComputedStyle(c)
  for (const [o, v] of Object.entries(props.colors)) col[o] = v.startsWith('var(') ? css.getPropertyValue(v.slice(4, -1)).trim() : v
  for (const n of nodes.value) n.s = project(n.p)

  // threads
  ctx.globalCompositeOperation = 'lighter'
  ctx.lineWidth = 0.6
  for (const [a, b] of edges) {
    const on = lit && lit.has(a.id) && lit.has(b.id)
    if (lit && !on) continue
    ctx.globalAlpha = on ? 0.9 : 0.05
    ctx.strokeStyle = on ? '#ffffff' : col[a.ont] || '#888'
    ctx.lineWidth = on ? 1.4 : 0.6
    ctx.beginPath(); ctx.moveTo(a.s[0], a.s[1]); ctx.lineTo(b.s[0], b.s[1]); ctx.stroke()
  }
  if (lit) { // faint threads underneath, so the rest stays visible
    ctx.lineWidth = 0.6
    for (const [a, b] of edges) {
      ctx.globalAlpha = 0.025; ctx.strokeStyle = col[a.ont] || '#888'
      ctx.beginPath(); ctx.moveTo(a.s[0], a.s[1]); ctx.lineTo(b.s[0], b.s[1]); ctx.stroke()
    }
  }

  // stars, with a soft glow and a slow twinkle
  projected = [...nodes.value].sort((a, b) => a.s[2] - b.s[2])
  const tw = reduced ? 0 : now / 900
  for (const n of projected) {
    const [x, y, z, f] = n.s
    const on = lit?.has(n.id)
    const depthA = 0.45 + 0.55 * Math.max(0, Math.min(1, (z + 0.6) / 1.2))
    const r = (on ? 3.2 : 1.35) * f * (0.85 + 0.15 * Math.sin(tw + n.twinkle))
    ctx.globalAlpha = (lit && !on ? 0.25 : 1) * depthA
    ctx.fillStyle = col[n.ont] || '#888'
    ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, Math.PI * 2); ctx.globalAlpha *= 0.18; ctx.fill()
    ctx.globalAlpha = (lit && !on ? 0.3 : 1) * depthA
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill()
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1

  // ontology names at their cluster centres
  ctx.font = '600 13px system-ui, sans-serif'
  ctx.textAlign = 'center'
  for (const { o, p } of labels) {
    const [x, y] = project(p)
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    ctx.fillText(o, x, y)
  }
  ctx.textAlign = 'start'
}

function loop() {
  const now = performance.now()
  if (spinning) view.yaw += 0.0018
  draw(now)
  raf = requestAnimationFrame(loop)
}

function resize() {
  const el = stage.value
  if (!el) return
  size = { w: el.clientWidth, h: el.clientHeight, dpr: window.devicePixelRatio || 1 }
  canvas.value.width = size.w * size.dpr
  canvas.value.height = size.h * size.dpr
}

function down(e) { spinning = false; drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch, moved: false }; canvas.value.setPointerCapture(e.pointerId) }
function move(e) {
  const rect = canvas.value.getBoundingClientRect(), mx = e.clientX - rect.left, my = e.clientY - rect.top
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true
    view.yaw = drag.yaw + dx * 0.006
    view.pitch = Math.max(-1.4, Math.min(1.4, drag.pitch + dy * 0.006))
    return
  }
  let best = null, bd = 10
  for (let i = projected.length - 1; i >= 0; i--) {
    const n = projected[i], d = Math.hypot(n.s[0] - mx, n.s[1] - my)
    if (d < bd) { best = n; bd = d }
  }
  hover.value = best ? { id: best.id, name: best.name, ont: best.ont, sx: best.s[0], sy: best.s[1] } : null
  lit = best ? lineage(best.id) : null
  canvas.value.style.cursor = best ? 'pointer' : 'grab'
}
function up(e) { if (canvas.value?.hasPointerCapture(e.pointerId)) canvas.value.releasePointerCapture(e.pointerId); setTimeout(() => (drag = null)) }
function leave() { hover.value = null; lit = null; if (!drag && !reduced) spinning = true }
function click() { if (!drag?.moved && hover.value) router.push(termPath(hover.value.id)) }
function wheel(e) {
  // plain scrolling scrolls the page; Ctrl/⌘ + scroll (and trackpad pinch, which sends ctrlKey) zooms
  if (!e.ctrlKey && !e.metaKey) { wheelHint.value = true; clearTimeout(wheelTimer); wheelTimer = setTimeout(() => (wheelHint.value = false), 1400); return }
  e.preventDefault(); spinning = false; view.zoom = Math.max(0.6, Math.min(8, view.zoom * Math.exp(-e.deltaY * 0.0015))) }

let ro
onMounted(() => {
  layout()
  ro = new ResizeObserver(resize)
  ro.observe(stage.value)
  resize()
  raf = requestAnimationFrame(loop)
})
onBeforeUnmount(() => { ro?.disconnect(); cancelAnimationFrame(raf) })
</script>

<style scoped>
.wheelhint { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); background: rgb(0 0 0 / 0.72); color: #fff; padding: 8px 14px; border-radius: 8px; font-size: 0.9rem; pointer-events: none; z-index: 4; }
.galaxy { position: relative; height: clamp(380px, 56vw, 620px); border-radius: 12px; overflow: hidden; background: #05070d; }
.galaxy canvas { width: 100%; height: 100%; display: block; cursor: grab; touch-action: none; }
.gtip { position: absolute; transform: translate(12px, -110%); pointer-events: none; background: rgba(12, 16, 28, 0.92); color: #fff; border: 1px solid rgba(255, 255, 255, 0.15); border-radius: 8px; padding: 6px 10px; white-space: nowrap; }
.gtip b { display: block; font-size: 0.95rem; }
.gtip span { font-size: 0.78rem; opacity: 0.75; }
.ghint { position: absolute; left: 12px; bottom: 8px; margin: 0; font-size: 0.78rem; color: rgba(255, 255, 255, 0.55); pointer-events: none; }
</style>
