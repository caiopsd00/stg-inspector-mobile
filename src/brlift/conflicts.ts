import { alert } from "@/shared/components/app-dialog";
import { request } from "./api";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useOperations, type LocalCatalog } from "./state";
import { workspaceKey } from "./workspace";
export async function reviewCatalogConflict(local: LocalCatalog) {
  try {
    const { items } = await request<{ items: LocalCatalog[] }>(
      "/catalog/" + local.kind,
    );
    const remote = items.find((item) => item.id === local.id);
    if (!remote)
      throw Error(
        "Cadastro não está ativo no servidor. Atualize os dados e escolha o cadastro existente; seu rascunho local foi preservado.",
      );
    const choose = async (keepLocal: boolean) => {
      await AsyncStorage.setItem(
        "brlift-catalog-backup:" + local.id + ":" + Date.now(),
        JSON.stringify({ local, remote }),
      );
      await AsyncStorage.removeItem(
        workspaceKey("catalog-pending:" + local.id),
      );
      useOperations
        .getState()
        .putCatalog(
          keepLocal
            ? { ...local, version: remote.version, pending: true }
            : { ...remote, pending: false },
        );
    };
    alert(
      "Conflito de cadastro",
      "Servidor: " +
        remote.name +
        " (versão " +
        remote.version +
        "). Guardaremos as duas versões antes da escolha.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Usar servidor",
          onPress: () =>
            choose(false).catch((e) => alert("Conflito", e.message)),
        },
        {
          text: "Manter local para envio",
          onPress: () =>
            choose(true).catch((e) => alert("Conflito", e.message)),
        },
      ],
    );
  } catch (e) {
    alert("Cadastro", (e as Error).message);
  }
}
