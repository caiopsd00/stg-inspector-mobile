import AsyncStorage from "@react-native-async-storage/async-storage";

import { createId } from "@/shared/utils/id";
import { flushWrites } from "@/shared/storage/batched-writes";
import { canAdminister } from "@/contracts/domain";
import { useOperations, type LocalCatalog } from "../state";
import { workspaceKey } from "../workspace";
import { ApiError, request } from "./client";
import { assertCurrentSession, getSessionScope } from "../session-scope";
import { mobileUpdateBlocks } from "../mobile-update-state";

type CatalogMutationSnapshot = {
  entry: LocalCatalog;
  mutationId: string;
};

let catalogSync: Promise<void> | null = null;

export async function syncCatalog() {
  if (mobileUpdateBlocks("registrations")) return;
  if (catalogSync) return catalogSync;
  catalogSync = performCatalogSync();
  try {
    await catalogSync;
  } finally {
    catalogSync = null;
  }
}

async function performCatalogSync() {
  const scope = getSessionScope();
  if (!scope.actorId || !scope.databaseId) return;
  const actor = useOperations.getState().user;
  const pending = useOperations
    .getState()
    .catalog.filter((entry) => entry.pending && !entry.syncError && (!entry.ownerUserId || entry.ownerUserId === actor?.id || canAdminister(actor?.role)))
    .sort(
      (a, b) =>
        ({ clients: 0, rentalCompanies: 0, technicians: 1, equipment: 2, vehicles: 2, parts: 3 }[a.kind] -
         { clients: 0, rentalCompanies: 0, technicians: 1, equipment: 2, vehicles: 2, parts: 3 }[b.kind]) ||
        (a.version ? 0 : 1) - (b.version ? 0 : 1) || (a.creationOrder || 0) - (b.creationOrder || 0),
    );

  for (const entry of pending) {
    assertCurrentSession(scope);
    const dependency = entry.kind === "equipment" ? entry.clientId : entry.kind === "vehicles" ? entry.data.rentalCompanyId : undefined;
    if (dependency && useOperations.getState().catalog.some((item) => item.id === dependency && item.pending && !item.version)) continue;
    if (entry.kind === "technicians" && actor?.role === "technician") {
      useOperations.getState().putCatalog({ ...entry, syncError: "Cadastro técnico é gerenciado por ADM na aba Cadastros. Este rascunho antigo foi preservado." });
      continue;
    }
    const key = workspaceKey(`catalog-pending:${entry.id}`);
    const cached = await AsyncStorage.getItem(key);
    const snapshot: CatalogMutationSnapshot = cached
      ? JSON.parse(cached)
      : { entry, mutationId: createId("catalog-mutation") };
    if (!cached) await AsyncStorage.setItem(key, JSON.stringify(snapshot));

    assertCurrentSession(scope);
    const submitted = snapshot.entry;
    let synchronized: LocalCatalog;
    try {
      if (submitted.deleted) {
        const result = submitted.version
          ? await request<{ version: number }>(
              `/catalog/${submitted.kind}/${submitted.id}`,
              {
                baseVersion: submitted.version,
                mutationId: snapshot.mutationId,
              },
              "DELETE",
            )
          : { version: 0 };
        synchronized = { ...submitted, version: result.version, active: false };
      } else {
        const result = await request<{ item: LocalCatalog }>(
          `/catalog/${submitted.kind}/${submitted.id}`,
          {
            ...submitted,
            baseVersion: submitted.version,
            mutationId: snapshot.mutationId,
          },
          "PUT",
        );
        synchronized = result.item;
      }
    } catch (error) {
      if (error instanceof ApiError && [400, 403, 409, 422].includes(error.status || 0)) {
        await AsyncStorage.removeItem(key);
        assertCurrentSession(scope);
        const latest = useOperations.getState().catalog.find((item) => item.id === entry.id);
        if (latest?.pending && JSON.stringify(latest) === JSON.stringify(submitted))
          useOperations.getState().putCatalog({ ...latest, syncError: error.message });
        // The operator can correct this item. Other drafts/catalogue entries
        // must not wait behind a definitive server rejection.
        continue;
      }
      throw error;
    }

    assertCurrentSession(scope);
    const latest = useOperations
      .getState()
      .catalog.find((item) => item.id === entry.id);
    if (!latest) {
      await AsyncStorage.removeItem(key);
      continue;
    }
    const changed = JSON.stringify(latest) !== JSON.stringify(submitted);
    useOperations.getState().putCatalog(
      changed
        ? { ...latest, version: synchronized.version, permissions: synchronized.permissions, permissionUserId: scope.actorId, pending: true, syncError: undefined }
        : { ...latest, ...synchronized, permissionUserId: scope.actorId, pending: false, syncError: undefined },
    );
    if (actor?.role === "technician" && !submitted.version && !submitted.deleted && synchronized.version > 0) {
      for (const older of useOperations.getState().catalog.filter((item) => item.kind === submitted.kind && item.id !== submitted.id && item.permissions?.edit))
        useOperations.getState().putCatalog({ ...older, permissions: { ...older.permissions!, edit: false } });
    }
    await flushWrites();
    await AsyncStorage.removeItem(key);
  }
}
