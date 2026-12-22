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
