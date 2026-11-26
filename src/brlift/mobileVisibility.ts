import { reportTeam, canAdminister, type Entry } from "@/contracts/domain";
import type { Inspection } from "@/features/inspections/domain/types";
import type { LocalCatalog, LocalEntry, SessionUser } from "./state";

export function ownTechnicianId(catalog: LocalCatalog[], user: SessionUser | null) {
  return catalog.find((item) => item.kind === "technicians" && item.active && !item.deleted && item.data.userId === user?.id)?.id;
}

type ServerAccess = Pick<LocalEntry, "serverTechnicianIds" | "draftAuthorId">;

export function serverRecordAccess(entry: Entry<unknown>): ServerAccess {
  const access = entry as Entry<unknown> & ServerAccess;
  const payload = entry.payload as LocalEntry["payload"] & Pick<Inspection, "approvedByTechnicianId">;
  return {
    serverTechnicianIds: access.serverTechnicianIds || (entry.kind === "reports"
      ? reportTeam({ technicianId: entry.technicianId, payload }).map((member) => member.technicianId).filter(Boolean)
      : [entry.technicianId, payload.approvedByTechnicianId].filter((id): id is string => !!id)),
    draftAuthorId: access.draftAuthorId,
  };
}

function isAssignedOrAuthor(access: ServerAccess, isDraft: boolean, userId: string | undefined, technicianId?: string) {
  const { serverTechnicianIds: team, draftAuthorId } = access;
  return !!technicianId && (team?.includes(technicianId) === true ||
    (isDraft && team?.length === 0 && !!userId && draftAuthorId === userId));
}

export function canSeeServerRecord(entry: Entry<unknown>, user: SessionUser | null, technicianId?: string) {
  return !!user && (canAdminister(user.role) ||
    isAssignedOrAuthor(serverRecordAccess(entry), entry.status === "draft", user.id, technicianId));
}

export function canSeeReport(entry: LocalEntry, user: SessionUser | null, technicianId?: string) {
  if (!user) return false;
  if (canAdminister(user.role)) return true;
  if (entry.accessRevoked) return false;
  if (!entry.version && entry.ownerUserId) return entry.ownerUserId === user.id;
  if (entry.serverTechnicianIds)
    return isAssignedOrAuthor(entry, entry.status === "draft", user.id, technicianId);
  const team = reportTeam(entry).map((member) => member.technicianId).filter(Boolean);
  return !!technicianId && team.includes(technicianId);
}

export function canSeeInspection(inspection: Inspection, meta: Partial<LocalEntry> | undefined, user: SessionUser | null, technicianId?: string) {
  if (!user) return false;
  if (canAdminister(user.role)) return true;
  if (meta?.accessRevoked) return false;
  if (!meta?.version && meta?.ownerUserId) return meta.ownerUserId === user.id;
  if (meta?.serverTechnicianIds)
    return isAssignedOrAuthor(meta, !inspection.finalizedAt, user.id, technicianId);
  return technicianId
    ? meta?.technicianId === technicianId || inspection.approvedByTechnicianId === technicianId
    : false;
}
