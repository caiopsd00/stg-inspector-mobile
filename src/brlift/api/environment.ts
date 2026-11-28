import Constants from "expo-constants";
import { resolveApiUrl } from "./base-url";

export const LOCAL_DEVELOPMENT =
  (typeof __DEV__ !== "undefined" && __DEV__) ||
  Constants.executionEnvironment === "storeClient";

let configurationError: string | undefined;
let address = "";
try {
  address = resolveApiUrl({
    development: LOCAL_DEVELOPMENT,
    hostUri: Constants.expoConfig?.hostUri,
    browserOrigin:
      typeof window !== "undefined" ? window.location?.origin : undefined,
    override: process.env.EXPO_PUBLIC_API_URL,
  });
} catch (error) {
  // Offline forms must still open if a custom development URL is misconfigured.
  configurationError = (error as Error).message;
}

export const API = address;
export const API_ENVIRONMENT_LABEL = LOCAL_DEVELOPMENT
  ? "DESENVOLVIMENTO · API local do Mac"
  : "PRODUÇÃO";
export function assertApiConfigured() {
  if (configurationError || !API)
    throw Error(configurationError || "API não configurada.");
}
