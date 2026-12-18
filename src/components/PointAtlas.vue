<template>
  <section
    v-if="ready && (!compact || focusPoints.length)"
    :class="['patlas', { compact }]"
    :aria-labelledby="compact ? undefined : 'patlas-title'"
  >
    <header
      v-if="!compact"
      class="patlas-head"
    >
      <div>
        <h2 id="patlas-title">Where the parts are</h2>
        <p>
          Every point is an HAO term on a schematic wasp, in a shared body frame (anterior–posterior, dorsal–ventral,
          left–right). {{ nf(anchors) }} terms are placed by hand; {{ nf(points.length - anchors) }} more are placed
          next to the parts they belong to, are attached to or touch (approximate). Drag to turn, Ctrl + scroll or pinch
          to zoom, shift-drag to move, click a point to read it.
        </p>
      </div>
      <label class="patlas-find">
        <span class="visually-hidden">Find a part</span>
        <input
          v-model="query"
          type="search"
          placeholder="Find a part, e.g. propodeum"
          autocomplete="off"
        >
      </label>
    </header>
    <h3
      v-else
      class="patlas-mini-title"
    >Where it is</h3>

    <div
      ref="stage"
      class="patlas-stage"
    >
      <canvas
        ref="canvas"
        role="img"
        :aria-label="compact ? `Schematic wasp showing where the ${focusName} is` : `Schematic wasp with ${points.length} HAO terms placed on the body`"
        @pointerdown="down"
        @pointermove="move"
        @pointerup="up"
        @pointercancel="up"
        @pointerleave="leave"
        @click="click"
        @dblclick="dblclick"
        @wheel="wheel"
        @contextmenu.prevent
      />
      <div
        v-if="hover && !drag"
        class="patlas-tip"
        :style="{ left: `${hover.sx}px`, top: `${hover.sy}px` }"
      >
        <b>{{ hover.name }}</b>
        <span>{{ hover.region }}{{ hover.anchor ? '' : ' · approximate' }}</span>
      </div>

      <div
      v-if="wheelHint"
      class="wheelhint"
      >Hold Ctrl (⌘ on a Mac) and scroll to zoom</div>
      <template v-if="!compact">
        <div
          class="patlas-views"
          role="group"
          aria-label="Standard views"
        >
          <button
            v-for="v in VIEWS"
            :key="v.key"
            type="button"
            :aria-pressed="activeView === v.key"
            @click="userGoTo(v)"
          >{{ v.label }}</button>
        </div>

        <div
          v-if="selected"
          class="patlas-card"
          aria-live="polite"
        >
          <button
            type="button"
            class="x"
            aria-label="Close"
            @click="selected = null; tourStop()"
          >×</button>
          <p
            v-if="tour"
            class="step"
          >Tour · {{ tour.i + 1 }} of {{ TOUR.length }}</p>
          <b>{{ selected.name }}</b>
          <span class="meta">{{ selected.region }}{{ selected.anchor ? '' : ' · position approximate' }}</span>
          <p v-if="selected.def">{{ selected.def }}</p>
          <RouterLink :to="termPath(selected.id)">Open the term →</RouterLink>
        </div>

        <div class="patlas-controls">
          <button
            type="button"
            aria-label="Zoom in"
            @click="zoomBy(1.5)"
          >+</button>
          <button
            type="button"
            aria-label="Zoom out"
            @click="zoomBy(1 / 1.5)"
          >−</button>
          <button
            type="button"
            class="wide"
            @click="reset"
          >Reset view</button>
        </div>
      </template>
    </div>

    <template v-if="!compact">
      <div class="patlas-bar">
        <div
          class="patlas-legend"
          role="group"
          aria-label="Show or hide body regions"
        >
          <button
            v-for="r in REGIONS"
            :key="r.key"
            type="button"
            :aria-pressed="shown[r.key]"
            :class="{ off: !shown[r.key] }"
            :style="{ '--c': `var(${r.color})` }"
            @click="toggle(r.key)"
          >
            <i />{{ r.label }}
          </button>
        </div>

        <div class="patlas-tools">
          <button
            type="button"
            class="play"
            :aria-pressed="!!tour"
            @click="tour ? tourStop() : tourStart()"
          >{{ tour ? '■ Stop the tour' : '▶ Take the tour' }}</button>

          <label class="explode">
            <span>Pull apart</span>
            <input
              v-model.number="explode"
              type="range"
              min="0"
              max="1"
              step="0.01"
              @input="kick"
            >
          </label>

          <div
            class="taxa"
            role="group"
            aria-label="Body shape"
          >
            <button
              v-for="(tx, key) in TAXA"
              :key="key"
              type="button"
              :aria-pressed="taxon === key"
              @click="setTaxon(key)"
            >{{ tx.label }}</button>
          </div>
        </div>
      </div>
      <p class="patlas-note">
        Body shapes are schematic: the same terms on an ichneumonid, a bee and a sawfly. Hovering a segment of the
        circle above lights up its parts here; clicking a point here opens it in the circle.
      </p>
    </template>
  </section>
</template>

<script setup>
// The HAO point atlas: HAO terms as points on a schematic hymenopteran, in a shared body frame.
// x: front of the head (0) .. apex of the metasoma (1); y: dorsal (+) / ventral (-); z: right (+), 0 = midline.
// Points come from public/data/hao-atlas.json (scripts/build-atlas.mjs): hand-placed anchors from
// data/hao-point-atlas.tsv, and the other terms placed from their relations. Paired parts are stored on the
// right side and mirrored here. The faint body is drawn from simple shapes for context only; it is not data.
// Plain canvas, no 3D library. `compact` gives the small view used on term pages, with `focus` highlighted.
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { term, termPath } from '../lib/hao.js'
import { mapFocus, mapHighlight } from '../lib/atlasLink.js'

const props = defineProps({
  compact: { type: Boolean, default: false },
  focus: { type: String, default: '' }
})

const nf = (n) => n.toLocaleString('en-US')
const REGIONS = [
  { key: 'head', label: 'Head', color: '--map-1' },
  { key: 'antenna', label: 'Antenna', color: '--link' },
  { key: 'mesosoma', label: 'Mesosoma', color: '--map-2' },
  { key: 'wings', label: 'Wings', color: '--muted' },
  { key: 'legs', label: 'Legs', color: '--accent' },
  { key: 'metasoma', label: 'Metasoma', color: '--map-3' }
]
const regionColor = Object.fromEntries(REGIONS.map((r) => [r.key, r.color]))

// ── the data (loaded once, shared by every atlas on the page) ───────────────
let loading = null
const loadAtlas = () => (loading ||= fetch(`${import.meta.env.BASE_URL}data/hao-atlas.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null))
const ready = ref(false)
const points = shallowRef([]) // one per term
let termPoints = [] // with mirrored copies
const anchors = computed(() => points.value.filter((p) => p.anchor).length)

let seed = 7
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)

// ── the schematic body (decoration, not data) ───────────────────────────────
// Built from simple anatomical profiles in the same body frame as the points: lofted tagmata, tapered
// segmented tubes for legs and antennae, wings with an outline, stigma and main veins. Each point carries a
// surface direction (nx, ny, nz) so it can be shaded as if lit. Paired parts are built on the right and mirrored.
const body = []
const push = (p) => { body.push(p); if (p.z > 0.002) body.push({ ...p, z: -p.z, nz: -p.nz }) }

// a body section lofted along x: cross-sections are ellipses (half-width w, half-height h, centre height yc)
function loft(x0, x1, prof, n, region, extra = {}) {
  // sample x in proportion to the perimeter, so points are spread evenly over the surface
  const steps = 200, cum = [0]
  for (let i = 1; i <= steps; i++) {
    const { w, h } = prof((i - 0.5) / steps)
    cum.push(cum[i - 1] + Math.PI * (w + h))
  }
  for (let k = 0; k < n; k++) {
    const target = rnd() * cum[steps]
    let i = 1
    while (cum[i] < target) i++
    const t = (i - 1 + rnd()) / steps
    const { w, h, yc } = prof(t)
    const a = rnd() * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a)
    const nx0 = ca / Math.max(w, 1e-4), ny0 = sa / Math.max(h, 1e-4), l = Math.hypot(nx0, ny0)
    const z = w * ca
    const p = { x: x0 + (x1 - x0) * t, y: yc + h * sa, z, nx: 0, ny: ny0 / l, nz: nx0 / l, region, ...extra }
    body.push(p) // lofts are whole (both sides), not mirrored
  }
}
const bump = (t, p = 0.5) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, t)))), p)

// a tube through control points (smoothed), radius from r0 to r1; rings mark the segments
function tube(ctrl, r0, r1, n, region, rings = 0) {
  const pts = []
  const cr = (p0, p1, p2, p3, t) => p1.map((_, k) => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t * t * t))
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(ctrl.length - 1, i + 2)]
    for (let s = 0; s < 24; s++) pts.push(cr(p0, p1, p2, p3, s / 24))
  }
  pts.push(ctrl[ctrl.length - 1])
  const len = [0]
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]))
  const L = len[len.length - 1]
  const at = (d) => {
    let i = 1
    while (i < len.length - 1 && len[i] < d) i++
    const f = (d - len[i - 1]) / (len[i] - len[i - 1] || 1)
    const a = pts[i - 1], b = pts[i]
    const tan = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const tl = Math.hypot(...tan) || 1
    return { p: a.map((v, k) => v + (b[k] - v) * f), t: tan.map((v) => v / tl) }
  }
  const frame = (t) => {
    // two directions across the tube
    const ref = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
    let u = [t[1] * ref[2] - t[2] * ref[1], t[2] * ref[0] - t[0] * ref[2], t[0] * ref[1] - t[1] * ref[0]]
    const ul = Math.hypot(...u); u = u.map((v) => v / ul)
    const v = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]]
    return [u, v]
  }
  const ring = (d, a, r) => {
    const { p, t } = at(d)
    const [u, v] = frame(t)
    const c = Math.cos(a), s = Math.sin(a)
    const nrm = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]
    push({ x: p[0] + nrm[0] * r, y: p[1] + nrm[1] * r, z: p[2] + nrm[2] * r, nx: nrm[0], ny: nrm[1], nz: nrm[2], region })
  }
  for (let k = 0; k < n; k++) {
    const d = rnd() * L
    ring(d, rnd() * Math.PI * 2, r0 + (r1 - r0) * (d / L))
  }
  for (let j = 1; j < rings; j++) {
    const d = (L * j) / rings
    for (let k = 0; k < 10; k++) ring(d, (k / 10) * Math.PI * 2, (r0 + (r1 - r0) * (d / L)) * 1.12)
  }
}

// a wing in its own plane: outline, stigma, a few veins and a faint membrane
function wing(base, tip, width, n, region, { stigma = true, veins = [] } = {}) {
  const D = tip.map((v, k) => v - base[k]), len = Math.hypot(...D)
  const d = D.map((v) => v / len)
  // the trailing direction lies in the wing plane, roughly backwards and slightly down
  let s = [-d[2], 0, d[0]]
  const sl = Math.hypot(...s); s = s.map((v) => v / sl)
  if (s[0] < 0) s = s.map((v) => -v)
  const nrm = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]]
  const P = (u, v) => base.map((b, k) => b + D[k] * u + s[k] * v * len)
  // leading edge v = 0 (the costa, nearly straight); trailing edge v = width * profile(u)
  const trail = (u) => width * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.98 + 0.02)), 0.75) * (1 - 0.25 * u) + 0.02 * (1 - u)
  const lead = (u) => -0.012 * Math.sin(Math.PI * u) - (u > 0.92 ? (u - 0.92) * 0.9 : 0)
  const put = (u, v, extra = {}) => { const [x, y, z] = P(u, v); push({ x, y, z, nx: nrm[0], ny: nrm[1], nz: nrm[2], region, ...extra }) }
  for (let i = 0; i < n; i++) { // outline, both edges
    const u = rnd()
    put(u, i % 2 ? lead(u) : trail(u), { edge: 1 })
  }
  for (let i = 0; i < n * 0.45; i++) { // membrane
    const u = rnd(), v = lead(u) + (trail(u) - lead(u)) * rnd()
    put(u, v, { membrane: 1 })
  }
  for (const vein of veins) { // veins: lists of [u, v-fraction] points
    for (let k = 0; k < vein.length - 1; k++) {
      const [ua, fa] = vein[k], [ub, fb] = vein[k + 1]
      for (let i = 0; i <= 30; i++) {
        const t = i / 30, u = ua + (ub - ua) * t, f = fa + (fb - fa) * t
        put(u, lead(u) + (trail(u) - lead(u)) * f, { edge: 1 })
      }
    }
  }
  if (stigma) for (let i = 0; i < 90; i++) { // the stigma: a dense dark patch on the leading edge
    const u = 0.56 + rnd() * 0.12, f = rnd() * 0.12 * Math.sin(Math.PI * (u - 0.56) / 0.12)
    put(u, lead(u) + (trail(u) - lead(u)) * f, { edge: 1, stigma: 1 })
  }
}

// head: rounded, a little flattened front to back; compound eyes and ocelli as denser patches
loft(0.0, 0.14, (t) => ({ w: 0.074 * bump(t, 0.55), h: 0.078 * bump(t, 0.6), yc: 0.02 + 0.006 * t }), 1700, 'head')
for (let i = 0; i < 260; i++) { // compound eye on the side of the head
  const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd())
  const ex = 0.074 + 0.028 * r * Math.cos(a), ey = 0.028 + 0.046 * r * Math.sin(a)
  const zt = 0.074 * bump((ex - 0) / 0.14, 0.55) * Math.sqrt(Math.max(0, 1 - ((ey - 0.02) / 0.078) ** 2)) + 0.003
  push({ x: ex, y: ey, z: zt, nx: 0, ny: 0, nz: 1, region: 'head', eye: 1 })
}
for (const [ox, oz] of [[0.058, 0], [0.076, 0.018]]) for (let i = 0; i < 30; i++) {
  const a = rnd() * Math.PI * 2, r = 0.006 * Math.sqrt(rnd())
  push({ x: ox + r * Math.cos(a), y: 0.093, z: oz + r * Math.sin(a), nx: 0, ny: 1, nz: 0, region: 'head', eye: 1 })
}
// mandibles: small curved tubes meeting in front
tube([[0.012, -0.032, 0.03], [0.0, -0.05, 0.024], [-0.006, -0.058, 0.008]], 0.008, 0.003, 90, 'head')

// mesosoma: narrow pronotal neck, domed mesoscutum, scutellum, propodeum sloping down to the petiole
loft(0.15, 0.415, (t) => {
  const neck = t < 0.12 ? 0.55 + 0.45 * (t / 0.12) : 1
  const slope = t > 0.82 ? 1 - 0.55 * ((t - 0.82) / 0.18) ** 1.4 : 1
  return { w: 0.074 * bump(t, 0.35) * neck * (0.92 + 0.08 * slope), h: 0.088 * bump(t * 0.94 + 0.03, 0.3) * neck * slope, yc: 0.008 + 0.012 * Math.sin(Math.PI * t) }
}, 2800, 'mesosoma')

// metasoma: slender petiole widening into a spindle-shaped, slightly compressed gaster
loft(0.415, 0.53, (t) => ({ w: 0.012 + 0.022 * t * t, h: 0.013 + 0.026 * t * t, yc: 0.012 * (1 - t) }), 360, 'metasoma', { waist: 1 })
loft(0.53, 0.955, (t) => ({ w: 0.072 * bump(t * 0.96 + 0.04, 0.7), h: 0.096 * bump(t * 0.96 + 0.04, 0.7), yc: -0.006 * t }), 3200, 'metasoma')
tube([[0.94, -0.025, 0.004], [1.0, -0.036, 0.004], [1.07, -0.05, 0.004]], 0.004, 0.002, 160, 'metasoma') // ovipositor sheaths

// antenna: scape, pedicel and a long, gently curved flagellum with flagellomere rings
tube([[0.022, 0.045, 0.016], [0.004, 0.062, 0.022], [-0.012, 0.086, 0.027], [-0.045, 0.125, 0.042], [-0.085, 0.165, 0.065], [-0.125, 0.19, 0.095], [-0.155, 0.19, 0.125]], 0.0065, 0.0028, 520, 'antenna', 26)

// legs: coxa, trochanter, femur, tibia, tarsus through the hand-placed points; thick to thin
tube([[0.178, -0.058, 0.026], [0.18, -0.08, 0.034], [0.16, -0.112, 0.068], [0.15, -0.13, 0.085], [0.118, -0.18, 0.112], [0.1, -0.205, 0.124], [0.085, -0.236, 0.136], [0.068, -0.268, 0.15]], 0.016, 0.004, 520, 'legs', 9)
tube([[0.26, -0.065, 0.03], [0.262, -0.082, 0.038], [0.266, -0.104, 0.07], [0.272, -0.136, 0.112], [0.276, -0.17, 0.15], [0.282, -0.216, 0.196], [0.29, -0.256, 0.232], [0.3, -0.29, 0.262]], 0.017, 0.004, 600, 'legs', 10)
tube([[0.348, -0.06, 0.034], [0.355, -0.08, 0.046], [0.38, -0.1, 0.08], [0.42, -0.126, 0.126], [0.465, -0.16, 0.152], [0.52, -0.2, 0.18], [0.58, -0.25, 0.19], [0.63, -0.272, 0.2], [0.69, -0.292, 0.21]], 0.02, 0.004, 800, 'legs', 12)

// wings, spread: fore wing with stigma and main veins, smaller hind wing
wing([0.215, 0.1, 0.058], [0.7, 0.126, 0.54], 0.2, 700, 'wings', {
  veins: [[[0.02, 0.05], [0.56, 0.02]], [[0.05, 0.45], [0.42, 0.42], [0.8, 0.4]], [[0.1, 0.75], [0.45, 0.72], [0.7, 0.75]], [[0.42, 0.42], [0.45, 0.72]], [[0.6, 0.1], [0.62, 0.42]]]
})
wing([0.33, 0.09, 0.05], [0.66, 0.112, 0.33], 0.17, 380, 'wings', { stigma: false, veins: [[[0.05, 0.35], [0.7, 0.3]]] })

function scatter(list) {
  for (const p of list) {
    const u = rnd() * 2 - 1, t = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u), r = 0.9 + rnd() * 0.5
    p.from = { x: 0.45 + r * s * Math.cos(t), y: r * u * 0.8, z: r * s * Math.sin(t) }
    p.lag = rnd() * 0.35
  }
}
scatter(body)

// ── body shapes: the same frame stretched into an ichneumonid, a bee or a sawfly (schematic) ──
const TAXA = {
  ichneumonid: { label: 'Ichneumonid', head: 1, ant: 1, mx: 1, my: 1, wing: 1, leg: 1, metaX: 1, metaY: 1, metaShift: 0, waist: 1 },
  bee: { label: 'Bee', head: 1.12, ant: 0.45, mx: 0.95, my: 1.15, wing: 0.72, leg: 0.8, metaX: 0.6, metaY: 1.3, metaShift: -0.04, waist: 1.15 },
  sawfly: { label: 'Sawfly', head: 1, ant: 0.75, mx: 1, my: 0.95, wing: 0.85, leg: 0.85, metaX: 0.85, metaY: 0.85, metaShift: -0.06, waist: 2.6 }
}
const taxon = ref('ichneumonid')
const shape = reactive({ ...TAXA.ichneumonid })
let morph = null
const explode = ref(0)

// where a point sits for the current body shape and pull-apart amount
function place(p, x, y, z) {
  const S = shape, e = explode.value, sg = z < 0 ? -1 : 1
  switch (p.region) {
    case 'head': x = 0.07 + (x - 0.07) * S.head; y = 0.02 + (y - 0.02) * S.head; z *= S.head; x -= 0.16 * e; break
    case 'antenna': x = 0.02 + (x - 0.02) * S.ant; y = 0.04 + (y - 0.04) * S.ant; z = sg * (0.015 + (Math.abs(z) - 0.015) * S.ant); x -= 0.22 * e; y += 0.05 * e; break
    case 'mesosoma': x = 0.28 + (x - 0.28) * S.mx; y = 0.01 + (y - 0.01) * S.my; z *= S.my; break
    case 'wings': x = 0.22 + (x - 0.22) * S.wing; y = 0.1 + (y - 0.1) * S.wing; z = sg * (0.06 + (Math.abs(z) - 0.06) * S.wing); y += 0.2 * e; z += sg * 0.08 * e; break
    case 'legs': x = 0.27 + (x - 0.27) * S.leg; y = -0.075 + (y + 0.075) * S.leg; z = sg * (0.035 + (Math.abs(z) - 0.035) * S.leg); y -= 0.16 * e; z += sg * 0.06 * e; break
    case 'metasoma': {
      const waist = x < 0.53 ? S.waist : 1
      x = 0.42 + (x - 0.42) * S.metaX + S.metaShift + 0.2 * e
      y *= S.metaY * waist; z *= S.metaY * waist
      break
    }
  }
  return [x, y, z]
}

// ── view state ──────────────────────────────────────────────────────────────
const HOME = { yaw: 0.5, pitch: -0.45, zoom: 1, panX: 0, panY: 0 }
const MAX_ZOOM = 14
const VIEWS = [
  { key: 'lateral', label: 'Lateral', yaw: 0, pitch: 0 },
  { key: 'dorsal', label: 'Dorsal', yaw: 0, pitch: Math.PI / 2 },
  { key: 'ventral', label: 'Ventral', yaw: 0, pitch: -Math.PI / 2 },
  { key: 'anterior', label: 'Anterior', yaw: Math.PI / 2, pitch: 0 },
  { key: 'posterior', label: 'Posterior', yaw: -Math.PI / 2, pitch: 0 },
  { key: 'oblique', label: '3/4', yaw: HOME.yaw, pitch: HOME.pitch }
]
const viewOf = (k) => VIEWS.find((v) => v.key === k)

const stage = ref(null)
const canvas = ref(null)
const query = ref('')
const hover = ref(null)
const wheelHint = ref(false)
let wheelTimer = 0
const selected = ref(null)
const activeView = ref('')
const shown = reactive(Object.fromEntries(REGIONS.map((r) => [r.key, true])))
const view = reactive({ ...HOME })
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
let spinning = !reduced
const drag = ref(null)
const pointers = new Map()
let pinch = null
let raf = 0
let tween = null
let assemble = 1
let assembleStart = 0
let projected = []
let size = { w: 0, h: 0, dpr: 1 }

const focusPoints = computed(() => (props.focus ? points.value.filter((p) => p.id === props.focus) : []))
const focusName = computed(() => term(props.focus)?.n || '')

const matches = computed(() => {
  const q = query.value.trim().toLowerCase()
  return q.length < 2 ? null : new Set(points.value.filter((p) => p.name.toLowerCase().includes(q)).map((p) => p.id))
})

function project(p) {
  let px = p.x, py = p.y, pz = p.z
  if (assemble < 1 && p.from) {
    const t = Math.max(0, Math.min(1, (assemble - p.lag) / (1 - p.lag)))
    const e = 1 - Math.pow(1 - t, 3)
    px = p.from.x + (px - p.from.x) * e; py = p.from.y + (py - p.from.y) * e; pz = p.from.z + (pz - p.from.z) * e
  }
  ;[px, py, pz] = place(p, px, py, pz)
  const x0 = px - 0.45, y0 = py, z0 = pz
  const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch)
  const x1 = x0 * cy + z0 * sy, z1 = -x0 * sy + z0 * cy
  const y2 = y0 * cp - z1 * sp, z2 = y0 * sp + z1 * cp
  const f = 3 / (3 - z2)
  const scale = Math.min(size.w / 1.45, size.h / 1.0)
  const k = scale * f * view.zoom
  return { sx: size.w / 2 + view.panX + x1 * k, sy: size.h / 2 + view.panY - y2 * k, depth: z2, f }
}

function draw() {
  const c = canvas.value
  if (!c || !size.w) return
  const ctx = c.getContext('2d')
  const css = getComputedStyle(c)
  const colors = {}
  const col = (v) => (colors[v] ||= css.getPropertyValue(v).trim() || '#888')
  ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0)
  ctx.clearRect(0, 0, size.w, size.h)
  const zf = 1 + Math.log2(view.zoom) * 0.18

  // the body, shaded: light from the front, upper left; surfaces turned away fade out
  const cyw = Math.cos(view.yaw), syw = Math.sin(view.yaw), cpt = Math.cos(view.pitch), spt = Math.sin(view.pitch)
  const LX = -0.42, LY = 0.55, LZ = 0.72
  const base = props.compact ? 0.75 : 1
  const dot = 1.7 * Math.min(2.2, 1 + Math.log2(view.zoom) * 0.35)
  for (const p of body) {
    if (!shown[p.region]) continue
    const s = project(p)
    // the surface direction, turned like the body
    const nx1 = p.nx * cyw + p.nz * syw, nz1 = -p.nx * syw + p.nz * cyw
    const ny2 = p.ny * cpt - nz1 * spt, nz2 = p.ny * spt + nz1 * cpt
    const light = Math.max(0, nx1 * LX + ny2 * LY + nz2 * LZ)
    const facing = nz2 > 0 ? 1 : 0.35 // the far side is drawn faintly, like a shadow through the body
    let a, c
    if (p.eye) { a = 0.25 + 0.45 * light; c = '--ink' }
    else if (p.stigma) { a = 0.55; c = '--ink' }
    else if (p.membrane) { a = 0.1; c = regionColor[p.region] }
    else if (p.edge) { a = 0.3; c = regionColor[p.region] }
    else { a = (0.08 + 0.42 * light) * facing; c = regionColor[p.region] }
    ctx.globalAlpha = a * base
    ctx.fillStyle = col(c)
    const d = p.eye ? dot * 1.25 : dot
    ctx.fillRect(s.sx - d / 2, s.sy - d / 2, d, d)
  }

  const q = matches.value
  const lit = props.compact ? new Set([props.focus]) : mapHighlight.value
  projected = []
  for (const p of termPoints) if (shown[p.region]) projected.push(Object.assign(project(p), { p }))
  projected.sort((a, b) => a.depth - b.depth)
  for (const s of projected) {
    const p = s.p
    const hot = hover.value?.id === p.id || selected.value?.id === p.id || (q && q.has(p.id)) || (lit && lit.has(p.id))
    const dim = (q && !q.has(p.id)) || (lit && !lit.has(p.id))
    let r = (p.anchor ? 4.2 : 1.9) * s.f * zf
    if (hot) r = Math.max(r * 1.5, 5.5)
    ctx.globalAlpha = dim ? (props.compact ? 0.18 : 0.14) : p.anchor ? 1 : 0.62
    ctx.beginPath()
    ctx.arc(s.sx, s.sy, r, 0, Math.PI * 2)
    ctx.fillStyle = col(regionColor[p.region])
    ctx.fill()
    if (p.anchor || hot) {
      ctx.lineWidth = hot ? 2 : 1.2
      ctx.strokeStyle = hot ? col('--ink') : col('--surface')
      ctx.stroke()
    }
  }
  ctx.globalAlpha = 1

  // labels: the focus (term page), search hits, or, when zoomed in, the terms that fit
  let labelled = []
  if (props.compact) labelled = projected.filter((s) => s.p.id === props.focus).slice(-1)
  else if (tour.value && selected.value) labelled = projected.filter((s) => s.p.id === selected.value.id).slice(-1)
  else if (q && q.size) labelled = projected.filter((s) => q.has(s.p.id)).slice(-10)
  else if (view.zoom >= 2) labelled = projected.filter((s) => s.p.anchor || view.zoom >= 4)
  if (labelled.length) {
    ctx.font = `600 12px ${col('--font-body')}`
    const done = new Set(), boxes = []
    let n = 0
    for (const s of [...labelled].reverse()) {
      const p = s.p
      if (n >= 120) break
      if (done.has(p.id) || s.sx < 0 || s.sy < 0 || s.sx > size.w || s.sy > size.h) continue
      const w = ctx.measureText(p.name).width
      let y = s.sy - 8
      const hit = () => boxes.some((b) => Math.abs(b.y - y) < 14 && s.sx + 9 < b.x + b.w + 4 && b.x < s.sx + 9 + w + 4)
      if (q || props.compact) { while (hit()) y -= 15 } else if (hit()) continue
      done.add(p.id); n++
      boxes.push({ x: s.sx + 9, y, w })
      ctx.lineWidth = 3
      ctx.strokeStyle = col('--surface')
      ctx.strokeText(p.name, s.sx + 9, y)
      ctx.fillStyle = col('--ink')
      ctx.fillText(p.name, s.sx + 9, y)
    }
  }
  drawCompass(ctx, col)
}

// orientation compass: anterior/posterior, dorsal/ventral, left/right, turning with the body
function drawCompass(ctx, col) {
  const small = props.compact
  const cx = small ? 62 : 86, cy = size.h - (small ? 40 : 62), L = small ? 18 : 30
  const cyw = Math.cos(view.yaw), syw = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch)
  const dir = (x, y, z) => {
    const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw
    return { x: x1, y: y * cp - z1 * sp, d: y * sp + z1 * cp }
  }
  const axes = [
    { v: dir(-1, 0, 0), a: 'anterior', b: 'posterior', c: '--map-1' },
    { v: dir(0, 1, 0), a: 'dorsal', b: 'ventral', c: '--map-2' },
    { v: dir(0, 0, 1), a: 'right', b: 'left', c: '--map-3' }
  ].sort((m, n) => m.v.d - n.v.d)
  ctx.font = `600 ${small ? 10 : 11}px ${col('--font-body')}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const { v, a, b, c } of axes) {
    for (const [sgn, label] of [[1, a], [-1, b]]) {
      const ex = cx + v.x * L * sgn, ey = cy - v.y * L * sgn
      ctx.globalAlpha = sgn > 0 ? 1 : 0.45
      ctx.strokeStyle = col(c)
      ctx.lineWidth = sgn > 0 ? 2.5 : 1.5
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex, ey); ctx.stroke()
      if (small && sgn < 0) continue
      const lx = cx + v.x * (L + 15) * sgn, ly = cy - v.y * (L + 11) * sgn
      if (Math.hypot(v.x, v.y) > 0.25) { ctx.fillStyle = col(sgn > 0 ? '--ink' : '--muted'); ctx.fillText(label, lx, ly) }
    }
  }
  ctx.globalAlpha = 1
  ctx.textAlign = 'start'
  ctx.textBaseline = 'alphabetic'
}

// ── animation ───────────────────────────────────────────────────────────────
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
function animateTo(to, ms = 900) {
  const twoPi = Math.PI * 2
  if (to.yaw !== undefined) {
    while (to.yaw - view.yaw > Math.PI) to.yaw -= twoPi
    while (view.yaw - to.yaw > Math.PI) to.yaw += twoPi
  }
  tween = { from: { ...view }, to, t0: performance.now(), ms: reduced ? 1 : ms }
  kick()
}
function goTo(v, extra = {}) {
  spinning = false
  activeView.value = v.key
  animateTo({ yaw: v.yaw, pitch: v.pitch, zoom: 1, panX: 0, panY: 0, ...extra })
}
function userGoTo(v) { tourStop(); goTo(v) }

// pan and zoom so that a term sits in the middle of the stage, seen from a given view
function centreOn(id, v, zoom) {
  const p = termPoints.find((t) => t.id === id && t.z >= 0) || termPoints.find((t) => t.id === id)
  if (!p) return
  const keep = { ...view }
  Object.assign(view, { yaw: v.yaw, pitch: v.pitch, zoom, panX: 0, panY: 0 })
  const s = project(p)
  Object.assign(view, keep)
  spinning = false
  activeView.value = v.key
  animateTo({ yaw: v.yaw, pitch: v.pitch, zoom, panX: size.w / 2 - s.sx, panY: size.h / 2 - s.sy }, 1300)
}

function loop() {
  // one clock for everything (the animation-frame timestamp can differ from performance.now in some browsers)
  const now = performance.now()
  if (spinning) view.yaw += props.compact ? 0.006 : 0.004
  if (tween) {
    const t = Math.max(0, Math.min(1, (now - tween.t0) / tween.ms)), e = ease(t)
    for (const k of Object.keys(tween.to)) view[k] = tween.from[k] + (tween.to[k] - tween.from[k]) * e
    if (t >= 1) tween = null
  }
  if (morph) {
    const t = Math.max(0, Math.min(1, (now - morph.t0) / morph.ms)), e = ease(t)
    for (const k of Object.keys(morph.to)) if (typeof morph.to[k] === 'number') shape[k] = morph.from[k] + (morph.to[k] - morph.from[k]) * e
    if (t >= 1) { for (const k of Object.keys(morph.to)) if (typeof morph.to[k] === 'number') shape[k] = morph.to[k]; morph = null }
  }
  if (assemble < 1 && assembleStart) assemble = Math.max(0, Math.min(1, (now - assembleStart) / 2200))
  draw()
  raf = spinning || drag.value || tween || morph || (assemble < 1 && assembleStart) ? requestAnimationFrame(loop) : 0
}
const kick = () => { if (!raf) raf = requestAnimationFrame(loop) }

function resize() {
  const el = stage.value
  if (!el || !canvas.value) return
  size = { w: el.clientWidth, h: el.clientHeight, dpr: window.devicePixelRatio || 1 }
  canvas.value.width = size.w * size.dpr
  canvas.value.height = size.h * size.dpr
  kick()
}

function setTaxon(key) {
  taxon.value = key
  assemble = 1
  const nums = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'number'))
  morph = { from: nums(shape), to: nums(TAXA[key]), t0: performance.now(), ms: reduced ? 1 : 1100 }
  kick()
}

// ── the guided tour ─────────────────────────────────────────────────────────
const TOUR = [
  { id: 'HAO:0000397', view: 'anterior', zoom: 2.2 },
  { id: 'HAO:0000217', view: 'lateral', zoom: 3 },
  { id: 'HAO:0000343', view: 'lateral', zoom: 2.4 },
  { id: 'HAO:0000506', view: 'anterior', zoom: 3.4 },
  { id: 'HAO:0000575', view: 'dorsal', zoom: 2.8 },
  { id: 'HAO:0000574', view: 'dorsal', zoom: 3.2 },
  { id: 'HAO:0000351', view: 'dorsal', zoom: 1.5 },
  { id: 'HAO:0001994', view: 'dorsal', zoom: 3.2 },
  { id: 'HAO:0000587', view: 'lateral', zoom: 3 },
  { id: 'HAO:0000626', view: 'lateral', zoom: 1.7 },
  { id: 'HAO:0000679', view: 'lateral', zoom: 3 }
]
const tour = ref(null)
let tourTimer = 0
const selectId = (id) => {
  const p = points.value.find((x) => x.id === id)
  if (!p) return
  const d = term(id)?.d || ''
  selected.value = { id, name: p.name, region: p.region, anchor: p.anchor, def: d.length > 260 ? d.slice(0, 257) + '…' : d }
}
function tourStep(i) {
  if (!tour.value) return
  if (i >= TOUR.length) return tourStop(true)
  tour.value = { i }
  const s = TOUR[i]
  selectId(s.id)
  centreOn(s.id, viewOf(s.view), s.zoom)
  tourTimer = setTimeout(() => tourStep(i + 1), reduced ? 6000 : 5200)
}
function tourStart() {
  query.value = ''
  explode.value = 0
  tour.value = { i: 0 }
  tourStep(0)
}
function tourStop(finished = false) {
  if (!tour.value) return
  clearTimeout(tourTimer)
  tour.value = null
  if (finished) { selected.value = null; goTo(viewOf('oblique')) }
}

// ── interaction ─────────────────────────────────────────────────────────────
function down(e) {
  spinning = false
  tween = null
  activeView.value = ''
  tourStop()
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()]
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) }
  }
  drag.value = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch, panX: view.panX, panY: view.panY, pan: e.shiftKey || e.button === 2, moved: false }
  canvas.value.setPointerCapture(e.pointerId)
  kick()
}
function move(e) {
  const rect = canvas.value.getBoundingClientRect()
  const mx = e.clientX - rect.left, my = e.clientY - rect.top
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()]
    const d = Math.hypot(a.x - b.x, a.y - b.y)
    zoomAt((a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top, d / pinch.d)
    pinch.d = d
    if (drag.value) drag.value.moved = true
    return
  }
  const g = drag.value
  if (g) {
    const dx = e.clientX - g.x, dy = e.clientY - g.y
    if (Math.abs(dx) + Math.abs(dy) > 3) g.moved = true
    if (g.pan) { view.panX = g.panX + dx; view.panY = g.panY + dy }
    else { view.yaw = g.yaw + dx * 0.008; view.pitch = Math.max(-1.5, Math.min(1.5, g.pitch + dy * 0.008)) }
    return
  }
  let best = null, bestD = 13
  for (let i = projected.length - 1; i >= 0; i--) {
    const s = projected[i]
    const d = Math.hypot(s.sx - mx, s.sy - my) - (s.p.anchor ? 3 : 0)
    if (d < bestD) { best = s; bestD = d }
  }
  const was = hover.value?.id
  hover.value = best ? { id: best.p.id, name: best.p.name, region: best.p.region, anchor: best.p.anchor, sx: best.sx, sy: best.sy } : null
  canvas.value.style.cursor = best ? 'pointer' : 'grab'
  if (was !== hover.value?.id) kick()
}
function up(e) {
  pointers.delete(e.pointerId)
  if (pointers.size < 2) pinch = null
  if (canvas.value?.hasPointerCapture(e.pointerId)) canvas.value.releasePointerCapture(e.pointerId)
  setTimeout(() => (drag.value = null))
}
function leave() { if (!drag.value) { hover.value = null; kick() } }
function click() {
  if (drag.value?.moved) return
  if (!hover.value) { if (!props.compact) selected.value = null; kick(); return }
  if (props.compact) return
  selectId(hover.value.id)
  mapFocus.value = hover.value.id
  kick()
}
function zoomAt(mx, my, factor) {
  const z = Math.max(1, Math.min(MAX_ZOOM, view.zoom * factor))
  const ratio = z / view.zoom
  view.panX = (mx - size.w / 2) - (mx - size.w / 2 - view.panX) * ratio
  view.panY = (my - size.h / 2) - (my - size.h / 2 - view.panY) * ratio
  view.zoom = z
  if (z === 1) { view.panX = 0; view.panY = 0 }
  spinning = false
  tween = null
  kick()
}
const zoomBy = (factor) => zoomAt(size.w / 2, size.h / 2, factor)
function wheel(e) {
  if (props.compact) return // let the page scroll
  // plain scrolling scrolls the page; Ctrl/⌘ + scroll (and trackpad pinch, which sends ctrlKey) zooms
  if (!e.ctrlKey && !e.metaKey) { wheelHint.value = true; clearTimeout(wheelTimer); wheelTimer = setTimeout(() => (wheelHint.value = false), 1400); return }
  e.preventDefault()
  const rect = canvas.value.getBoundingClientRect()
  zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * 0.0015))
}
function dblclick(e) {
  if (props.compact) return
  const rect = canvas.value.getBoundingClientRect()
  if (!hover.value) return zoomAt(e.clientX - rect.left, e.clientY - rect.top, 1.8)
  const z = Math.min(MAX_ZOOM, Math.max(view.zoom * 1.8, 4))
  const ratio = z / view.zoom
  animateTo({ zoom: z, panX: -(hover.value.sx - size.w / 2 - view.panX) * ratio, panY: -(hover.value.sy - size.h / 2 - view.panY) * ratio }, 600)
  spinning = false
}
function toggle(key) { shown[key] = !shown[key]; kick() }
function reset() {
  tourStop()
  selected.value = null
  query.value = ''
  explode.value = 0
  assemble = 1
  if (taxon.value !== 'ichneumonid') setTaxon('ichneumonid')
  goTo(viewOf('oblique'))
  activeView.value = ''
  setTimeout(() => { spinning = !reduced; kick() }, 950)
}

watch(matches, (q) => { if (q?.size) { spinning = false; tourStop() } kick() })
watch(mapHighlight, kick)
watch(explode, kick)

// ── start ───────────────────────────────────────────────────────────────────
let ro, io
async function init() {
  const data = await loadAtlas()
  if (!data) return
  const list = data.points
    .map(([id, x, y, z, ri, anchor]) => ({ id, x, y, z, region: data.regions[ri], anchor: !!anchor, name: term(id)?.n || id }))
    .filter((p) => term(p.id))
  points.value = list
  termPoints = list.flatMap((p) => (p.z > 0.004 ? [p, { ...p, z: -p.z }] : [p]))
  scatter(termPoints)
  ready.value = true
  await new Promise(requestAnimationFrame) // let the canvas mount
  if (!stage.value) return
  ro = new ResizeObserver(resize)
  ro.observe(stage.value)
  if (!reduced && !props.compact) {
    assemble = 0
    io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      assembleStart = performance.now()
      io.disconnect()
      kick()
    }, { threshold: 0.35 })
    io.observe(stage.value)
  }
  resize()
}
onMounted(init)
onBeforeUnmount(() => { ro?.disconnect(); io?.disconnect(); cancelAnimationFrame(raf); clearTimeout(tourTimer) })
</script>

<style scoped>
.wheelhint { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); background: rgb(0 0 0 / 0.72); color: #fff; padding: 8px 14px; border-radius: 8px; font-size: 0.9rem; pointer-events: none; z-index: 4; }
.patlas { max-width: 1100px; margin: 40px auto 0; padding: 0 0 8px; }
.patlas-head { display: flex; flex-wrap: wrap; gap: 12px 24px; align-items: flex-end; justify-content: space-between; margin-bottom: 12px; }
.patlas-head h2 { font: 700 1.5rem/1.2 var(--font-display); margin: 0 0 4px; }
.patlas-head p { margin: 0; color: var(--muted); font-size: 0.95rem; max-width: 70ch; }
.patlas-find input { width: min(320px, 80vw); padding: 8px 12px; border: 1px solid var(--rule); border-radius: 8px; background: var(--surface); color: var(--ink); font: inherit; }
.patlas-stage { position: relative; height: clamp(340px, 54vw, 560px); background: var(--surface); border: 1px solid var(--rule); border-radius: 14px; overflow: hidden; }
.patlas-stage canvas { width: 100%; height: 100%; display: block; cursor: grab; touch-action: none; }
.patlas-tip { position: absolute; transform: translate(12px, -110%); pointer-events: none; background: var(--surface); border: 1px solid var(--rule); border-radius: 8px; padding: 6px 10px; box-shadow: 0 4px 14px rgb(0 0 0 / 0.12); white-space: nowrap; z-index: 3; }
.patlas-tip b { display: block; font-size: 0.95rem; }
.patlas-tip span { font-size: 0.78rem; color: var(--muted); }
.patlas-views { position: absolute; left: 10px; top: 10px; display: flex; flex-wrap: wrap; gap: 6px; max-width: calc(100% - 20px); }
.patlas-views button, .patlas-controls button, .patlas-legend button, .patlas-tools button { font: inherit; font-size: 0.82rem; height: 28px; padding: 0 10px; border: 1px solid var(--rule); border-radius: 999px; background: var(--surface); color: var(--muted); cursor: pointer; }
.patlas-views button:hover, .patlas-controls button:hover, .patlas-tools button:hover { color: var(--ink); }
.patlas-views button[aria-pressed="true"], .patlas-tools button[aria-pressed="true"] { background: var(--accent-soft); color: var(--accent); border-color: transparent; }
.patlas-controls { position: absolute; right: 10px; bottom: 10px; display: flex; gap: 6px; }
.patlas-controls button { min-width: 32px; font-size: 0.9rem; }
.patlas-card { position: absolute; right: 10px; top: 10px; width: min(320px, calc(100% - 20px)); background: var(--surface); border: 1px solid var(--rule); border-radius: 12px; padding: 12px 14px; box-shadow: 0 6px 20px rgb(0 0 0 / 0.12); z-index: 2; }
.patlas-card b { display: block; font: 700 1.1rem/1.25 var(--font-display); padding-right: 18px; }
.patlas-card .meta { font-size: 0.8rem; color: var(--muted); }
.patlas-card p { margin: 8px 0; font-size: 0.88rem; line-height: 1.45; }
.patlas-card .step { margin: 0 0 4px; font-size: 0.75rem; color: var(--accent); text-transform: uppercase; letter-spacing: 0.04em; }
.patlas-card .x { position: absolute; right: 8px; top: 6px; border: 0; background: none; font-size: 1.2rem; color: var(--muted); cursor: pointer; }
.patlas-bar { display: flex; flex-wrap: wrap; gap: 10px 18px; justify-content: space-between; align-items: center; margin-top: 10px; }
.patlas-legend, .patlas-tools, .taxa { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.patlas-tools { gap: 14px; }
.patlas-legend button { display: inline-flex; align-items: center; gap: 6px; color: var(--ink); }
.patlas-legend button.off { color: var(--muted); opacity: 0.6; }
.patlas-legend i { width: 10px; height: 10px; border-radius: 50%; background: var(--c); }
.patlas-legend button.off i { background: transparent; border: 1.5px solid var(--c); }
.patlas-tools .play { color: var(--ink); }
.explode { display: inline-flex; align-items: center; gap: 8px; font-size: 0.85rem; color: var(--muted); }
.explode input { width: 120px; accent-color: var(--accent); }
.patlas-note { margin: 8px 0 0; font-size: 0.82rem; color: var(--muted); }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.patlas.compact { margin: 0; }
.patlas.compact .patlas-stage { height: 240px; border: 0; border-radius: 8px; }
.patlas-mini-title { margin: 0 0 8px; }
</style>
