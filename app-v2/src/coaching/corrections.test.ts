import { describe, expect, it } from 'vitest';
import {
  addedTakeaway, attemptsFor, attemptsLinking, attemptsOf, correctionId, correctionsIn, interviewOptions, isCorrection,
  longDay, makeCorrection, withCorrection, type CorrectionInput,
} from './corrections';

const input = (over: Partial<CorrectionInput> = {}): CorrectionInput => ({
  takeawayId: 'is:t1',
  attemptId: 'a1',
  revId: 'r1',
  supersedes: [],
  role: 'challenge',
  correction: '  Lead with the cost of a correctly resolved case.  ',
  retestOn: null,
  interview: null,
  ...over,
});

const at = (iso: string) => new Date(iso);

describe('a correction record', () => {
  it('is named by its attempt and its save, trimmed, dated by the Paris day', () => {
    // 23:30 UTC on the 22nd is already the 23rd in Paris.
    const r = makeCorrection(input(), at('2026-12-22T23:30:00Z'));
    expect(r.id).toBe('cc:a1:r1');
    expect(r.id).toBe(correctionId('a1', 'r1'));
    expect(r.correction).toBe('Lead with the cost of a correctly resolved case.');
    expect(r.day).toBe('2026-12-23');
    expect(r.type).toBe('coach-correction');
    expect(isCorrection(r)).toBe(true);
  });

  it('never lists itself among the saves it replaces', () => {
    expect(makeCorrection(input({ supersedes: ['r1', 'r0', 'r0'] })).supersedes).toEqual(['r0']);
  });

  it('refuses a damaged or foreign record rather than showing it', () => {
    const good = makeCorrection(input());
    expect(isCorrection({ ...good, id: 'cc:other:r1' })).toBe(false);
    expect(isCorrection({ ...good, correction: '   ' })).toBe(false);
    expect(isCorrection({ ...good, role: 'monologue' })).toBe(false);
    expect(isCorrection({ ...good, day: '22/12/2026' })).toBe(false);
    expect(isCorrection({ ...good, interview: { kind: 'video', id: 'x' } })).toBe(false);
    expect(isCorrection({ ...good, type: 'intel-saved' })).toBe(false);
    expect(correctionsIn([good, null, 'x', { ...good, id: 'bad' }])).toEqual([good]);
  });
});

describe('one confirmed save is one record', () => {
  const first = makeCorrection(input(), at('2026-12-22T10:00:00Z'));

  it('adds a new save', () => {
    const content = withCorrection([{ id: 'is:t1', type: 'intel-saved' }], first);
    expect(correctionsIn(content)).toHaveLength(1);
  });

  it('changes nothing when the same save comes again, later (a double click, a reload, a second sync)', () => {
    const content = withCorrection([], first);
    const replay = makeCorrection(input(), at('2026-12-22T10:00:05Z'));
    expect(withCorrection(content, replay)).toBe(content);
    expect(withCorrection(withCorrection(content, replay), first)).toBe(content);
  });

  it('puts a save that never went through right in its place, keeping one record', () => {
    const content = withCorrection([], first);
    const corrected = makeCorrection(input({ correction: 'Shorter: lead with the cost.' }));
    const next = withCorrection(content, corrected);
    expect(correctionsIn(next)).toHaveLength(1);
    expect(correctionsIn(next)[0].correction).toBe('Shorter: lead with the cost.');
  });
});

describe('attempts', () => {
  const r1 = makeCorrection(input(), at('2026-12-22T10:00:00Z'));
  const r2 = makeCorrection(input({ revId: 'r2', supersedes: ['r1'], correction: 'Edited once.' }), at('2026-12-22T11:00:00Z'));

  it('shows the newest save of an attempt', () => {
    const [a] = attemptsOf([r1, r2]);
    expect(a.latest.correction).toBe('Edited once.');
    expect(a.conflict).toBe(false);
    expect(a.day).toBe('2026-12-22');
  });

  it('keeps two attempts started apart as two corrections, newest first', () => {
    const other = makeCorrection(input({ attemptId: 'a2', revId: 'q1', correction: 'Second drill.' }), at('2026-12-22T12:00:00Z'));
    const list = attemptsOf([r1, other]);
    expect(list.map(a => a.attemptId)).toEqual(['a2', 'a1']);
  });

  it('shows an attempt edited on two devices as a conflict, both versions kept, none dropped', () => {
    const onMac = makeCorrection(input({ revId: 'm2', supersedes: ['r1'], correction: 'Mac version.' }), at('2026-12-22T11:00:00Z'));
    const onIpad = makeCorrection(input({ revId: 'i2', supersedes: ['r1'], correction: 'iPad version.' }), at('2026-12-22T11:05:00Z'));
    const [a] = attemptsOf([r1, onMac, onIpad]);
    expect(a.conflict).toBe(true);
    expect(a.heads.map(h => h.correction)).toEqual(['iPad version.', 'Mac version.']);
    // Keeping one replaces both; both stay on record.
    const kept = makeCorrection(input({ revId: 'k3', supersedes: ['m2', 'i2'], correction: 'Mac version.' }), at('2026-12-22T12:00:00Z'));
    const [b] = attemptsOf([r1, onMac, onIpad, kept]);
    expect(b.conflict).toBe(false);
    expect(b.latest.revId).toBe('k3');
  });

  it('is no conflict when two devices wrote the same words', () => {
    const a2 = makeCorrection(input({ revId: 'x2', supersedes: ['r1'], correction: 'Same.' }), at('2026-12-22T11:00:00Z'));
    const b2 = makeCorrection(input({ revId: 'y2', supersedes: ['r1'], correction: 'Same.' }), at('2026-12-22T11:01:00Z'));
    expect(attemptsOf([r1, a2, b2])[0].conflict).toBe(false);
  });

  it('lists a takeaway\'s attempts and the ones linking an Interview Prep item', () => {
    const linked = makeCorrection(input({ attemptId: 'a3', revId: 'z1', interview: { kind: 'question', id: 'pq-1' } }));
    const elsewhere = makeCorrection(input({ takeawayId: 'is:t2', attemptId: 'a4', revId: 'w1' }));
    const content = [r1, linked, elsewhere];
    expect(attemptsFor(content, 'is:t1').map(a => a.attemptId).sort()).toEqual(['a1', 'a3']);
    expect(attemptsLinking(content, { kind: 'question', id: 'pq-1' }).map(a => a.attemptId)).toEqual(['a3']);
    expect(attemptsLinking(content, { kind: 'story', id: 'pq-1' })).toEqual([]);
  });
});

describe('the takeaway just kept', () => {
  it('is the one new takeaway, else none', () => {
    const prev = [{ id: 'is:old', type: 'intel-saved' }];
    expect(addedTakeaway(prev, [...prev, { id: 'is:new', type: 'intel-saved' }])).toBe('is:new');
    expect(addedTakeaway(prev, prev)).toBeNull();
    expect(addedTakeaway(prev, [...prev, { id: 'mk:main', type: 'intel-kit' }])).toBeNull();
  });
});

describe('Interview Prep, read only', () => {
  it('offers its questions and stories by id, nothing else', () => {
    const options = interviewOptions(
      [
        { id: 'pq-scale', track: 'interview', prompt: 'Would you scale this pilot?' },
        { id: 'pq-fr', track: 'interview', prompt: { en: 'Why this role?', fr: 'Pourquoi ce poste ?' } },
        { id: 'cl-1', track: 'clevel', prompt: 'A C-level drill' },
        { id: 'pq-gone', track: 'interview', prompt: 'Removed', _deleted: true },
      ],
      [{ id: 'st-1', title: 'The pilot that paid back' }],
    );
    expect(options).toEqual([
      { kind: 'question', id: 'pq-fr', label: 'Why this role?' },
      { kind: 'question', id: 'pq-scale', label: 'Would you scale this pilot?' },
      { kind: 'story', id: 'st-1', label: 'The pilot that paid back' },
    ]);
  });

  it('says a retest day in words', () => {
    expect(longDay('2027-01-08')).toBe('Friday, 8 January 2027');
  });
});
