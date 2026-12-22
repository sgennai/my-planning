import { beforeEach, describe, expect, it } from 'vitest';
import { checkLink, clearDraft, discardDraft, projectLink, readDraft, setProjectLink, writeDraft, type DrillDraft } from './drafts';

const draft = (over: Partial<DrillDraft> = {}): DrillDraft => ({
  v: 1,
  takeawayId: 'is:t1',
  attemptId: 'a1',
  revId: 'r1',
  supersedes: [],
  role: 'challenge',
  step: 'drill',
  message: 'Run a 15-minute executive drill…',
  noteAdded: false,
  correction: '',
  retestOn: '',
  link: false,
  interview: null,
  startedAt: '2026-12-22T09:00:00.000Z',
  ...over,
});

beforeEach(() => localStorage.clear());

describe('a drill in progress', () => {
  it('is kept on this device, with its attempt and save ids, before anything leaves', () => {
    expect(writeDraft(draft())).toBe(true);
    expect(readDraft('is:t1')).toMatchObject({ attemptId: 'a1', revId: 'r1', step: 'drill' });
    expect(readDraft('is:other')).toBeNull();
  });

  it('is never replaced by another attempt by accident; New drill, having asked, may', () => {
    writeDraft(draft({ correction: 'Under way' }));
    expect(writeDraft(draft({ attemptId: 'a2', revId: 'q1' }))).toBe(false);
    expect(readDraft('is:t1')?.correction).toBe('Under way');
    expect(writeDraft(draft({ attemptId: 'a2', revId: 'q1' }), true)).toBe(true);
    expect(readDraft('is:t1')?.attemptId).toBe('a2');
  });

  it('keeps every change of the same attempt', () => {
    writeDraft(draft());
    writeDraft(draft({ step: 'return', correction: 'Lead with the cost.' }));
    expect(readDraft('is:t1')).toMatchObject({ step: 'return', correction: 'Lead with the cost.', revId: 'r1' });
  });

  it('is cleared by its own save only, never by another attempt\'s', () => {
    writeDraft(draft());
    clearDraft('is:t1', 'a-other');
    expect(readDraft('is:t1')).not.toBeNull();
    clearDraft('is:t1', 'a1');
    expect(readDraft('is:t1')).toBeNull();
    writeDraft(draft());
    discardDraft('is:t1');
    expect(readDraft('is:t1')).toBeNull();
  });

  it('reads nothing from a damaged draft', () => {
    localStorage.setItem('my-planning-v3-drill:is:t1', '{not json');
    expect(readDraft('is:t1')).toBeNull();
    localStorage.setItem('my-planning-v3-drill:is:t1', JSON.stringify({ ...draft(), takeawayId: 'is:t2' }));
    expect(readDraft('is:t1')).toBeNull();
  });
});

describe('the project link, on this device', () => {
  it('takes an https address only', () => {
    expect(checkLink('')).toBe('empty');
    expect(checkLink('chatgpt project')).toBe('invalid');
    expect(checkLink('http://project.example/x')).toBe('not-https');
    expect(checkLink('https://user:pw@project.example/x')).toBe('invalid');
    expect(checkLink(' https://project.example/executive-english ')).toBeNull();
  });

  it('is stored as typed, once checked', () => {
    expect(setProjectLink('http://project.example')).toBe(false);
    expect(projectLink()).toBeNull();
    expect(setProjectLink(' https://project.example/executive-english ')).toBe(true);
    expect(projectLink()).toBe('https://project.example/executive-english');
  });
});
