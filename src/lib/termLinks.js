// The connections of a term, grouped for the network views (TermNetwork: 2D compass, TermNetwork3D).
import { incomingOf, relationName, term, termName } from './hao.js'

// relation families (filters) and the line style of each
export const FAMILY = {
  isa: { label: 'is a', color: '#8a94a6' },
  part: { label: 'part of', color: '#d58a1c' },
  contact: { label: 'attached, continuous or adjacent', color: '#2f7fc1' },
  position: { label: 'position', color: '#2a9d8f' },
  other: { label: 'other', color: '#9b6bc2' }
}
export function family(r) {
  if (r === 'isa') return 'isa'
  if (r === 'BFO:0000050' || r === 'BFO:0000051') return 'part'
  if (/^(RO:0002371|RO:0002150|RO:0002220|AISM:0000078|AISM:0000079|RO:0002008)$/.test(r) || /connected_to/.test(r)) return 'contact'
  if (/^BSPO:/.test(r) || /^AISM:00000(11|12)$/.test(r) || r === 'parallel_to') return 'position'
  return 'other'
}

// sectors, clockwise from the top; direction-aware so "part of" and "its parts" are apart
export const SECTORS = [
  { key: 'isa_up', title: 'is a kind of', fam: 'isa', dash: 'dashed' },
  { key: 'part_up', title: 'part of', fam: 'part', dash: '' },
  { key: 'position', title: 'position', fam: 'position', dash: 'dotted' },
  { key: 'other', title: 'other relations', fam: 'other', dash: '' },
  { key: 'part_down', title: 'its parts', fam: 'part', dash: '' },
  { key: 'contact', title: 'touches', fam: 'contact', dash: '' },
  { key: 'isa_down', title: 'kinds of it', fam: 'isa', dash: 'dashed' }
]

// all first-level neighbours of a term, each with its sector and a sentence for the tooltip
export function neighbours(id) {
  const t = term(id)
  if (!t) return []
  const out = new Map()
  const add = (other, sector, text) => {
    const o = term(other)
    if (!o || o.o || other === id || out.has(other)) return
    out.set(other, { id: other, sector, text })
  }
  const me = termName(id)
  for (const p of t.i || []) add(p, 'isa_up', `${me} is a ${termName(p)}`)
  for (const [r, x] of t.r || []) {
    const f = family(r), nm = relationName(r)
    if (r === 'BFO:0000050') add(x, 'part_up', `${me} is part of ${termName(x)}`)
    else if (r === 'BFO:0000051') add(x, 'part_down', `${me} has part ${termName(x)}`)
    else add(x, f === 'contact' ? 'contact' : f === 'position' ? 'position' : 'other', `${me} ${nm} ${termName(x)}`)
  }
  for (const [r, s] of incomingOf(id)) {
    const f = family(r), nm = relationName(r)
    if (r === 'BFO:0000050') add(s, 'part_down', `${termName(s)} is part of ${me}`)
    else if (r === 'BFO:0000051') add(s, 'part_up', `${termName(s)} has part ${me}`)
    else add(s, f === 'contact' ? 'contact' : f === 'position' ? 'position' : 'other', `${termName(s)} ${nm} ${me}`)
  }
  for (const k of t.k || []) add(k, 'isa_down', `${termName(k)} is a ${me}`)
  return [...out.values()]
}

