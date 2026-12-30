// Per-device display preferences. Purely cosmetic: never affects records or permissions.
export const THEMES = {
  burgundy: { label: 'عنابي مواثيق', swatch: '#74283b', accent: '#d8b98f' },
  // One gold theme: black and gold in dark mode, white and gold in light mode.
  noir: { label: 'ذهبي', swatch: '#0b0a08', accent: '#d4af37' },
  sunflower: { label: 'أصفر مشمس', swatch: '#ffc928', accent: '#fff3b0' },
  royal: { label: 'أزرق وذهبي', swatch: '#163a66', accent: '#d4af37' },
  sky: { label: 'أزرق سماوي (Aero)', swatch: '#2fa8e8', accent: '#c8f0a8' },
  navy: { label: 'كحلي', swatch: '#1f3d63', accent: '#b9cbe0' },
  teal: { label: 'فيروزي', swatch: '#0f6e6a', accent: '#7ee0d2' },
  emerald: { label: 'زمردي', swatch: '#1d5e4b', accent: '#c9dfb8' },
  sunset: { label: 'برتقالي الغروب', swatch: '#b0451f', accent: '#ffb27a' },
  rose: { label: 'ساكورا', swatch: '#a3325a', accent: '#ffd6e2' },
  plum: { label: 'بنفسجي', swatch: '#5a2d6e', accent: '#e0c2d6' },
  indigo: { label: 'نيلي', swatch: '#3b3f9e', accent: '#b4b8ff' },
  copper: { label: 'نحاسي', swatch: '#8a4a24', accent: '#ecd0a3' },
  graphite: { label: 'رمادي فحمي', swatch: '#33393f', accent: '#c4ccd4' },
} as const;
type ThemeInfo = { label: string; swatch: string; accent: string; hidden?: boolean };
/** Hidden themes appear in the list only after their secret word is typed (an easter egg). */
export const SECRET_WORDS: Record<string, keyof typeof THEMES> = { aero: 'sky', sakura: 'rose' };
export const TEXT_SIZES = { normal: { label: 'عادي' }, large: { label: 'كبير' }, xlarge: { label: 'كبير جداً' } } as const;
/** Interface fonts: text and headings. «خليجي» (Tajawal) is the office's choice; «مكتبي» pairs a crisp sans with a Naskh for titles. */
export const FONTS = {
  gulf: { label: 'خليجي', hint: 'Tajawal' },
  office: { label: 'مكتبي', hint: 'IBM Plex للنص، ونسخ للعناوين' },
  classic: { label: 'كلاسيكي', hint: 'Noto للنص، وأميري للعناوين' },
  modern: { label: 'عصري', hint: 'Readex Pro' },
  plain: { label: 'البسيط', hint: 'Noto Sans Arabic لكل شيء (الخط السابق)' },
} as const;
export const DENSITIES = { comfortable: { label: 'مريحة' }, compact: { label: 'مضغوطة', hint: 'صفوف أقل ارتفاعاً لعرض سجلات أكثر' } } as const;
/** The cases and files pages: the new page (a red bar of icons, the list beside the open case) or the page before it, kept whole
 * (owner, 26 December 2026: «don't overright the old one, just keep it as a backup just in case they don't like it»). */
export const LOOKS = { desk: { label: 'الجديد', hint: 'شريط أيقونات يتسع عند الإشارة إليه، والقضية بجانب القائمة' }, classic: { label: 'السابق', hint: 'القائمة الجانبية الكاملة، والقضية في نافذة' } } as const;
export const isHidden = (t: string) => !!(THEMES as Record<string, ThemeInfo>)[t]?.hidden;
export const BACKDROPS = {
  calligraphy: { label: 'خط عربي', hint: 'خط المكتب بلون السمة، بعمق خفيف يتبع المؤشر' },
  constellation: { label: 'شبكة نقاط حية', hint: 'نقاط متصلة تتجنب المؤشر وتتموج مع الضغط والتمرير' },
  fireflies: { label: 'يراعات مضيئة', hint: 'أضواء صغيرة تطفو وتنجذب إلى المؤشر' },
  aurora: { label: 'شفق متحرك', hint: 'هالات لونية ناعمة تتبع المؤشر' },
  spotlight: { label: 'شبكة وضوء', hint: 'شبكة نقطية مع ضوء يتبع المؤشر' },
  waves: { label: 'موجات', hint: 'تدرجات تنساب ببطء' },
  web: { label: 'شبكة نقاط كثيفة', hint: 'مثل الشبكة الحية بنقاط أكثر وخيوط أطول' },
  starfield: { label: 'سماء ونجوم', hint: 'نجوم تتلألأ وتنساب، ونيزك يعبر بين حين وآخر' },
  snow: { label: 'ثلج هادئ', hint: 'ندف تتساقط وتتمايل ببطء' },
  ripples: { label: 'تموجات ماء', hint: 'حلقات تتسع على سطح ساكن، وكل ضغطة ترسم حلقتها' },
  petals: { label: 'بتلات متساقطة', hint: 'بتلات زهر الكرز تتساقط مع النسيم' },
  bubbles: { label: 'فقاعات زجاجية', hint: 'فقاعات لامعة تطفو للأعلى' },
  none: { label: 'بدون خلفية', hint: 'خلفية ثابتة هادئة' },
} as const;
export const MOTION_LEVELS = {
  full: { label: 'كاملة', hint: 'نقاط عند الضغط، محتوى يتفاعل مع التمرير، إمالة البطاقات وتفاعل الخلفية' },
  calm: { label: 'هادئة', hint: 'حركة خفيفة دون إمالة أو تتبع للمؤشر' },
  off: { label: 'متوقفة', hint: 'بدون أي حركة' },
} as const;
export const MODES = {
  auto: { label: 'حسب السمة', hint: 'الوضع الأصلي لكل سمة' },
  light: { label: 'فاتح' },
  dark: { label: 'داكن' },
} as const;
export const FOLLOWERS = {
  ring: { label: 'حلقة صغيرة' }, dot: { label: 'نقطة' }, diamond: { label: 'معيّن' }, off: { label: 'بدون', hint: 'إخفاء الشكل الذي يتبع المؤشر' },
} as const;
export const PERFORMANCE = {
  auto: { label: 'تلقائي', hint: 'يخفف المؤثرات وحده على الأجهزة الضعيفة' },
  lite: { label: 'خفيف', hint: 'بدون خلفية متحركة أو تأثيرات زجاجية؛ أسرع على الأجهزة القديمة' },
  full: { label: 'كامل', hint: 'كل المؤثرات دائماً' },
} as const;
export const PATTERNS = {
  calligraphy: { label: 'خط عربي', hint: 'خط المكتب على اللوحات الملونة بدل النقش' },
  pinstripe: { label: 'خطوط مائلة', hint: 'خطوط رفيعة كقماش البدلة الرسمية' },
  grid: { label: 'شبكة دقيقة', hint: 'مربعات مسطرة بعلامات صغيرة كمخطط هندسي' },
  columns: { label: 'أعمدة', hint: 'خطوط عمودية كأعمدة قاعة المحكمة' },
  stars: { label: 'نجوم ثمانية', hint: 'نقش هندسي من نجوم متشابكة' },
  depth: { label: 'خطوط بعمق', hint: 'خطوط رفيعة في العمق وخطوط متقاطعة أمامها تتحرك بسرعة مختلفة' },
  depthgrid: { label: 'شبكة بعمق', hint: 'شبكة بعيدة ومعيّنات صغيرة تطفو أمامها' },
  none: { label: 'بدون نقش' },
} as const;
export const CURSORS = {
  themed: { label: 'بألوان السمة', hint: 'مؤشر الفأرة يتلون مع السمة' },
  system: { label: 'مؤشر النظام' },
} as const;
export type Appearance = { theme: keyof typeof THEMES; backdrop: keyof typeof BACKDROPS; motion: keyof typeof MOTION_LEVELS; text: keyof typeof TEXT_SIZES; font: keyof typeof FONTS; density: keyof typeof DENSITIES; mode: keyof typeof MODES; performance: keyof typeof PERFORMANCE; follower: keyof typeof FOLLOWERS; cursor: keyof typeof CURSORS; pattern: keyof typeof PATTERNS; look: keyof typeof LOOKS; unlocked: string[]; previous?: keyof typeof THEMES };
export const DEFAULT_APPEARANCE: Appearance = { theme: 'burgundy', backdrop: 'calligraphy', motion: 'full', text: 'normal', font: 'gulf', density: 'comfortable', mode: 'auto', performance: 'auto', follower: 'ring', cursor: 'themed', pattern: 'calligraphy', look: 'desk', unlocked: [] };
/** Themes whose own look is dark. */
const DARK_NATIVE = new Set<string>(['noir']);
/**
 * The stylesheet theme and mode actually applied. The gold theme is black and gold when dark and white and gold
 * when light; every other theme gets a generated dark version.
 */
export function resolveTheme(a: Pick<Appearance, 'theme' | 'mode'>): { theme: string; dark: boolean; mode: '' | 'dark' } {
  const dark = a.mode === 'dark' || (a.mode === 'auto' && DARK_NATIVE.has(a.theme));
  if (a.theme === 'noir') return { theme: dark ? 'noir' : 'ivory', dark, mode: '' };
  return { theme: a.theme, dark, mode: dark ? 'dark' : '' };
}
const key = 'mawatheeq.appearance.v1';

/**
 * Looks saved before the office's calligraphy became the default (owner, 18 November 2026: «make the default the
 * caligraphy») still on the old defaults — the dot network and the slanted lines — take the calligraphy. Looks saved
 * since carry `v: 2`, so a person who picks the old ones again keeps them.
 */
export function upgrade<T extends { v?: number; backdrop?: string; pattern?: string }>(saved: T): T {
  if (!saved || saved.v === 2) return saved;
  return { ...saved, ...(saved.backdrop === 'constellation' ? { backdrop: 'calligraphy' } : {}), ...(saved.pattern === 'pinstripe' ? { pattern: 'calligraphy' } : {}) };
}
export function loadAppearance(): Appearance {
  try {
    const saved = upgrade(JSON.parse(localStorage.getItem(key) || '{}'));
    return {
      // The former separate white-and-gold theme is now the gold theme in light mode.
      theme: saved.theme === 'ivory' ? 'noir' : saved.theme in THEMES ? saved.theme : DEFAULT_APPEARANCE.theme,
      backdrop: saved.backdrop in BACKDROPS ? saved.backdrop : DEFAULT_APPEARANCE.backdrop,
      motion: saved.motion in MOTION_LEVELS ? saved.motion : DEFAULT_APPEARANCE.motion,
      text: saved.text in TEXT_SIZES ? saved.text : DEFAULT_APPEARANCE.text,
      font: saved.font in FONTS ? saved.font : DEFAULT_APPEARANCE.font,
      density: saved.density in DENSITIES ? saved.density : DEFAULT_APPEARANCE.density,
      mode: saved.theme === 'ivory' && (saved.mode ?? 'auto') === 'auto' ? 'light' : saved.mode in MODES ? saved.mode : DEFAULT_APPEARANCE.mode,
      performance: saved.performance in PERFORMANCE ? saved.performance : DEFAULT_APPEARANCE.performance,
      follower: saved.follower in FOLLOWERS ? saved.follower : DEFAULT_APPEARANCE.follower,
      cursor: saved.cursor in CURSORS ? saved.cursor : DEFAULT_APPEARANCE.cursor,
      pattern: saved.pattern in PATTERNS ? saved.pattern : DEFAULT_APPEARANCE.pattern,
      look: saved.look in LOOKS ? saved.look : DEFAULT_APPEARANCE.look,
      unlocked: Array.isArray(saved.unlocked) ? saved.unlocked.filter((t: string) => t in THEMES) : [],
      previous: saved.previous in THEMES ? saved.previous : undefined,
    };
  } catch { return { ...DEFAULT_APPEARANCE }; }
}
// Set by the page: puts the current theme's stylesheet in place before anything below reads a theme colour.
let themeStylesHook: (() => void) | undefined;
export function onThemeChange(hook: () => void) { themeStylesHook = hook; }
export function applyAppearance(a: Appearance) {
  const root = document.documentElement;
  const view = resolveTheme(a);
  // Of the effects the new look has only the background and the pattern of its red bar (owner's boss, 30 December 2026: «he
  // wants the animations back in the background», «same with the red bar»). `drift`: they follow the mouse; the pages stay
  // calm. What else was chosen for the look before is kept, and comes back with it. The browser checks of it give theirs.
  const plain = ((window as unknown as { __mawatheeqLook?: string }).__mawatheeqLook || a.look) === 'desk', cursor = plain ? 'system' : a.cursor;
  root.dataset.look = plain ? 'desk' : 'classic'; root.toggleAttribute('data-drift', plain && a.motion === 'full');
  root.dataset.theme = view.theme; root.dataset.backdrop = a.backdrop; root.dataset.motion = plain && a.motion === 'full' ? 'calm' : a.motion; root.dataset.text = a.text; root.dataset.font = a.font; root.dataset.density = a.density;
  root.dataset.follower = plain ? 'off' : a.follower; root.dataset.cursor = cursor; root.dataset.pattern = a.pattern;
  if (liteMode(a)) root.dataset.perf = 'lite'; else delete root.dataset.perf;
  if (view.mode) root.dataset.mode = view.mode; else delete root.dataset.mode;
  themeStylesHook?.();
  // The themed pointer reads the theme's colours from the page, which makes the browser work out every style: done
  // once the page is idle, so it never holds up the first screen.
  if (cursor === 'themed') { const draw = () => applyThemedCursor(view.theme, view.dark); if (typeof requestIdleCallback === 'function') requestIdleCallback(draw, { timeout: 1500 }); else setTimeout(draw, 300); }
  else { root.style.removeProperty('--cursor-arrow'); root.style.removeProperty('--cursor-hand'); }
}
const svgUrl = (svg: string, x: number, y: number, fallback: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x} ${y}, ${fallback}`;
/** Draws the mouse pointer in the current theme's colours (an arrow, and a filled variant over clickable things). */
function applyThemedCursor(theme: string, dark: boolean) {
  const root = document.documentElement, css = getComputedStyle(root);
  const brand = css.getPropertyValue('--brand').trim() || '#74283b';
  const accent = (THEMES as Record<string, ThemeInfo>)[theme === 'ivory' ? 'noir' : theme]?.accent || css.getPropertyValue('--glow-2').trim() || '#d8b98f';
  const edge = dark ? '#0b0b0b' : '#ffffff';
  const arrow = 'M6 3v21.5l5.6-5.3 3.8 8.4 3.6-1.6-3.8-8.3h7.7z';
  const shape = (fill: string, stroke: string, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${extra}<path d="${arrow}" fill="${fill}" stroke="${stroke}" stroke-width="1.7" stroke-linejoin="round"/></svg>`;
  let normal: string, hand: string;
  if (theme === 'rose') {
    // Sakura: a blush-pink arrow; over clickable things it carries a small blossom.
    const blush = '<defs><linearGradient id="p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe3ea"/><stop offset="1" stop-color="#e2678f"/></linearGradient></defs>';
    const flower = '<g transform="translate(23 23)" fill="#f9bfd2" stroke="#d9466f" stroke-width=".8">' + [0, 72, 144, 216, 288].map(r => `<ellipse cy="-3.6" rx="2.6" ry="3.6" transform="rotate(${r})"/>`).join('') + '<circle r="1.4" fill="#d9466f"/></g>';
    normal = shape('url(#p)', dark ? '#2a0f18' : '#7a1f42', blush); hand = shape('url(#p)', dark ? '#2a0f18' : '#7a1f42', blush).replace('</svg>', flower + '</svg>');
  } else if (theme === 'sky') {
    // Aero: a glossy blue arrow with a white rim.
    const gloss = '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfeaff"/><stop offset=".45" stop-color="#3fb3f0"/><stop offset="1" stop-color="#0d6fb0"/></linearGradient><linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9ffd0"/><stop offset=".5" stop-color="#8fdc5a"/><stop offset="1" stop-color="#3f9a24"/></linearGradient></defs>';
    normal = shape('url(#g)', '#ffffff', gloss); hand = shape('url(#h)', '#ffffff', gloss);
  } else {
    normal = shape(brand, edge); hand = shape(accent, brand);
  }
  root.style.setProperty('--cursor-arrow', svgUrl(normal, 6, 3, 'auto'));
  root.style.setProperty('--cursor-hand', svgUrl(hand, 6, 3, 'pointer'));
}
// Told of each change the person makes, to keep it with their account too (lib/appearance-sync.ts).
let savedHook: ((a: Appearance) => void) | undefined;
export function onAppearanceSaved(hook: ((a: Appearance) => void) | undefined) { savedHook = hook; }
/** `fromAccount`: the look brought back from the person's account, not a change to send back to it. */
export function saveAppearance(a: Appearance, fromAccount = false) {
  applyAppearance(a);
  try { localStorage.setItem(key, JSON.stringify({ ...a, v: 2 })); } catch { /* Preferences still apply for this visit. */ }
  window.dispatchEvent(new Event('mawatheeq-appearance'));
  if (!fromAccount) savedHook?.(a);
}
/** Whether this browser has a look of its own already (chosen here before, or brought from the account). */
export const hasSavedAppearance = () => { try { return localStorage.getItem(key) !== null; } catch { return false; } };
/** Any animation at all: not switched off here and not reduced by the device. */
export const motionAllowed = () => document.documentElement.dataset.motion !== 'off' && document.documentElement.dataset.perf !== 'lite' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
const SLOW_KEY = 'mawatheeq.slow-device';
/** A device that is likely to struggle with the full effects: few cores, little memory, or data saver. */
let graphics: { none: boolean; old: boolean } | null = null;
/**
 * Chrome draws without the graphics card (software rendering) when the driver is blocked or missing; and an Intel
 * graphics chip of 2011–2012 (owner, 19 November 2026, the office's PC: «Intel(R) HD Graphics», device 0x0152) draws
 * every effect slowly even with the card in use.
 */
function graphicsCard(): { none: boolean; old: boolean } {
  if (graphics) return graphics;
  try {
    const gl = document.createElement('canvas').getContext('webgl') as WebGLRenderingContext | null;
    if (!gl) return (graphics = { none: true, old: false });
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return (graphics = { none: /swiftshader|llvmpipe|software|basic render|microsoft basic/i.test(renderer), old: oldGraphics(renderer) });
  } catch { return (graphics = { none: false, old: false }); }
}
/** Intel's first «HD Graphics» (no model number, or 2000/2500/3000/4000) and the GMA chips before them. */
export const oldGraphics = (renderer: string) => /intel\(r\) hd graphics(?! [a-z]?\d)|hd graphics (2000|2500|3000|4000)\b|\bgma\b/i.test(renderer);
const noGraphicsCard = () => graphicsCard().none;
export function weakDevice(): boolean {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return (n.hardwareConcurrency || 8) <= 4 || (n.deviceMemory || 8) <= 4 || !!n.connection?.saveData || noGraphicsCard() || graphicsCard().old;
}
/**
 * Remembered when the app measured repeated slow frames or graphics resets on this device, so later visits start
 * light. It lasts a week, then the device is measured again (a busy moment should not switch effects off for good).
 * The older permanent marker from before this rule is ignored.
 */
const SLOW_DAYS = 7;
type SlowMark = { at: number; reason: 'frames' | 'graphics' };
const readSlow = (): SlowMark | null => { try { const m = JSON.parse(localStorage.getItem(SLOW_KEY) || 'null') as SlowMark | null; return m && typeof m.at === 'number' && Date.now() - m.at < SLOW_DAYS * 864e5 ? m : null; } catch { return null; } };
export const markedSlow = () => !!readSlow();
export const markSlow = (reason: SlowMark['reason'] = 'frames') => { try { localStorage.setItem(SLOW_KEY, JSON.stringify({ at: Date.now(), reason })); } catch { /* Applies for this visit only. */ } };
export const clearSlow = () => { try { localStorage.removeItem(SLOW_KEY); } catch { /* Nothing stored. */ } };
/** Why automatic light mode is on, in the owner's words, or '' when it is off. */
export function liteReason(): string {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (noGraphicsCard()) return 'المتصفح يعمل دون بطاقة الرسوميات (تسريع الأجهزة متوقف في إعدادات المتصفح).';
  if (graphicsCard().old) return 'بطاقة الرسوميات في هذا الجهاز قديمة وتبطئ المؤثرات.';
  if ((n.hardwareConcurrency || 8) <= 4) return `المعالج بعدد أنوية قليل (${n.hardwareConcurrency}).`;
  if ((n.deviceMemory || 8) <= 4) return `ذاكرة الجهاز قليلة (${n.deviceMemory} GB).`;
  if (n.connection?.saveData) return 'وضع توفير البيانات مفعّل في المتصفح.';
  const m = readSlow(); if (!m) return '';
  const until = new Date(m.at + SLOW_DAYS * 864e5).toLocaleDateString('ar-KW');
  return (m.reason === 'graphics' ? 'تكررت إعادة تشغيل الرسوميات أثناء الاستخدام' : 'قاس التطبيق بطئاً متكرراً في الحركة') + ` — يُعاد القياس تلقائياً بعد ${until}.`;
}
/** Light mode: chosen explicitly, or automatic on a weak or measured-slow device. */
export const liteMode = (a: Pick<Appearance, 'performance'>) => a.performance === 'lite' || (a.performance === 'auto' && (weakDevice() || markedSlow()));
/** Pointer-driven effects run only with full motion and no reduced-motion preference. */
export const pointerEffectsOn = () => document.documentElement.dataset.motion === 'full' && motionAllowed();
const GLIDE_KEY = 'mawatheeq.glide-slow';
/** Remembered when the movement between pages was drawn in jerks here (lib/glide.ts). */
export const markGlideSlow = () => { try { localStorage.setItem(GLIDE_KEY, String(Date.now())); } catch { /* Measured again next visit. */ } };
const glideSlow = () => { try { return Date.now() - Number(localStorage.getItem(GLIDE_KEY) || 0) < SLOW_DAYS * 864e5; } catch { return false; } };
/**
 * Whether pages move into one another. Page pictures (the View Transitions API) made the whole screen flash blank on weak
 * graphics cards, so an old card, none, light mode chosen by hand, and a computer measured slow change pages at once; few
 * cores alone do not stop it. The browser checks say it themselves, their browser having no graphics card.
 */
export const glideAllowed = () => {
  const said = (window as unknown as { __mawatheeqGlide?: boolean }).__mawatheeqGlide; if (said !== undefined) return said;
  return document.documentElement.dataset.motion !== 'off' && !matchMedia('(prefers-reduced-motion: reduce)').matches && loadAppearance().performance !== 'lite' && !noGraphicsCard() && !graphicsCard().old && !markedSlow() && !glideSlow();
};
/**
 * Secret words toggle their theme: the first time switches to it, typing it again returns to the theme
 * used before. Hidden themes show in the theme list only while they are active.
 * Returns true when the theme was switched on.
 */
export function toggleSecretTheme(theme: keyof typeof THEMES): boolean {
  const a = loadAppearance();
  if (a.theme === theme) {
    saveAppearance({ ...a, theme: a.previous && a.previous !== theme ? a.previous : DEFAULT_APPEARANCE.theme, previous: undefined, unlocked: a.unlocked.filter(t => t !== theme) });
    return false;
  }
  saveAppearance({ ...a, theme, previous: a.theme, unlocked: a.unlocked.includes(theme) ? a.unlocked : [...a.unlocked, theme] });
  return true;
}
