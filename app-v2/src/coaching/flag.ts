// The V3 Coaching pilot (ROUTINE V3 02), local and isolated: on only in a build made with VITE_V3=true.
// Any other value, "false" included, or none, leaves the app exactly as it was.
export const V3 = import.meta.env.VITE_V3 === 'true';

/**
 * Where Open project goes in the pilot: a local page clearly marked as a simulation, never the address
 * configured, which is only ever stored. Empty outside the pilot's own build.
 */
export const PROJECT_SIMULATION: string = import.meta.env.VITE_V3_SIMULATION || '';
