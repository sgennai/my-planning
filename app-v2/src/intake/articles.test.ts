// The library's logic: merging a sync, what a parse adds, your reading, and finding and ordering.
import { describe, it, expect } from 'vitest';
import {
  mergeSync, withParse, readingIndex, statusOf, matchesFilter, matchesQuery, likedOf, FILTERS, sortArticles, toFetch, domainOf, minutesOf,
  imageOf, descriptionOf, deckOf, authorOf, titleOf, looksLikeDebris, type Article, type SyncedBookmark,
} from './articles';
import { withBookmark } from './reading';

const bm = (id: number, extra: Partial<SyncedBookmark> = {}): SyncedBookmark => ({
  id, url: `https://www.example.com/a/${id}`, title: `Title ${id}`, description: 'Opening words', image: null, author: null,
  savedAt: 1_700_000_000 + id, publishedAt: null, archived: false, liked: false, folderId: null, tags: [], category: 0,
  instapaperProgress: 0, privateSource: null, ...extra,
});
const art = (id: number, extra: Partial<Article> = {}): Article => ({
  ...bm(id), domain: 'example.com', firstSeenAt: 1000, removedAt: null, content: 'none', words: null, lead: null, ...extra,
});

describe('a sync, merged', () => {
  it('adds new bookmarks with the day the device first had them, and their domain', () => {
    const [a] = mergeSync(new Map(), [bm(1)], [], 5000);
    expect(a).toMatchObject({ id: 1, domain: 'example.com', firstSeenAt: 5000, removedAt: null, content: 'none', words: null, lead: null });
  });

  it('updates Instapaper fields but keeps what the device found out', () => {
    const before = art(1, { firstSeenAt: 1000, content: 'cached', words: 900, lead: { image: 'https://i.example.com/l.jpg', description: null, author: 'A', publishedAt: null } });
    const [a] = mergeSync(new Map([[1, before]]), [bm(1, { title: 'Renamed', archived: true })], [], 9000);
    expect(a).toMatchObject({ title: 'Renamed', archived: true, firstSeenAt: 1000, content: 'cached', words: 900 });
    expect(a.lead?.author).toBe('A');
  });

  it('marks a deleted bookmark removed, never drops it, and returns it when it comes back', () => {
    const existing = new Map([[1, art(1)], [2, art(2)]]);
    const out = mergeSync(existing, [], [2, 99], 7000);
    expect(out).toEqual([{ ...art(2), removedAt: 7000 }]);
    const back = mergeSync(new Map([[2, out[0]]]), [bm(2)], [], 8000);
    expect(back[0].removedAt).toBeNull();
  });

  it('returns only what changed, once each', () => {
    const out = mergeSync(new Map(), [bm(1), bm(1, { title: 'Again' })], [], 1);
    expect(out).toHaveLength(1);
    expect(out[0].title).toBe('Again');
  });
});

describe('what a parse adds', () => {
  const parsed = { id: 1, title: 'T', author: 'By Line', authorUrl: null, publishedAt: 1_690_000_000, thumbnail: 'https://i.example.com/t.jpg', description: 'Summary', category: 0, html: '<p>x</p>', images: [], words: 1150, paywalled: false, direction: 'ltr' as const };

  it('gives the length, and fills only what the list lacked', () => {
    const a = withParse(art(1, { image: 'https://i.example.com/own.jpg', author: null, description: null }), parsed);
    expect([a.content, a.words, minutesOf(a.words)]).toEqual(['cached', 1150, 5]);
    expect(imageOf(a)).toBe('https://i.example.com/own.jpg');
    expect(authorOf(a)).toBe('By Line');
    expect(descriptionOf(a)).toBe('Summary');
  });

  it('a parse without a body leaves the article to its original', () => {
    expect(withParse(art(1), { ...parsed, html: null }).content).toBe('unavailable');
  });
});

describe('your reading', () => {
  const log = [
    { id: 'ar:1', type: 'intake-reading', value: { progress: 0.4 } },
    { id: 'ar:2', type: 'intake-reading', value: { progress: 0.9 } },
    { id: 'ac:2', type: 'intake-read-mark', value: { finished: true } },
    { id: 'ar:3', type: 'intake-reading', value: { progress: 0.01 } },
    { id: 'ir:abc', type: 'intel-reading', value: { progress: 1 } },
    { id: 'ac:4', type: 'intake-read-mark', value: { finished: true }, _deleted: true },
  ];
  const reading = readingIndex(log);

  it('reads only Intake records, finished only by the mark', () => {
    expect(statusOf(1, reading)).toBe('progress');
    expect(statusOf(2, reading)).toBe('finished');
    expect(statusOf(3, reading)).toBe('unread');
    expect(statusOf(4, reading)).toBe('unread');
    expect(statusOf(5, reading)).toBe('unread');
  });

  it("keeps Instapaper's archive and like apart from your status", () => {
    const archived = art(7, { archived: true, instapaperProgress: 1 });
    expect(statusOf(7, reading)).toBe('unread');
    expect(matchesFilter(archived, 'archived', reading)).toBe(true);
    expect(matchesFilter(archived, 'finished', reading)).toBe(false);
    expect(matchesFilter(archived, 'unread', reading)).toBe(true);
  });

  it('keeps a removed article out of every view but Removed', () => {
    const gone = art(1, { removedAt: 5 });
    for (const f of ['all', 'unread', 'progress', 'finished', 'archived', 'liked'] as const) expect(matchesFilter(gone, f, reading)).toBe(false);
    expect(matchesFilter(gone, 'removed', reading)).toBe(true);
  });
});

describe('Liked (2.1): yours in ROUTINE, else Instapaper\'s', () => {
  const liked = (list: Article[], log: unknown[]) => { const r = readingIndex(log); return list.filter(a => matchesFilter(a, 'liked', r)).map(a => a.id); };

  it('is Instapaper\'s like until you choose; then your choice, true or false', () => {
    const list = [art(1, { liked: true }), art(2), art(3, { liked: true }), art(4)];
    expect(liked(list, [])).toEqual([1, 3]);
    const log = [...withBookmark([], 2, true), ...withBookmark([], 3, false)];
    expect(liked(list, log)).toEqual([1, 2]);
    expect(likedOf(list[2], readingIndex(log))).toBe(false);
  });

  it('a sync from Instapaper still liking it does not bring back one you took out', () => {
    const log = withBookmark([], 5, false);
    const before = new Map([[5, art(5, { liked: false })]]);
    const [after] = mergeSync(before, [bm(5, { liked: true, title: 'Refreshed' })], [], 9000);
    expect(after.liked).toBe(true);
    expect(likedOf(after, readingIndex(log))).toBe(false);
    expect(liked([after], log)).toEqual([]);
  });

  it('counts what the filter shows, removed articles left out, and comes with your reading filters', () => {
    const list = [art(1, { liked: true }), art(2, { liked: true, removedAt: 5 }), art(3)];
    const r = readingIndex(withBookmark([], 3, true));
    expect(list.filter(a => matchesFilter(a, 'liked', r)).length).toBe(2);
    expect(FILTERS.map(f => f.id)).toEqual(['all', 'unread', 'progress', 'finished', 'liked', 'archived', 'removed']);
  });
});

describe('finding and ordering', () => {
  it('matches every word in the title, source, byline, description or tags, accents and case aside', () => {
    const a = art(1, { title: 'Stratégie de données', domain: 'lesechos.fr', author: 'Anne', tags: ['ai'], lead: { image: null, description: null, author: null, publishedAt: null } });
    expect(matchesQuery(a, 'STRATEGIE echos')).toBe(true);
    expect(matchesQuery(a, 'anne ai')).toBe(true);
    expect(matchesQuery(a, 'strategie missing')).toBe(false);
    expect(matchesQuery(a, '   ')).toBe(true);
  });

  it('sorts by saved date, the day added, and length, unknown lengths last', () => {
    const list = [art(1, { savedAt: 10, firstSeenAt: 3, words: 2300 }), art(2, { savedAt: 30, firstSeenAt: 1, words: null }), art(3, { savedAt: 20, firstSeenAt: 2, words: 460 })];
    expect(sortArticles(list, 'saved-desc').map(a => a.id)).toEqual([2, 3, 1]);
    expect(sortArticles(list, 'saved-asc').map(a => a.id)).toEqual([1, 3, 2]);
    expect(sortArticles(list, 'added-desc').map(a => a.id)).toEqual([1, 3, 2]);
    expect(sortArticles(list, 'minutes-asc').map(a => a.id)).toEqual([3, 1, 2]);
  });

  it('fetches unread, not yet fetched articles, newest first', () => {
    const list = [art(1, { savedAt: 1 }), art(2, { savedAt: 5, archived: true }), art(3, { savedAt: 3, content: 'cached' }), art(4, { savedAt: 4 }), art(5, { savedAt: 6, removedAt: 1 }), art(6, { savedAt: 9, url: null })];
    expect(toFetch(list, 0).map(a => a.id)).toEqual([4, 1]);
  });

  it('leaves an article that did not come until its time to ask again', () => {
    const list = [art(1, { savedAt: 1 }), art(2, { savedAt: 2, tries: 1, retryAt: 5000 })];
    expect(toFetch(list, 4999).map(a => a.id)).toEqual([1]);
    expect(toFetch(list, 5000).map(a => a.id)).toEqual([2, 1]);
  });

  it('keeps the tries across a sync, and a body clears them', () => {
    const waiting = art(1, { tries: 2, retryAt: 9000 });
    expect(mergeSync(new Map([[1, waiting]]), [bm(1)], [], 1)[0]).toMatchObject({ tries: 2, retryAt: 9000 });
    expect(withParse(waiting, { id: 1, title: null, author: null, authorUrl: null, publishedAt: null, thumbnail: null, description: null, category: 0, html: '<p>x</p>', images: [], words: 10, paywalled: false, direction: 'ltr' })).toMatchObject({ content: 'cached', tries: 0, retryAt: null });
  });

  it('names what has no title by its source, and reads a domain without www', () => {
    expect(titleOf(art(1, { title: null }))).toBe('example.com');
    expect(domainOf('https://www.hbr.org/x')).toBe('hbr.org');
    expect(domainOf('not a url')).toBeNull();
    expect(minutesOf(100)).toBe(1);
    expect(minutesOf(null)).toBeNull();
  });
});

describe('descriptions that are page debris (C5)', () => {
  it('knows a breadcrumb trail, a doubled menu word and a run of labels; not prose', () => {
    expect(looksLikeDebris('Home>Industry>Technology & Telecom> The future of work')).toBe(true);
    expect(looksLikeDebris('Home › News › Tech › A story')).toBe(true);
    expect(looksLikeDebris('Products Products All Products Platform Overview. Explore more')).toBe(true);
    expect(looksLikeDebris('Sign In Pricing Customers Partners Resources Events Careers Contact Support')).toBe(true);
    expect(looksLikeDebris('Sales teams are changing how they work. Here is what we found.')).toBe(false);
    expect(looksLikeDebris('A > B is a common comparison in maths')).toBe(false);
    expect(looksLikeDebris('New York State Is Changing Its Rules')).toBe(false);
  });

  it("shows the article's own description instead, only when it reads as prose", () => {
    const lead = (description: string | null) => ({ image: null, description, author: null, publishedAt: null });
    expect(descriptionOf(art(1, { description: 'Home > News > Tech > Story', lead: lead('What the story says.') }))).toBe('What the story says.');
    expect(descriptionOf(art(1, { description: 'Home > News > Tech > Story', lead: lead('Menu > Other > Debris > Too') }))).toBe('Home > News > Tech > Story');
    expect(descriptionOf(art(1, { description: 'Good words.', lead: lead('Other words.') }))).toBe('Good words.');
    expect(descriptionOf(art(1, { description: null, lead: lead('Only these.') }))).toBe('Only these.');
  });
});

describe("the reader's deck (2.1)", () => {
  // Invented text, shaped as Instapaper's descriptions are: the page's first 400 characters.
  const opening = 'Northwind, a maker of garden tools based in Lille, has renamed its main product line. The change comes after twenty years under the same name and marks a new stage for the company, which now employs 300 people across Europe.';
  const cut = (t: string) => t.slice(0, 400);

  it("gives none when it is the article's own opening, menu word and quotes aside", () => {
    const start = `Contents ${opening} A second paragraph follows here.`;
    expect(deckOf(cut(`Contents ${opening} A second paragraph follows here, and goes on well past where Instapaper stops counting the characters of the page`), start)).toBeNull();
    expect(deckOf('Northwind’s “new” name: the change comes after twenty years under the same name.', "Northwind's \"new\" name: the change comes after twenty years under the same name. More.")).toBeNull();
    expect(deckOf('Download PDF Summary: The change comes after twenty years under the same name and marks a new stage for the company.', start)).toBeNull();
  });

  it('gives none for page debris or a fragment', () => {
    expect(deckOf('Home > Industry > Technology > The future of work and what it asks of us all', '')).toBeNull();
    expect(deckOf('A sentence that Instapaper cut before it could', '')).toBeNull();
    expect(deckOf(null, '')).toBeNull();
    expect(deckOf('Short one.', '')).toBeNull();
  });

  it("keeps a summary of the publisher's own, whole sentences only, about three lines at most", () => {
    const own = 'A garden-tool maker changes its name after twenty years. What it keeps, and what it drops.';
    expect(deckOf(own, opening)).toBe(own);
    const long = cut(`${own} Then a third sentence that runs on and on about the history of the brand, its founders, its factories, its first catalogue and the many shops that sold its spades and rakes across the north of France for decades. And more after that, until Instapaper's cut`);
    expect(deckOf(long, opening)).toBe(own);
    expect(deckOf(`${'A first sentence far too long to stand under a title, '.repeat(6)}ending here.`, opening)).toBeNull();
  });
});
