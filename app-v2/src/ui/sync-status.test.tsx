// @vitest-environment jsdom
// What More says while sync is failing (O1 / U24 of the Phase 02 audit): the reason, what this device still
// holds, and the last sync that went both ways, never a time made up from a local save. Then the menu itself.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { describeSyncProblem, formatLastSynced, unsentAfterSync } from './sync-status';
import { AppShell } from './AppShell';

const NOW = new Date(2026, 11, 9, 10, 40);
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60000);
const network = () => new TypeError('Failed to fetch');

describe('the words for a failing sync', () => {
  it('offline, with a change saved here and an earlier sync: all three said', () => {
    expect(describeSyncProblem({ error: network(), online: false, syncing: false, unsent: true, lastSyncedAt: minutesAgo(25), now: NOW }))
      .toEqual({ title: 'Retry sync', lines: ["You're offline", 'Changes not yet sent', 'Last synced 25m ago'] });
  });

  it('online but no answer (network, timeout): the server could not be reached', () => {
    expect(describeSyncProblem({ error: network(), online: true, syncing: false, unsent: false, lastSyncedAt: minutesAgo(90), now: NOW }).lines)
      .toEqual(["Sync server unreachable", 'No changes waiting', 'Last synced today 09:10']);
    const timeout = Object.assign(new Error('aborted'), { name: 'AbortError' });
    expect(describeSyncProblem({ error: timeout, online: true, syncing: false, unsent: null, lastSyncedAt: null, now: NOW }).lines[0])
      .toBe("Sync server unreachable");
  });

  it('an answer that was an error: said as an error, not as unreachable', () => {
    expect(describeSyncProblem({ error: new Error('Pull failed: Unauthorized'), online: true, syncing: false, unsent: true, lastSyncedAt: null, now: NOW }).lines[0])
      .toBe('Sync server error');
  });

  it('a device with no record of a sync: unknown, never a time', () => {
    expect(describeSyncProblem({ error: network(), online: false, syncing: false, unsent: true, lastSyncedAt: null, now: NOW }).lines.at(-1))
      .toBe('Last sync unknown');
  });

  it('what this device holds, when not known, is not claimed either way', () => {
    expect(describeSyncProblem({ error: network(), online: false, syncing: false, unsent: null, lastSyncedAt: null, now: NOW }).lines)
      .toEqual(["You're offline", 'Last sync unknown']);
  });

  it('a retry under way says so', () => {
    expect(describeSyncProblem({ error: network(), online: true, syncing: true, unsent: true, lastSyncedAt: null, now: NOW }).title).toBe('Syncing…');
  });

  it('times read as before: just now, minutes, today, another day', () => {
    expect(formatLastSynced(minutesAgo(0), NOW)).toBe('just now');
    expect(formatLastSynced(minutesAgo(59), NOW)).toBe('59m ago');
    expect(formatLastSynced(new Date(2026, 11, 9, 8, 5), NOW)).toBe('today 08:05');
    expect(formatLastSynced(new Date(2026, 11, 7, 21, 30), NOW)).toBe('7 Dec 21:30');
  });
});

describe('what a sync leaves unsent', () => {
  it('a change saved while the sync ran is never reported as sent, whatever the sync reports', () => {
    expect(unsentAfterSync(false, true)).toBe(true);
    expect(unsentAfterSync(true, false)).toBe(true);
    expect(unsentAfterSync(false, false)).toBe(false);
  });
  it('a sync that cannot say leaves it unknown', () => {
    expect(unsentAfterSync(undefined, true)).toBeNull();
  });
});

describe('the More menu', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  afterEach(cleanup);

  const shell = (props: Partial<Parameters<typeof AppShell>[0]>) => render(
    <AppShell appPage="routine" onNavigate={() => {}} data={null} theme="light" onToggleTheme={() => {}}
      onOpenSettings={() => {}} onSignOut={() => {}} lastSyncedAt={null} onRetrySync={() => {}} {...props}>
      <main />
    </AppShell>,
  );
  const openMore = () => fireEvent.click(screen.getByRole('button', { name: /^More/ }));

  it('no failure: no dot, no sync item', () => {
    shell({ lastSyncedAt: new Date() });
    expect(screen.getByRole('button', { name: 'More' })).toBeInTheDocument();
    openMore();
    expect(screen.queryByRole('menuitem', { name: /sync/i })).toBeNull();
  });

  it('a failure: the dot, and an item whose words come from the real sync time, the reason and what is waiting', () => {
    const onRetrySync = vi.fn();
    const synced = new Date(Date.now() - 25 * 60000);
    shell({ syncError: network(), unsent: true, lastSyncedAt: synced, onRetrySync });
    openMore();
    const item = within(screen.getByRole('menu')).getByRole('menuitem', { name: /Retry sync/ });
    const lines = [...item.querySelectorAll('small')].map(s => s.textContent);
    expect(lines.slice(1)).toEqual(['Changes not yet sent', 'Last synced 25m ago']);
    expect(screen.getByRole('button', { name: 'More, sync unavailable' })).toBeInTheDocument();
    fireEvent.click(item);
    expect(onRetrySync).toHaveBeenCalledTimes(1);
  });

  it('never synced: unknown', () => {
    shell({ syncError: network(), unsent: true, lastSyncedAt: null });
    openMore();
    expect(within(screen.getByRole('menu')).getByText('Last sync unknown')).toBeInTheDocument();
  });

  it('a retry under way: Syncing…', () => {
    shell({ syncError: network(), syncing: true, lastSyncedAt: null });
    openMore();
    expect(within(screen.getByRole('menu')).getByRole('menuitem', { name: /Syncing…/ })).toBeInTheDocument();
  });
});
