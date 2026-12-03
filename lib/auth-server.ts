import { cache } from "react";
import { redirect } from "next/navigation";
import { parseUserRole } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import type { AuthProfile } from "@/lib/types/auth";

const DEFAULT_TIMEZONE = "America/Argentina/Buenos_Aires";

type ProfileRow = {
  id: string;
  full_name: string | null;
  role: string | null;
  daycare_id: string | null;
  daycares:
    | { name: string | null; timezone: string | null }
    | { name: string | null; timezone: string | null }[]
    | null;
};

function daycareFrom(
  daycares: ProfileRow["daycares"],
): { name: string | null; timezone: string } {
  const row = Array.isArray(daycares) ? daycares[0] : daycares;

  return {
    name: row?.name?.trim() || null,
    timezone: row?.timezone?.trim() || DEFAULT_TIMEZONE,
  };
}

/**
 * Perfil del usuario autenticado para el sidebar. Valida la sesión con
 * `getClaims()` (nunca con `getSession()`) y lee `public.users` +
 * `public.daycares` con RLS. Si la lectura falla, cae a los claims para no
 * dejar el layout vacío ni entrar en un loop de redirects.
 *
 * `cache()` deduplica la lectura entre Server Components del mismo request.
 */
export const getCurrentProfile = cache(async (): Promise<AuthProfile> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data) {
    redirect("/login");
  }

  const claims = data.claims;
  const userMetadata = claims.user_metadata as Record<string, unknown> | undefined;
  const appMetadata = claims.app_metadata as Record<string, unknown> | undefined;

  const claimFullName =
    typeof userMetadata?.full_name === "string"
      ? userMetadata.full_name.trim()
      : "";
  const claimDaycareId =
    typeof appMetadata?.daycare_id === "string"
      ? appMetadata.daycare_id
      : null;

  const fallback: AuthProfile = {
    id: claims.sub,
    fullName: claimFullName || claims.email || "Usuario",
    role: parseUserRole(appMetadata?.role) ?? "staff",
    daycareId: claimDaycareId,
    daycareName: null,
    timezone: DEFAULT_TIMEZONE,
  };

  const { data: profile, error: profileError } = await supabase
    .from("users")
    .select("id, full_name, role, daycare_id, daycares(name, timezone)")
    .eq("id", claims.sub)
    .single<ProfileRow>();

  if (profileError || !profile) return fallback;

  const daycare = daycareFrom(profile.daycares);

  return {
    id: profile.id || claims.sub,
    fullName: profile.full_name?.trim() || fallback.fullName,
    role: parseUserRole(profile.role) ?? fallback.role,
    daycareId: profile.daycare_id ?? fallback.daycareId,
    daycareName: daycare.name ?? fallback.daycareName,
    timezone: daycare.timezone,
  };
});
