import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
const encoder = new TextEncoder();
async function hashToken(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
function equalSecret(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  if (Number(request.headers.get('content-length') || 0) > 2_900_000) return json({ error: 'Request too large.' }, 413);
  let input: Record<string, unknown>;
  try { input = await request.json(); } catch { return json({ error: 'Invalid JSON.' }, 400); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return json({ error: 'Invalid request.' }, 400);
  const token = typeof input.token === 'string' ? input.token : '';
  const legacyId = typeof input.legacyId === 'string' ? input.legacyId.toLowerCase() : '';
  const validLegacy = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(legacyId);
  const legacyRead = input.action === 'legacy-view' || input.action === 'legacy-poll';
  if (legacyRead ? !validLegacy : !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return json({ error: 'Invalid client link.' }, 400);

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return json({ error: 'Portal storage is not configured.' }, 503);
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  if (legacyRead) {
    const { data, error } = await db.rpc('read_legacy_client_portal', {
      p_legacy_hash: await hashToken('legacy:' + legacyId), p_count_view: input.action === 'legacy-view',
    });
    if (error) return json({ error: 'Could not read this client view.' }, 503);
    if (!data) return json({ error: 'This older client link has not been connected yet.' }, 404);
    return json(data);
  }
  const tokenHash = await hashToken(token);

  if (input.action === 'view' || input.action === 'poll') {
    const { data, error } = await db.rpc('read_client_portal', { p_token_hash: tokenHash, p_count_view: input.action === 'view' });
    if (error) return json({ error: 'Could not read this client view.' }, 503);
    if (!data) return json({ error: 'This client link was not found.' }, 404);
    return json(data);
  }

  if (input.action !== 'sync') return json({ error: 'Unknown action.' }, 400);
  const internalBearer=request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]||'';
  if(!equalSecret(internalBearer,serviceKey))return json({error:'Staff workspace authorization required.'},403);
  const adminKey = typeof input.adminKey === 'string' ? input.adminKey : '';
  if (!equalSecret(adminKey, Deno.env.get('PORTAL_ADMIN_KEY') || '')) return json({ error: 'Staff sync key is incorrect.' }, 401);
  if (typeof input.enabled !== 'boolean' || !input.payload || typeof input.payload !== 'object' || Array.isArray(input.payload)) return json({ error: 'Invalid portal data.' }, 400);
  const serialized = JSON.stringify(input.payload);
  if (serialized.length > 2_800_000) return json({ error: 'Client update is too large. Remove the completion photo and try again.' }, 413);
  const { data, error } = await db.rpc('sync_client_portal', { p_token_hash: tokenHash, p_enabled: input.enabled, p_payload: input.payload });
  if (error?.code === 'P0001') return json({ error: 'All 10 client view places are in use. Turn off another client view first.' }, 409);
  if (error) return json({ error: 'Could not save this client view.' }, 503);
  if (validLegacy) {
    const alias = await db.rpc('bind_client_portal_alias', {
      p_token_hash: tokenHash, p_legacy_hash: await hashToken('legacy:' + legacyId),
    });
    if (alias.error || !alias.data) return json({ error: 'Could not connect the older client link.' }, 503);
  }
  return json(data);
});
