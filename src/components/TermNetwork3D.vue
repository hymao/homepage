<template>
  <div
    ref="stage"
    class="net3d"
  >
    <canvas
      ref="canvas"
      role="img"
      :aria-label="`Terms connected to ${termName(id)}, in 3D, grouped by kind of relation`"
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
      class="ntip"
    >
      <b>{{ hover.name }}</b>
      <span>{{ hover.text }}</span>
    </div>
    <p class="hint3d">Drag to turn · Ctrl + scroll to zoom · hover to read · click to open</p>
  </div>
</template>

<script setup>
// The connections of one term in 3D: the term in the middle, each kind of relation in its own direction
// ("is a kind of" above, "its parts" below, "touches" to one side, "position" to the other…), the terms of a
// kind spread over a cap of the sphere. "Two steps" adds the next terms further out along the same rays.
// Plain canvas; turns slowly, drag to rotate, scroll to zoom, click a term to open it.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { termName, termPath } from '../lib/hao.js'
import { FAMILY, SECTORS, neighbours } from '../lib/termLinks.js'

const props = defineProps({
  id: { type: String, required: true },
  depth: { type: Number, default: 1 },
  shown: { type: Array, required: true }
})
const router = useRouter()
const stage = ref(null)
const canvas = ref(null)
const hover = ref(null)
const wheelHint = ref(false)
let wheelTimer = 0

// a direction in space for each kind of relation
const DIR = {
  isa_up: [0, 1, 0], part_up: [0.62, 0.68, 0.38], isa_down: [-0.6, 0.62, -0.5],
  part_down: [0, -1, 0], contact: [-1, -0.05, 0.25], position: [1, -0.15, 0.1], other: [0.15, -0.1, -1]
}
const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l) }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const famOf = Object.fromEntries(SECTORS.map((s) => [s.key, s.fam]))
const titleOf = Object.fromEntries(SECTORS.map((s) => [s.key, s.title]))

let near = [], far = [], titles = []
function build() {
  const all = neighbours(props.id).filter((n) => props.shown.includes(famOf[n.sector])).slice(0, 120)
  near = []; far = []; titles = []
  const golden = Math.PI * (3 - Math.sqrt(5))
  for (const s of SECTORS) {
    const items = all.filter((n) => n.sector === s.key).sort((a, b) => termName(a.id).localeCompare(termName(b.id)))
    if (!items.length) continue
    const d = norm(DIR[s.key])
    const u = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(d, u)
    const cap = Math.min(1.35, 0.14 + 0.17 * Math.sqrt(items.length))
    const color = FAMILY[s.fam].color
    titles.push({ p: d.map((x) => x * (1.2 + cap * 0.45)), text: `${titleOf[s.key]} · ${items.length}`, color })
    items.forEach((it, i) => {
      const th = items.length === 1 ? 0 : cap * Math.sqrt((i + 0.5) / items.length), ph = i * golden
      const dir = norm(d.map((x, k) => x * Math.cos(th) + (u[k] * Math.cos(ph) + v[k] * Math.sin(ph)) * Math.sin(th)))
      const node = { id: it.id, name: termName(it.id), text: it.text, color, dash: s.fam === 'isa', p: dir, r: 1 }
      near.push(node)
      if (props.depth === 2) {
        const next = neighbours(it.id).filter((m) => m.id !== props.id && props.shown.includes(famOf[m.sector])).slice(0, 6)
        next.forEach((m, j) => {
          const a = (j / next.length) * Math.PI * 2, sp = 0.09
          const fd = norm(dir.map((x, k) => x + (u[k] * Math.cos(a) + v[k] * Math.sin(a)) * sp))
          far.push({ id: m.id, name: termName(m.id), text: m.text, color: FAMILY[famOf[m.sector]].color, p: fd, r: 1.6, parent: node })
        })
      }
    })
  }
  grow = 0; growStart = performance.now()
}

// ── view and drawing ────────────────────────────────────────────────────────
const view = { yaw: 0.5, pitch: 0.38, zoom: 1 }
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
let spinning = !reduced, drag = null, raf = 0, size = { w: 0, h: 0, dpr: 1 }, onScreen = []
let grow = 1, growStart = 0
const ease = (t) => 1 - Math.pow(1 - t, 3)

function project(p, r) {
  const g = ease(grow), x0 = p[0] * r * g, y0 = p[1] * r * g, z0 = p[2] * r * g
  const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch)
  const x1 = x0 * cy + z0 * sy, z1 = -x0 * sy + z0 * cy
  const y2 = y0 * cp - z1 * sp, z2 = y0 * sp + z1 * cp
  const f = 4 / (4 - z2), k = Math.min(size.w, size.h) * (props.depth === 2 ? 0.25 : 0.32) * f * view.zoom
  return { x: size.w / 2 + x1 * k, y: size.h / 2 - y2 * k, z: z2, f }
}

function draw() {
  const c = canvas.value
  if (!c || !size.w) return
  const ctx = c.getContext('2d'), css = getComputedStyle(c)
  const v = (n) => css.getPropertyValue(n).trim()
  ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0)
  ctx.clearRect(0, 0, size.w, size.h)
  const centre = project([0, 0, 0], 0)
  const fade = (z) => 0.35 + 0.65 * Math.max(0, Math.min(1, (z + 1) / 2))
  const hid = hover.value?.id

  for (const n of near) n.s = project(n.p, n.r)
  for (const n of far) n.s = project(n.p, n.r)

  // rays
  ctx.lineWidth = 1.3
  for (const n of near) {
    ctx.globalAlpha = (hid && hid !== n.id && hover.value?.parent?.id !== n.id ? 0.12 : 0.55) * fade(n.s.z)
    ctx.strokeStyle = n.color
    ctx.setLineDash(n.dash ? [5, 4] : [])
    ctx.beginPath(); ctx.moveTo(centre.x, centre.y); ctx.lineTo(n.s.x, n.s.y); ctx.stroke()
  }
  ctx.setLineDash([])
  ctx.lineWidth = 0.8
  for (const n of far) {
    ctx.globalAlpha = 0.28 * fade(n.s.z)
    ctx.strokeStyle = n.color
    ctx.beginPath(); ctx.moveTo(n.parent.s.x, n.parent.s.y); ctx.lineTo(n.s.x, n.s.y); ctx.stroke()
  }

  // sector titles
  ctx.font = `600 11px ${v('--font-body')}`
  ctx.textAlign = 'center'
  for (const t of titles) {
    const s = project(t.p, 1)
    ctx.globalAlpha = 0.95 * fade(s.z)
    ctx.fillStyle = t.color
    ctx.fillText(t.text.toUpperCase(), s.x, s.y)
  }
  ctx.textAlign = 'start'

  // nodes, back to front
  onScreen = [...near, ...far].sort((a, b) => a.s.z - b.s.z)
  for (const n of onScreen) {
    const isFar = n.r > 1, on = n.id === hid
    const r = (isFar ? 3 : 6) * n.s.f * (on ? 1.4 : 1)
    ctx.globalAlpha = fade(n.s.z) * (hid && !on && hover.value?.parent?.id !== n.id && n.parent?.id !== hid ? 0.4 : 1)
    ctx.beginPath(); ctx.arc(n.s.x, n.s.y, r, 0, Math.PI * 2)
    if (isFar) { ctx.fillStyle = n.color; ctx.fill() } else {
      ctx.fillStyle = on ? v('--accent-soft') : v('--surface'); ctx.fill()
      ctx.lineWidth = 2.2; ctx.strokeStyle = n.color; ctx.stroke()
    }
  }

  // labels: near terms facing the viewer, without overlaps; the hovered one always
  ctx.font = `11.5px ${v('--font-body')}`
  const boxes = []
  const label = (n, bold) => {
    const t = n.name.length > 30 ? n.name.slice(0, 29) + '…' : n.name
    const w = ctx.measureText(t).width, right = n.s.x >= centre.x
    const x = right ? n.s.x + 10 : n.s.x - 10 - w, y = n.s.y + 4
    if (!bold && boxes.some((b) => x < b.x + b.w + 4 && b.x < x + w + 4 && Math.abs(b.y - y) < 13)) return
    boxes.push({ x, y, w })
    ctx.globalAlpha = bold ? 1 : fade(n.s.z)
    ctx.font = `${bold ? 600 : 400} 11.5px ${v('--font-body')}`
    ctx.lineWidth = 3; ctx.strokeStyle = v('--surface'); ctx.strokeText(t, x, y)
    ctx.fillStyle = v('--ink'); ctx.fillText(t, x, y)
  }
  const hov = onScreen.find((n) => n.id === hid)
  if (hov) label(hov, true)
  for (const n of [...near].sort((a, b) => b.s.z - a.s.z)) if (n.s.z > -0.25 && n !== hov) label(n, false)

  // the term itself
  ctx.globalAlpha = 1
  ctx.beginPath(); ctx.arc(centre.x, centre.y, 14, 0, Math.PI * 2)
  ctx.fillStyle = v('--accent'); ctx.fill()
  ctx.lineWidth = 3; ctx.strokeStyle = v('--surface'); ctx.stroke()
  ctx.font = `700 15px ${v('--font-display')}`
  ctx.textAlign = 'center'
  ctx.lineWidth = 4; ctx.strokeText(termName(props.id), centre.x, centre.y + 32)
  ctx.fillStyle = v('--ink'); ctx.fillText(termName(props.id), centre.x, centre.y + 32)
  ctx.textAlign = 'start'
}

function loop() {
  const now = performance.now()
  if (spinning) view.yaw += 0.003
  if (grow < 1) grow = reduced ? 1 : Math.max(0, Math.min(1, (now - growStart) / 900))
  draw()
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
    view.yaw = drag.yaw + dx * 0.008
    view.pitch = Math.max(-1.45, Math.min(1.45, drag.pitch + dy * 0.008))
    return
  }
  let best = null, bd = 11
  for (let i = onScreen.length - 1; i >= 0; i--) {
    const n = onScreen[i], d = Math.hypot(n.s.x - mx, n.s.y - my)
    if (d < bd) { best = n; bd = d }
  }
  hover.value = best ? { id: best.id, name: best.name, text: best.text, parent: best.parent } : null
  canvas.value.style.cursor = best ? 'pointer' : 'grab'
}
function up(e) { if (canvas.value?.hasPointerCapture(e.pointerId)) canvas.value.releasePointerCapture(e.pointerId); setTimeout(() => (drag = null)) }
function leave() { hover.value = null; if (!drag && !reduced) spinning = true }
function click() { if (!drag?.moved && hover.value && hover.value.id !== props.id) router.push(termPath(hover.value.id)) }
function wheel(e) {
  // plain scrolling scrolls the page; Ctrl/⌘ + scroll (and trackpad pinch, which sends ctrlKey) zooms
  if (!e.ctrlKey && !e.metaKey) { wheelHint.value = true; clearTimeout(wheelTimer); wheelTimer = setTimeout(() => (wheelHint.value = false), 1400); return }
  e.preventDefault(); spinning = false; view.zoom = Math.max(0.6, Math.min(5, view.zoom * Math.exp(-e.deltaY * 0.0015))) }

watch(() => [props.id, props.depth, props.shown.join()], () => { hover.value = null; build() })
let ro
onMounted(() => {
  build()
  ro = new ResizeObserver(resize)
  ro.observe(stage.value)
  resize()
  raf = requestAnimationFrame(loop)
})
onBeforeUnmount(() => { ro?.disconnect(); cancelAnimationFrame(raf) })
</script>

<style scoped>
.wheelhint { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); background: rgb(0 0 0 / 0.72); color: #fff; padding: 8px 14px; border-radius: 8px; font-size: 0.9rem; pointer-events: none; z-index: 4; }
.net3d { position: relative; height: clamp(420px, 60vw, 640px); }
.net3d canvas { width: 100%; height: 100%; display: block; cursor: grab; touch-action: none; }
.ntip { position: absolute; left: 12px; top: 8px; max-width: 70%; background: var(--surface); border: 1px solid var(--rule); border-radius: 8px; padding: 6px 10px; box-shadow: 0 4px 14px rgb(0 0 0 / 0.1); pointer-events: none; }
.ntip b { display: block; font-size: 0.95rem; }
.ntip span { font-size: 0.82rem; color: var(--muted); }
.hint3d { position: absolute; right: 10px; bottom: 6px; margin: 0; font-size: 0.78rem; color: var(--muted); pointer-events: none; }
</style>
