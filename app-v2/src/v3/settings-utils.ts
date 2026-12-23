// V3.1 Settings' small readings, shared by its pages and This week.

/** The host of an address, the only part ever shown: the rest is its private key. */
export const hostOf = (url: string) => { try { return new URL(url.replace(/^webcal:/i, 'https:')).host; } catch { return ''; } };

export interface Weather { lat: number | null; lon: number | null; label: string; source: 'unset' | 'geolocation' | 'manual' | 'declined' }

/** Whether the weather has a place, and its name. */
export function weatherState(w: { lat?: number | null; lon?: number | null; label?: string } | null | undefined): { set: boolean; label: string } {
  const set = w?.lat != null && w?.lon != null;
  return { set, label: set ? (w!.label || `${Number(w!.lat).toFixed(2)}°, ${Number(w!.lon).toFixed(2)}°`) : '' };
}
