export const PRODUCTION_API_URL = "https://admin.brlift.com.br/api";
export const LOCAL_API_PREFIX = "/brlift-api";

type ApiEnvironment = {
  development: boolean;
  hostUri?: string | null;
  browserOrigin?: string;
  override?: string;
};

function isLocalHost(hostname: string) {
  if (hostname === "localhost" || hostname === "[::1]" || hostname.endsWith(".local")) return true;
  if (/^\[(?:f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:)/i.test(hostname)) return true;
  const parts = hostname.split(".");
  if (parts.length !== 4 || parts.some((p) => !/^\d+$/.test(p) || Number(p) > 255)) return false;
  const [a, b] = parts.map(Number);
  return a === 127 || a === 10 || a === 192 && b === 168 || a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31;
}

export function resolveApiUrl({ development, hostUri, browserOrigin, override }: ApiEnvironment) {
  // A release APK never inherits a developer's .env, LAN IP or temporary tunnel.
  if (!development) return PRODUCTION_API_URL;
  if (override?.trim()) {
    const url = new URL(override.trim());
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash)
      throw Error("EXPO_PUBLIC_API_URL deve ser uma URL HTTP(S), sem credenciais, query ou fragmento.");
    if (url.hostname === new URL(PRODUCTION_API_URL).hostname)
      throw Error("O desenvolvimento deve usar a API local, não a produção. Remova EXPO_PUBLIC_API_URL do .env.");
    if (url.protocol === "http:" && !isLocalHost(url.hostname))
      throw Error("Uma API de desenvolvimento fora da rede local precisa usar HTTPS.");
    return url.href.replace(/\/$/, "");
  }

  const source = hostUri || browserOrigin;
  if (!source) throw Error("Servidor Expo não identificado. Abra o app pelo QR Code de npm start.");
  const normalized = source.replace(/^exp:\/\//, "http://").replace(/^exps:\/\//, "https://");
  const url = new URL(normalized.includes("://") ? normalized : `http://${normalized}`);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
    throw Error("Endereço do servidor Expo inválido.");
  // Expo's tunnel manifest may advertise exp.direct:80. API credentials must
  // travel over HTTPS on public tunnels, not over that legacy HTTP scheme.
  if (!isLocalHost(url.hostname)) {
    if (url.port === "80" || url.port === "443") url.port = "";
    url.protocol = "https:";
  }
  return `${url.origin}${LOCAL_API_PREFIX}/api`;
}
