import { createClient } from '@supabase/supabase-js';
import { ACTIONS, handle } from './core.ts';

// Passkeys for Mawatheeq's own addresses only. A passkey belongs to the site it was made on: one made on
// app.mawatheeq.net opens that address only. «mawatheeq.pages.dev» was deleted by the owner on 3 December 2026
// and is trusted nowhere, since anyone could take that name now.
const ORIGINS = ['https://app.mawatheeq.net', 'https://mawatheeq-office.pages.dev'];
const cors: Record<string, string> = {
  'Vary': 'Origin',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

// JWT verification is disabled: like «mail» and «local-files», the session token is checked in Postgres.
Deno.serve(async (req: Request) => {
  // Worked out for each request: two people may sign in at once from different addresses.
  const origin = req.headers.get('origin');
  const allowed = origin && ORIGINS.includes(origin) ? origin : ORIGINS[0];
  const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Access-Control-Allow-Origin': allowed, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response(null, { headers: { ...cors, 'Access-Control-Allow-Origin': allowed } });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  if (origin && !ORIGINS.includes(origin)) return reply({ error: 'Origin not allowed' }, 403);
  try {
    const text = await req.text();
    if (text.length > 100000) return reply({ error: 'الطلب كبير جداً.' }, 413);
    const body = JSON.parse(text);
    if (!ACTIONS.includes(body.action)) return reply({ error: 'إجراء غير معروف.' }, 400);
    const secrets = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
    const key = secrets.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!key) return reply({ error: 'Passkeys are not configured' }, 503);
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const out = await handle({
      rpId: new URL(allowed).hostname, origins: [allowed],
      rpc: async (action, data) => {
        const { data: res, error } = await admin.rpc('mawatheeq_passkey_service', { p_action: action, p_data: data });
        if (error) throw Object.assign(new Error(error.message), { code: error.code, db: true });
        return (res || {}) as Record<string, unknown>;
      },
    }, body);
    return reply(out.data, out.status);
  } catch {
    return reply({ error: 'تعذر التحقق من مفتاح المرور. أعد المحاولة.' }, 500);
  }
});
