// Leaving a section that holds unsaved changes (DS-01). On the iPad, Routine's settings sit in the page, so the dock
// stays usable beside an activity being edited: the editor says it may hold changes, and the dock asks it before
// going to another section. One guard at a time (one editor is open at a time); nothing is stored.

/** True when leaving is fine: nothing unsaved, or you agreed to discard it (the guard asks). */
type Guard = () => boolean;

let current: Guard | null = null;

/** Held while an editor is open; the returned function lets it go. */
export function holdLeave(guard: Guard): () => void {
  current = guard;
  return () => { if (current === guard) current = null; };
}

/** Whether the dock may leave the section on screen. */
export const mayLeave = (): boolean => (current ? current() : true);
