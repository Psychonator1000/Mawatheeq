/**
 * What the assistant writes by itself while nobody asks (owner, 24 December 2026: «something that doesn't require my
 * input»): the morning, the week, each case's summary and the cases like it, letters, and what is worth a look. It is kept
 * beside the records, never in them; the server decides who sees what (supabase/migrations/20270220000000_night_work.sql).
 */
import { sessionRequest } from './local-auth.ts';
import type { ViewSettings } from './view-map.ts';

export type DayLine = { id: string; code?: string; client?: string; opponent?: string; time?: string; court?: string; last?: string; due?: string; outcome?: string };
export type NightDay = { day: string; office: boolean; sittings: DayLine[]; sittingsTotal: number; deadlines: DayLine[]; deadlinesTotal: number; tasks: { title: string; due?: string }[]; tasksTotal: number };
export type WeekCounts = { from: string; to: string; rulings: number; won: number; lost: number; sittings: number; postponed: number; noResult: number; newCases: number; tasksDone: number };
export type NightWeek = { text: string; at: string; numbers: WeekCounts & { before: WeekCounts; tasksLate: number; deadlinesNext: number; untouched: number; byLawyer: { name: string; sittings: number }[] } };
export type NightHome = { day?: NightDay; text?: string; at?: string | null; week?: NightWeek | null; look?: number };
export type SimilarCase = { id: string; code?: string; client?: string; opponent?: string; topic?: string; outcome?: string; ruling?: string; date?: string };
export type NightCase = { hidden?: boolean; text: string; topic: string; at: string | null; fresh: boolean | null; case: { client?: string; subject?: string; ruling?: string }; similar: SimilarCase[] };
export type LookItem = { key: string; id: string; code?: string; client?: string; opponent?: string; why: string; quote: string; date: string };
export type MailLabel = { ask?: string; case?: { id: string; code: string } };
export type NightState = { running: boolean; last: string | null; today: number; stories: number; cases: number };

export const nightRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_night_request', action, data);

const TOLD = ['client', 'opponent', 'role', 'court', 'caseNumber', 'autoNumber', 'code', 'type', 'date', 'subject', 'ruling', 'outcome', 'procedures', 'stages'].map(k => 'field:' + k);
/** Whether this account sees everything a summary tells; the server refuses the others (night_whole). */
export const seesWhole = (view: ViewSettings | undefined) => !Object.entries(view || {}).some(([id, mode]) => mode === 'hide' && (TOLD.includes(id) || ['tab:case', 'tab:sessions', 'tab:history', 'tab:stages', 'tab:summary', 'card:parties', 'card:judgment'].includes(id)));

/** Dates as the office writes them, inside what was written: 2026-10-01 → 01/10/2026. */
export const readable = (text: string) => text.replace(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g, '$3/$2/$1');
