// Estado de las integraciones (solo administrador). Devuelve únicamente si cada secreto está configurado, nunca su valor.
import { adminClient, getCaller, handle, json, requireAdmin } from '../_shared/common.ts';

Deno.serve(
  handle(async (req) => {
    const db = adminClient();
    const caller = await getCaller(req, db);
    requireAdmin(caller);
    const has = (k: string) => !!Deno.env.get(k);
    const dims = Number(Deno.env.get('EMBEDDING_DIMENSIONS') || 768);
    return json({
      supabase_url: Deno.env.get('SUPABASE_URL'),
      deepseek: { configured: has('DEEPSEEK_API_KEY'), model: Deno.env.get('DEEPSEEK_MODEL') || 'deepseek-flash' },
      embeddings: { configured: has('GEMINI_API_KEY'), provider: 'Google Gemini', model: Deno.env.get('EMBEDDING_MODEL') || 'gemini-embedding-2', dimensions: dims, dimensions_ok: dims === 768 },
      google: {
        configured: has('GOOGLE_CLIENT_ID') && has('GOOGLE_CLIENT_SECRET') && has('TOKEN_ENCRYPTION_KEY'),
        client_id: has('GOOGLE_CLIENT_ID'), client_secret: has('GOOGLE_CLIENT_SECRET'), token_key: has('TOKEN_ENCRYPTION_KEY'),
        redirect_uri: `${Deno.env.get('SUPABASE_URL')}/functions/v1/google-oauth`,
      },
      app_url: Deno.env.get('APP_URL') ?? null,
    });
  }),
);
