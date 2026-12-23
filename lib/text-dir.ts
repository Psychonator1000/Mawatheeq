/** Which way typed words run: by the first letter written, Arabic or English (owner, 23 December 2026: «make the chat box
 *  dynamic for arabic and english»). Nothing written yet, or only numbers: the app's own, right to left. */
export const textDir = (s: string): 'rtl' | 'ltr' => /^[^A-Za-z\u00c0-\u024f\u0590-\u08ff]*[A-Za-z\u00c0-\u024f]/.test(s) ? 'ltr' : 'rtl';
