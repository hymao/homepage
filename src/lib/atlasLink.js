// Shared state between the circle map (OntologyMap) and the 3D point atlas (PointAtlas) on the start page.
import { ref, shallowRef } from 'vue'

// ids of the terms under the segment hovered (or opened) in the circle; the atlas lights them up
export const mapHighlight = shallowRef(null)
// a term picked in the atlas; the circle zooms to it
export const mapFocus = ref(null)
