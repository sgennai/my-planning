// V3: what sync is doing, as the shell and Today say it.
import { describeSyncProblem } from '../ui/sync-status';

export interface SyncState {
  error: Error | null;
  syncing: boolean;
  unsent: boolean | null;
  lastSyncedAt: Date | null;
  onRetry: () => void;
}

/**
 * What sync is doing: a line, waiting changes said even when nothing failed (REL-12), and the same in two or
 * three words for the sidebar (V3.1: "Changes waiting t…" was cut there; the whole line is in the account
 * menu and in Settings, Sync and backup).
 */
export function syncLine(s: SyncState): { text: string; short: string; alert: boolean } {
  const at = s.lastSyncedAt?.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (s.error) {
    const p = describeSyncProblem({ error: s.error, online: navigator.onLine, syncing: s.syncing, unsent: s.unsent, lastSyncedAt: s.lastSyncedAt });
    return { text: p.lines.join(' · '), short: navigator.onLine ? 'Sync problem' : 'Offline', alert: true };
  }
  if (s.syncing) return { text: 'Syncing…', short: 'Syncing…', alert: false };
  if (s.unsent) return { text: 'Changes waiting to sync', short: 'Waiting to sync', alert: false };
  if (at) return { text: `All changes synced · ${at}`, short: `Synced ${at}`, alert: false };
  return { text: 'Last sync unknown', short: 'Not synced yet', alert: false };
}

