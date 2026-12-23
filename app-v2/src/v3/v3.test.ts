// V3 03: Career's map, the Library's podcasts and webinars, and the agenda's calendars.
import { describe, expect, it } from 'vitest';
import { CAREER, ELSEWHERE, unmapped, careerStep, careerFacts } from './career';
import { DEFAULT_MODULES } from '../modules/seed-modules';
import { cleanUrl, itemsOf, isItem, newItem, patchItem, withItem, withoutItem } from './library';
import { agendaFor, personalOf, withPersonal, PERSONAL_ID } from './agenda';
import { parseICS } from '../helpers/ics-parser';

const TRACKS = ['interview', 'clevel', 'sales', 'execpresence', 'bfsi', 'leadership'];

describe('Career', () => {
  it('has the ten entries, in order', () => {
    expect(CAREER.map(e => e.title)).toEqual([
      'Interview preparation', 'Complex B2B sales', 'Executive presence', 'C-level discovery', 'Agentic AI',
      'Certifications', 'Industry fluency', 'Leadership', 'Pitch & stories', 'LinkedIn',
    ]);
    expect(CAREER.every(e => e.actions.length > 0)).toBe(true);
  });

  it('reaches every Setup module and every Practice track by id', () => {
    const ids = DEFAULT_MODULES.map(m => m.id);
    expect(ids).toHaveLength(14);
    expect(unmapped(ids, TRACKS)).toEqual({ modules: [], tracks: [] });
    for (const id of CAREER.flatMap(e => e.modules)) expect(ids).toContain(id);
    for (const id of Object.keys(ELSEWHERE)) expect(ids).toContain(id);
  });

  it('lists a module or track no entry names, so nothing is lost', () => {
    expect(unmapped(['mod-interview-prep', 'mod-custom'], [...TRACKS, 'new-track'])).toEqual({ modules: ['mod-custom'], tracks: ['new-track'] });
  });
});

describe('Podcasts and Webinars', () => {
  const now = new Date('2026-12-22T09:00:00Z');
  it('keeps an episode with its link, place, note and progress', () => {
    const ep = newItem('podcast', '  Pricing agents  ', 'https://example.com/ep/12', now);
    expect(isItem(ep)).toBe(true);
    expect(ep.title).toBe('Pricing agents');
    expect(ep.progress).toBe('not-started');
    let content: unknown[] = withItem([{ id: 'x', type: 'other' }], ep);
    content = patchItem(content, ep.id, { resumeAt: '34:10', note: 'Good on pilots', progress: 'in-progress' }, new Date('2026-12-22T10:00:00Z'));
    const [kept] = itemsOf(content, 'podcast');
    expect(kept).toMatchObject({ resumeAt: '34:10', note: 'Good on pilots', progress: 'in-progress', editedAt: '2026-12-22T10:00:00.000Z' });
    expect(itemsOf(content, 'webinar')).toEqual([]);
    expect(withoutItem(content, ep.id)).toEqual([{ id: 'x', type: 'other' }]);
  });

  it('takes web addresses only', () => {
    expect(cleanUrl(' https://example.com/a ')).toBe('https://example.com/a');
    expect(cleanUrl('javascript:alert(1)')).toBeNull();
    expect(cleanUrl('not a link')).toBeNull();
  });
});

describe('the personal calendar', () => {
  it('lives in its own record, apart from the calendar settings', () => {
    const content = withPersonal([{ id: 'other' }], ' https://cal.example/p.ics ');
    expect(personalOf(content)).toMatchObject({ id: PERSONAL_ID, type: 'calendar-source', url: 'https://cal.example/p.ics', label: 'Personal' });
    expect(withPersonal(content, '')).toEqual([{ id: 'other' }]);
    expect(personalOf([{ id: PERSONAL_ID, type: 'something-else', url: 'x' }])).toBeNull();
  });
});

describe("a day's agenda", () => {
  const ics = (uid: string, title: string, start: string, end: string) => parseICS(
    ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${title}`, `DTSTART:${start}`, `DTEND:${end}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'));
  const feed = (events: unknown[]) => ({ events, lastFetched: new Date(), error: '' });
  const paris = Intl.DateTimeFormat().resolvedOptions().timeZone === 'Europe/Paris';

  it('shows Household and Personal, and Work only when asked', () => {
    const feeds = {
      household: feed(ics('h1', 'School concert', '20261222T170000Z', '20261222T180000Z')),
      personal: feed(ics('p1', 'Dentist', '20261222T103000Z', '20261222T110000Z')),
      work: feed(ics('w1', 'Quarterly business review', '20261222T130000Z', '20261222T140000Z')),
    };
    const day = new Date(2026, 11, 22, 12);
    const hidden = agendaFor({}, day, feeds, { work: false }).map(i => i.title);
    expect(hidden).toEqual(expect.arrayContaining(['School concert', 'Dentist']));
    expect(hidden).not.toContain('Quarterly business review');
    expect(agendaFor({}, day, feeds, { work: true }).map(i => i.title)).toContain('Quarterly business review');
  });

  it.runIf(paris)('places an event at its Paris time across the change to summer time', () => {
    // Sunday 28 March 2027: 07:00 UTC is 09:00 in Paris (CEST); the Saturday before, 08:00 UTC is 09:00 (CET).
    const sunday = agendaFor({}, new Date(2027, 2, 28, 12), { household: feed(ics('d1', 'Market', '20270328T070000Z', '20270328T080000Z')) }, { work: false });
    const saturday = agendaFor({}, new Date(2027, 2, 27, 12), { household: feed(ics('d0', 'Market', '20270327T080000Z', '20270327T090000Z')) }, { work: false });
    expect(sunday.find(i => i.title === 'Market')?.start).toBe(9 * 60);
    expect(saturday.find(i => i.title === 'Market')?.start).toBe(9 * 60);
  });
});

describe('Career, V3.1: a precise first step, then the work to resume', () => {
  const entry = (id: string) => CAREER.find(e => e.id === id)!;
  it('starts with a precise step when nothing is done, and counts nothing for an opening', () => {
    const data = { practiceItems: [{ id: 'q1', track: 'interview', prompt: 'Why this role?' }, { id: 'q2', track: 'interview', prompt: 'Your biggest deal?' }], stories: [{ id: 's1', title: 'Turnaround', createdAt: '2026-12-01T09:00:00Z' }] };
    expect(careerStep(entry('interview-preparation'), data)).toEqual({ resumed: false, step: { label: 'Choose a question', action: 'practice', track: 'interview' } });
    expect(careerFacts(entry('interview-preparation'), data)).toEqual(['0 of 2 questions practised', '1 story saved']);
    expect(careerStep(entry('pitch-stories'), data)).toMatchObject({ resumed: true, step: { action: 'story-bank', mode: 'stories', label: 'Continue: “Turnaround”' } });
    expect(careerStep(entry('linkedin'), {})).toEqual({ resumed: false, step: { label: 'Start a draft', action: 'create' } });
    expect(careerStep(entry('certifications'), {}).step).toEqual({ label: 'Choose a module in Setup', action: 'setup' });
  });
  it('resumes the latest question practised or answered, by id, in its track', () => {
    const data = { practiceItems: [
      { id: 'q1', track: 'interview', prompt: 'Why this role?', lastPracticedAt: '2026-12-03T10:00:00Z', updatedAt: '2026-12-03T10:00:00Z' },
      { id: 'q2', track: 'interview', prompt: 'Your biggest deal?', answer: { coreMessage: 'Closed a bank' }, updatedAt: '2026-12-10T10:00:00Z' },
      { id: 'q3', track: 'sales', prompt: 'Qualify a deal', lastPracticedAt: '2026-12-20T10:00:00Z' },
      { id: 'q4', track: 'interview', prompt: 'Opened only', updatedAt: '2026-12-21T10:00:00Z' },
    ] };
    expect(careerStep(entry('interview-preparation'), data)).toEqual({ resumed: true, step: { label: 'Continue: “Your biggest deal?”', detail: 'answer edited 10 Dec', action: 'practice', track: 'interview', question: 'q2' } });
    expect(careerStep(entry('complex-b2b-sales'), data).step).toMatchObject({ question: 'q3', detail: 'practised 20 Dec' });
    expect(careerFacts(entry('interview-preparation'), data)[0]).toBe('1 of 3 questions practised');
  });
  it('resumes the latest draft in Create', () => {
    const data = { create: { posts: [{ id: 'p1', hook: 'Agents in banking', status: 'drafting', updatedAt: '2026-12-12T09:00:00Z' }, { id: 'p2', hook: 'Old', status: 'published', updatedAt: '2026-12-20T09:00:00Z' }] } };
    expect(careerStep(entry('linkedin'), data)).toEqual({ resumed: true, step: { label: 'Continue the draft “Agents in banking”', detail: 'edited 12 Dec', action: 'create' } });
  });
});
