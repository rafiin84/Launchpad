/**
 * The app's shared colour language, taken from the investor dashboard: one
 * background wash for every page and the same pastel tones for figure tiles
 * and table headers, so no page invents its own background.
 */

/** The soft violet + peach wash behind the top of every page (AppLayout draws it once). */
export const PAGE_WASH =
  'bg-[radial-gradient(60%_80%_at_15%_0%,rgba(196,184,250,0.35),transparent_70%),radial-gradient(50%_70%_at_85%_10%,rgba(249,198,176,0.35),transparent_70%)]';

/** Figure-tile surfaces, used in order (tile 1 violet, tile 2 sky, …). */
export const TILE_TONES = [
  'bg-gradient-to-br from-violet-100/80 to-white ring-1 ring-violet-100',
  'bg-gradient-to-br from-sky-100/80 to-white ring-1 ring-sky-100',
  'bg-gradient-to-br from-emerald-100/80 to-white ring-1 ring-emerald-100',
  'bg-gradient-to-br from-orange-100/80 to-white ring-1 ring-orange-100',
  'bg-gradient-to-br from-rose-100/80 to-white ring-1 ring-rose-100',
  'bg-gradient-to-br from-amber-100/80 to-white ring-1 ring-amber-100',
] as const;

export const tileTone = (i: number) => TILE_TONES[i % TILE_TONES.length];

/** Table header row background. */
export const TABLE_HEAD = 'bg-gradient-to-r from-violet-50 via-sky-50/70 to-orange-50/60';
