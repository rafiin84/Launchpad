/**
 * Call-to-action buttons — one height and one look across the app. The Deal Flow
 * Pipeline header is the reference: 36 px tall (h-9), a full pill, text-sm semibold.
 * The main action is dark gray-900 (the product colour — never green or indigo);
 * secondary actions are white with a grey ring. `<Button>` uses the same sizes.
 *
 * Use these instead of hand-rolling padding/heights; add layout-only classes
 * (margins, flex-1…) with cn(CTA_PRIMARY, 'mt-4').
 */
const BASE = 'inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-full text-sm font-semibold whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

/** The page's main action. */
export const CTA_PRIMARY = `${BASE} bg-gray-900 hover:bg-gray-800 text-white`;
/** Secondary actions next to the main one (Export, Edit, Back…). */
export const CTA_SECONDARY = `${BASE} bg-white ring-1 ring-gray-300 hover:ring-gray-400 text-gray-800`;
/** A quiet alternative, e.g. Cancel in a form or dialog. */
export const CTA_SOFT = `${BASE} bg-gray-100 hover:bg-gray-200 text-gray-700`;
/** Text-only Cancel / Close. */
export const CTA_GHOST = `${BASE} text-gray-600 hover:bg-gray-100`;
/** A destructive action offered next to others (Delete, Reject, Clear all). */
export const CTA_DANGER = `${BASE} bg-white ring-1 ring-rose-200 hover:bg-rose-50 text-rose-600`;
/** The confirm button of a destructive dialog. */
export const CTA_DANGER_SOLID = `${BASE} bg-red-600 hover:bg-red-700 text-white`;
