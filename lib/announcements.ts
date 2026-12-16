// Announcements (owner, 16 December 2026: the office's management wants them «in a strip line»; admins only write them):
// what the server sends and what the strip shows. Server: supabase/migrations/20270131000000_announcements.sql.
export type AnnouncementLevel = 'urgent' | 'warning' | 'notice';
export type Announcement = { id: string; level: AnnouncementLevel; body: string; endsOn: string | null; createdAt: string; updatedAt: string; by: string;
  /** When this person pressed «اطلعت», if they did. */ readAt: string | null;
  pinnedUntil: string | null;
  /** Whether this person may change or remove it: the one who posted it, or the office's owner. */ canChange?: boolean;
  /** Whether it is meant for this person (an admin also sees those sent to others, to manage them). */ forMe?: boolean;
  /** For admins: how many have read it, out of how many it is for, and the chosen people (none: everyone). */
  readCount?: number; audience?: number; people?: { id: string; name: string }[] | null };
export type Person = { id: string; name: string };
export type AnnouncementFeed = { canManage: boolean; items: Announcement[] };
export type Readers = { read: { name: string; at: string }[]; unread: string[] };

export const LEVELS: Record<AnnouncementLevel, { label: string; hint: string }> = {
  urgent: { label: 'عاجل', hint: 'أحمر' },
  warning: { label: 'تنبيه', hint: 'برتقالي' },
  notice: { label: 'إعلان', hint: 'أزرق' },
};

/** The strip's announcements: every running one meant for this person, read or not (owner, 16 December 2026: «don't remove
 *  the notification until the admin does»); those not read yet first, then urgent first as the server orders them. */
export function stripItems(items: Announcement[]): Announcement[] {
  const mine = items.filter(x => x.forMe !== false);
  return [...mine.filter(x => !x.readAt), ...mine.filter(x => x.readAt)];
}

/** Opens the list of announcements from elsewhere (the account menu). */
export const OPEN_ANNOUNCEMENTS = 'mawatheeq-open-announcements';
