// Intake 2.0 Phase 2: the Paper Sanctuary reader, after the approved prototype (intake-reader.html: Concept 01
// with the Active Reading panel of Concept 10). The article on paper (Literata, three reading themes, the
// size, spacing and measure yours, on this device), the panel beside the text where there is room, over it
// where there isn't.
//
// Its controls (the Matter-inspired study, articles-matter-navigation.html): no global navigation here at all
// (ui/dock.ts); Back at the top left, a small glass toolbar at the top right (contents, Active Reading, share,
// More), Finished and Keep offline at the foot on the right. Scrolling down sends them off the screen (up and
// down); scrolling up, even a little, the top of the article, a tap on the text or Tab brings them back, at
// once in either direction, momentum or not (ui/scroll-direction.ts). Only your own scrolling counts: a place
// put back, a jump, a picture arriving or a new size never does. They step aside while words are selected. The reading line stays where the bar's foot was (`line()`).
//
// Your place: a block of text and how far through it (place.ts), noted as you scroll and put back
// whenever the text reflows without you scrolling (a new size, width or font, the panel, a rotation), and
// when the article reopens. A picture arriving or going never moves the words at the reading line
// (`steady`). Only your own move is written (reading.ts): scrolling by the wheel, a drag, a scroll key or
// the scrollbar (and the momentum after it), or a jump from Contents; never a tap on another button (the
// panel, Finished). It is written when scrolling rests, on leaving, and when the app is hidden; opening an
// article and putting your place back write nothing. Finished is your tap only. The article's HTML is
// drawn once and never by React again. Its pictures are never cropped; one shown smaller than itself opens
// full size (`PictureViewer`), which leaves the article, and your place, as they were.
//
// Active Reading (Phase 3, ReaderNotes.tsx): select words to highlight them, note them or save them to
// Takeaways; your highlights drawn on the text and listed in the panel. None of it moves or writes your
// place: going to a passage (from the panel, or from a takeaway) shows it below the bar without counting
// as reading (`showPassage`).
import '../styles/intake-reader.css';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type RefObject } from 'react';
import { authorOf, deckOf, descriptionOf, imageOf, minutesOf, statusOf, titleOf, type Article, type Reading } from './articles';
import { loadBody, type Body } from './cache';
import { cleanArticle } from './sanitize';
import { blockOf, goTo, placeAt, progressOf, type Place } from './place';
import { likeId, readMarkId, withBookmark, withFinished, withPosition } from './reading';
import { imageAddress, isInline, keepImages, releaseImages } from './images';
import { pictureOf, useArticleImages, type PictureHooks } from './reader-images';
import { lookOf, recallPrefs, rememberPrefs, systemDark, withPrefs, type PrefsPatch, type ReaderPrefs } from './reader-prefs';
import { loadReaderFont } from './reader-font';
import { Appearance, Contents, ActiveReading, Icon, HeroImage, PictureViewer, type Viewing } from './ReaderParts';
import { useReaderNotes, type ContentChange, type JumpTarget } from './ReaderNotes';
import { ReaderMenu } from './ReaderMenu';
import type { FetchOutcome } from './sync';
import { useDockMode, type DockMode } from '../ui/dock';
import { appScrolled, watchScroll } from '../ui/scroll-direction';
import { BENCH_HOLD, LEGIBILITY } from '../ui/liquid';
import { setSurface, surfaceOf } from '../ui/systemSurface';
import { LensLayers, RimLayer } from '../ui/LensLayers';
import { useReaderLens } from '../ui/useReaderLens';
import { useFlatLegibility } from '../ui/useFlatLegibility';

type Log = { progressLog?: unknown[]; content?: unknown[] } & Record<string, unknown>;
/** Saves the app's data; true once it is on this device, false if saving failed (main-app's `persist`). */
export type Persist = (mutator: (current: Log) => Log) => void | Promise<boolean | void>;

interface Props {
  article: Article;
  reading: Reading | undefined;
  /** The app's synced `content`: your highlights and notes, and Takeaways. */
  content: unknown[] | undefined;
  onBack: () => void;
  onPersist: Persist;
  fetchNow: (a: Article) => Promise<FetchOutcome>;
  update: (a: Article) => Promise<void>;
  /** The picture signatures for a body fetched before Phase 2 (null if they couldn't be had). */
  signBody: (a: Article) => Promise<Record<string, string> | null>;
  /** A passage to go to once the article is drawn (from a takeaway). */
  jump?: JumpTarget | null;
  onJumped?: () => void;
}

type View =
  | { state: 'loading' }
  | { state: 'ready'; body: Body }
  | { state: 'failed'; why: 'unavailable' | 'offline' | 'error'; message?: string };

/** A scroll this soon after a drag, the wheel, a scroll key or the scrollbar is yours (momentum included). */
const YOURS_MS = 3000;
/** The layout still this long after its last change (a rotation's sizes and safe areas, the panel's fold): settled. */
const SETTLE_MS = 350;
const SCROLL_KEYS = new Set([' ', 'PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End']);
/** The first draw waits this long at most for Literata, so the text isn't laid out twice. */
const FONT_WAIT_MS = 1200;
const REST_MS = 1200;
/** The bookmark's press (intake-reader.css, `ikr-like-pop`), and a little more. */
const LIKE_POP_MS = 340;
/** Beside the text from this width of the reader; over it below. The reader is the whole workspace since 2.1
 *  (no card): an iPad in portrait (up to 834px) keeps the sheet, as before. */
const PANEL_BESIDE = 850;

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/**
 * The reader's brightness (2.1): its colours scaled toward black in linear light, all by the same factor, from
 * 1 at 100% to 0.58 at 50%. Scaling every colour alike keeps their order, and at 0.58 every text keeps 4.5:1
 * (body text 7:1: Sepia's is the closest) on its paper (intake-reader.css, `[data-dim]`). Colours only: no layer
 * over the page.
 */
const DIM_AT_LOWEST = 0.58;
const dimOf = (brightness: number) => {
  const f = DIM_AT_LOWEST + (1 - DIM_AT_LOWEST) * (Math.min(100, Math.max(50, brightness)) - 50) / 50;
  return { mix: `${Math.round((1 - f) * 1000) / 10}%`, srgb: Math.round(f ** (1 / 2.2) * 1000) / 1000 };
};

/** The device's appearance, followed while it changes (for Auto). */
function useSystemDark() {
  const [dark, setDark] = useState(systemDark);
  useEffect(() => {
    const q = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!q) return;
    const on = () => setDark(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return dark;
}
/** No global navigation in the reader. */
const NO_DOCK: DockMode = { kind: 'none' };
const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** A long title is set smaller, so the opening stays a few lines high (in characters: 2.1). */
const titleLength = (t: string) => (t.length > 150 ? 'longest' : t.length > 110 ? 'longer' : t.length > 70 ? 'long' : undefined);

export function ArticleReader({ article, reading, content, onBack, onPersist, fetchNow, update, signBody, jump = null, onJumped }: Props) {
  const [view, setView] = useState<View>(article.content === 'unavailable' ? { state: 'failed', why: 'unavailable' } : { state: 'loading' });
  const [prefs, setPrefsState] = useState<ReaderPrefs>(recallPrefs);
  const dark = useSystemDark();
  const look = lookOf(prefs, dark);
  const [popover, setPopover] = useState<'appearance' | 'contents' | null>(null);
  /** Appearance's own close (it slides down first), for Escape. */
  const sheetCloser = useRef<(() => void) | null>(null);
  const [viewing, setViewing] = useState<Viewing | null>(null);
  // The reader is the whole width (no dock in it), so the window says at once whether the panel fits beside the
  // text; the frame's own size confirms it. Starting "wide" drew the panel beside the text in an iPad's portrait,
  // then folded it away over .2s, and a passage gone to meanwhile (Return to passage) drifted off the screen.
  const [narrow, setNarrow] = useState(() => window.innerWidth < PANEL_BESIDE);
  const [retrying, setRetrying] = useState(false);
  const [keepNote, setKeepNote] = useState<string | null>(null);
  const [keepBusy, setKeepBusy] = useState(false);
  const [shownProgress, setShownProgress] = useState(reading?.progress ?? 0);
  const [menuOpen, setMenuOpen] = useState(false);
  useDockMode(NO_DOCK);

  const rootRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const chromeRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  // The three glass controls (Navigation 2.2 preview: Liquid Glass B+B gives them the lens).
  const fabRef = useRef<HTMLButtonElement>(null);
  const topCapRef = useRef<HTMLDivElement>(null);
  const footCapRef = useRef<HTMLDivElement>(null);
  const keptBy = useRef<number | undefined>(article.keep ? article.id : undefined);

  // ── The article ──────────────────────────────────────────────────────────
  const id = article.id;
  /** `quiet`: Try again, which keeps its message and button (saying it is trying) rather than a loading line. */
  const open = useCallback(async (a: Article, quiet = false) => {
    if (!quiet) setView({ state: 'loading' });
    const out = await fetchNow(a);
    if ('stop' in out) {
      setView({ state: 'failed', why: out.stop.code === 'offline' ? 'offline' : 'error', message: out.stop.message });
      return;
    }
    if (out.article.content !== 'cached') { setView({ state: 'failed', why: 'unavailable' }); return; }
    const body = await loadBody(a.id);
    setView(body ? { state: 'ready', body } : { state: 'failed', why: 'error' });
  }, [fetchNow]);
  useEffect(() => {
    const font = loadReaderFont();
    let alive = true;
    void (async () => {
      if (article.content === 'unavailable') return;
      const body = article.content === 'cached' ? await loadBody(id) : undefined;
      await Promise.race([font, sleep(FONT_WAIT_MS)]);
      if (!alive) return;
      if (body) setView({ state: 'ready', body });
      else void open(article);
    })();
    return () => { alive = false; };
    // Once per article: the library's later changes to it (a sync) don't redraw it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const retry = async () => {
    setRetrying(true);
    await open({ ...article, content: 'none' }, true);
    setRetrying(false);
  };

  const clean = useMemo(() => (view.state === 'ready' ? cleanArticle(view.body.html, article.url) : null), [view, article.url]);
  const hero = imageAddress(imageOf(article));
  const heroInBody = !!hero && !!clean?.images.includes(hero);
  const deck = clean ? deckOf(descriptionOf(article), clean.start) : null;
  const minutes = minutesOf(article.words ?? (view.state === 'ready' ? view.body.words : null));
  const finished = statusOf(id, new Map(reading ? [[id, reading]] : [])) === 'finished';
  const { bb, lensOn, flatOn } = useReaderLens({ root: rootRef, scroller: scrollRef, controls: [fabRef, topCapRef, footCapRef], drawn: clean, articleId: id });
  useFlatLegibility({ on: flatOn && LEGIBILITY && !!clean, root: rootRef, scroller: scrollRef, controls: [fabRef, topCapRef, footCapRef] });

  // ── Your place ───────────────────────────────────────────────────────────
  const place = useRef<Place | null>(reading?.place ?? null);
  /** The place being put back, held as it was saved until the view moves by anything but the reader itself
   *  (your scroll, a jump, VoiceOver, find in page): what the screen shows may not have room for it yet (a
   *  picture at it, its size unknown, is nothing high until it arrives). */
  const restoring = useRef<Place | null>(reading?.place ?? null);
  /** Where the reader itself last put the scroll position: any other move releases `restoring`. */
  const ownTop = useRef<number | null>(null);
  const hint = useRef(reading?.place?.block ?? 0);
  const furthest = useRef(reading?.progress ?? 0);
  const touched = useRef(false);
  const inputAt = useRef(0);
  const yourScrollAt = useRef(0);
  const pressing = useRef(false);
  const rest = useRef(0);

  // ── The controls: out of the way as you read ────────────────────────────
  /** Hidden (sent off the screen): an attribute on the reader and `inert` on the controls, no render. */
  const hidden = useRef(false);
  /** A menu, a sheet, the note editor, words selected: the controls stay as they are while it lasts. */
  const held = useRef(false);
  /** The reader moved (or kept) the scroll position itself: the scroll that follows is not yours, and the
   *  controls count your next move from here (ui/scroll-direction.ts). */
  const markQuiet = (sc: HTMLElement) => appScrolled(sc);
  const setHidden = useCallback((h: boolean) => {
    if (hidden.current === h) return;
    hidden.current = h;
    rootRef.current?.toggleAttribute('data-immersed', h);
    for (const el of [chromeRef.current, bottomRef.current]) {
      if (!el) continue;
      el.toggleAttribute('inert', h);
      if (h) el.setAttribute('aria-hidden', 'true'); else el.removeAttribute('aria-hidden');
    }
  }, []);

  /** Where reading happens: just under the bar. */
  const line = () => (scrollRef.current?.getBoundingClientRect().top ?? 0) + (chromeRef.current?.offsetHeight ?? 0) + 12;
  // While the page reflows (a rotation, its safe areas arriving frames later, the panel folding, a window resized),
  // your place is held, never re-read: a half-laid-out frame must not become your place, nor be saved. Until the
  // layout has been still for SETTLE_MS; your own touch, wheel or key ends it at once.
  const settleUntil = useRef(0);
  const settleFrom = useRef(0);
  const settling = () => settleUntil.current > 0 && !pressing.current && inputAt.current <= settleFrom.current;
  /** The progress line, and your place when it moved (`moved`): by your hand, or a jump you asked for. The reader's
   *  own putting back never re-reads it, so its rounding can't creep into your place turn after turn. */
  const measure = useCallback((moved = false) => {
    const sc = scrollRef.current, body = bodyRef.current;
    if (!sc || !body) return;
    const p = sc.scrollTop < 4 ? null : placeAt(body, line(), hint.current);
    if (moved && !settling()) {
      place.current = p;
      if (p) hint.current = p.block;
    }
    const progress = progressOf(body, sc.getBoundingClientRect().bottom);
    if (fillRef.current) fillRef.current.style.transform = `scaleX(${progress})`;
    if (touched.current) furthest.current = Math.max(furthest.current, progress);
  }, []);
  const hold = useCallback(() => {
    const sc = scrollRef.current, body = bodyRef.current;
    if (!sc || !body) return;
    goTo(sc, body, restoring.current ?? place.current, line());
    ownTop.current = sc.scrollTop;
    markQuiet(sc);
  }, []);
  /**
   * A change to the page (a picture arriving or going) that leaves your place where it is, in the same frame:
   * the block at the reading line is put back exactly where it was on the screen when the change was
   * elsewhere (a picture above it), or as far through it as you were when it was in that very block.
   * While a place is being put back, that place.
   */
  const steady = useCallback((change: () => void) => {
    const sc = scrollRef.current, body = bodyRef.current;
    if (restoring.current) {
      change();
      if (sc && body) { goTo(sc, body, restoring.current, line()); ownTop.current = sc.scrollTop; markQuiet(sc); }
      return;
    }
    const at = sc && body && sc.scrollTop >= 4 ? placeAt(body, line(), hint.current) : null;
    const block = at && body ? blockOf(body, at) : null;
    const before = block?.getBoundingClientRect();
    change();
    if (!at || !block || !before || !sc || !body) return;
    const now = block.getBoundingClientRect();
    if (Math.abs(now.height - before.height) >= 0.5) goTo(sc, body, at, line());
    else if (Math.abs(now.top - before.top) >= 0.5) sc.scrollTop += now.top - before.top;
    markQuiet(sc);
  }, []);

  // ── The pictures' signatures ────────────────────────────────────────────
  // The server's signature for each picture it may fetch: with the body, and with the library for the lead
  // picture. A body fetched before Phase 2 has none: the article is asked for again (online, paced like
  // any request) for its signatures only, its text kept as it is; its pictures wait for that.
  const sigs = useRef<Record<string, string>>({});
  const signing = useRef<Promise<unknown> | null>(null);
  const bodySeen = useRef<Body | null>(null);
  useLayoutEffect(() => {
    if (view.state !== 'ready' || bodySeen.current === view.body) return;
    bodySeen.current = view.body;
    sigs.current = view.body.sigs ?? {};
    const needs = view.body.sigs === undefined && navigator.onLine !== false
      && (!!clean?.images.some(u => !isInline(u)) || (!!hero && hero !== imageAddress(article.image)));
    signing.current = needs ? signBody(article).then(got => { if (got) sigs.current = got; }) : null;
    // Once per body drawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  const sigFor = useCallback((url: string): string | null =>
    sigs.current[url] ?? (url === imageAddress(article.image) ? article.imageSig ?? null : null), [article.image, article.imageSig]);
  const sigOf = useCallback(async (url: string) => { await signing.current; return sigFor(url); }, [sigFor]);
  const hooks = useRef<PictureHooks>({ sigOf, steady });
  useLayoutEffect(() => { hooks.current = { sigOf, steady }; }, [sigOf, steady]);
  const save = useCallback(() => {
    window.clearTimeout(rest.current);
    if (!touched.current) return;
    const progress = furthest.current, p = place.current;
    setShownProgress(progress);
    onPersist(d => {
      const log = d.progressLog ?? [];
      const next = withPosition(log, id, progress, p);
      return next === log ? d : { ...d, progressLog: next, lastModified: new Date().toISOString() };
    });
  }, [id, onPersist]);

  useEffect(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    let frame = 0;
    let moved = false;
    let dragged = false;
    const onInput = () => { inputAt.current = Date.now(); };
    // A touch is yours once it moves (a tap on a button scrolls nothing), and its momentum after it.
    const onDown = () => { pressing.current = true; dragged = false; };
    const onMove = () => { dragged = true; onInput(); };
    const onUp = () => { pressing.current = false; if (dragged) onInput(); dragged = false; };
    // The scrollbar, with a mouse: a press on the scroller itself, not on what it holds.
    const onPress = (e: PointerEvent) => { if (e.target === sc) onInput(); };
    const onKey = (e: KeyboardEvent) => {
      if (SCROLL_KEYS.has(e.key) && !(e.target as Element | null)?.closest?.('button, a, input, select, textarea, [contenteditable]')) onInput();
    };
    // The controls: your move down sends them away, up or the top brings them back, at once in either direction.
    // A position the reader put the page at (a place, a jump, a picture, a reflow) only moves where the next move
    // counts from (markQuiet).
    const watch = watchScroll(sc, { onDirection: d => setHidden(d === 'hide'), held: () => held.current || BENCH_HOLD });
    const onScroll = () => {
      if (restoring.current && (ownTop.current === null || Math.abs(sc.scrollTop - ownTop.current) > 2)) restoring.current = null;
      // While the page settles, its moves are the reader's or the browser's, not yours; nor is the reader's own
      // putting back (it lands where `ownTop` says).
      const ours = ownTop.current !== null && Math.abs(sc.scrollTop - ownTop.current) <= 1;
      const mine = !settling() && (pressing.current || Date.now() - inputAt.current < YOURS_MS);
      if (!settling() && !ours) moved = true;
      if (mine) {
        touched.current = true;
        yourScrollAt.current = Date.now();
        window.clearTimeout(rest.current);
        rest.current = window.setTimeout(save, REST_MS);
      }
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; const m = moved; moved = false; measure(m); });
    };
    // Whatever reflows the text while you aren't scrolling puts your place back, and keeps it there frame by frame
    // until the layout is still (settling, above).
    let settleFrame = 0;
    const keep = () => {
      settleFrame = 0;
      if (!settling()) { settleUntil.current = 0; return; }
      hold();
      if (performance.now() < settleUntil.current) settleFrame = requestAnimationFrame(keep);
      else { settleUntil.current = 0; hold(); measure(); }
    };
    const settle = () => {
      if (pressing.current || Date.now() - yourScrollAt.current < 150) return;
      if (!settleUntil.current) settleFrom.current = Date.now();
      settleUntil.current = performance.now() + SETTLE_MS;
      hold();
      if (!settleFrame) settleFrame = requestAnimationFrame(keep);
    };
    // Only a change of width reflows the text around your place (a rotation, its safe areas, the panel's fold, a
    // window resized): that settles, as above. A height alone (a picture or the typeface arriving) puts your place back
    // once, so a scroll that is no touch, wheel or key (VoiceOver's, Find's) still moves it while pictures arrive.
    // Border boxes: a padding that follows the safe areas changes nothing else; its content's width tells.
    const widths = new WeakMap<Element, number>();
    const sizes = new ResizeObserver(entries => {
      let reflow = false;
      for (const e of entries) {
        const w = Math.round(e.contentRect.width);
        if (widths.has(e.target) && widths.get(e.target) !== w) reflow = true;
        widths.set(e.target, w);
      }
      if (reflow || settling()) { settle(); return; }
      if (pressing.current || Date.now() - yourScrollAt.current < 150) return;
      hold();
      measure();
    });
    sizes.observe(sc);
    for (const el of sc.children) sizes.observe(el, { box: 'border-box' });
    const vv = window.visualViewport;
    window.addEventListener('resize', settle);
    window.addEventListener('orientationchange', settle);
    vv?.addEventListener('resize', settle);
    const onHide = () => { if (document.visibilityState === 'hidden') save(); };
    sc.addEventListener('scroll', onScroll, { passive: true });
    sc.addEventListener('wheel', onInput, { passive: true });
    sc.addEventListener('touchstart', onDown, { passive: true });
    sc.addEventListener('touchmove', onMove, { passive: true });
    sc.addEventListener('touchend', onUp, { passive: true });
    sc.addEventListener('touchcancel', onUp, { passive: true });
    sc.addEventListener('pointerdown', onPress, { passive: true });
    sc.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', save);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(settleFrame);
      settleUntil.current = 0;
      watch.stop();
      sizes.disconnect();
      window.removeEventListener('resize', settle);
      window.removeEventListener('orientationchange', settle);
      vv?.removeEventListener('resize', settle);
      sc.removeEventListener('scroll', onScroll);
      sc.removeEventListener('wheel', onInput);
      sc.removeEventListener('touchstart', onDown);
      sc.removeEventListener('touchmove', onMove);
      sc.removeEventListener('touchend', onUp);
      sc.removeEventListener('touchcancel', onUp);
      sc.removeEventListener('pointerdown', onPress);
      sc.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', save);
      save(); // leaving the article
    };
  }, [measure, hold, save, setHidden, view.state]);

  // Back to your place once the article is drawn; and again after anything that reflows it by your hand.
  useLayoutEffect(() => {
    if (!clean) return;
    hold();
    measure();
    if (scrollRef.current) scrollRef.current.querySelector<HTMLElement>('.ikr-essay')?.focus({ preventScroll: true });
  }, [clean, hold, measure]);
  useLayoutEffect(() => { hold(); measure(); }, [prefs.size, prefs.line, prefs.measure, prefs.font, prefs.justify, hold, measure]);

  useArticleImages(bodyRef, scrollRef, `${id}:${clean ? 'drawn' : ''}`, keptBy, hooks);

  /**
   * A passage shown just below the bar (going to it from the panel or a takeaway), which is not reading: your
   * place so far is written if you had moved, and nothing more until you scroll again; the passage then stays
   * put while pictures arrive and the text reflows, as a place does.
   */
  const showPassage = useCallback((range: Range) => {
    const sc = scrollRef.current;
    const r = range.getClientRects()[0] ?? range.getBoundingClientRect();
    if (!sc || !r) return;
    save();
    touched.current = false;
    inputAt.current = 0;
    restoring.current = null;
    sc.scrollTop += r.top - (line() + Math.min(sc.clientHeight * 0.18, 140));
    measure(true);
    // In the article's opening the reading line would sit above its first block, which the reader takes for
    // "the top" (and a reflow would put it back there): the passage's block goes to the line instead.
    const block = range.startContainer.parentElement?.closest('[data-b]');
    if (!place.current && block) {
      sc.scrollTop += block.getBoundingClientRect().top - line();
      measure(true);
    }
    ownTop.current = sc.scrollTop;
    markQuiet(sc);
  }, [save, measure]);

  // ── The panel, the bar's popovers ───────────────────────────────────────
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const sizes = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < PANEL_BESIDE));
    sizes.observe(frame);
    return () => sizes.disconnect();
  }, []);
  const panelOpen = prefs.panel ?? !narrow;
  const setPrefs = (patch: PrefsPatch) => setPrefsState(p => { const next = withPrefs(p, patch, dark); rememberPrefs(next); return next; });
  // Over the text, the panel opens only when asked, and is closed by a tap outside it.
  const overlay = narrow && panelOpen;
  const togglePanel = () => setPrefs({ panel: !panelOpen });

  // ── Highlights, notes, takeaways ────────────────────────────────────────
  const change = useCallback<ContentChange>(
    f => onPersist(d => ({ ...d, content: f(d.content), lastModified: new Date().toISOString() })), [onPersist]);
  const notes = useReaderNotes({
    article, content, change, bodyRef, scrollRef, stageRef, chromeRef, drawn: clean, overlay,
    closeSheet: () => setPrefs({ panel: false }), showPassage, jump, onJumped: () => onJumped?.(),
  });

  /** The More menu closed; `back`: focus returns to ⋯ (a keyboard close). */
  const closeMenu = (back: boolean) => {
    setMenuOpen(false);
    if (back) requestAnimationFrame(() => moreRef.current?.focus({ preventScroll: true }));
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The picture full size and the note editor close themselves.
      if (e.key !== 'Escape' || viewing || notes.editing) return;
      if (menuOpen) { closeMenu(true); return; }
      if (popover === 'appearance' && sheetCloser.current) { sheetCloser.current(); return; }
      if (popover) { setPopover(null); moreRef.current?.focus({ preventScroll: true }); return; }
      if (overlay) setPrefs({ panel: false });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  // A menu or a sheet keeps the controls in sight; words selected (or a highlight's bar) send them away, so they
  // never cover the selection or its handles. Either way scrolling leaves them as they are while it lasts.
  useEffect(() => {
    held.current = menuOpen || !!popover || notes.editing || notes.active || !!viewing;
    if (menuOpen || popover) setHidden(false);
    else if (notes.active) setHidden(true);
  }, [menuOpen, popover, notes.editing, notes.active, viewing, setHidden]);
  // Tab brings them back, so the keyboard can reach them.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Tab') setHidden(false); };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [setHidden]);

  // ── Finished, Liked, Keep offline ───────────────────────────────────────
  // Said once it is saved, and only then. A mark that couldn't be saved is put back as it was (its record, or
  // none), so the screen shows what is kept and Try again does what it says.
  const mark = async (recordId: string, change: (log: unknown[] | undefined) => unknown[]) => {
    let before: unknown;
    const saved = await onPersist(d => {
      before = (d.progressLog ?? []).find(r => (r as { id?: string } | null)?.id === recordId);
      return { ...d, progressLog: change(d.progressLog), lastModified: new Date().toISOString() };
    });
    if (saved !== false) return true;
    void onPersist(d => ({ ...d, progressLog: [...(d.progressLog ?? []).filter(r => (r as { id?: string } | null)?.id !== recordId), ...(before ? [before] : [])] }));
    return false;
  };
  const bookmarked = reading?.bookmarked ?? article.liked;
  /** The bookmark's small press, after your tap only (never on opening an article already liked). */
  const [likePop, setLikePop] = useState(false);
  const popped = useRef(0);
  useEffect(() => () => window.clearTimeout(popped.current), []);
  const toggleBookmark = async () => {
    const next = !bookmarked;
    setLikePop(true);
    window.clearTimeout(popped.current);
    popped.current = window.setTimeout(() => setLikePop(false), LIKE_POP_MS);
    const saved = await mark(likeId(id), log => withBookmark(log, id, next));
    notes.say(!saved ? "Couldn't save that. Try again." : next ? 'Added to Liked' : 'Removed from Liked');
  };
  const toggleFinished = async () => {
    const next = !finished;
    const saved = await mark(readMarkId(id), log => withFinished(log, id, next));
    notes.say(!saved ? "Couldn't save that. Try again." : next ? 'Marked as finished' : 'Marked as unfinished');
  };
  const toggleKeep = async () => {
    if (keepBusy) return;
    // The same word in the toast as for every other action, panel open or not.
    const tell = (text: string) => { setKeepNote(text); notes.say(text, 3200); };
    if (article.keep) {
      try {
        await releaseImages(id);
        await update({ ...article, keep: false });
      } catch { tell("Couldn't change that. Try again."); return; }
      keptBy.current = undefined;
      tell('No longer kept offline. Its text stays on this device while it is unread.');
      return;
    }
    setKeepBusy(true);
    keptBy.current = id;
    try { await update({ ...article, keep: true }); } catch { keptBy.current = undefined; setKeepBusy(false); tell("Couldn't keep it offline. Try again."); return; }
    const urls = [...new Set([...(hero && !heroInBody ? [hero] : []), ...(clean?.images ?? [])])].filter(u => !isInline(u));
    if (!urls.length) tell('Kept offline.');
    else {
      setKeepNote(`Keeping its pictures offline: 0 of ${urls.length}`);
      await signing.current;
      const out = await keepImages(id, urls.map(url => ({ url, sig: sigFor(url) })), done => setKeepNote(`Keeping its pictures offline: ${done} of ${urls.length}`));
      const missed = out.failed + out.full;
      tell(!missed ? `Kept offline, with its ${out.kept === 1 ? 'picture' : `${out.kept} pictures`}.`
        : out.full ? `Kept offline, with ${out.kept} of its ${urls.length} pictures: the space for offline pictures is full.`
        : `Kept offline, with ${out.kept} of its ${urls.length} pictures: ${missed === 1 ? "one couldn't" : `${missed} couldn't`} be fetched.`);
    }
    setKeepBusy(false);
  };

  /** A picture full size: from its "View full size", or a tap on one shown smaller than itself (not a link's). */
  const viewPicture = (e: MouseEvent<HTMLElement>) => {
    const target = e.target as Element;
    const whole = target.closest<HTMLElement>('.ikr-whole');
    const img = whole ? pictureOf(whole) : target.closest('.ikr-body img, .ikr-hero img');
    if (!(img instanceof HTMLImageElement) || !img.getAttribute('src') || img.hidden || !img.naturalWidth) return;
    if (!whole && (img.closest('a') || img.naturalWidth <= img.clientWidth + 1)) return;
    setViewing({
      src: img.currentSrc || img.src,
      alt: img.alt.trim(),
      caption: img.closest('figure')?.querySelector('figcaption')?.textContent?.replace(/\s+/g, ' ').trim() || null,
      direct: img.referrerPolicy === 'no-referrer' && !img.src.startsWith('blob:'),
      from: whole ?? e.currentTarget,
    });
  };

  const goToHeading = (headingId: string) => {
    const sc = scrollRef.current;
    const h = sc?.querySelector<HTMLElement>(`#${headingId}`);
    setPopover(null);
    if (!sc || !h) return;
    touched.current = true;
    restoring.current = null;
    sc.scrollTop += h.getBoundingClientRect().top - line();
    markQuiet(sc);
    measure(true);
    window.clearTimeout(rest.current);
    rest.current = window.setTimeout(save, REST_MS);
    h.setAttribute('tabindex', '-1');
    h.focus({ preventScroll: true });
  };

  const dim = prefs.brightness < 100 ? dimOf(prefs.brightness) : null;
  const style = {
    '--ikr-size-n': prefs.size,
    '--ikr-line': prefs.line,
    '--ikr-measure': `${prefs.measure}px`,
    ...(dim ? { '--ikr-dim': dim.mix, '--ikr-dim-srgb': dim.srgb } : {}),
  } as CSSProperties;
  // The system area beside the page (the status bar on an iPhone or iPad) takes the paper's colour as you see it,
  // dimming included, before the section's (ui/systemSurface.ts); given back when the reader closes.
  useLayoutEffect(() => {
    setSurface('reader', surfaceOf(frameRef.current));
  }, [look.theme, look.paper, dim?.mix]);
  useLayoutEffect(() => () => { setSurface('reader', null); }, []);
  const author = authorOf(article);
  const published = article.lead?.publishedAt ?? article.publishedAt;
  const title = titleOf(article);
  const status = finished ? 'finished' : shownProgress > 0.02 ? 'progress' : 'unread';

  // Share and Print (export): the system's own share sheet with the original's address, and the print sheet
  // (which also saves a PDF), with a print layout of the article alone (intake-reader.css). Nothing else.
  const canShare = !!article.url && typeof navigator.share === 'function';
  const share = () => {
    if (!article.url) return;
    navigator.share({ title, url: article.url }).catch((e: unknown) => {
      if ((e as Error | null)?.name !== 'AbortError') notes.say("Couldn't open the share sheet.");
    });
  };
  const print = () => requestAnimationFrame(() => window.print());
  // An iPhone or iPad Home Screen app ignores window.print() (a Safari tab prints): Print isn't offered there,
  // rather than shown and doing nothing. `standalone` is Safari's Home Screen flag; touch points keep a Mac's
  // web app (no touch) printing.
  const homeScreen = (navigator as Navigator & { standalone?: boolean }).standalone === true && navigator.maxTouchPoints > 1;
  const exports = [
    ...(canShare ? [{ id: 'share', label: 'Share link', icon: <Icon name="share" />, onSelect: share }] : []),
    ...(clean && !homeScreen ? [{ id: 'print', label: 'Print or save as PDF', icon: <Icon name="print" />, onSelect: print }] : []),
  ];
  const menuGroups = [
    [
      { id: 'appearance', label: 'Appearance', icon: <span className="ikr-menu-aa" aria-hidden>Aa</span>, onSelect: () => setPopover('appearance') },
      ...(article.url ? [{ id: 'original', label: 'Open original', icon: <Icon name="original" />, href: article.url }] : []),
    ],
    [
      { id: 'panel', label: 'Active Reading', icon: <Icon name="panel" />, checked: panelOpen, onSelect: togglePanel },
      { id: 'keep', label: 'Keep offline', icon: <Icon name="offline" />, checked: !!article.keep, disabled: keepBusy || view.state !== 'ready', onSelect: () => void toggleKeep() },
      { id: 'finished', label: 'Finished', icon: <Icon name={finished ? 'done' : 'circle'} />, checked: finished, onSelect: toggleFinished },
    ],
  ];

  return (
    <div className="ikr" data-theme={look.theme} data-paper={look.paper} data-font={prefs.font} data-justify={prefs.justify || undefined} data-dim={dim ? '' : undefined} style={style} ref={rootRef}>
      <div className={`ikr-frame${panelOpen ? ' is-panel' : ''}${overlay ? ' is-overlay' : ''}`} ref={frameRef}>
        <div className="ikr-stage" ref={stageRef}>
          {/* The controls, floating over the text's column (beside the panel, never over it). */}
          <div className={`ikr-float${menuOpen || popover ? ' is-raised' : ''}`} inert={overlay || undefined}>
            <div className="ikr-progress" aria-hidden><div className="ikr-progress-fill" ref={fillRef} style={{ transform: `scaleX(${reading?.progress ?? 0})` }} /></div>
            <div className="ikr-top" ref={chromeRef}>
              <button type="button" className="ikr-fab glass" ref={fabRef} onClick={onBack} aria-label="Back to Articles" title="Back to Articles">{lensOn && <LensLayers />}<Icon name="back" />{bb && <RimLayer />}</button>
              <div className="ikr-capsule glass" role="toolbar" aria-label="Reading" ref={topCapRef}>
                {lensOn && <LensLayers />}
                {!!clean?.headings.length && (
                  <button type="button" className={`ikr-tool${popover === 'contents' ? ' is-active' : ''}`} onClick={() => setPopover(p => (p === 'contents' ? null : 'contents'))} aria-label="Contents" aria-expanded={popover === 'contents'} aria-controls="ikr-contents" title="Contents"><Icon name="contents" /></button>
                )}
                <button type="button" className={`ikr-tool ikr-panel-toggle${panelOpen ? ' is-open' : ''}`} onClick={togglePanel} aria-label={panelOpen ? 'Hide Active Reading' : 'Show Active Reading'} aria-expanded={panelOpen} aria-controls="ikr-panel" title={panelOpen ? 'Hide Active Reading' : 'Show Active Reading'}><Icon name="panel" /></button>
                {canShare && <button type="button" className="ikr-tool" onClick={share} aria-label="Share" title="Share the original's link"><Icon name="share" /></button>}
                <button type="button" className={`ikr-tool ikr-like${bookmarked ? ' is-liked' : ''}${likePop ? ' is-pop' : ''}`} onClick={() => void toggleBookmark()} aria-label="Bookmark" aria-pressed={bookmarked} title={bookmarked ? 'In Liked: tap to take it out' : 'Add to Liked'}><Icon name="bookmark" /></button>
                <button type="button" ref={moreRef} className={`ikr-tool${menuOpen ? ' is-active' : ''}`} onClick={() => setMenuOpen(o => !o)} aria-label="More options" aria-haspopup="menu" aria-expanded={menuOpen} aria-controls="ikr-menu" title="More options"><Icon name="more" /></button>
                {bb && <RimLayer />}
              </div>
            </div>
            <div className="ikr-bottom" ref={bottomRef}>
              <div className="ikr-capsule glass" role="toolbar" aria-label="This article" ref={footCapRef}>
                {lensOn && <LensLayers />}
                <button type="button" className={`ikr-tool${finished ? ' is-on' : ''}`} onClick={toggleFinished} aria-label="Finished" aria-pressed={finished} title={finished ? 'Finished: tap to take it back' : 'Mark as finished'}><Icon name={finished ? 'done' : 'circle'} /></button>
                <button type="button" className={`ikr-tool${article.keep ? ' is-on' : ''}`} onClick={() => void toggleKeep()} aria-label="Keep offline" aria-pressed={!!article.keep} disabled={keepBusy || view.state !== 'ready'} title={article.keep ? 'Kept offline: tap to stop' : 'Keep offline'}><Icon name="offline" /></button>
                {bb && <RimLayer />}
              </div>
            </div>
            {menuOpen && <ReaderMenu groups={menuGroups} exports={exports} onClose={closeMenu} />}
            {popover === 'appearance' && <Appearance prefs={prefs} dark={dark} onChange={setPrefs} closerRef={sheetCloser} onClose={() => { setPopover(null); moreRef.current?.focus({ preventScroll: true }); }} />}
            {popover === 'contents' && clean && <Contents headings={clean.headings} onGo={goToHeading} onClose={() => setPopover(null)} />}
          </div>

          <div className="ikr-scroll" ref={scrollRef} inert={overlay || undefined}>
            <article className="ikr-essay" tabIndex={-1} aria-labelledby="ikr-title" onClick={e => {
              viewPicture(e);
              const theirs = notes.onArticleClick(e);
              // A tap on the text, hidden: the controls come back (not on a link, a picture, a highlight, a selection).
              if (!theirs && hidden.current && !(e.target as Element).closest('a, button, img, input, textarea, .ikr-whole') && document.getSelection()?.isCollapsed !== false) setHidden(false);
            }}>
              <header className="ikr-head">
                <p className="ikr-meta">
                  {article.domain && <span>{article.domain}</span>}
                  {author && <span>{author}</span>}
                  {published && <span>{DATE.format(new Date(published * 1000))}</span>}
                </p>
                <h1 className="ikr-title" id="ikr-title" data-length={titleLength(title)}>{title}</h1>
                {deck && <p className="ikr-deck">{deck}</p>}
                <p className="ikr-info">
                  {minutes && <b>{String(minutes).padStart(2, '0')} min read</b>}
                  {article.url && <a href={article.url} target="_blank" rel="noopener noreferrer">Original<span aria-hidden> ↗</span></a>}
                </p>
                {hero && !heroInBody && view.state === 'ready' && <HeroImage src={hero} sigOf={sigOf} keptBy={keptBy} steady={steady} />}
                {view.state === 'ready' && view.body.paywalled && (
                  <p className="ikr-notice">Instapaper found this article behind a paywall: it may be incomplete here. The original has all of it.</p>
                )}
              </header>

              {view.state === 'loading' && <p className="ikr-state" role="status">Getting the article from Instapaper…</p>}
              {view.state === 'failed' && (
                <div className="ikr-state" role="status">
                  <p>{
                    view.why === 'unavailable' ? "Instapaper couldn't extract this article, so it can only be read on its own site."
                      : view.why === 'offline' ? "This article isn't on this device yet, and you're offline. It comes with the network."
                      : `${view.message ?? "Instapaper didn't return this article."}`
                  }</p>
                  <div className="ikr-actions">
                    {view.why !== 'offline' && <button type="button" className="ikr-button" onClick={() => void retry()} disabled={retrying}>{retrying ? 'Trying…' : 'Try again'}</button>}
                    {article.url && <a className="ikr-button" href={article.url} target="_blank" rel="noopener noreferrer">Open original<span aria-hidden> ↗</span></a>}
                  </div>
                </div>
              )}
              {clean && <ArticleBody html={clean.html} bodyRef={bodyRef} />}

              {clean && (
                <footer className="ikr-foot">
                  <span>End of article</span>
                  <div className="ikr-actions">
                    <button type="button" className={`ikr-button${finished ? ' is-on' : ''}`} onClick={toggleFinished} aria-pressed={finished}>{finished ? '✓ Finished' : 'Mark as finished'}</button>
                    <button type="button" className={`ikr-button${article.keep ? ' is-on' : ''}`} onClick={() => void toggleKeep()} aria-pressed={!!article.keep} disabled={keepBusy}>{article.keep ? '✓ Kept offline' : 'Keep offline'}</button>
                    {article.url && <a className="ikr-button" href={article.url} target="_blank" rel="noopener noreferrer">Open original<span aria-hidden> ↗</span></a>}
                  </div>
                </footer>
              )}
            </article>
          </div>

          {notes.toolbar}
          {overlay && <button type="button" className="ikr-backdrop" aria-label="Close Active Reading" onClick={() => setPrefs({ panel: false })} />}
          {viewing && <PictureViewer pic={viewing} onClose={() => setViewing(null)} />}
          {notes.dialogs}
          {notes.live}
          {panelOpen && (
            <ActiveReading
              overlay={overlay}
              onClose={() => setPrefs({ panel: false })}
              progress={shownProgress}
              minutes={minutes}
              status={status}
              saved={article.savedAt}
              keep={!!article.keep}
              keepBusy={keepBusy}
              keepNote={keepNote}
              onKeep={() => void toggleKeep()}
              canKeep={view.state === 'ready'}
              url={article.url}
              summary={notes.summary}
            >{notes.panel}</ActiveReading>
          )}
        </div>
      </div>
    </div>
  );
}

/** The article's HTML, drawn once: React never touches it again, so neither scrolling nor a setting redraws it. */
const ArticleBody = memo(function ArticleBody({ html, bodyRef }: { html: string; bodyRef: RefObject<HTMLDivElement | null> }) {
  return <div className="ikr-body" ref={bodyRef} dangerouslySetInnerHTML={{ __html: html }} />;
});
