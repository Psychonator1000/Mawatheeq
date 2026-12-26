// The app's informative pieces (owner, 12 November 2026: «statistics everywhere … the entire app to be informative no
// matter where I go»): a strip of summary tiles at the head of a page, each a number and how it splits as one bar (a
// tile, or a part of its bar, picks out those records), and the small marks a list line uses to tell its story at a
// glance: a bar of done-of-all or time used, and the steps a case has gone through.
import type React from 'react';

export type Tone = 'green' | 'amber' | 'red' | 'grey' | 'brand' | 'blue';
export type PulsePart = { label: string; value: number; tone: Tone; onClick?: () => void; on?: boolean };

/** How a whole splits, as one bar (each part's share of the total). */
export function StackBar({ parts, label }: { parts: PulsePart[]; label?: string }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  return <span className="pulse-stack" role="img" aria-label={label || parts.map(p => `${p.label}: ${p.value}`).join('، ')}>
    {total > 0 && parts.filter(p => p.value > 0).map(p => <span key={p.label} className={'t-' + p.tone} style={{ width: (p.value / total * 100) + '%' }}/>)}
  </span>;
}

/**
 * A summary tile, drawn as the register's titled box (owner, 7 December 2026: «you didn't apply the new ui layout and
 * format across the cases page yet»): the question on the box's top edge, then each number as a small framed button
 * (its number over its name) that picks out what it counts; the tile's own number first, under its `sub` or «الكل».
 * A number that only informs is a plain frame. Colour is kept for what needs attention (red, amber).
 */
export function PulseTile({ title, value, sub, parts, on, onClick, icon }: {
  title: string; value?: number | string; sub?: string; parts: PulsePart[]; on?: boolean; onClick?: () => void; icon?: React.ReactNode;
}) {
  const chip = (key: string, label: string, n: number | string, tone: Tone | '', pressed: boolean, click?: () => void, total = false) => {
    const name = total ? `${title} ${typeof n === 'number' ? n.toLocaleString('en') : n}${sub ? ' ' + sub : ''}` : '';
    const num = typeof n === 'number' ? n.toLocaleString('en') : n;
    // Read as «name number» (as the tiles were), drawn number over name.
    const inner = <><b aria-hidden>{num}</b>{' '}<span aria-hidden>{label}</span></>;
    const cls = 'sum-chip' + (tone ? ' t-' + tone : '') + (total ? ' total' : '') + (!total && !pressed && (n === 0 || n === '0') ? ' zero' : '');
    return click
      ? <button key={key} type="button" className={cls} aria-pressed={pressed} onClick={click} aria-label={name || label + ' ' + num} title={pressed ? 'إلغاء التصفية' : 'عرض ' + label + ' فقط'}>{inner}</button>
      : <span key={key} className={cls + ' static'} aria-label={name || label + ' ' + num}>{inner}</span>;
  };
  return <div className={'sum-group pulse-box' + (on ? ' on' : '')} role="group" aria-label={title}>
    <span className="sum-group-title">{icon}{title}</span>
    <div className="sum-group-items">
      {value !== undefined && chip('total', sub || 'الكل', value, '', !!on, onClick, true)}
      {parts.map(p => chip(p.label, p.label, p.value, p.tone, !!p.on, p.onClick))}
    </div>
  </div>;
}

export function PulseStrip({ label, children }: { label: string; children: React.ReactNode }) {
  return <section className="calm-sum sum-boxes pulse-boxes" role="group" aria-label={label}>{children}</section>;
}

/** A short bar and its words (time used of a deadline, done of all, collected of owed). */
export function Meter({ pct, tone, label, title }: { pct: number; tone: Tone; label: React.ReactNode; title?: string }) {
  return <span className={'line-meter m-' + tone} title={title}><i aria-hidden><s className={'t-' + tone} style={{ width: Math.max(0, Math.min(100, pct)) + '%' }}/></i><b>{label}</b></span>;
}

/** The steps a record goes through, those passed filled and the one it stands at ringed, with the step's name. */
export function Steps({ steps, at, done }: { steps: readonly string[]; at: number; done?: boolean }) {
  return <span className="line-steps" title={steps.map((s, i) => (i < at || (done && i === at) ? '✓ ' : i === at ? '● ' : '') + s).join(' ← ')}>
    <span className="line-steps-dots" aria-hidden>{steps.map((s, i) => <i key={s} className={i < at || (done && i === at) ? 'done' : i === at ? 'now' : ''}/>)}</span>
    <span className="line-steps-label">{steps[at]}</span>
  </span>;
}

/** A small column per day (the first can be what is late, in red), its number on hover and under it its name. */
export function DayBars({ title, sub, days }: { title: string; sub?: string; days: { label: string; value: number; tone?: Tone; on?: boolean; onClick?: () => void }[] }) {
  const max = Math.max(1, ...days.map(d => d.value));
  return <div className="sum-group pulse-box days" role="group" aria-label={title} title={sub}><span className="sum-group-title">{title}</span>
    <div className="pulse-days">{days.map((d, i) => {
      const inner = <><b>{d.value || ''}</b><i className={'t-' + (d.tone || 'brand')} style={{ height: Math.max(2, d.value / max * 30) + 'px', opacity: d.value ? 1 : .25 }}/><span>{d.label}</span></>;
      return d.onClick ? <button type="button" key={i} className={d.on ? 'on' : ''} aria-label={`${d.label}: ${d.value}`} onClick={d.onClick}>{inner}</button> : <span key={i} aria-label={`${d.label}: ${d.value}`}>{inner}</span>;
    })}</div></div>;
}
