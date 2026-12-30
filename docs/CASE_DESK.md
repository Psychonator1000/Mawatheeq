# Cases desk (أعمال القضايا)

Seven pages under «أعمال القضايا» in the cases workspace sidebar, plus three that open as windows from buttons beside «رول الأحكام» in the judgments register, the same way «رول الأحكام» does: the sessions roll («رول الجلسات»), the judgments issued in a period («الأحكام الصادرة») and the printable case statements («كشوف القضايا»). Anyone who can open the cases section sees them. They only show the cases that account may already see, and they edit those cases with the same save path and the same edit permission as the case file. No new tables, migrations or permissions are needed: the extra fields are stored in the case record.

| Page | What it does |
| --- | --- |
| ترحيل الجلسات | Lists the cases whose next sitting falls on the chosen day. The clerk records the decision, plus the next date and time for adjournments, and the sitting is added to the case's sessions log. Posted cases leave the list. |
| أخطاء الترحيل | Finds these problems automatically:<br>• a sitting date passed without a result<br>• an adjournment without a next date<br>• a next date on a Friday or Saturday, or before the sitting itself<br>• a judgment date that passed with no judgment recorded<br>Missed sittings can be posted from the page. The sidebar shows how many cases have an error. |
| سجل الجلسات | Laid out as «سجل الأحكام» (same buttons, number strip, filters, table and page numbers), one row per sitting ahead: case, parties, date, court and circuit, the previous sitting, what the court asked for, lawyer and who attends. The printer button opens the printable sittings roll (date range, columns, rules, preview). |
| مطابقة الجلسات | For whoever holds its permission. Three working days after a sitting, what was recorded of it is shown beside the court's next date. A match is one press; a mistake is corrected in the case and whoever recorded it is warned until they read it. |
| سجل الأعمال الإدارية | Laid out as «سجل الأحكام», one row per administrative work: case, parties, date, the work, who is responsible, follow-up date and its status, changeable in the row. Prints the rows shown or the ticked ones. |
| متابعة الجلسات | The next 7, 14 or 30 days of sittings, showing:<br>• what is required at each one<br>• who is assigned to attend, taken from the hearings in «المهام والجلسات»<br>• how many days are left |
| كشوف القضايا | A printable statement of the cases for one client, lawyer or court: last decision, next sitting and judgment. |
| الاستشارات | Consultations linked to a client, with type, subject, requester, the dates they were received and are due, status, answer and fee. «تحويل إلى قضية» moves one to cases under study. |
| الأحكام الصادرة | Every judgment issued in a period at every court level, including earlier levels saved in the case. Can be filtered by outcome and printed. |
| القضايا بدون عقود | Open filed cases with no fee agreement. The contract number can be saved from the page, or the case marked «لا يلزم عقد». |
| قضايا تحت الدراسة | Matters prepared before filing. «قيد الدعوى» records the case number, court, filing date and first hearing date. The case then moves into the register, and its first hearing appears in the roll and in posting. |
| القضايا الموقوفة | Cases stayed or struck off by the last sitting's decision, or stayed by hand from the case file. Struck-off cases show a renewal reminder 60 days after striking off. The reminder is advisory; the lawyer confirms the actual deadline. |

## Fields stored in the case record

| Field | Meaning |
| --- | --- |
| `workflow` | `consultation`, `study`, or empty for a filed case. Consultations and cases under study stay out of the judgments register, its counts and its analytics. |
| `consultation` | `{type, subject, requester, status, receivedDate, dueDate, answer, fee}` |
| `contractNumber`, `contractDate`, `contractFee`, `contractWaived` | The fee agreement. These are edited from the case file's «عقد الأتعاب» card. |
| `stayed`, `stayReason`, `stayDate` | A manual stay. This is edited from the case file's «إيقاف القضية» card. |

## Logic and tests

The logic is in `lib/case-desk.ts` and is unit-tested in `scripts/verify-case-browse.mjs` (`test:browse`). The synthetic browser test is `scripts/verify-case-desk-ui.mjs`. It covers posting a sitting, posting errors, stayed cases, the roll, saving a contract, adding a consultation and filing a case under study, plus the mobile layout.
