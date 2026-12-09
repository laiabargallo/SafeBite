import type { SupabaseClient, User } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "./config";
import { verificationOf } from "./classification";
import type { Restaurant, SafetyLevel, SourceKind } from "./types";

export const cloudEnabled = Boolean(SUPABASE_URL && SUPABASE_KEY);

// Se carga bajo demanda: si las cuentas están apagadas, esta librería ni se descarga.
let clientPromise: Promise<SupabaseClient> | null = null;
function client(): Promise<SupabaseClient> {
  clientPromise ??= import("@supabase/supabase-js").then(m => m.createClient(SUPABASE_URL, SUPABASE_KEY));
  return clientPromise;
}

interface PlaceRow {
  id: string;
  name: string;
  city: string;
  address: string;
  cuisine: string;
  lat: number;
  lng: number;
  level: number;
  notes: string;
  source_url: string | null;
  verified: boolean;
  // Columnas de la migración supabase/migrations/001_classification_model.sql (pueden no existir aún)
  verified_at?: string | null;
  verification_note?: string | null;
  origin?: "community" | "venue";
}

/** Locales aprobados por SafeBite (los pendientes no se ven). */
export async function fetchApproved(): Promise<Restaurant[]> {
  const c = await client();
  const { data, error } = await c.from("places").select("*").eq("status", "approved");
  if (error) throw new Error(error.message);
  return ((data ?? []) as PlaceRow[]).map(r => ({
    id: `cloud-${r.id}`,
    name: r.name,
    city: r.city,
    address: r.address,
    lat: r.lat,
    lng: r.lng,
    cuisine: r.cuisine,
    level: r.level as SafetyLevel,
    // Aprobado por moderación NO es verificado: la verificación exige fecha y nota registradas.
    sources: ((): SourceKind[] => {
      const base: SourceKind = r.origin === "venue" ? "venue" : "community";
      return verificationOf(r) ? [base, "safebite"] : [base];
    })(),
    verification: verificationOf(r),
    notes: r.notes,
    sourceUrl: r.source_url ?? undefined,
  }));
}

export const LEVEL0_UNSUPPORTED = "LEVEL0_UNSUPPORTED";

export async function submitPlace(p: Pick<Restaurant, "name" | "city" | "address" | "cuisine" | "lat" | "lng" | "level" | "notes" | "sourceUrl">) {
  const c = await client();
  const { error } = await c.from("places").insert({
    name: p.name, city: p.city, address: p.address, cuisine: p.cuisine,
    lat: p.lat, lng: p.lng, level: p.level, notes: p.notes, source_url: p.sourceUrl ?? null,
  });
  // 23514 = restricción CHECK: la base de datos aún no admite "sin información" (nivel 0) → falta aplicar la migración.
  if (error) throw new Error(error.code === "23514" && p.level === 0 ? LEVEL0_UNSUPPORTED : error.message);
}

export async function signIn(email: string) {
  const c = await client();
  const request = c.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: location.origin + location.pathname },
  });
  // Si no hay respuesta en 25 s, mejor un error claro que dejar la pantalla colgada.
  const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout (25 s)")), 25_000));
  const { error } = await Promise.race([request, timeout]);
  if (error) throw new Error(error.message);
}

/** ¿Qué formas de entrar están activadas en Supabase? (así el botón de Google solo sale si funciona) */
export async function providers(): Promise<{ google: boolean }> {
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
    const d = (await res.json()) as { external?: { google?: boolean } };
    return { google: Boolean(d.external?.google) };
  } catch {
    return { google: false };
  }
}

export async function signInGoogle() {
  const c = await client();
  const { error } = await c.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: location.origin + location.pathname },
  });
  if (error) throw new Error(error.message);
}

export async function signOut() {
  const c = await client();
  await c.auth.signOut();
}

/** Avisa al entrar, al salir y al volver del enlace del email. */
export async function watchUser(cb: (u: User | null) => void): Promise<() => void> {
  const c = await client();
  const { data } = await c.auth.getSession();
  cb(data.session?.user ?? null);
  const sub = c.auth.onAuthStateChange((_e, session) => cb(session?.user ?? null));
  return () => sub.data.subscription.unsubscribe();
}

// ---- Moderación (solo funciona para la persona administradora; la base de datos lo comprueba con RLS) ----
export interface AdminPlace {
  id: string; created_at: string; name: string; city: string; address: string; cuisine: string;
  lat: number; lng: number; level: number; notes: string; source_url: string | null;
  status: "pending" | "approved" | "rejected"; verified: boolean;
  verified_at?: string | null; verification_note?: string | null; origin?: "community" | "venue";
}

export async function isAdmin(): Promise<boolean> {
  try {
    const c = await client();
    const { data, error } = await c.rpc("is_admin");
    return !error && data === true;
  } catch { return false; }
}

export async function adminList(status: AdminPlace["status"]): Promise<AdminPlace[]> {
  const c = await client();
  const { data, error } = await c.from("places").select("*").eq("status", status).order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as AdminPlace[];
}

export async function adminUpdate(id: string, patch: Partial<Pick<AdminPlace, "status" | "verified" | "verification_note" | "level" | "name" | "city" | "address" | "cuisine" | "notes">>) {
  const c = await client();
  const { data, error } = await c.from("places").update(patch).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("No se pudo modificar (¿ejecutaste el SQL de administración?)");
}

export async function adminDelete(id: string) {
  const c = await client();
  const { data, error } = await c.from("places").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("No se pudo borrar (¿ejecutaste el SQL de administración?)");
}
