import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as SecureStore from "expo-secure-store";

import { readFileAsBase64DataUrlAsync } from "@/features/inspections/storage/inspectionStorage";
import { createId } from "@/shared/utils/id";
import { databaseHeaders, workspaceKey } from "../workspace";
import { API, ApiError, request, SESSION_TOKEN_KEY } from "./client";
import type { Kind } from "@/contracts/domain";
import { assertApiConfigured } from "./environment";
import { assertCurrentSession, getSessionScope, type SessionScope } from "../session-scope";
import { androidUpdateHeaders, requestMobileUpdateCheck } from "../mobile-update-state";
type PublishContext = { kind: Kind; recordId: string; requireCapture?: boolean; signerRole?: "technician" | "client"; checkSession?: () => void };

type MediaValue = Record<string, unknown> & { uri: string; name?: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isMediaValue(value: Record<string, unknown>): value is MediaValue {
  return typeof value.uri === "string";
}

function downloadedMediaDirectory(base: string, databaseId: string | null, recordId: string) {
  return `${base}brlift-downloads/${databaseId}/${recordId}/`;
}

function isDownloadedMedia(value: MediaValue, context: PublishContext) {
  const base = FileSystem.documentDirectory;
  if (!base || typeof value.id !== "string") return false;
  const path = downloadedMediaDirectory(base, getSessionScope().databaseId, context.recordId) + value.id;
  return value.uri === path + ".png" || value.uri === path + ".jpg";
}

function someMedia(value: unknown, matches: (media: MediaValue) => boolean): boolean {
  if (Array.isArray(value)) return value.some((child) => someMedia(child, matches));
  if (!isRecord(value)) return false;
  return isMediaValue(value) ? matches(value) : Object.values(value).some((child) => someMedia(child, matches));
}

export function hasLocalInspectionPhoto(payload: unknown) {
  return someMedia(payload, ({ id, uri }) => typeof id === "string" && id.startsWith("image-") &&
    /^(file:|content:|data:|blob:)/.test(uri));
}

export function hasLegacyInspectionPhotoReference(payload: unknown) {
  return someMedia(payload, ({ uri }) => uri.startsWith("/api/media/image-"));
}

export async function publishPayload(value: unknown, context?: PublishContext): Promise<unknown> {
  if (Array.isArray(value)) {
    const result: unknown[] = [];
    for (const item of value) result.push(await publishPayload(item, context));
    return result;
  }
  if (!isRecord(value)) return value;

  if (isMediaValue(value)) {
    if (value.uri.startsWith("/api/media/")) return value;
    // An inspection assigns an ID to local thumbnails before upload. Only a server
    // download (or a capture already acknowledged by the API) can reuse its ID.
    if (value.id && context && (isDownloadedMedia(value, context) || (context.signerRole && value.captureId)))
      return { ...value, uri: "/api/media/" + value.id };
    const signature = context?.signerRole && context.requireCapture ? {
      kind: context.kind, recordId: context.recordId, signerRole: context.signerRole,
      signerName: typeof value.signerName === "string" ? value.signerName.trim() : "",
    } : undefined;
    if (signature && !signature.signerName) throw new ApiError("Informe o nome de quem assinou. A assinatura continua salva neste aparelho.", 422);
    const key = workspaceKey(`media:${signature ? JSON.stringify(signature) + ":" : ""}${value.uri}`);
    const cached = await AsyncStorage.getItem(key);
    if (cached) return { ...value, ...JSON.parse(cached) };

    const dataUrl = value.uri.startsWith("data:")
      ? value.uri
      : await readFileAsBase64DataUrlAsync(value.uri);
    context?.checkSession?.();
    const result = await request<{ media: Record<string, unknown> }>("/media", {
      dataUrl,
      name: value.name || "imagem",
      ...(signature ? { signature } : {}),
    });
    await AsyncStorage.setItem(key, JSON.stringify(result.media));
    return { ...value, ...result.media };
  }

  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    // The inspection read API can return the client signature twice. The
    // canonical field wins, including null when the user explicitly clears it.
    if (key === "signature" && context?.kind === "inspections" && value.clientSignature !== undefined) continue;
    if (!["signatureUri", "signatureDataUrl", "finalJsonUri"].includes(key)) {
      const signerRole = key === "technicianSignature" ? "technician" : ["clientSignature", "signature"].includes(key) ? "client" : undefined;
      result[key] = await publishPayload(item, context ? { ...context, signerRole } : undefined);
    }
  }
  if (value.clientSignature === undefined && !value.signature && (value.signatureDataUrl || value.signatureUri)) {
    result.signature = await publishPayload({
      uri: value.signatureUri || value.signatureDataUrl,
      name: "assinatura.png",
    });
  }
  return result;
}

export async function localizeMedia(value: unknown, recordId: string, scope: SessionScope = getSessionScope()): Promise<unknown> {
  if (Array.isArray(value)) {
    const result: unknown[] = [];
    for (const item of value) result.push(await localizeMedia(item, recordId, scope));
    return result;
  }
  if (!isRecord(value)) return value;

  if (typeof value.uri === "string" && value.uri.startsWith("/api/media/")) {
    assertApiConfigured();
    assertCurrentSession(scope);
    const base = FileSystem.documentDirectory;
    if (!base) throw Error("Armazenamento persistente indisponível.");
    const dir = downloadedMediaDirectory(base, scope.databaseId, recordId);
    const name = typeof value.name === "string" ? value.name : "";
    const extension = name.endsWith(".png") ? "png" : "jpg";
    const target = dir + (typeof value.id === "string" ? value.id : createId("media")) + "." + extension;
    // Uploaded file IDs are immutable; keep the offline copy between refreshes.
    const cached = await FileSystem.getInfoAsync(target).catch(() => null);
    assertCurrentSession(scope);
    if (cached?.exists && !cached.isDirectory && cached.size > 0) return { ...value, uri: target };
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    const token = await SecureStore.getItemAsync(SESSION_TOKEN_KEY);
    assertCurrentSession(scope);
    const partial = target + "." + createId("part") + ".part";
    try {
      const response = await FileSystem.downloadAsync(
        API.replace(/\/api$/, "") + value.uri,
        partial,
        { headers: { Authorization: `Bearer ${token}`, ...databaseHeaders(), ...androidUpdateHeaders() } },
      );
      if (response.status !== 200) {
        if (response.status === 426) requestMobileUpdateCheck();
        throw Error("Não foi possível baixar todas as imagens. Tente novamente.");
      }
      assertCurrentSession(scope);
      await FileSystem.moveAsync({ from: partial, to: target });
      return { ...value, uri: target };
    } finally {
      await FileSystem.deleteAsync(partial, { idempotent: true }).catch(() => undefined);
    }
  }

  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    result[key] = await localizeMedia(item, recordId, scope);
  }
  return result;
}
