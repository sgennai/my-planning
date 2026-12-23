// V3 pilot: what a ChatGPT drill leaves behind, one correction to keep, as records in `data.content`
// beside Takeaways. Only this adapter writes or reads them; the sync, the schema and the singletons are
// untouched (the same path as the meeting kit's records).
//
// An attempt is one drill you chose to start: its id is made when the drill opens and kept in this
// device's draft before you leave for ChatGPT, so a reload or a second click resumes it rather than
// starting another. Each confirmed save of an attempt is one record, never changed afterwards:
//
//   cc:<attemptId>:<revId>   type coach-correction
//
// The same save replayed (a double click, a reload, a retried push, a second sync) is therefore the same
// record. An edit is a new record naming the saves it replaces (`supersedes`), so two devices never write
// over each other's words: an attempt shows its newest save, and two saves that each replace something the
// other doesn't know of (the same attempt edited on two devices) are both shown, as a conflict, until you
// keep one. Two attempts started on two devices are two corrections, both kept.
import { dayKeyOf, type DayKey } from '../routine/dates';
import { ROLES, type Role } from '../intelligence/kit';

export const CORRECTION_TYPE = 'coach-correction';

export interface InterviewRef {
  kind: 'question' | 'story';
  id: string;
}

export interface CorrectionRecord {
  id: string;
  type: typeof CORRECTION_TYPE;
  v: 1;
  takeawayId: string;
  attemptId: string;
  revId: string;
  /** The saves of this attempt this one replaces. */
  supersedes: string[];
  role: Role;
  correction: string;
  /** The Paris day of the save, for showing and filtering. */
  day: DayKey;
  savedAt: string;
  retestOn: DayKey | null;
  interview: InterviewRef | null;
  /** Set aside: kept, out of the usual lists (Coaching's Archived shows it). */
  archived?: boolean;
}

export const correctionId = (attemptId: string, revId: string) => `cc:${attemptId}:${revId}`;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (v: unknown): v is DayKey => typeof v === 'string' && DAY.test(v);

function isRef(v: unknown): v is InterviewRef {
  const r = v as InterviewRef;
  return !!r && (r.kind === 'question' || r.kind === 'story') && typeof r.id === 'string' && !!r.id;
}

/** A record of ours, whole: anything damaged or foreign is left where it is and never shown. */
export function isCorrection(rec: unknown): rec is CorrectionRecord {
  const r = rec as CorrectionRecord;
  return !!r && r.type === CORRECTION_TYPE
    && typeof r.id === 'string' && typeof r.attemptId === 'string' && typeof r.revId === 'string'
    && r.id === correctionId(r.attemptId, r.revId)
    && typeof r.takeawayId === 'string'
    && typeof r.correction === 'string' && r.correction.trim().length > 0
    && Array.isArray(r.supersedes) && r.supersedes.every(s => typeof s === 'string')
    && ROLES.some(x => x.id === r.role)
    && isDay(r.day) && typeof r.savedAt === 'string'
    && (r.retestOn === null || isDay(r.retestOn))
    && (r.interview === null || isRef(r.interview))
    && (r.archived === undefined || typeof r.archived === 'boolean');
}

export function correctionsIn(content: unknown[] | undefined): CorrectionRecord[] {
  return (content || []).filter(isCorrection);
}

export interface CorrectionInput {
  takeawayId: string;
  attemptId: string;
  revId: string;
  supersedes: string[];
  role: Role;
  correction: string;
  retestOn: DayKey | null;
  interview: InterviewRef | null;
  archived?: boolean;
}

export function makeCorrection(input: CorrectionInput, now = new Date()): CorrectionRecord {
  return {
    ...(input.archived ? { archived: true } : {}),
    id: correctionId(input.attemptId, input.revId),
    type: CORRECTION_TYPE,
    v: 1,
    takeawayId: input.takeawayId,
    attemptId: input.attemptId,
    revId: input.revId,
    supersedes: [...new Set(input.supersedes)].filter(s => s !== input.revId),
    role: input.role,
    correction: input.correction.trim(),
    day: dayKeyOf(now),
    savedAt: now.toISOString(),
    retestOn: input.retestOn,
    interview: input.interview,
  };
}

/** What a save says, without when it was made: two copies of one save compare equal. */
const wordsOfSave = (r: CorrectionRecord) =>
  JSON.stringify([r.correction, r.retestOn, r.interview?.kind ?? null, r.interview?.id ?? null, r.role, [...r.supersedes].sort(), !!r.archived]);

/**
 * The content with this save in it. A save already there with the same words is left as it is (the same
 * array comes back, so nothing is written): a replayed save changes nothing.
 */
export function withCorrection(content: unknown[] | undefined, record: CorrectionRecord): unknown[] {
  const list = content || [];
  const at = list.findIndex(r => (r as { id?: string })?.id === record.id);
  if (at === -1) return [...list, record];
  const existing = list[at];
  if (isCorrection(existing) && wordsOfSave(existing) === wordsOfSave(record)) return list;
  const next = list.slice();
  next[at] = record;
  return next;
}

export interface Attempt {
  attemptId: string;
  takeawayId: string;
  /** Saves nothing else replaces, newest first: one, or more when edited on two devices. */
  heads: CorrectionRecord[];
  /** The one to show: the newest head. */
  latest: CorrectionRecord;
  conflict: boolean;
  /** The Paris day the attempt was first saved. */
  day: DayKey;
}

const newestFirst = (a: CorrectionRecord, b: CorrectionRecord) =>
  b.savedAt.localeCompare(a.savedAt) || b.revId.localeCompare(a.revId);

export function attemptsOf(records: CorrectionRecord[]): Attempt[] {
  const by = new Map<string, CorrectionRecord[]>();
  for (const r of records) by.set(r.attemptId, [...(by.get(r.attemptId) ?? []), r]);
  const out: Attempt[] = [];
  for (const [attemptId, revs] of by) {
    const replaced = new Set(revs.flatMap(r => r.supersedes));
    const sorted = revs.slice().sort(newestFirst);
    const heads = sorted.filter(r => !replaced.has(r.revId));
    const shown = heads.length ? heads : sorted.slice(0, 1);
    // Copies that say the same thing are one version, whichever device saved them.
    const distinct = shown.filter((h, i) => shown.findIndex(o => o.correction === h.correction && o.retestOn === h.retestOn
      && o.interview?.id === h.interview?.id && o.interview?.kind === h.interview?.kind) === i);
    out.push({
      attemptId,
      takeawayId: sorted[0].takeawayId,
      heads: shown,
      latest: shown[0],
      conflict: distinct.length > 1,
      day: revs.map(r => r.day).sort()[0],
    });
  }
  return out.sort((a, b) => newestFirst(a.latest, b.latest));
}

export const attemptsFor = (content: unknown[] | undefined, takeawayId: string) =>
  attemptsOf(correctionsIn(content).filter(r => r.takeawayId === takeawayId));

/**
 * A new save of an attempt, replacing what it shows now (every head), with a change: unlinking it from
 * Interview Prep, archiving or bringing it back. Each is a revision like an edit, so nothing is lost and two
 * devices can't overwrite each other.
 */
export function revise(attempt: Attempt, change: Partial<Pick<CorrectionRecord, 'interview' | 'archived' | 'retestOn'>>, revId: string, now = new Date()): CorrectionRecord {
  const base = attempt.latest;
  return makeCorrection({
    takeawayId: base.takeawayId, attemptId: attempt.attemptId, revId, supersedes: attempt.heads.map(h => h.revId),
    role: base.role, correction: base.correction, retestOn: change.retestOn !== undefined ? change.retestOn : base.retestOn,
    interview: change.interview !== undefined ? change.interview : base.interview,
    archived: change.archived !== undefined ? change.archived : base.archived,
  }, now);
}

/**
 * Two devices changed one correction: the version you choose becomes a new save that replaces both heads;
 * both stay on record (history). The one way to settle it, from Takeaways or from Coaching.
 */
export function keepHead(attempt: Attempt, head: CorrectionRecord, revId: string, now = new Date()): CorrectionRecord {
  return makeCorrection({
    takeawayId: head.takeawayId, attemptId: attempt.attemptId, revId, supersedes: attempt.heads.map(h => h.revId),
    role: head.role, correction: head.correction, retestOn: head.retestOn, interview: head.interview, archived: head.archived,
  }, now);
}

/** Deleting for real: every save of the attempt goes (the sync sends each removal); nothing else is touched. */
export function withoutAttempt(content: unknown[] | undefined, attemptId: string): unknown[] {
  return (content || []).filter(r => !(isCorrection(r) && r.attemptId === attemptId));
}

/** The earlier saves of an attempt, newest first, for its history. */
export function historyOf(records: CorrectionRecord[], attempt: Attempt): CorrectionRecord[] {
  const shown = new Set(attempt.heads.map(h => h.id));
  return records.filter(r => r.attemptId === attempt.attemptId && !shown.has(r.id)).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

/** Every attempt whose shown save links this Interview Prep item. */
export const attemptsLinking = (content: unknown[] | undefined, ref: InterviewRef) =>
  attemptsOf(correctionsIn(content)).filter(a => a.heads.some(h => h.interview?.kind === ref.kind && h.interview.id === ref.id));

/** A takeaway just kept: the one record of its kind in `next` that `prev` didn't hold. */
export function addedTakeaway(prev: unknown[] | undefined, next: unknown[]): string | null {
  const before = new Set((prev || []).map(r => (r as { id?: string })?.id));
  const added = next.filter(r => {
    const x = r as { id?: string; type?: string };
    return x?.type === 'intel-saved' && typeof x.id === 'string' && !before.has(x.id);
  });
  return added.length === 1 ? (added[0] as { id: string }).id : null;
}

// ── Interview Prep, read only ─────────────────────────────────────────────

export interface InterviewOption extends InterviewRef {
  label: string;
}

const textOf = (v: unknown): string => {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return typeof o.en === 'string' ? o.en : Object.values(o).find((x): x is string => typeof x === 'string') ?? '';
  }
  return '';
};

/** The Interview Prep questions and stories on this device, to link by id. Nothing of theirs is written. */
export function interviewOptions(practiceItems: unknown[] | undefined, stories: unknown[] | undefined): InterviewOption[] {
  const live = (r: unknown) => !!r && !(r as { _deleted?: boolean })._deleted;
  const questions = (practiceItems || [])
    .filter(live)
    .filter(q => (q as { track?: string }).track === 'interview')
    .map(q => ({ kind: 'question' as const, id: String((q as { id: string }).id), label: textOf((q as { prompt?: unknown }).prompt).trim() }))
    .filter(q => q.id && q.label);
  const kept = (stories || [])
    .filter(live)
    .map(s => ({ kind: 'story' as const, id: String((s as { id: string }).id), label: String((s as { title?: string }).title ?? '').trim() }))
    .filter(s => s.id && s.label);
  const byLabel = (a: InterviewOption, b: InterviewOption) => a.label.localeCompare(b.label);
  return [...questions.sort(byLabel), ...kept.sort(byLabel)];
}

export const findOption = (options: InterviewOption[], ref: InterviewRef | null) =>
  ref ? options.find(o => o.kind === ref.kind && o.id === ref.id) ?? null : null;

export const refLabel = (ref: InterviewRef) => (ref.kind === 'question' ? 'Question' : 'Story');

/** "Friday, 8 January 2027": a day key as the day it names, in Paris. */
export function longDay(day: DayKey): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, d, 12)));
}
