// The message a ChatGPT drill starts from (ROUTINE V3 02, "Contrat de coaching"): an independent exercise
// in the Executive English & Verbal Mastery project, which runs the dialogue, the objections and the
// difficulty. The app only writes this text for you to review, edit and copy: nothing is sent, and it holds
// no identifier, link or hidden content. Your personal note goes in only when you add it.
import { plainText } from '../intelligence/present';
import { wordingOf, type Role } from '../intelligence/kit';
import { noteKindOf } from '../intelligence/notebook';
import type { SavedInsight } from '../intelligence/saved';

/** The daily lesson's exact command, kept as the project knows it. Not used by the drill. */
export const DAILY_LESSON_COMMAND = "Start today's lesson";
export const PROJECT_NAME = 'Executive English & Verbal Mastery';
export const DRILL_MINUTES = 15;

const OPENING_LINE = `Run a ${DRILL_MINUTES}-minute executive drill in British English. Leave my daily lesson and its checkpoint unchanged.`;

/** What each role works on, and how the other side plays it. */
const BY_ROLE: Record<Role, { situation: string; steps: string }> = {
  opening: {
    situation: 'I want to open the conversation.',
    steps: 'Ask me to open. Wait, then react as the executive would, in one or two sentences. Ask for a shorter retry and finish with one correction to keep.',
  },
  challenge: {
    situation: 'I want to challenge an assumption.',
    steps: 'Ask me to open. Wait, then raise one objection based on my answer. Ask for a shorter retry and finish with one correction to keep.',
  },
  'follow-up': {
    situation: 'I want to follow up on a first answer and go deeper.',
    steps: 'Give me a short first answer, as the executive would. Wait for my follow-up, then push back once. Ask for a shorter retry and finish with one correction to keep.',
  },
  argument: {
    situation: 'I want to defend a recommendation.',
    steps: 'Ask me for my recommendation. Wait, then raise one objection based on my answer. Ask for a shorter retry and finish with one correction to keep.',
  },
};

const TITLES = /\b(CEO|CFO|COO|CIO|CTO|CMO|CPO|CRO|CDO|CISO|CHRO)\b/;

/** Who to play: the executive the source names in its label, else a senior executive. Never guessed from the words. */
export function counterpartOf(item: Pick<SavedInsight, 'label'>): string {
  const title = TITLES.exec(item.label ?? '')?.[1];
  return title ? `a sceptical ${title}` : 'a sceptical senior executive';
}

/** The words kept, as the source has them, without their quotation marks or Markdown. */
export const wordsForDrill = (item: SavedInsight) => plainText(wordingOf(item)).trim();

export function drillMessage(item: SavedInsight, role: Role): string {
  const { situation, steps } = BY_ROLE[role];
  const what = noteKindOf(item) === 'question' ? 'question' : 'point';
  return [
    OPENING_LINE,
    `Play ${counterpartOf(item)}. ${situation} My ${what} is “${wordsForDrill(item)}”`,
    steps,
  ].join('\n\n');
}

/** Where the words come from, added only when you choose to: the brief (or article) and its section, nothing else. */
export function contextLine(item: SavedInsight): string {
  const where = item.source?.kind === 'intake-article' ? item.source.title : item.editionTitle;
  return [where, item.sectionTitle].filter(Boolean).join(' — ');
}
export const withContext = (message: string, item: SavedInsight) => `${message.trimEnd()}\n\nContext: ${contextLine(item)}`;

/** The message for a role, with what you chose to add. Used to tell whether you edited the text. */
export function messageFor(item: SavedInsight, role: Role, added: { note: boolean; context: boolean }): string {
  let m = drillMessage(item, role);
  if (added.context && contextLine(item)) m = withContext(m, item);
  if (added.note && item.note.trim()) m = withNote(m, item.note);
  return m;
}

/** Your note, added at the end only when you choose to. */
export const withNote = (message: string, note: string) => `${message.trimEnd()}\n\nMy note: ${note.trim()}`;
