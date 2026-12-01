import { createClient } from "@supabase/supabase-js";

/**
 * Cliente de Supabase con la secret key (`service_role`): **bypassea RLS**.
 * Solo se puede usar en el server (Server Actions, Route Handlers). Nunca lo
 * importes desde un Client Component ni pongas la key en una variable
 * `NEXT_PUBLIC_*`.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secretKey) {
    throw new Error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SECRET_KEY para el cliente admin de Supabase.",
    );
  }

  return createClient(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
