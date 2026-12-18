// Labelled specimen figures. Each part is an outline traced on the image
// (in the image's own pixel grid, here 891 × 561) and tied to its HAO term.
// Add a figure by adding an entry; later these can come from TaxonWorks images.
// None at the moment: the site shows only what is in HAO and structurally linked to it. Figures will come from
// the HAO TaxonWorks project (images depicting AnatomicalParts that carry HAO terms) once those are loaded.
// The removed example was the Protoleptops farquharsoni habitus (Dal Pos et al. 2024, ZooKeys 1214, fig. 2A).
export const FIGURES = []

// Figures and the part that shows a given term
export function figuresFor(termId) {
  const out = []
  for (const f of FIGURES) {
    const part = f.parts.find((p) => p.term === termId)
    if (part) out.push({ figure: f, part })
  }
  return out
}

// Start-page shortcuts
export const REGIONS = [
  ['HAO:0000397', 'Head'], ['HAO:0000101', 'Antenna'], ['HAO:0000576', 'Mesosoma'], ['HAO:0001089', 'Wing'],
  ['HAO:0000494', 'Leg'], ['HAO:0000626', 'Metasoma'], ['HAO:0000679', 'Ovipositor'], ['HAO:0000015', 'Abdomen'], ['HAO:0000575', 'Mesoscutum']
]
