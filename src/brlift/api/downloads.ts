import * as FileSystem from "expo-file-system/legacy";
import * as SecureStore from "expo-secure-store";
import * as Sharing from "expo-sharing";

import type { Entry } from "@/contracts/domain";
import { databaseHeaders } from "../workspace";
import { API, SESSION_TOKEN_KEY } from "./client";
import { useOperations } from "../state";
import { documentFilename } from "@/contracts/domain";
import { assertApiConfigured } from "./environment";
import { assertCurrentSession, getSessionScope, type SessionScope } from "../session-scope";
import { androidUpdateHeaders, requestMobileUpdateCheck } from "../mobile-update-state";

const pdfType = "application/pdf";
export type PreparedPdf = { uri: string; name: string; scope?: SessionScope };

export async function preparePdf(entry: Pick<Entry<unknown>, "id" | "kind" | "number" | "clientId">): Promise<PreparedPdf> {
  assertApiConfigured();
  const scope = getSessionScope();
  const token = await SecureStore.getItemAsync(SESSION_TOKEN_KEY);
  assertCurrentSession(scope);
  if (!token) throw Error("Entre novamente para gerar o PDF.");
  const base = FileSystem.documentDirectory;
  if (!base) throw Error("Armazenamento indisponível.");
  const client = useOperations.getState().catalog.find((item) => item.kind === "clients" && item.id === entry.clientId);
  const directory = `${base}brlift-documents/${entry.id}/`;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  const name = documentFilename(client?.name, entry.number, "pdf");
  const uri = directory + name;
  assertCurrentSession(scope);
  const result = await FileSystem.downloadAsync(
    `${API}/${entry.kind}/${entry.id}/document/pdf`,
    uri,
    { headers: { Authorization: `Bearer ${token}`, ...databaseHeaders(), ...androidUpdateHeaders() } },
  ).catch(() => {
    throw Error("Não foi possível baixar o PDF. Verifique a conexão e tente novamente.");
  });
  assertCurrentSession(scope);
  if (result.status !== 200) {
    if (result.status === 426) {
      requestMobileUpdateCheck();
      throw Error("Atualize o BR LIFT para gerar o PDF.");
    }
    if (result.status === 422) {
      const message = await FileSystem.readAsStringAsync(result.uri).then((body) => {
        const error: unknown = JSON.parse(body)?.error;
        return typeof error === "string" && error.length <= 500 ? error : "";
      }).catch(() => "");
      assertCurrentSession(scope);
      if (message) throw Error(message);
    }
    throw Error("Não foi possível obter o arquivo. Tente novamente.");
  }
  const magic = await FileSystem.readAsStringAsync(result.uri, {
    encoding: FileSystem.EncodingType.Base64,
    position: 0,
    length: 5,
  });
  if (magic !== "JVBERi0=") throw Error("O servidor não devolveu um PDF válido.");
  assertCurrentSession(scope);
  return { uri: result.uri, name, scope };
}

export async function sharePreparedPdf(pdf: PreparedPdf, title = "Compartilhar PDF") {
  if (!(await Sharing.isAvailableAsync())) throw Error("O compartilhamento não está disponível neste aparelho.");
  if (pdf.scope) assertCurrentSession(pdf.scope);
  await Sharing.shareAsync(pdf.uri, {
    mimeType: pdfType,
    UTI: "com.adobe.pdf",
    dialogTitle: title,
  });
}

export async function savePreparedPdf(pdf: PreparedPdf): Promise<"downloads" | "folder" | "cancelled"> {
  const { requireOptionalNativeModule } = await import("expo");
  const downloads = requireOptionalNativeModule<{
    isAvailable(): boolean;
    savePdfAsync(uri: string, name: string): Promise<void>;
  }>("BrliftPdfDownloads");
  if (pdf.scope) assertCurrentSession(pdf.scope);
  if (downloads?.isAvailable()) {
    try {
      await downloads.savePdfAsync(pdf.uri, pdf.name);
      return "downloads";
    } catch {
      // The user can still save to a folder granted by the system picker.
    }
  }

  const storage = FileSystem.StorageAccessFramework;
  const folder = await storage.requestDirectoryPermissionsAsync();
  if (!folder.granted) return "cancelled";

  const options = { encoding: FileSystem.EncodingType.Base64 };
  const contents = await FileSystem.readAsStringAsync(pdf.uri, options);
  if (pdf.scope) assertCurrentSession(pdf.scope);
  const target = await storage.createFileAsync(folder.directoryUri, pdf.name.replace(/\.pdf$/i, ""), pdfType);
  try {
    await FileSystem.writeAsStringAsync(target, contents, options);
  } catch (error) {
    await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => undefined);
    throw error;
  }
  return "folder";
}
