import { cache } from "react";
import { createClient } from "@/utils/supabase/server";
import { toKidView } from "@/lib/kids";
import { toLinkedParent, toPendingParent } from "@/lib/parents";
import type {
  ChildRow,
  Kid,
  LinkedParentRow,
  Parent,
  PendingInvitationRow,
  Room,
} from "@/lib/types/kids";

type LinkedParentWithChild = LinkedParentRow & { child_id: string };
type PendingInvitationWithChild = PendingInvitationRow & { child_id: string };

const CHILD_COLUMNS =
  "id, full_name, birth_date, enrolled_at, medical_notes, allergy_tags, status, rooms(id, name)";

/**
 * Salas de la guardería del usuario, ordenadas por nombre.
 * RLS filtra por `daycare_id` y rol staff/admin.
 *
 * `cache()` deduplica la lectura entre Server Components del mismo request.
 */
export const getRooms = cache(async (): Promise<Room[]> => {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("rooms")
    .select("id, name")
    .order("name")
    .returns<Room[]>();

  if (error || !data) return [];

  return data;
});

/**
 * Padres de un niño: primero los vínculos activos (ordenados por nombre) y
 * después las invitaciones pendientes (ordenadas por creación).
 */
async function getParentsByChildId(
  childIds: string[],
): Promise<Map<string, Parent[]>> {
  const parents = new Map<string, Parent[]>();
  if (childIds.length === 0) return parents;

  const supabase = await createClient();

  const [linksResult, invitationsResult] = await Promise.all([
    supabase
      .from("parent_children")
      .select("child_id, parent_id, relationship, users(id, full_name)")
      .in("child_id", childIds)
      .returns<LinkedParentWithChild[]>(),
    supabase
      .from("invitations")
      .select("id, child_id, full_name, email, relationship")
      .eq("status", "pending")
      .in("child_id", childIds)
      .order("created_at")
      .returns<PendingInvitationWithChild[]>(),
  ]);

  const active = (linksResult.data ?? [])
    .map((row) => ({ childId: row.child_id, parent: toLinkedParent(row) }))
    .filter((entry): entry is { childId: string; parent: Parent } =>
      Boolean(entry.parent),
    )
    .sort((a, b) => a.parent.name.localeCompare(b.parent.name, "es"));

  for (const { childId, parent } of active) {
    const list = parents.get(childId) ?? [];
    list.push(parent);
    parents.set(childId, list);
  }

  for (const row of invitationsResult.data ?? []) {
    const list = parents.get(row.child_id) ?? [];
    list.push(toPendingParent(row));
    parents.set(row.child_id, list);
  }

  return parents;
}

/**
 * Niños activos de la guardería, con su sala embebida y sus padres,
 * ordenados por nombre.
 */
export const getKids = cache(async (): Promise<Kid[]> => {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("children")
    .select(CHILD_COLUMNS)
    .eq("status", "active")
    .order("full_name")
    .returns<ChildRow[]>();

  if (error || !data) return [];

  const parentsByChild = await getParentsByChildId(data.map((row) => row.id));

  return data.map((row) => toKidView(row, parentsByChild.get(row.id) ?? []));
});

/**
 * Un niño activo por UUID. Un id que no es UUID (p. ej. un slug viejo) hace
 * que Postgres devuelva 22P02: se trata como "no encontrado".
 */
export const getKid = cache(async (id: string): Promise<Kid | null> => {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("children")
    .select(CHILD_COLUMNS)
    .eq("id", id)
    .eq("status", "active")
    .maybeSingle<ChildRow>();

  if (error || !data) return null;

  const parentsByChild = await getParentsByChildId([data.id]);

  return toKidView(data, parentsByChild.get(data.id) ?? []);
});
