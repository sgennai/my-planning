// How the Quiet Dock behaves in the section on screen. Everywhere it is the same fixed dock, except:
//
// - `retracting` (Intake › Articles, the library): scrolling down tucks it into two small round controls (the
//   section, which brings it back, and search); scrolling up, even a little, or reaching the top brings it back.
// - `none` (Paper Sanctuary, the reader): no global navigation at all, not even hidden; the reader has its own.
//
// A screen asks for a mode while it is mounted (useDockMode) and the shell goes back to the fixed dock when it
// leaves. Kept apart from AppShell so that file exports only components (fast refresh).
import { createContext, useContext, useEffect } from 'react';

export type DockMode =
  | { kind: 'retracting'; onSearch: () => void }
  | { kind: 'none' };

export interface DockApi {
  /** The section's mode, or null for the fixed dock. */
  setMode: (mode: DockMode | null) => void;
  /** Retracting only: tucked away (true) or out (false). Cheap to call with the same value again. */
  retract: (tucked: boolean) => void;
}

export const DockContext = createContext<DockApi>({ setMode: () => {}, retract: () => {} });

export const useDock = () => useContext(DockContext);

/** Asks for `mode` while the calling screen is mounted (pass a stable object, e.g. from useMemo). */
export function useDockMode(mode: DockMode | null) {
  const { setMode } = useDock();
  useEffect(() => {
    setMode(mode);
    return () => setMode(null);
  }, [mode, setMode]);
}
