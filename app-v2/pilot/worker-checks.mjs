// The real sync Worker, for the local checks only: its code unchanged, its own outbound requests (the ICS
// proxy, Todoist) refused before they leave, so a check can never reach a real service.
import worker from '../../sync-worker/src/index.js';

globalThis.fetch = async request => new Response(`Refused by the local checks: ${new Request(request).url}`, { status: 403 });

export default worker;
