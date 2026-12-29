import {PLACE,placeOf} from '@/lib/case-folders';
import type {FileItem} from '@/lib/file-room';

/** Which of the office's two case folders a paper lies in, told apart at a glance (owner, 29 December 2026: «highlight wafi and jasim»). */
export default function PlaceTag({file}:{file:FileItem}){const home=placeOf(file);return <i className={'file-place '+home}>{PLACE[home]}</i>}
