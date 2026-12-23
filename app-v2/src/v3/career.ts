// V3 Career (PRODUIT, "Career"): ten entries that group the thirteen needs, each mapped by id to what already
// does the work: the Setup modules, the Practice tracks, Create (ideas, drafts, publishing) and the projects.
// Nothing is moved or merged in storage: an entry only opens the screens that hold the work and counts it.
// A module or track no entry names is found (`unmapped`) and listed, never lost.
export type CareerAction = 'practice' | 'story-bank' | 'create' | 'setup' | 'meeting-kit' | 'coaching' | 'briefings' | 'articles' | 'week';

export interface CareerEntry {
  id: string;
  title: string;
  use: string;
  /** Practice tracks (practice/PracticeScreen.tsx), by id. */
  tracks: string[];
  /** Setup modules (modules/seed-modules.ts), by id. */
  modules: string[];
  /** The actions offered, the first the main one. */
  actions: CareerAction[];
}

export const CAREER: CareerEntry[] = [
  { id: 'interview-preparation', title: 'Interview preparation', use: 'Questions, answers, mock interviews and progress', tracks: ['interview'], modules: ['mod-interview-prep'], actions: ['practice', 'story-bank', 'coaching'] },
  { id: 'complex-b2b-sales', title: 'Complex B2B sales', use: 'Complex sales, qualification and negotiation', tracks: ['sales'], modules: ['mod-b2b-sales'], actions: ['practice'] },
  { id: 'executive-presence', title: 'Executive presence', use: 'Speaking in English and French', tracks: ['execpresence'], modules: ['mod-exec-presence'], actions: ['practice', 'coaching'] },
  { id: 'c-level-discovery', title: 'C-level discovery', use: 'Questions for executives, and following up', tracks: ['clevel'], modules: ['mod-clevel-qs'], actions: ['practice', 'meeting-kit'] },
  { id: 'agentic-ai', title: 'Agentic AI', use: 'AI in the enterprise and in marketing', tracks: [], modules: ['mod-agentic-expert', 'mod-agentic-cx'], actions: ['briefings', 'setup'] },
  { id: 'certifications', title: 'Certifications', use: 'Choosing one, its actions and how far you are', tracks: [], modules: ['mod-ai-cert'], actions: ['setup', 'week'] },
  { id: 'industry-fluency', title: 'Industry fluency', use: 'Banking, insurance and telecoms', tracks: ['bfsi'], modules: ['mod-banking-insurance'], actions: ['practice', 'articles'] },
  { id: 'leadership', title: 'Leadership', use: 'Management and Mirror Management', tracks: ['leadership'], modules: ['mod-leadership', 'mod-management'], actions: ['practice', 'story-bank'] },
  { id: 'pitch-stories', title: 'Pitch & stories', use: 'Presenting, and the Story Bank', tracks: [], modules: [], actions: ['story-bank', 'practice'] },
  { id: 'linkedin', title: 'LinkedIn', use: 'Your profile, drafts and publishing calendar', tracks: [], modules: ['mod-linkedin', 'mod-thought-leadership'], actions: ['create', 'setup'] },
];

/** Modules whose home is elsewhere in V3: reading and podcasts are the Library's. */
export const ELSEWHERE: Record<string, string> = { 'mod-reading': 'Library › Articles', 'mod-podcasts': 'Library › Podcasts' };

export const ACTION_LABEL: Record<CareerAction, string> = {
  practice: 'Practise', 'story-bank': 'Story Bank', create: 'Open Create', setup: 'Modules in Setup', 'meeting-kit': 'Meeting kit',
  coaching: 'Coaching', briefings: 'Briefings', articles: 'Articles', week: 'Plan the week',
};

/** Modules and tracks with no entry and no other home: listed, so nothing is out of reach. */
export function unmapped(moduleIds: string[], trackIds: string[]): { modules: string[]; tracks: string[] } {
  const modules = new Set(CAREER.flatMap(e => e.modules));
  const tracks = new Set(CAREER.flatMap(e => e.tracks));
  return {
    modules: moduleIds.filter(id => !modules.has(id) && !ELSEWHERE[id]),
    tracks: trackIds.filter(id => !tracks.has(id)),
  };
}

// ── V3.1: where each entry starts, and what it resumes ─────────────────────
// A precise first step; once there is work of yours, the latest of it to take up again. Counts come from what
// was done (a question practised is one rated in a rehearsal, `lastPracticedAt`; an answer written is one
// with words), never from a screen having been opened.
export interface CareerData {
  practiceItems?: { id: string; track?: string; prompt?: string; question?: string; answer?: Record<string, unknown>; lastPracticedAt?: string | null; updatedAt?: string; _deleted?: boolean }[];
  stories?: { id: string; title?: string; createdAt?: string; updatedAt?: string }[];
  create?: { ideas?: { id: string; hook?: string; updatedAt?: string }[]; posts?: { id: string; title?: string; hook?: string; status?: string; updatedAt?: string }[] };
  modules?: { id: string; name: string; status: string }[];
}
export interface CareerStep {
  label: string;
  /** What it was, and when: "practised 3 Dec". */
  detail?: string;
  action: CareerAction;
  track?: string;
  question?: string;
  mode?: 'stories';
}

const dayOf = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
const hasWords = (a?: Record<string, unknown>) => !!a && Object.values(a).some(v => typeof v === 'string' && v.trim());
const latest = <T,>(list: T[], at: (x: T) => string | null | undefined) =>
  list.map(x => ({ x, t: at(x) || '' })).filter(o => o.t).sort((a, b) => b.t.localeCompare(a.t))[0] ?? null;
const clip = (s: string, n = 70) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function careerFacts(e: CareerEntry, data: CareerData): string[] {
  const items = (data.practiceItems || []).filter(i => !i._deleted);
  const out: string[] = [];
  for (const t of e.tracks) {
    const of = items.filter(i => i.track === t);
    if (of.length) out.push(`${of.filter(i => i.lastPracticedAt).length} of ${of.length} ${t === 'interview' ? 'questions' : 'prompts'} practised`);
  }
  if (e.actions.includes('story-bank')) { const n = (data.stories || []).length; out.push(`${n} ${n === 1 ? 'story' : 'stories'} saved`); }
  if (e.actions.includes('create')) {
    const posts = data.create?.posts || [];
    out.push(`${(data.create?.ideas || []).length} ideas · ${posts.filter(p => p.status === 'drafting').length} drafts`);
  }
  const mods = (data.modules || []).filter(m => e.modules.includes(m.id));
  if (mods.length) out.push(mods.map(m => `${m.name}: ${m.status === 'active' ? 'active' : m.status}`).join(' · '));
  return out;
}

/** The entry's main step: the latest work of yours to resume, else a precise first step. */
export function careerStep(e: CareerEntry, data: CareerData): { step: CareerStep; resumed: boolean } {
  const items = (data.practiceItems || []).filter(i => !i._deleted);
  const first = e.actions[0];
  if (first === 'practice' && e.tracks.length) {
    const track = e.tracks[0];
    const done = latest(items.filter(i => i.track === track), i => [i.lastPracticedAt, hasWords(i.answer) ? i.updatedAt : null].filter(Boolean).sort().pop());
    if (done) {
      const q = done.x;
      const practised = q.lastPracticedAt && q.lastPracticedAt >= (q.updatedAt || '');
      return { resumed: true, step: { label: `Continue: “${clip(q.prompt || q.question || 'your question')}”`, detail: `${practised ? 'practised' : 'answer edited'} ${dayOf(done.t)}`, action: 'practice', track, question: q.id } };
    }
    return { resumed: false, step: { label: track === 'interview' ? 'Choose a question' : 'Choose a prompt', action: 'practice', track } };
  }
  if (first === 'story-bank') {
    const s = latest(data.stories || [], x => x.updatedAt || x.createdAt);
    return s
      ? { resumed: true, step: { label: `Continue: “${clip(s.x.title || 'your story')}”`, detail: `story saved ${dayOf(s.t)}`, action: 'story-bank', track: 'interview', mode: 'stories' } }
      : { resumed: false, step: { label: 'Write your first story', action: 'story-bank', track: 'interview', mode: 'stories' } };
  }
  if (first === 'create') {
    const d = latest((data.create?.posts || []).filter(p => p.status === 'drafting'), p => p.updatedAt);
    return d
      ? { resumed: true, step: { label: `Continue the draft “${clip(d.x.title || d.x.hook || 'Untitled')}”`, detail: `edited ${dayOf(d.t)}`, action: 'create' } }
      : { resumed: false, step: { label: 'Start a draft', action: 'create' } };
  }
  const label: Record<CareerAction, string> = {
    practice: 'Practise', 'story-bank': 'Open the Story Bank', create: 'Start a draft', setup: 'Choose a module in Setup', 'meeting-kit': 'Open the meeting kit',
    coaching: 'Open Coaching', briefings: "Read today's briefings", articles: 'Read an article', week: 'Plan the week',
  };
  return { resumed: false, step: { label: label[first], action: first } };
}
