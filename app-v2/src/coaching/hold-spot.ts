// V3.1: a choice that redraws under the pointer, and the rest of a double click.
/**
 * A choice that redraws what is under the pointer (Keep this version: the conflict's buttons go, the card's
 * own take their place) must not hand the rest of a double click to what comes up there (V3.1, found by
 * pilot/checks/coaching.mjs): for a moment, the next clicks at that spot land nowhere.
 */
export function holdSpot(e: { clientX: number; clientY: number }, ms = 450) {
  const stop = (ev: Event) => {
    const m = ev as MouseEvent;
    if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > 24) return;
    ev.preventDefault();
    ev.stopPropagation();
  };
  const kinds = ['click', 'dblclick', 'pointerup', 'mouseup'] as const;
  kinds.forEach(k => document.addEventListener(k, stop, true));
  window.setTimeout(() => kinds.forEach(k => document.removeEventListener(k, stop, true)), ms);
}
