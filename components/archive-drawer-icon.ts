// The archive as a filing-cabinet drawer (owner's boss, 20 December 2026: «change this to an archive drawer»): the icon set
// has none, so it is drawn here in the same style (24 by 24, the same stroke), usable wherever an icon is.
import { createLucideIcon } from 'lucide-react';

export const ArchiveDrawer = createLucideIcon('archive-drawer', [
  ['rect', { x: '4', y: '2', width: '16', height: '20', rx: '2', key: 'cabinet' }],
  ['path', { d: 'M4 9h16', key: 'shelf-1' }],
  ['path', { d: 'M4 15h16', key: 'shelf-2' }],
  ['path', { d: 'M10 5.5h4', key: 'handle-1' }],
  ['path', { d: 'M10 12h4', key: 'handle-2' }],
  ['path', { d: 'M10 18.5h4', key: 'handle-3' }],
]);
