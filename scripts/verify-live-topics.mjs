// Which changes are news for other screens (owner, 23 November 2026: «collection page doesn't sync with its own printing
// page»): writes to collection files are, reads are not.
import assert from 'node:assert/strict';
import { liveTopicOf } from '../lib/live-topics.ts';

const dept = (action, workspace = 'collections') => liveTopicOf('mawatheeq_department_request', action, { workspace });
for (const write of ['save_record', 'archive_record', 'link_case', 'generate', 'void_record']) assert.equal(dept(write), 'collections', write);
for (const read of ['records_page', 'case_files', 'history', 'check_export', 'outputs']) assert.equal(dept(read), null, read);
assert.equal(dept('save_record', 'archive'), 'paper', 'The archive keeps its own news');
assert.equal(liveTopicOf('mawatheeq_local_request', 'save_case', {}), 'cases');
// A report or a sitting confirmed is written into its cases then: the cases on screen follow (26 December 2026).
for (const [action, topic] of [['confirm', 'cases'], ['confirm_sitting', 'cases'], ['return', null], ['return_sitting', null], ['list', null], ['save', null]]) assert.equal(liveTopicOf('mawatheeq_daily_request', action, {}), topic, action);
console.log('Live news: collection files changed are told to the files list and the print page; reads are not.');
