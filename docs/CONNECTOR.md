# The office connector

A small program that lets a tool outside the app read the office folders and make collection files from payment orders,
with nobody signed in. It works with a **connection key** that an owner makes in the app.

## The key
1. «فريق المكتب» ‹ «مفاتيح الربط» (one owner only, named in the settings as `connection_keys_owner`; nobody else sees it): name the key and tick what it may do:
   - **قراءة مجلدات الملفات**: read the four folders (الوارد، المسح اليومي، ملفات القضايا، أوامر الأداء) through the office
     computer's files program; nothing in them is changed.
   - **إنشاء ملفات التحصيل وإكمالها**: make new collection files and complete their details; nothing is deleted or archived.
2. The key is shown once. Keep it in the tool's own secure settings; never in a chat or an email. Lost: switch it off with
   «إيقاف» and make another.
3. A key acts as its own limited account («<name> (مفتاح ربط)» in the staff list): everything it does is recorded under that
   name, and each file it makes notes who made the key («بطلب من …»).

## The program
`https://app.mawatheeq.net/helper/mawatheeq-connector.mjs`: one file, Node.js 18 or later, nothing to install. The office
computer must be on with its files program connected, as for the files page from another branch.

```
MAWATHEEQ_KEY=<the key> node mawatheeq-connector.mjs whoami
node mawatheeq-connector.mjs list orders "<folder>"          # files and folders
node mawatheeq-connector.mjs read orders "<folder>/<file>.pdf" order.pdf
node mawatheeq-connector.mjs files                           # existing collection files (to check against)
node mawatheeq-connector.mjs save order.json                 # make or complete a file from an order
node mawatheeq-connector.mjs papers "<folder>"               # its bundle and claim into «حافظة» and «صحيفة دعوى»
node mawatheeq-connector.mjs serve                           # the same as tools (MCP) over standard input and output
```

`order.json`, the order as read from its PDF (dates as YYYY-MM-DD):

```json
{ "source": "251234567.pdf", "client": "", "read": { "orderAuto": "251234567", "orderNumber": "1234/2026",
  "company": "…", "defendant": "…", "civilId": "…", "address": "…", "amount": "120.500", "account": "…",
  "demandDate": "2026-11-01", "statementDate": "2026-10-30", "receiptNumber": "F…", "receiptFee": "5", "receiptDate": "2026-11-02", "court": "…" } }
```

The file is made with the app's own rules (`lib/order-import.ts`): the amount in words, the bundle's documents, the client
matched by name, and an existing file for the same order completed rather than doubled.

`serve` offers the tools `whoami`, `list_folder`, `read_file` (the PDF itself), `collection_files` and `save_order_file`
to any tool that speaks MCP, including programs running on the office's own computers.

## Behind it
`public.mawatheeq_connect(p_action, p_data)` reads the key from the `x-mawatheeq-key` header (or `p_key`) and runs each request
as the key's account through the app's own checks (`supabase/migrations/20270204000000_connection_keys.sql`).
Tests: `scripts/verify-connection-keys.mjs`, `scripts/verify-connector.mjs`.

## The papers
`papers "<folder>" [--replace]` makes the documents bundle and the claim of every order in a delivery folder whose collection file is
ready, as «الحافظة والصحيفة» in the files page does, and saves them in that folder's «حافظة» and «صحيفة دعوى» folders
through the office computer (a paper of the same name already there is kept, or made again over it with `--replace`). A file not ready is listed with what it
lacks. The key writes nothing else: only a Word paper into one of those two folders under the payment orders. Give
`save` the order's folder as `"delivery"` so its file belongs to that delivery.
