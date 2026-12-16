// Announcements (owner, 16 December 2026: the office's management wants them «in a strip line»; admins only write them):
// what the server sends and what the strip shows. Server: supabase/migrations/20270131000000_announcements.sql.
export type AnnouncementLevel = 'urgent' | 'warning' | 'notice';
export type Announcement = { id: string; level: AnnouncementLevel; body: string; endsOn: string | null; createdAt: string; updatedAt: string; by: string;
  /** When this person pressed «اطلعت», if they did. */ readAt: string | null;
  /** An urgent one stays on the strip until then, even once read. */ pinnedUntil: string | null;
  /** For admins: how many of the office have read it, out of how many. */ readCount?: number; audience?: number };
export type AnnouncementFeed = { canManage: boolean; items: Announcement[] };
export type Readers = { read: { name: string; at: string }[]; unread: string[] };

export const LEVELS: Record<AnnouncementLevel, { label: string; hint: string }> = {
  urgent: { label: 'عاجل', hint: 'أحمر، يبقى على الشريط يومه الأول حتى بعد «اطلعت»' },
  warning: { label: 'تنبيه', hint: 'برتقالي' },
  notice: { label: 'إعلان', hint: 'أزرق' },
};

/** The strip's announcements, urgent first as the server orders them: not read yet, or urgent within its first day. */
export function stripItems(items: Announcement[], now = Date.now()): Announcement[] {
  return items.filter(x => !x.readAt || (x.pinnedUntil != null && Date.parse(x.pinnedUntil) > now));
}

/** Opens the list of announcements from elsewhere (the account menu). */
export const OPEN_ANNOUNCEMENTS = 'mawatheeq-open-announcements';
