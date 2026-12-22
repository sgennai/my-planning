// V3 03: what Coaching does to a correction (unlink, archive, delete) and the drill's own role and context.
import { describe, expect, it } from 'vitest';
import { attemptsOf, correctionsIn, historyOf, makeCorrection, revise, withCorrection, withoutAttempt, type CorrectionInput } from './corrections';
import { contextLine, drillMessage, messageFor, withContext } from './prompt';
import type { SavedInsight } from '../intelligence/saved';

const input = (over: Partial<CorrectionInput> = {}): CorrectionInput => ({
  takeawayId: 'is:t1', attemptId: 'a1', revId: 'r1', supersedes: [], role: 'challenge',
  correction: 'Lead with the cost of a correctly resolved case.', retestOn: '2026-12-29',
  interview: { kind: 'question', id: 'q-7' }, ...over,
});
const at = (iso: string) => new Date(iso);

describe('changing a correction from Coaching', () => {
  const first = makeCorrection(input(), at('2026-12-22T09:00:00Z'));
  const other = { id: 'is:t1', type: 'intel-saved' };
  const content = [other, first];

  it('unlinks from Interview Prep as a new revision, keeping the earlier one', () => {
    const [attempt] = attemptsOf(correctionsIn(content));
    const next = withCorrection(content, revise(attempt, { interview: null }, 'r2', at('2026-12-22T10:00:00Z')));
    const records = correctionsIn(next);
    const [after] = attemptsOf(records);
    expect(after.latest.interview).toBeNull();
    expect(after.latest.correction).toBe(first.correction);
    expect(after.latest.retestOn).toBe('2026-12-29');
    expect(after.conflict).toBe(false);
    expect(historyOf(records, after).map(r => r.revId)).toEqual(['r1']);
    expect(next).toContain(other);
  });

  it('archives and brings back, each kept as a revision', () => {
    const [attempt] = attemptsOf(correctionsIn(content));
    const archived = withCorrection(content, revise(attempt, { archived: true }, 'r2', at('2026-12-22T10:00:00Z')));
    const [a2] = attemptsOf(correctionsIn(archived));
    expect(a2.latest.archived).toBe(true);
    expect(a2.latest.interview).toEqual({ kind: 'question', id: 'q-7' });
    const back = withCorrection(archived, revise(a2, { archived: false }, 'r3', at('2026-12-22T11:00:00Z')));
    const [a3] = attemptsOf(correctionsIn(back));
    expect(a3.latest.archived).toBeFalsy();
    expect(historyOf(correctionsIn(back), a3)).toHaveLength(2);
  });

  it('replaces both versions after a change on two devices', () => {
    const b = makeCorrection(input({ revId: 'r2', supersedes: ['r1'], correction: 'Mac' }), at('2026-12-22T10:00:00Z'));
    const c = makeCorrection(input({ revId: 'r3', supersedes: ['r1'], correction: 'iPhone' }), at('2026-12-22T10:01:00Z'));
    const both = [first, b, c];
    const [attempt] = attemptsOf(both);
    expect(attempt.conflict).toBe(true);
    const [after] = attemptsOf(correctionsIn(withCorrection(both, revise(attempt, { archived: true }, 'r4', at('2026-12-22T11:00:00Z')))));
    expect(after.conflict).toBe(false);
    expect(after.latest.supersedes.sort()).toEqual(['r2', 'r3']);
  });

  it('deletes only that attempt, every save of it, and nothing else', () => {
    const elsewhere = makeCorrection(input({ attemptId: 'a2', revId: 'x1' }), at('2026-12-22T09:30:00Z'));
    const [attempt] = attemptsOf([first]);
    const two = withCorrection(withCorrection(content, elsewhere), revise(attempt, { interview: null }, 'r2'));
    const left = withoutAttempt(two, 'a1');
    expect(correctionsIn(left).map(r => r.id)).toEqual(['cc:a2:x1']);
    expect(left).toContain(other);
  });
});

const item: SavedInsight = {
  id: 'is:t1', type: 'intel-saved', kind: 'labelled', feedId: 'enterprise-ai-challenge', driveFileId: 'f1',
  editionTitle: 'When an AI pilot stops paying for itself', editionDate: '2026-12-22', editionTime: '08:14', sourceUrl: '',
  sectionId: 's5', sectionTitle: 'Executive discovery questions', label: 'Question for a CFO',
  text: '"How does cost per resolution change if the review rate doubles?"', note: 'Budget review.', tags: [], savedAt: '2026-12-22T09:00:00Z',
};

describe("the drill's message", () => {
  it('adds where it comes from only when asked, with the brief and its section only', () => {
    expect(drillMessage(item, 'challenge')).not.toContain('Context:');
    expect(contextLine(item)).toBe('When an AI pilot stops paying for itself — Executive discovery questions');
    expect(withContext('Hi', item)).toBe('Hi\n\nContext: When an AI pilot stops paying for itself — Executive discovery questions');
  });

  it('tells an unedited text for a role from an edited one', () => {
    const plain = messageFor(item, 'challenge', { note: false, context: false });
    expect(plain).toBe(drillMessage(item, 'challenge'));
    const both = messageFor(item, 'opening', { note: true, context: true });
    expect(both.startsWith(drillMessage(item, 'opening'))).toBe(true);
    expect(both).toContain('Context: ');
    expect(both.endsWith('My note: Budget review.')).toBe(true);
    expect(messageFor(item, 'opening', { note: false, context: false })).not.toBe(plain);
  });
});
