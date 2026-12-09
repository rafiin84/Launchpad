import { flushSync } from 'react-dom';

/**
 * Morphs a clicked row into a pop-up (and back) with the View Transitions API:
 * the row's card stretches into the pop-up while its logo and name fly to the
 * pop-up's header. The pop-up carries the same names (`MORPH`) on its own
 * elements; the row is tagged only for the snapshot that needs it, because a
 * name may exist only once per page. Styling lives in index.css.
 * Browsers without view transitions, or with reduced motion, just switch.
 */
export const MORPH = { card: 'growth-card', logo: 'growth-logo', name: 'growth-name' } as const;

function tag(row: HTMLElement | null, on: boolean) {
  if (!row) return;
  const set = (el: HTMLElement | null, name: string) => el?.style.setProperty('view-transition-name', on ? name : '');
  set(row, MORPH.card);
  set(row.querySelector<HTMLElement>('[data-morph="logo"]'), MORPH.logo);
  set(row.querySelector<HTMLElement>('[data-morph="name"]'), MORPH.name);
}

export function morphRow(row: HTMLElement | null, update: () => void, direction: 'open' | 'close') {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (typeof document.startViewTransition !== 'function' || reduce || !row?.isConnected) { update(); return; }
  if (direction === 'open') tag(row, true);
  const vt = document.startViewTransition(() => {
    flushSync(update);
    tag(row, direction === 'close');
  });
  vt.finished.finally(() => tag(row, false));
}
