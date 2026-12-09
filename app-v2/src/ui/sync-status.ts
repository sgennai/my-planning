// What the More menu says while sync is failing: why, whether changes saved on this device have yet to reach the
// server, and when a sync last went through both ways. That time comes only from storage/db.ts
// (`lastSuccessfulSync`): loading and saving on this device never move it, and a device with no record of one is
// told it is unknown rather than given a time. Nothing here claims another device has anything: the server
// having it is all a sync proves.

export interface SyncProblem {
  /** The menu item's action: retrying, or a retry already under way. */
  title: string;
  /** Short lines under it: the reason, what this device still holds, the last sync. */
  lines: string[];
}

export function formatLastSynced(at: Date, now: Date = new Date()): string {
  const mins = Math.floor((now.getTime() - at.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hhmm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  if (at.toDateString() === now.toDateString()) return `today ${hhmm}`;
  return `${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${hhmm}`;
}

/**
 * Whether changes are still not on the server once a sync ends: what it reports of the changes it began with, or
 * any change saved while it ran, which it gathered too early to send. Null when the sync can't say.
 */
export function unsentAfterSync(reported: boolean | undefined, savedWhileRunning: boolean): boolean | null {
  return reported === undefined ? null : reported || savedWhileRunning;
}

/** No answer at all (the network, a timeout) rather than an answer that was an error. */
const unanswered = (error: Error) => error.name === 'TypeError' || error.name === 'AbortError';

export function describeSyncProblem({ error, online, syncing, unsent, lastSyncedAt, now = new Date() }: {
  error: Error;
  /** `navigator.onLine`: false is certain, true only means a network is there. */
  online: boolean;
  syncing: boolean;
  /** Changes saved here not yet on the server; null when not known. */
  unsent: boolean | null | undefined;
  lastSyncedAt: Date | null;
  now?: Date;
}): SyncProblem {
  const lines = [
    !online ? "You're offline" : unanswered(error) ? 'Sync server unreachable' : 'Sync server error',
  ];
  if (unsent === true) lines.push('Changes not yet sent');
  else if (unsent === false) lines.push('No changes waiting');
  lines.push(lastSyncedAt ? `Last synced ${formatLastSynced(lastSyncedAt, now)}` : 'Last sync unknown');
  return { title: syncing ? 'Syncing…' : 'Retry sync', lines };
}
