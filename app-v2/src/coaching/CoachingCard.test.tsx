import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CoachingCard, type CoachingContext } from './CoachingCard';
import { correctionsIn } from './corrections';
import { kitOf, roleOf } from '../intelligence/kit';
import type { SavedInsight } from '../intelligence/saved';

const takeaway: SavedInsight = {
  id: 'is:pilot-question',
  type: 'intel-saved',
  kind: 'labelled',
  feedId: 'enterprise-ai-challenge',
  driveFileId: '1PilotChallenge2026122200000000000000000',
  editionTitle: 'When an AI pilot stops paying for itself',
  editionDate: '2026-12-22',
  editionTime: '08:14',
  sourceUrl: '',
  sectionId: 'executive-discovery-questions',
  sectionTitle: 'Executive discovery questions',
  label: 'Question for a CFO',
  text: '"How does cost per resolution change if the review rate doubles?"',
  note: '',
  tags: [],
  savedAt: '2026-12-22T09:00:00.000Z',
};
const practiceItems = [{ id: 'pq-pilot-scale', track: 'interview', prompt: 'Would you scale this pilot?' }];

type Data = { content: unknown[]; practiceItems: unknown[]; stories: unknown[] };

function Harness({ start, log, here = true, onBack = () => {} }: { start: Data; log: Data[]; here?: boolean; onBack?: () => void }) {
  const [data, setData] = useState(start);
  const ctx: CoachingContext = {
    content: data.content,
    practiceItems: data.practiceItems,
    stories: data.stories,
    persist: mutator => {
      const next = mutator(log[log.length - 1] ?? data) as Data;
      log.push(next);
      setData(next);
      return Promise.resolve(true);
    },
    onNote: () => {},
    sourceHere: () => here,
  };
  return (
    <CoachingCard item={takeaway} kit={kitOf(data.content)} saved={[takeaway]} ctx={ctx} headId="h" onRole={() => {}} onKit={() => {}} onBack={onBack} />
  );
}

const fresh = (): Data => ({ content: [takeaway], practiceItems, stories: [] });
const latest = (log: Data[], start: Data) => (log[log.length - 1] ?? start);

beforeEach(() => { localStorage.clear(); });
afterEach(() => { vi.restoreAllMocks(); });

async function drillToReturn(correction: string) {
  fireEvent.click(screen.getByRole('button', { name: /ChatGPT drill|New drill/ }));
  expect(screen.getByRole('dialog', { name: 'ChatGPT drill' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Log my return/ }));
  expect(screen.getByRole('dialog', { name: 'Log my return' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('One correction to keep'), { target: { value: correction } });
}

describe('the drill and its return', () => {
  it('saves one correction for a double click, and shows it as saved on this device', async () => {
    const start = fresh();
    const log: Data[] = [];
    render(<Harness start={start} log={log} />);
    await drillToReturn('Lead with the cost of a correctly resolved case. Then ask how often a customer has to call back.');
    fireEvent.click(screen.getByLabelText('Link to Interview Prep'));
    fireEvent.change(screen.getByLabelText('Interview Prep question or story'), { target: { value: 'question:pq-pilot-scale' } });
    const save = screen.getByRole('button', { name: /Save note/ });
    await act(async () => { fireEvent.click(save); fireEvent.click(save); });
    const kept = correctionsIn(latest(log, start).content);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ takeawayId: takeaway.id, interview: { kind: 'question', id: 'pq-pilot-scale' }, role: roleOf(kitOf([]), takeaway).role });
    // Nothing but the correction was written: no other record, no Interview Prep, no reading or habit.
    expect(latest(log, start).content.filter(r => r !== takeaway)).toHaveLength(1);
    expect(latest(log, start).practiceItems).toBe(practiceItems);
    expect(screen.getByText(/Saved on this device/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Interview Prep · Question · Would you scale this pilot\?/ })).toBeTruthy();
    expect(localStorage.getItem(`my-planning-v3-drill:${takeaway.id}`)).toBeNull();
  });

  it('finds the draft again after a reload, at the return, and saves it as the same attempt', async () => {
    const start = fresh();
    const log: Data[] = [];
    const first = render(<Harness start={start} log={log} />);
    await drillToReturn('Typed before the reload.');
    const { attemptId, revId } = JSON.parse(localStorage.getItem(`my-planning-v3-drill:${takeaway.id}`)!);
    first.unmount();
    render(<Harness start={start} log={log} />);
    expect(screen.getByText('Drill in progress')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Resume draft' }));
    expect((screen.getByLabelText('One correction to keep') as HTMLTextAreaElement).value).toBe('Typed before the reload.');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Save note/ })); });
    expect(correctionsIn(latest(log, start).content).map(r => r.id)).toEqual([`cc:${attemptId}:${revId}`]);
  });

  it('keeps both corrections after New drill the same day', async () => {
    const start = fresh();
    const log: Data[] = [];
    render(<Harness start={start} log={log} />);
    await drillToReturn('First attempt.');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Save note/ })); });
    await drillToReturn('Second attempt.');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Save note/ })); });
    const kept = correctionsIn(latest(log, start).content);
    expect(kept.map(r => r.correction).sort()).toEqual(['First attempt.', 'Second attempt.']);
    expect(new Set(kept.map(r => r.attemptId)).size).toBe(2);
    expect(screen.getByText('First attempt.')).toBeTruthy();
    expect(screen.getByText('Second attempt.')).toBeTruthy();
  });

  it('asks for the one correction before saving', async () => {
    const log: Data[] = [];
    render(<Harness start={fresh()} log={log} />);
    await drillToReturn('   ');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Save note/ })); });
    expect(screen.getByText('Write the one correction you want to keep.')).toBeTruthy();
    expect(log).toHaveLength(0);
  });
});

describe('leaving for ChatGPT', () => {
  it('selects the whole message to copy by hand when copying is refused', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(() => Promise.reject(new Error('denied'))) } });
    render(<Harness start={fresh()} log={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /ChatGPT drill/ }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Copy prompt/ })); });
    const box = screen.getByLabelText('Message for ChatGPT') as HTMLTextAreaElement;
    expect(screen.getByText(/Couldn't copy. The message is selected/)).toBeTruthy();
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, box.value.length]);
  });

  it('copies exactly what is shown, edits included', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<Harness start={fresh()} log={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /ChatGPT drill/ }));
    fireEvent.change(screen.getByLabelText('Message for ChatGPT'), { target: { value: 'My own words only.' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Copy prompt/ })); });
    expect(writeText).toHaveBeenCalledWith('My own words only.');
  });

  it('asks for the project link before opening, and opens nothing while offline', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<Harness start={fresh()} log={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /ChatGPT drill/ }));
    fireEvent.click(screen.getByRole('button', { name: /Open project/ }));
    expect(screen.getByLabelText('Project link')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Project link'), { target: { value: 'http://project.example' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save link' }));
    expect(screen.getByText("Use the project's https address.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Project link'), { target: { value: 'https://project.example/executive-english' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save link' }));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    fireEvent.click(screen.getByRole('button', { name: /Open project/ }));
    expect(open).not.toHaveBeenCalled();
    expect(screen.getByText(/You're offline/)).toBeTruthy();
  });
});

describe('the source', () => {
  it('says so when it isn\'t on this device, and keeps the correction', async () => {
    const start = fresh();
    const log: Data[] = [];
    render(<Harness start={start} log={log} here={false} />);
    expect(screen.queryByRole('button', { name: /Back to source/ })).toBeNull();
    expect(screen.getByText(/The source isn't on this device/)).toBeTruthy();
    await drillToReturn('Kept without its source.');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Save note/ })); });
    expect(screen.getByText('Kept without its source.')).toBeTruthy();
  });

  it('goes back to the section from a saved correction', async () => {
    const onBack = vi.fn();
    render(<Harness start={fresh()} log={[]} onBack={onBack} />);
    await drillToReturn('Then back to the brief.');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Save note/ })); });
    fireEvent.click(screen.getByRole('button', { name: /Back to section/ }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
