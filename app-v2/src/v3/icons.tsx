// V3's line icons: the app's family (ui/icons.tsx), 24px, 1.75 stroke, currentColor, for the places V3 adds.
import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;
const base = {
  viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75,
  strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true, focusable: false,
};

export const IconToday = (p: P) => (<svg {...base} {...p}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4M9 15l2 2 4-4" /></svg>);
export const IconWeek = (p: P) => (<svg {...base} {...p}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01" /></svg>);
export const IconCoaching = (p: P) => (<svg {...base} {...p}><path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3" /></svg>);
export const IconCareer = (p: P) => (<svg {...base} {...p}><rect x="3" y="7" width="18" height="13" rx="2.5" /><path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7M3 12.5h18M11 12.5v1.5h2v-1.5" /></svg>);
export const IconLibrary = (p: P) => (<svg {...base} {...p}><path d="M5 4v16M9 4v16M13.5 4.5l5 15" /></svg>);
export const IconBriefings = (p: P) => (<svg {...base} {...p}><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M7 8.5h6M7 12h10M7 15.5h10M15.5 8.5h1.5" /></svg>);
export const IconArticle = (p: P) => (<svg {...base} {...p}><path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20z" /><path d="M14 3.5V8h4M9 12h6M9 15.5h6" /></svg>);
export const IconGlobe = (p: P) => (<svg {...base} {...p}><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5s1.2-6.1 3.8-8.5z" /></svg>);
export const IconHeadphones = (p: P) => (<svg {...base} {...p}><path d="M4 15v-3a8 8 0 0 1 16 0v3" /><rect x="3.5" y="14" width="4.5" height="6.5" rx="1.5" /><rect x="16" y="14" width="4.5" height="6.5" rx="1.5" /></svg>);
export const IconWebinar = (p: P) => (<svg {...base} {...p}><rect x="3" y="5" width="18" height="12.5" rx="2" /><path d="m10.5 9 4 2.25-4 2.25zM8 20.5h8" /></svg>);
export const IconBookmark = (p: P) => (<svg {...base} {...p}><path d="M6.5 4.5A1.5 1.5 0 0 1 8 3h8a1.5 1.5 0 0 1 1.5 1.5V21L12 17l-5.5 4z" /></svg>);
export const IconReview = (p: P) => (<svg {...base} {...p}><path d="M4 20h16M7 16v-4M12 16V8M17 16v-6" /></svg>);
export const IconPlus = (p: P) => (<svg {...base} {...p}><path d="M12 5v14M5 12h14" /></svg>);
export const IconArrowRight = (p: P) => (<svg {...base} {...p}><path d="M5 12h14M13 6l6 6-6 6" /></svg>);
export const IconMenu = (p: P) => (<svg {...base} {...p}><path d="M4 7h16M4 12h16M4 17h16" /></svg>);
export const IconCheckCircle = (p: P) => (<svg {...base} {...p}><circle cx="12" cy="12" r="9" /><path d="m8.5 12.2 2.4 2.4 4.6-5" /></svg>);
export const IconExternal = (p: P) => (<svg {...base} {...p}><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>);
export const IconChevron = (p: P) => (<svg {...base} {...p}><path d="m9 6 6 6-6 6" /></svg>);
export const IconChevronDown = (p: P) => (<svg {...base} {...p}><path d="m6 9 6 6 6-6" /></svg>);
export const IconInbox = (p: P) => (<svg {...base} {...p}><path d="M3 13.5 5.4 5.2A2 2 0 0 1 7.3 3.7h9.4a2 2 0 0 1 1.9 1.5L21 13.5" /><path d="M3 13.5h4l1.3 2.6h7.4l1.3-2.6h4v4.8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>);
