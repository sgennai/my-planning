// V3: what sync is doing, as the shell and Today say it.
import { describeSyncProblem } from '../ui/sync-status';

export interface SyncState {
  error: Error | null;
  syncing: boolean;
  unsent: boolean | null;
  lastSyncedAt: Date | null;
  onRetry: () => void;
}

/** What sync is doing, in a line: waiting changes are said even when nothing failed (REL-12). */
export function syncLine(s: SyncState): { text: string; alert: boolean } {
  if (s.error) {
    const p = describeSyncProblem({ error: s.error, online: navigator.onLine, syncing: s.syncing, unsent: s.unsent, lastSyncedAt: s.lastSyncedAt });
    return { text: p.lines.join(' · '), alert: true };
  }
  if (s.syncing) return { text: 'Syncing…', alert: false };
  if (s.unsent) return { text: 'Changes waiting to sync', alert: false };
  if (s.lastSyncedAt) return { text: `All changes synced · ${s.lastSyncedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`, alert: false };
  return { text: 'Last sync unknown', alert: false };
}

