// V3 pilot: a drill in progress lives on this device only (localStorage), one per takeaway, from the
// moment the drill opens: its attempt id and the id of the save it is heading for are kept before you
// leave for ChatGPT, so a reload, a second click or a retried save keeps the same identity. A draft is
// only ever replaced by the same attempt; starting another is New drill, which asks first when one is
// under way. The project's address is per device too, and only stored: the pilot opens a simulation.
import type { Role } from '../intelligence/kit';
import type { InterviewRef } from './corrections';

const DRAFT_KEY = 'my-planning-v3-drill:';
const LINK_KEY = 'my-planning-v3-project-link';

export type DrillStep = 'drill' | 'return';

export interface DrillDraft {
  v: 1;
  takeawayId: string;
  attemptId: string;
  /** The save this draft becomes: the same however many times it is confirmed. */
  revId: string;
  /** The saves it replaces, when it edits a saved correction. */
  supersedes: string[];
  role: Role;
  step: DrillStep;
  message: string;
  /** Your note was added to the message by your choice. */
  noteAdded: boolean;
  /** The source and its section, added by choice (V3 03). Absent in drafts kept before. */
  contextAdded?: boolean;
  correction: string;
  retestOn: string;
  link: boolean;
  interview: InterviewRef | null;
  startedAt: string;
}

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string): boolean {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}
function remove(key: string) {
  try { localStorage.removeItem(key); } catch { /* storage blocked: nothing kept to remove */ }
}

function isDraft(v: unknown, takeawayId: string): v is DrillDraft {
  const d = v as DrillDraft;
  return !!d && d.v === 1 && d.takeawayId === takeawayId && typeof d.attemptId === 'string' && typeof d.revId === 'string'
    && (d.step === 'drill' || d.step === 'return') && typeof d.message === 'string' && typeof d.correction === 'string';
}

export function readDraft(takeawayId: string): DrillDraft | null {
  const raw = read(DRAFT_KEY + takeawayId);
  if (!raw) return null;
  try {
    const d = JSON.parse(raw);
    return isDraft(d, takeawayId) ? { ...d, supersedes: Array.isArray(d.supersedes) ? d.supersedes : [], retestOn: d.retestOn || '', link: !!d.link, interview: d.interview ?? null } : null;
  } catch {
    return null;
  }
}

/**
 * Keeps a draft. Refused (false) when this device already holds another attempt's draft for the takeaway,
 * so one under way is never replaced by accident: `force` is New drill's, after asking.
 */
export function writeDraft(draft: DrillDraft, force = false): boolean {
  const held = readDraft(draft.takeawayId);
  if (held && held.attemptId !== draft.attemptId && !force) return false;
  return write(DRAFT_KEY + draft.takeawayId, JSON.stringify(draft));
}

/** Clears the draft once its save is confirmed: only that attempt's, never another begun since. */
export function clearDraft(takeawayId: string, attemptId: string) {
  const held = readDraft(takeawayId);
  if (held && held.attemptId === attemptId) remove(DRAFT_KEY + takeawayId);
}

export function discardDraft(takeawayId: string) {
  remove(DRAFT_KEY + takeawayId);
}

// ── The project's address, on this device ─────────────────────────────────

export function projectLink(): string | null {
  return read(LINK_KEY);
}

export type LinkProblem = 'empty' | 'not-https' | 'invalid';

/** An https address, as typed; nothing about a drill ever goes in it. */
export function checkLink(value: string): LinkProblem | null {
  const v = value.trim();
  if (!v) return 'empty';
  let url: URL;
  try { url = new URL(v); } catch { return 'invalid'; }
  if (url.protocol !== 'https:') return 'not-https';
  if (!url.hostname || url.username || url.password) return 'invalid';
  return null;
}

export function setProjectLink(value: string): boolean {
  if (checkLink(value)) return false;
  return write(LINK_KEY, new URL(value.trim()).toString());
}
