// V3 Library: Podcasts and Webinars (PRODUIT, "Library"). Each episode or session you add is one synced
// record in `content` (`li:<uuid>`, type library-item): its link, where to resume, your note and how far you
// are. Nothing is played here: you resume at the source. Removing one asks first and removes that record only.
import { generateId } from '../ui/helpers';

export const LIBRARY_ITEM = 'library-item';
export type ItemKind = 'podcast' | 'webinar';
export type Progress = 'not-started' | 'in-progress' | 'finished';
export const PROGRESS: { id: Progress; label: string }[] = [
  { id: 'not-started', label: 'Not started' },
  { id: 'in-progress', label: 'In progress' },
  { id: 'finished', label: 'Finished' },
];

export interface LibraryItem {
  id: string;
  type: typeof LIBRARY_ITEM;
  v: 1;
  kind: ItemKind;
  title: string;
  url: string;
  resumeAt: string;
  note: string;
  progress: Progress;
  createdAt: string;
  editedAt: string;
}

export const isItem = (r: unknown): r is LibraryItem => {
  const x = r as LibraryItem;
  return !!x && x.type === LIBRARY_ITEM && typeof x.id === 'string' && x.id.startsWith('li:') && (x.kind === 'podcast' || x.kind === 'webinar')
    && typeof x.title === 'string' && typeof x.url === 'string' && PROGRESS.some(p => p.id === x.progress);
};

export const itemsOf = (content: unknown[] | undefined, kind: ItemKind): LibraryItem[] =>
  (content || []).filter(isItem).filter(i => i.kind === kind).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

/** An http(s) address, as typed; null when it isn't one. */
export function cleanUrl(value: string): string | null {
  try {
    const u = new URL(value.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export function newItem(kind: ItemKind, title: string, url: string, now = new Date()): LibraryItem {
  const at = now.toISOString();
  return { id: `li:${generateId()}`, type: LIBRARY_ITEM, v: 1, kind, title: title.trim(), url, resumeAt: '', note: '', progress: 'not-started', createdAt: at, editedAt: at };
}

export const withItem = (content: unknown[] | undefined, item: LibraryItem) => [...(content || []).filter(r => (r as { id?: string })?.id !== item.id), item];

export function patchItem(content: unknown[] | undefined, id: string, patch: Partial<Pick<LibraryItem, 'resumeAt' | 'note' | 'progress' | 'title'>>, now = new Date()): unknown[] {
  return (content || []).map(r => (isItem(r) && r.id === id ? { ...r, ...patch, editedAt: now.toISOString() } : r));
}

export const withoutItem = (content: unknown[] | undefined, id: string) => (content || []).filter(r => (r as { id?: string })?.id !== id);
