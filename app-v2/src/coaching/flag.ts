// ROUTINE V3 (V3 03): on in every build unless it is made with VITE_V3=false, which leaves the app exactly
// as it was before V3 (the way back by configuration, beside rolling back the deployment).
export const V3 = import.meta.env.VITE_V3 !== 'false';

/**
 * Where Open project goes in the pilot: a local page clearly marked as a simulation, never the address
 * configured, which is only ever stored. Empty outside the pilot's own build.
 */
export const PROJECT_SIMULATION: string = import.meta.env.VITE_V3_SIMULATION || '';
