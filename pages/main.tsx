import '@/lib/polyfills';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from 'next-themes';
import '@fontsource-variable/noto-sans-arabic';
import '@/components/fonts.css';
import '../app/globals.css';
import './pages.css';
import '@/components/compact.css';
import '@/components/calm.css';
import '@/components/case-window.css';
import '@/components/desk.css';
import '@/components/desk-work.css';
import '@/components/desk-pages.css';
import SharedApp from './shared-app';
import { applyAppearance, loadAppearance, onThemeChange } from '@/lib/appearance';
import { syncThemeStyles } from '@/components/theme-styles';
import ErrorBoundary, { reloadForUpdate, reloadNote } from '@/components/error-boundary';
import { startInstant } from '@/lib/instant';
import { checkConfig } from '@/lib/supabase-client';

// Apply saved theme and motion choices before the first paint.
onThemeChange(syncThemeStyles);
applyAppearance(loadAppearance());
// After a new version is published, a page that was already open cannot load parts it has not used yet: reloaded then,
// and only then (never in a loop), saying why once it is back.
window.addEventListener('vite:preloadError', event => { void reloadForUpdate(String((event as Event & { payload?: Error }).payload?.message || '')); });
{ const why = reloadNote(); if (why) void import('sonner').then(m => setTimeout(() => m.toast(why, { duration: 6000 }), 1500)); }

// The office's address is app.mawatheeq.net (owner, 2 December 2026: «make the old link redirect to app.mawatheeq.net»):
// the old office address sends each visitor there, to the same page, and draws nothing itself.
const MOVED_FROM = 'mawatheeq-office.pages.dev', MOVED_TO = 'https://app.mawatheeq.net';
const moving = location.hostname === MOVED_FROM;
if (moving) location.replace(MOVED_TO + location.pathname + location.search + location.hash);

// The last screen, already showing, gives way as soon as the live page is ready.
if (!moving) startInstant();
// The connection settings are asked for now, while the first screen is built, rather than once it is up.
checkConfig().catch(() => undefined);
if (!moving) createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider attribute="class" forcedTheme="light">
      <ErrorBoundary><SharedApp /></ErrorBoundary>
    </ThemeProvider>
  </React.StrictMode>,
);
