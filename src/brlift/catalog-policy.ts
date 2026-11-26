import { canAdminister, type CatalogKind } from "@/contracts/domain";
import type { LocalCatalog, SessionUser } from "./state";

export function catalogActions(kind: CatalogKind, user: SessionUser | null, all: LocalCatalog[], selected?: LocalCatalog) {
  const managed = !!user && kind !== "technicians";
  const pendingCreations = all.filter((c) => c.kind === kind && !c.version && c.pending && c.ownerUserId === user?.id && c.creationOrder);
  const latest = pendingCreations.sort((a, b) => b.creationOrder! - a.creationOrder!)[0];
  const permissionFromThisAccount = !!user?.id && selected?.permissionUserId === user.id;
  return {
    create: managed,
    edit: managed && !!selected && selected.active && !selected.deleted && (canAdminister(user?.role) ||
      (latest ? latest.id === selected.id : permissionFromThisAccount && selected.permissions?.edit === true)),
    archive: managed && canAdminister(user?.role),
  };
}
