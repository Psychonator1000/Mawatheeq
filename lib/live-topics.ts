// Which requests are news for other open copies of the app (lib/live.ts sends the ping): kept apart so the rules can be
// checked without a browser.
import type { LiveTopic } from './live.ts';

const READS: Record<string, string[]> = {
  mawatheeq_chat_request: ['summary', 'messages', 'search', 'people', 'file_download', 'conversation', 'read'],
  mawatheeq_comment_request: ['list', 'mentions', 'feed', 'search', 'mentionable'],
};
/** Which part a successful request changed, if others should hear about it. */
const CASE_WRITES = ['save_case', 'import_cases', 'import_register', 'import_roll', 'import_workbook', 'save_rules', 'save_document'];
const OFFICE_READS = ['context', 'access_history', 'work_history', 'case_file', 'case_authors', 'roll_days', 'check_days', 'check_seen'];
export function liveTopicOf(endpoint: string, action: string, data: Record<string, unknown>): LiveTopic | null {
  if (endpoint === 'mawatheeq_local_request') return CASE_WRITES.includes(action) ? 'cases' : null;
  if (endpoint === 'mawatheeq_office_request') return OFFICE_READS.includes(action) || /_page$|_history$|^export/.test(action) ? null : 'office';
  if (endpoint === 'mawatheeq_chat_request') return READS[endpoint].includes(action) ? null : 'chat';
  if (endpoint === 'mawatheeq_comment_request') return READS[endpoint].includes(action) || action === 'mark_mentions_read' ? null : 'comments';
  // A case deleted for good or restored: everyone's case lists follow.
  if (endpoint === 'mawatheeq_case_delete_request') return ['delete', 'restore'].includes(action) ? 'cases' : null;
  // An announcement written, changed or removed shows on everyone's strip at once.
  if (endpoint === 'mawatheeq_announcement_request') return ['save', 'remove'].includes(action) ? 'announcements' : null;
  // A confirmed report or sitting is written into its cases then: every copy, this one too, reads them again.
  if (endpoint === 'mawatheeq_daily_request') return ['confirm', 'confirm_sitting'].includes(action) ? 'cases' : null;
  if (endpoint === 'mawatheeq_ticket_request') return ['create', 'note', 'status'].includes(action) ? 'tickets' : null;
  if (endpoint === 'mawatheeq_department_request' && data.workspace === 'archive')
    return ['records_page', 'people', 'cases_page', 'check_export', 'history', 'desk_mine', 'desk_case', 'desk_journeys', 'log_clears'].includes(action) ? null : 'paper';
  // Collection files (owner, 23 November 2026: «collection page doesn't sync with its own printing page»): any change to
  // them is news for the files list and the print page, here and on colleagues' screens.
  if (endpoint === 'mawatheeq_department_request' && data.workspace === 'collections')
    return ['records_page', 'cases_page', 'case_files', 'check_export', 'history', 'people', 'outputs', 'entity_files', 'client_options', 'find_files', 'staff_accounts'].includes(action) ? null : 'collections';
  return null;
}
