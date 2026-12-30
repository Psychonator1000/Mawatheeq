import { createClient } from '@supabase/supabase-js';
import { round } from './core.ts';

// The alerts of the office's phones (20270310000000_phone_alerts.sql). The database calls this address when something
// waits, with the word the two share; nobody else can make it send, read or keep anything.
const CONTACT = 'https://app.mawatheeq.net';
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  try {
    const text = await req.text();
    if (text.length > 1000) return reply({ error: 'Too large' }, 413);
    const secret = JSON.parse(text).secret;
    if (typeof secret !== 'string' || !/^[a-f0-9]{64}$/.test(secret)) return reply({ error: 'Not allowed' }, 403);
    const secrets = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
    const key = secrets.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!key) return reply({ error: 'Not configured' }, 503);
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false, autoRefreshToken: false } });
    return reply(await round(async (action, data) => {
      const { data: out, error } = await admin.rpc('mawatheeq_push_service', { p_action: action, p_data: data });
      if (error) throw Object.assign(new Error('database'), { code: error.code });
      return (out || {}) as Record<string, unknown>;
    }, secret, CONTACT));
  } catch (e) {
    return (e as { code?: string }).code === '42501' ? reply({ error: 'Not allowed' }, 403) : reply({ error: 'Not sent' }, 500);
  }
});
