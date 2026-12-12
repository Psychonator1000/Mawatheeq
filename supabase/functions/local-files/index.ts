import { createClient } from '@supabase/supabase-js';

const cors = {
  'Access-Control-Allow-Origin': 'https://app.mawatheeq.net',
  'Vary': 'Origin',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
// The app's addresses: app.mawatheeq.net and the office's pages.dev name it redirects from; each answer names the
// address that asked, when it is one of these.
const ORIGINS = ['https://app.mawatheeq.net', 'https://mawatheeq-office.pages.dev']; // not «mawatheeq.pages.dev»: deleted on 3 December 2026, so anyone could take that name
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// JWT verification is disabled because this endpoint verifies the application's
// opaque username session in Postgres before every privileged storage action.
Deno.serve(async (req: Request) => {
  const res = await answer(req), origin = req.headers.get('origin');
  if (origin && ORIGINS.includes(origin)) res.headers.set('Access-Control-Allow-Origin', origin);
  return res;
});

async function answer(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  const origin = req.headers.get('origin');
  if (origin && !ORIGINS.includes(origin)) return reply({ error: 'Origin not allowed' }, 403);
  try {
    const text = await req.text();
    if (text.length > 4096) return reply({ error: 'Request too large' }, 413);
    const body = JSON.parse(text);
    if (!['upload', 'download', 'cleanup', 'chat_upload', 'chat_download', 'case_upload', 'case_download', 'case_delete', 'ticket_upload', 'ticket_download', 'finance_upload', 'finance_download', 'finance_delete', 'work_upload', 'work_download', 'work_delete'].includes(body.action) || !/^[a-f0-9]{64}$/.test(body.sessionToken || '')) return reply({ error: 'سجل الدخول أولاً.' }, 401);
    const secrets = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
    const key = secrets.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!key) return reply({ error: 'Storage is not configured' }, 503);
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false, autoRefreshToken: false } });
    // «سجل النشاط»: each file allowed is written down with the person's address; a failure here never stops the file.
    const ip = req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || null;
    const log = (kind: 'download' | 'upload' | 'delete', area: string, name: unknown, caseId?: unknown) => admin.rpc('mawatheeq_activity_service', {
      p_token: body.sessionToken, p_kind: kind, p_detail: { area, name: name ? String(name) : null, caseId: caseId ? String(caseId) : null }, p_ip: ip,
    }).then(() => {}, () => {});
    // Chat attachments: the chat request checks membership, size and type, and returns the only path this session may use.
    if (body.action === 'chat_upload' || body.action === 'chat_download') {
      const upload = body.action === 'chat_upload';
      const { data: access, error: denied } = await admin.rpc('mawatheeq_chat_request', {
        p_token: body.sessionToken, p_action: upload ? 'file_upload' : 'file_download',
        p_data: upload ? { conversationId: body.conversationId, name: body.name, size: body.size, mime: body.mime } : { path: body.path },
      });
      if (denied || !access?.path) return reply({ error: denied?.message || 'لا تملك صلاحية الوصول إلى الملف.' }, 403);
      const chat = admin.storage.from('mawatheeq-chat');
      await log(upload ? 'upload' : 'download', 'chat', access.name || body.name);
      if (upload) {
        const { data, error } = await chat.createSignedUploadUrl(access.path, { upsert: false });
        if (error) throw error;
        return reply({ path: access.path, token: data.token });
      }
      const { data, error } = await chat.createSignedUrl(access.path, 60, body.download ? { download: String(body.name || true) } : undefined);
      if (error) throw error;
      return reply({ path: access.path, url: data.signedUrl });
    }
    // Requests («الطلبات»): the request checks it is the person's own or the queue's, and the size and type.
    if (body.action === 'ticket_upload' || body.action === 'ticket_download') {
      const upload = body.action === 'ticket_upload';
      const { data: access, error: denied } = await admin.rpc('mawatheeq_ticket_request', {
        p_token: body.sessionToken, p_action: upload ? 'file_upload' : 'file_download',
        p_data: upload ? { id: body.ticketId, name: body.name, size: body.size, mime: body.mime } : { path: body.path },
      });
      if (denied || !access?.path) return reply({ error: denied?.message || 'لا تملك صلاحية الوصول إلى الملف.' }, 403);
      const tickets = admin.storage.from('mawatheeq-tickets');
      await log(upload ? 'upload' : 'download', 'ticket', access.name || body.name);
      if (upload) {
        const { data, error } = await tickets.createSignedUploadUrl(access.path, { upsert: false });
        if (error) throw error;
        return reply({ path: access.path, token: data.token });
      }
      const { data, error } = await tickets.createSignedUrl(access.path, 300, body.download ? { download: String(access.name || true) } : undefined);
      if (error) throw error;
      return reply({ path: access.path, url: data.signedUrl });
    }
    // The accountant's attachments: the finance request checks the section, the item, size and type, and names the file.
    if (body.action === 'finance_upload' || body.action === 'finance_download' || body.action === 'finance_delete') {
      const action = body.action === 'finance_upload' ? 'file_upload' : body.action === 'finance_download' ? 'file_download' : 'file_delete';
      const { data: access, error: denied } = await admin.rpc('mawatheeq_finance_request', {
        p_token: body.sessionToken, p_action: action,
        p_data: action === 'file_upload' ? { kind: body.kind, ownerId: body.ownerId, name: body.name, size: body.size, mime: body.mime } : { path: body.path },
      });
      if (denied || !access?.path) return reply({ error: denied?.message || 'لا تملك صلاحية الوصول إلى الملف.' }, 403);
      const files = admin.storage.from('mawatheeq-finance');
      await log(action === 'file_upload' ? 'upload' : action === 'file_download' ? 'download' : 'delete', 'finance', access.name || body.name);
      if (action === 'file_upload') {
        const { data, error } = await files.createSignedUploadUrl(access.path, { upsert: false });
        if (error) throw error;
        return reply({ path: access.path, token: data.token });
      }
      if (action === 'file_download') {
        const { data, error } = await files.createSignedUrl(access.path, 300, { download: String(access.name || true) });
        if (error) throw error;
        return reply({ path: access.path, url: data.signedUrl });
      }
      await files.remove([access.path]);
      return reply({ path: access.path });
    }
    // A task's attachments: the task's file request checks the task can be seen (or changed), the size and type.
    if (body.action === 'work_upload' || body.action === 'work_download' || body.action === 'work_delete') {
      const action = body.action === 'work_upload' ? 'file_upload' : body.action === 'work_download' ? 'file_download' : 'file_delete';
      const { data: access, error: denied } = await admin.rpc('mawatheeq_work_file_request', {
        p_token: body.sessionToken, p_action: action,
        p_data: action === 'file_upload' ? { workId: body.workId, name: body.name, size: body.size, mime: body.mime } : { path: body.path },
      });
      if (denied || !access?.path) return reply({ error: denied?.message || 'لا تملك صلاحية الوصول إلى الملف.' }, 403);
      const files = admin.storage.from('mawatheeq-work');
      await log(action === 'file_upload' ? 'upload' : action === 'file_download' ? 'download' : 'delete', 'work', access.name || body.name, access.caseId);
      if (action === 'file_upload') {
        const { data, error } = await files.createSignedUploadUrl(access.path, { upsert: false });
        if (error) throw error;
        return reply({ path: access.path, token: data.token });
      }
      if (action === 'file_download') {
        const { data, error } = await files.createSignedUrl(access.path, 300, body.download ? { download: String(access.name || true) } : undefined);
        if (error) throw error;
        return reply({ path: access.path, url: data.signedUrl });
      }
      await files.remove([access.path]);
      return reply({ path: access.path });
    }
    // Case documents: the case file request checks the case, edit rights, size and type, and returns the only path this session may use.
    if (body.action === 'case_upload' || body.action === 'case_download' || body.action === 'case_delete') {
      const action = body.action === 'case_upload' ? 'upload' : body.action === 'case_download' ? 'download' : 'delete';
      const { data: access, error: denied } = await admin.rpc('mawatheeq_case_file_request', {
        p_token: body.sessionToken, p_action: action,
        p_data: action === 'upload' ? { caseId: body.caseId, size: body.size, mime: body.mime } : { id: body.id },
      });
      if (denied || !access?.path) return reply({ error: denied?.message || 'لا تملك صلاحية الوصول إلى الملف.' }, 403);
      const files = admin.storage.from('mawatheeq-case-files');
      await log(action, 'case', access.name || body.name, access.caseId || body.caseId);
      if (action === 'upload') {
        const { data, error } = await files.createSignedUploadUrl(access.path, { upsert: false });
        if (error) throw error;
        return reply({ path: access.path, token: data.token });
      }
      if (action === 'download') {
        const { data, error } = await files.createSignedUrl(access.path, 300, body.download ? { download: String(access.name || true) } : undefined);
        if (error) throw error;
        return reply({ path: access.path, url: data.signedUrl });
      }
      // The record is already gone; a file left behind if this fails is unreachable.
      await files.remove([access.path]);
      return reply({ path: access.path });
    }
    const { data: access, error: denied } = await admin.rpc('mawatheeq_local_request', {
      p_token: body.sessionToken, p_action: 'file_' + body.action,
      p_data: body.action === 'cleanup' ? { path: body.path } : { id: body.id },
    });
    if (denied || !access?.path) return reply({ error: denied?.message || 'لا تملك صلاحية الوصول إلى الملف.' }, 403);
    const bucket = admin.storage.from('mawatheeq-documents');
    if (body.action !== 'cleanup') await log(body.action === 'upload' ? 'upload' : 'download', 'documents', access.name || String(access.path).split('/').pop());
    if (body.action === 'upload') {
      const { data, error } = await bucket.createSignedUploadUrl(access.path, { upsert: false });
      if (error) throw error;
      return reply({ path: access.path, token: data.token });
    }
    if (body.action === 'download') {
      const { data, error } = await bucket.createSignedUrl(access.path, 60);
      if (error) throw error;
      return reply({ path: access.path, url: data.signedUrl });
    }
    const { error } = await bucket.remove([access.path]);
    if (error) throw error;
    return reply({ path: access.path });
  } catch { return reply({ error: 'تعذر معالجة الملف.' }, 400); }
}
