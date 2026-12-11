// Cableado de Deno (Supabase Edge Functions). La lógica y sus pruebas están en handler.ts.
// Secretos (supabase secrets set …): GOOGLE_PLACES_SERVER_KEY, RATE_SALT, ALLOWED_ORIGINS (separados por comas).
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los inyecta Supabase en la función; la clave service_role NUNCA va al navegador.
// @ts-nocheck — este archivo se ejecuta en Deno (sin tipos de Deno en el proyecto de Vite).
import { createClient } from "npm:@supabase/supabase-js@2";
import { handle, type Deps } from "./handler.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const num = (k: string, d: number) => { const n = Number(Deno.env.get(k)); return Number.isFinite(n) && n > 0 ? n : d; };

const deps: Deps = {
  env: {
    googleKey: Deno.env.get("GOOGLE_PLACES_SERVER_KEY") ?? "",
    rateSalt: Deno.env.get("RATE_SALT") ?? "",
    allowedOrigins: (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map(s => s.trim()).filter(Boolean),
    perMinute: num("RATE_PER_MINUTE", 20), perDay: num("RATE_PER_DAY", 400), globalPerMinute: num("RATE_GLOBAL_PER_MINUTE", 300),
  },
  fetch: (u, i) => fetch(u, i),
  consume: async (op, sku) => { const { data, error } = await sb.rpc("api_consume", { p_op: op, p_sku: sku }); if (error) throw error; return data; },
  recordError: async (op, sku) => { await sb.rpc("api_record_error", { p_op: op, p_sku: sku }); },
  rateHit: async (bucket, w, max) => { const { data, error } = await sb.rpc("api_rate_hit", { p_bucket: bucket, p_window_seconds: w, p_max: max }); if (error) throw error; return data === true; },
  log: l => console.log(JSON.stringify(l)),
  now: () => new Date(),
};

Deno.serve(async req => {
  try { return await handle(req, deps); }
  catch (e) { console.error(JSON.stringify({ ev: "unhandled", name: e instanceof Error ? e.name : "error" })); return new Response(JSON.stringify({ error: "internal" }), { status: 500, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }); }
});
