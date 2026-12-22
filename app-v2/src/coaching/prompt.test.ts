import { describe, expect, it } from 'vitest';
import { counterpartOf, drillMessage, withNote, DAILY_LESSON_COMMAND } from './prompt';
import type { SavedInsight } from '../intelligence/saved';

const question: SavedInsight = {
  id: 'is:0b3c1f9e-1111-4222-8333-944455556666',
  type: 'intel-saved',
  kind: 'labelled',
  feedId: 'enterprise-ai-challenge',
  driveFileId: '1PilotChallenge2026122200000000000000000',
  editionTitle: 'When an AI pilot stops paying for itself',
  editionDate: '2026-12-22',
  editionTime: '08:14',
  sourceUrl: 'https://docs.google.com/document/d/1PilotChallenge2026122200000000000000000/edit',
  sectionId: 'executive-discovery-questions',
  sectionTitle: 'Executive discovery questions',
  label: 'Question for a CFO',
  text: '"How does cost per resolution change if the review rate doubles?"',
  note: 'Ties to the support budget review.',
  tags: [],
  savedAt: '2026-12-22T09:00:00.000Z',
};

describe('the drill message', () => {
  it('is the contract\'s example for a challenge, the question as the source has it', () => {
    expect(drillMessage(question, 'challenge')).toBe([
      'Run a 15-minute executive drill in British English. Leave my daily lesson and its checkpoint unchanged.',
      'Play a sceptical CFO. I want to challenge an assumption. My question is “How does cost per resolution change if the review rate doubles?”',
      'Ask me to open. Wait, then raise one objection based on my answer. Ask for a shorter retry and finish with one correction to keep.',
    ].join('\n\n'));
  });

  it('holds no identifier, link, note or hidden content', () => {
    for (const role of ['opening', 'challenge', 'follow-up', 'argument'] as const) {
      const m = drillMessage(question, role);
      expect(m).not.toMatch(/https?:|docs\.google|is:|1PilotChallenge|[0-9a-f]{8}-[0-9a-f]{4}/i);
      expect(m).not.toContain(question.note);
      expect(m).not.toMatch(/[\u200B-\u200D\uFEFF]/);
      expect(m).toContain('How does cost per resolution change if the review rate doubles?');
    }
  });

  it('works a different part of the conversation for each role', () => {
    const messages = (['opening', 'challenge', 'follow-up', 'argument'] as const).map(r => drillMessage(question, r));
    expect(new Set(messages).size).toBe(4);
    expect(messages[0]).toContain('open the conversation');
    expect(messages[2]).toContain('follow up');
    expect(messages[3]).toContain('defend a recommendation');
  });

  it('plays the executive the source names, else a senior one, never guessed from the words', () => {
    expect(counterpartOf({ label: 'Question for a CFO' })).toBe('a sceptical CFO');
    expect(counterpartOf({ label: 'Opening question' })).toBe('a sceptical senior executive');
    expect(counterpartOf({ label: null })).toBe('a sceptical senior executive');
  });

  it('says "point" for what isn\'t a question', () => {
    expect(drillMessage({ ...question, kind: 'passage', label: null, text: 'Cost per resolution beats deflection.' }, 'argument'))
      .toContain('My point is “Cost per resolution beats deflection.”');
  });

  it('adds your note only when you choose to', () => {
    const m = withNote(drillMessage(question, 'challenge'), question.note);
    expect(m.endsWith('\n\nMy note: Ties to the support budget review.')).toBe(true);
  });

  it('keeps the daily lesson\'s command exactly', () => {
    expect(DAILY_LESSON_COMMAND).toBe("Start today's lesson");
  });
});
