import { takePress } from './case-origin';
import { glideAllowed } from './appearance';

/**
 * A window of the new look grows out of the line or button that opened it, and goes back into it when it closes (owner,
 * 28 December 2026: every movement is to say where things come from; lib/glide.ts). Its looks are in components/desk.css.
 */
export function growFrom(el: HTMLElement | null) {
  // Handed the same window twice, it keeps where it came from.
  if (!el || el.dataset.grow !== undefined || !el.matches('.dk-win') || !glideAllowed()) return;
  const o = takePress(), r = el.getBoundingClientRect();
  if (o) { el.style.setProperty('--dx', `${o.x - (r.left + r.width / 2)}px`); el.style.setProperty('--dy', `${o.y - (r.top + r.height / 2)}px`); }
  el.dataset.grow = o ? 'press' : '';
}
/** A phone's menu slides in from the side of its button. */
export function slideIn(el: HTMLElement | null | undefined) {
  if (el && glideAllowed()) el.animate({ transform: ['translateX(-100%)', 'none'] }, { duration: 320, easing: 'cubic-bezier(.3,.7,.1,1)' });
}
/** A small menu unfolds from its button (at the foot of a phone: from the edge). */
export function unfold(el: HTMLElement | null, up = false) {
  if (!el || !glideAllowed()) return;
  el.animate({ opacity: [0, 1], transform: [up ? 'translateY(26px)' : 'translateY(-9px) scale(.95)', 'none'] }, { duration: 190, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
