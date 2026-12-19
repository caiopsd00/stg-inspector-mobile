import { useOperations } from "./state";
import { flushWrites } from "@/shared/storage/batched-writes";
import { writeFile } from "@/shared/storage/file-store";
import { useInspectionStore } from "@/features/inspections/storage/useInspectionStore";
import { resetInspectionPersistenceAsync } from "@/features/inspections/storage/inspectionPersistence";

export function databaseHeaders() {
  return {
    "X-BRLIFT-Database": useOperations.getState().databaseId || "",
    "X-BRLIFT-Contract": "4",
  };
}
export function workspaceKey(key: string) {
  const id = useOperations.getState().databaseId;
  if (!id)
    throw Error(
      "Entre novamente para vincular os dados locais ao banco atual.",
    );
  return "brlift-db:" + id + ":" + key;
}
export async function acceptDatabase(
  databaseId: string,
  contractVersion: number,
  archive = false,
) {
  if (contractVersion !== 4 || !databaseId)
    throw Error("Atualize o backend BR LIFT antes de continuar.");
  const ops = useOperations.getState(),
    inspections = useInspectionStore.getState();
  if (!ops.hydrated || !inspections.hasHydrated)
    throw Error("Aguarde o carregamento dos dados locais.");
  if (ops.databaseId === databaseId) return;
  const hasData =
    ops.reports.length ||
    ops.catalog.length ||
    Object.keys(ops.inspectionMeta).length ||
    inspections.inspections.length;
  if (hasData && !archive)
    throw Object.assign(
      Error(
        "O banco mudou. Os dados locais antigos não serão enviados. Arquive-os neste aparelho e comece um espaço novo para continuar.",
      ),
      { code: "DATABASE_CHANGED" },
    );
  // No write of the old workspace may land after it is reset.
  await flushWrites();
  if (hasData) {
    // The backup must finish before clearing active lists. Local image files and old queues remain intact.
    await writeFile(
      "workspace-archive:" + Date.now(),
      JSON.stringify({
        databaseId: ops.databaseId,
        operations: ops,
        inspections,
      }),
    );
  }
  await resetInspectionPersistenceAsync(
    inspections.inspections.map((inspection) => inspection.id),
  );
  useInspectionStore.setState({ inspections: [], pendingOnlyByInspection: {} });
  useOperations.setState({
    reports: [],
    catalog: [],
    inspectionMeta: {},
    user: null,
    databaseId,
  });
  await flushWrites();
}
