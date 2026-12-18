# The visual views of the HAO website (December 2026)

What was added to the website on 17–18 December 2026, how each view works, where its code and data live,
and how to change it. For how the site as a whole is built, see [HOW-IT-WAS-BUILT.md](HOW-IT-WAS-BUILT.md).

All views are plain Vue + SVG or canvas: no 3D library. Everything is built from the ontology release
(`public/data/hao.json`, made by `npm run data`), so it updates by itself with every new HAO release.
Every animation is skipped when the visitor's computer asks for reduced motion.

| View | Where on the site | Files |
|---|---|---|
| Point atlas (3D wasp) | Start page, below the circle | `src/components/PointAtlas.vue`, `scripts/build-atlas.mjs`, `data/hao-point-atlas.tsv`, `src/lib/atlasLink.js` |
| "Where it is" (small wasp) | Each term page, right column | `PointAtlas.vue` (compact mode), `src/views/TermView.vue` |
| Connections page | Header → **Connections** (`#/connections`) | `src/views/ConnectionsView.vue`, `src/components/OntologyGalaxy.vue` |
| Term network, 2D and 3D | Each term page, "Network of connections" | `src/components/TermNetwork.vue`, `src/components/TermNetwork3D.vue`, `src/lib/termLinks.js` |

---

## 1. The point atlas: HAO terms on a 3D wasp

Every point is an HAO term placed on a schematic hymenopteran. Drag to turn it, Ctrl + scroll (⌘ on a Mac) or pinch to zoom,
shift-drag to move, click a point to read it.

### The body frame (the coordinates)

All points share one coordinate system, independent of any specimen:

- **x**: 0 = front of the head, 1 = apex of the metasoma (appendages can go beyond, e.g. the antennae are negative)
- **y**: dorsal (+) / ventral (−)
- **z**: right side (+), 0 = the midline

Paired structures are stored once, on the right side (z > 0), and mirrored on screen.

### The data

- **`data/hao-point-atlas.tsv`**: the hand-placed terms (the *anchors*), 126 of them. Columns:
  `hao_id, label, x, y, z, region, placed_by, note`. Region is one of head, antenna, mesosoma, wings, legs, metasoma.
  `note` starts with `paired` for paired structures. This file is the real data: correct a coordinate here.
- **`scripts/build-atlas.mjs`** (run by `npm run data`) places every other term automatically and writes
  `public/data/hao-atlas.json`. Each term goes, step by step outwards from the anchors, to the weighted centre of
  the already placed terms it is related to:
  - part of / has part (weight 3)
  - attached to, continuous with, adjacent to, encircles (weight 2)
  - is a (weight 1, but **only** towards a hand-placed parent: a general class has no place of its own)
  - the BSPO position relations (weight 0.5)

  Terms whose related terms are spread all over the body (general terms like *cuticle*, *seta*) are left out.
  A small fixed jitter keeps terms that share a parent from sitting on the same spot.
- Result (release 2026-12-17): **126 placed by hand, ~2,345 placed from their relations, ~780 left out.**
  The automatic positions are approximate; the site says so ("approximate") when you hover them.

**To improve the placement**, add or correct rows in `hao-point-atlas.tsv` (an anchor near a group of
misplaced terms pulls them all into place), then `npm run data`. The script prints how many terms it placed.

### What it does

- Reset view also goes back to the ichneumonid shape and undoes "pull apart".
- Opening animation: the points start scattered and gather into the wasp when the atlas scrolls into view.
- View buttons: Lateral, Dorsal, Ventral, Anterior, Posterior, 3/4 (smooth, the short way round).
- Orientation compass (bottom left): anterior/posterior, dorsal/ventral, left/right, turning with the body.
- Zoom (Ctrl + wheel, pinch, + / −; plain scrolling scrolls the page), labels appear when zoomed in; "Find a part" search highlights and labels matches.
- Region buttons hide/show head, antenna, mesosoma, wings, legs, metasoma.
- **Linked with the circle** (`src/lib/atlasLink.js`): hovering a segment of the circle lights up its parts in 3D;
  clicking a point zooms the circle to that term and opens an info card (name, definition, link).
- **Pull apart**: a slider that separates head, antennae, wings, legs and metasoma (exploded drawing).
- **Guided tour**: "▶ Take the tour" flies through 11 stops (head → ovipositor) with the HAO definitions.
  The stops are the `TOUR` list in `PointAtlas.vue`.
- **Body shapes**: Ichneumonid / Bee / Sawfly morph the same points (schematic; the `TAXA` table in `PointAtlas.vue`).
- **Term pages**: the same component in compact mode (`<PointAtlas compact :focus="id" />`) shows a small
  spinning wasp with the term highlighted. Terms without a position don't show the box.

### The body shape

The faint body is decoration, not data. It is built in `PointAtlas.vue` from simple anatomical profiles in the same
frame: a lofted head (with compound eyes, ocelli, mandibles), a mesosoma with pronotal neck, domed mesoscutum and
sloping propodeum, a petiole widening into a spindle-shaped gaster, ovipositor sheaths, legs and antennae as tapered
segmented tubes through the anchor points, and wings with costa, stigma and main veins. Each point carries a surface
direction, so it is shaded as if lit from the front-left.

### Next step: a real specimen

To make it realistic the body has to come from a real scan: photogrammetry of a pinned specimen (Macropod +
SlicerMorph photogrammetry) or a micro-CT (needs an open licence, e.g. CC BY, for a public site).
Then: click ~10–15 landmarks on the model, warp all term points onto it, snap external structures to the surface,
and show it either as a textured model (three.js, .glb, ~100–200k triangles) or as a point cloud with the specimen's
own colours. The frame and the TSV stay the same.

---

## 2. The Connections page (`#/connections`)

How HAO connects to the ontologies it builds on: AISM (insects), Uberon (animals), CARO and BFO (most general),
BSPO (positions), PATO (qualities), CL, PR. Release 2026-12-17: 996 HAO terms are a kind of an AISM term, 84 of an
Uberon term, 80 of a CARO term. Four views, all computed in `ConnectionsView.vue`:

1. **Flow (Sankey)**: the "is a" links from the specific (HAO, left) to the general (BFO, right). Ribbon width =
   number of links. Hover a ribbon for examples, click it to list up to 40. *The favourite.*
2. **Galaxy (3D)** (`OntologyGalaxy.vue`): every term as a star, coloured by ontology; each ontology is its own
   cluster, terms that are a kind of the same thing gather in clumps, faint threads are the "is a" links. Hover a
   star to light its "is a" path up, click to open. A picture of the structure, not a chart.
3. **Ladder**: pick a term and see its "is a" chain up through the ontologies, colour-coded
   (e.g. mesoscutum → scutum → insect sclerite → insect region of cuticle → independent continuant).
4. **Chord**: all links between ontologies (is a, part of, qualities, positions) around a circle.

Ontology names and colours are the `ONT` table at the top of `ConnectionsView.vue`.
Open question: keep all four, or keep the flow and the galaxy and move the ladder to the term pages.

---

## 3. The term network (each term page)

Replaces the old Cytoscape network (Cytoscape is still in `package.json` but no longer used).
The relations of a term are grouped in `src/lib/termLinks.js` (shared by both views):

| Group | Meaning |
|---|---|
| is a kind of / kinds of it | "is a", both directions |
| part of / its parts | part of and has part, both directions |
| touches | attached to, continuous with, adjacent to, encircles |
| position | BSPO relations, lateral/medial to, parallel to |
| other | everything else |

- **2D compass** (`TermNetwork.vue`, default): one labelled sector per group with its count, labels along the spokes,
  "Two steps" as small dots fanned outside each neighbour (a radial tree, no hairball), fly-out animation.
- **3D** (`TermNetwork3D.vue`, the **2D | 3D** switch): each group points in its own direction (is a kind of up,
  its parts down, touches to one side, position to the other…), terms spread over a cap of a sphere; "Two steps"
  further out along the same rays. Turns slowly; drag, scroll, hover, click.
- The relation filters and Direct / Two steps work in both.

---

## Testing and publishing

```
cd ~/Desktop/Archive/GitHub/HAO/homepage
npm install          # once
npm run dev          # builds the data (ontology + atlas) and opens the site at http://localhost:5173
```

Check: start page (atlas below the circle, tour, pull apart, body shapes, circle link), a term page
(e.g. `#/term/HAO_0000575`: "Where it is" and the network in 2D and 3D), and `#/connections`.

The online site (https://hymao.github.io/homepage/) rebuilds on every push to main and every Monday.
