// V3's places (PRODUIT): four in the main navigation, the six families of the Library, and the screens
// they open that keep working as before (the full Routine dashboard, Practice, Create, Setup).
export type Route =
  | 'today' | 'week' | 'coaching' | 'career' | 'library'
  | 'briefings' | 'articles' | 'websites' | 'podcasts' | 'webinars' | 'takeaways'
  | 'routine' | 'practice' | 'create' | 'setup';

export type Tab = 'today' | 'library' | 'coaching' | 'career';

export const LIBRARY: { route: Route; label: string; about: string }[] = [
  { route: 'briefings', label: 'Briefings', about: 'AI Challenge, Enterprise AI and Customer Engagement' },
  { route: 'articles', label: 'Articles', about: 'Your Instapaper library, read here' },
  { route: 'websites', label: 'Websites', about: 'The sites you keep' },
  { route: 'podcasts', label: 'Podcasts', about: 'Episodes with your place and notes' },
  { route: 'webinars', label: 'Webinars', about: 'Sessions with your place and notes' },
  { route: 'takeaways', label: 'Takeaways', about: 'What you kept, and the meeting kit' },
];

/** The tab of the main navigation each place belongs to. */
export function tabOf(route: Route): Tab {
  switch (route) {
    case 'today': case 'week': case 'routine': return 'today';
    case 'coaching': return 'coaching';
    case 'career': case 'practice': case 'create': case 'setup': return 'career';
    default: return 'library';
  }
}

/** Where a place's own "back" goes on a small screen. */
export const parentOf = (route: Route): Route | null =>
  route === 'week' || route === 'routine' ? 'today'
    : LIBRARY.some(l => l.route === route) ? 'library'
      : route === 'practice' || route === 'create' || route === 'setup' ? 'career' : null;
