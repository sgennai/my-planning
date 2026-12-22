// V3 Library, on a narrow screen the way in to its six families (PRODUIT, "Library"): Briefings, Articles,
// Websites, Podcasts, Webinars and Takeaways, each opening its own screen; Inoreader kept apart, outside.
import type { ReactNode } from 'react';
import { LIBRARY, type Route } from './routes';
import { savedOf } from '../intelligence/saved';
import { itemsOf } from './library';
import { websitesOf } from '../intake/websites';
import { IconBriefings, IconArticle, IconGlobe, IconHeadphones, IconWebinar, IconBookmark, IconChevron, IconExternal } from './icons';
import './library.css';

const ICONS: Record<string, (p: { className?: string }) => ReactNode> = {
  briefings: IconBriefings, articles: IconArticle, websites: IconGlobe, podcasts: IconHeadphones, webinars: IconWebinar, takeaways: IconBookmark,
};

export function LibraryScreen({ data, onRoute }: { data: { content?: unknown[] }; onRoute: (r: Route) => void }) {
  const content = data.content;
  const counts: Partial<Record<Route, number>> = {
    takeaways: savedOf(content).length,
    websites: websitesOf(content).length,
    podcasts: itemsOf(content, 'podcast').length,
    webinars: itemsOf(content, 'webinar').length,
  };
  return (
    <div className="v3p v3l">
      <header className="v3p-head"><div><h1 className="v3p-title">Library</h1><p className="v3p-sub">What you read, watch and listen to, and what you keep from it.</p></div></header>
      <ul className="v3l-grid">
        {LIBRARY.map(({ route, label, about }) => {
          const Icon = ICONS[route];
          return (
            <li key={route}>
              <button type="button" className="v3l-family" onClick={() => onRoute(route)}>
                <span className="v3l-ico" aria-hidden><Icon /></span>
                <span className="v3l-text"><b>{label}</b><small>{about}</small></span>
                {counts[route] !== undefined && <span className="v3-pill">{counts[route]}</span>}
                <IconChevron className="v3l-chev" />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="v3l-outside">
        <a className="v3-link" href="https://www.inoreader.com/" target="_blank" rel="noopener noreferrer">Inoreader<IconExternal /><span className="v3-vh"> (opens beside the app)</span></a>
        <span className="v3-muted">Your feeds stay in Inoreader.</span>
      </p>
    </div>
  );
}
