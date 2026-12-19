import * as SecureStore from "expo-secure-store";

import { useOperations } from "../state";
import { databaseHeaders } from "../workspace";
import { assertCurrentSession, getSessionScope, sessionIsCurrent } from "../session-scope";
import { API, assertApiConfigured } from "./environment";
import { androidUpdateHeaders, mobileUpdateBlocks, requestMobileUpdateCheck } from "../mobile-update-state";
export { API } from "./environment";

export const SESSION_TOKEN_KEY = "brlift_session";
let afterRequest: (() => void) | undefined;
export function onApiSuccess(callback: () => void) {
  afterRequest = callback;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// The API identifies these errors by code; one published before the codes
// existed is recognized by the text.
export function isRecordVersionConflict(error: ApiError) {
  return error.status === 409 && (error.code
    ? error.code === "RECORD_VERSION_CONFLICT"
    : error.message.startsWith("Conflito: existe uma edição mais recente"));
}

export function isAlreadyRegistered(error: ApiError) {
  return error.status === 409 && (error.code
    ? error.code === "ALREADY_REGISTERED"
    : /já cadastrado/i.test(error.message));
}

function asApiErrorBody(value: unknown): { error?: string; code?: string } {
  if (!value || typeof value !== "object") return {};
  const body = value as Record<string, unknown>;
  return {
    error: typeof body.error === "string" ? body.error : undefined,
    code: typeof body.code === "string" ? body.code : undefined,
  };
}

export async function request<T = unknown>(
  url: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
): Promise<T> {
  assertApiConfigured();
  if (mobileUpdateBlocks()) throw new ApiError("Atualize o BR LIFT para continuar.", 426, "MOBILE_UPDATE_REQUIRED");
  const scope = getSessionScope();
  const headers = databaseHeaders();
  const token = await SecureStore.getItemAsync(SESSION_TOKEN_KEY);
  assertCurrentSession(scope);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);

  try {
    const response = await fetch(API + url, {
      method,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...headers,
        ...androidUpdateHeaders(),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const value: unknown = response.status === 204 ? {} : await response.json().catch(() => {
      if (response.ok) throw Error("Resposta inválida da API.");
      return null;
    });
    assertCurrentSession(scope);

    if (!response.ok) {
      const errorBody = asApiErrorBody(value);
      if (response.status === 426 && errorBody.code === "MOBILE_UPDATE_REQUIRED") requestMobileUpdateCheck();
      const wrongProfilePassword = url === "/profile" && method === "PUT" &&
        response.status === 401 && (errorBody.code === "WRONG_PASSWORD" || errorBody.error === "Senha atual incorreta.");
      if ([401, 428].includes(response.status) && url !== "/auth/login" && !wrongProfilePassword) {
        useOperations.getState().setUser(null);
      }
      throw new ApiError(
        errorBody.error || "Falha no servidor.",
        response.status,
        errorBody.code,
      );
    }

    if (token && scope.actorId && !["/auth/login", "/auth/logout"].includes(url) && sessionIsCurrent(scope))
      afterRequest?.();
    return value as T;
  } finally {
    clearTimeout(timer);
  }
}
