import { createServer, type Server } from "node:http";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PRODUCTION_API_URL, resolveApiUrl } from "../src/brlift/api/base-url";

const require = createRequire(import.meta.url);
const { localApiProxy } = require("../scripts/local-api-proxy.cjs");

describe("ambientes automáticos", () => {
  it.each(["http://192.168.1.60:3333/api", "https://temporario.exp.direct/api", "inválido", ""])("APK sempre usa produção, ignorando .env local: %s", (override) => {
    expect(resolveApiUrl({ development: false, override, hostUri: "192.168.1.60:8081" })).toBe(PRODUCTION_API_URL);
  });
  it.each([
    ["192.168.1.60:8081", "http://192.168.1.60:8081/brlift-api/api"],
    ["10.0.2.2:8081", "http://10.0.2.2:8081/brlift-api/api"],
    ["127.0.0.1:8090", "http://127.0.0.1:8090/brlift-api/api"],
    ["[::1]:8081", "http://[::1]:8081/brlift-api/api"],
    ["exp://exemplo.exp.direct:80", "https://exemplo.exp.direct/brlift-api/api"],
    ["exemplo.exp.direct:80", "https://exemplo.exp.direct/brlift-api/api"],
    ["https://exemplo.exp.direct", "https://exemplo.exp.direct/brlift-api/api"],
  ])("Expo acompanha o host atual: %s", (hostUri, expected) => {
    expect(resolveApiUrl({ development: true, hostUri })).toBe(expected);
  });
  it("preview web usa o próprio servidor Expo e nunca inventa localhost no celular", () => {
    expect(resolveApiUrl({ development: true, browserOrigin: "http://localhost:8081" })).toBe("http://localhost:8081/brlift-api/api");
    expect(() => resolveApiUrl({ development: true })).toThrow("Servidor Expo não identificado");
  });
  it("override de desenvolvimento não aceita produção, credenciais ou HTTP público", () => {
    const withCredentials = new URL("https://example.test/api");
    withCredentials.username = "fixture";
    withCredentials.password = "fixture-only";
    for (const override of [PRODUCTION_API_URL, withCredentials.href, "http://public.example/api", "https://example.test/api?token=example", "file:///api", "http://192.168.example.test/api"])
      expect(() => resolveApiUrl({ development: true, override })).toThrow();
    expect(resolveApiUrl({ development: true, override: "http://192.168.1.60:3333/api/" })).toBe("http://192.168.1.60:3333/api");
  });
  it("perfis de APK compartilham produção explicitamente", async () => {
    const config = JSON.parse(await fs.readFile("eas.json", "utf8"));
    expect(config.build.preview.extends).toBe("production");
    expect(config.build.production.environment).toBe("production");
    expect(config.build.production.env.EXPO_PUBLIC_API_URL).toBe(PRODUCTION_API_URL);
    expect(config.build.production.android.buildType).toBe("apk");
  });
});

const listen = (server: Server) => new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as { port: number }).port)));
const close = (server: Server) => { server.closeAllConnections(); return new Promise<void>((resolve) => server.close(() => resolve())); };

describe("ponte de desenvolvimento real, sem acesso a bancos", () => {
  let api: Server, metro: Server, origin: string;
  beforeAll(async () => {
    api = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.from(chunk));
      if (req.url === "/api/media/test") {
        res.writeHead(200, { "Content-Type": "image/png", "Content-Disposition": 'attachment; filename="test.png"' });
        res.end(Buffer.from([0, 1, 2, 255])); return;
      }
      if (req.url === "/api/denied") { res.writeHead(403, { "Content-Type": "application/json" }); res.end('{"error":"Sem permissão"}'); return; }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ local: true, url: req.url, method: req.method, authorization: req.headers.authorization, database: req.headers["x-brlift-database"], origin: req.headers.origin, body: Buffer.concat(chunks).toString() }));
    });
    const port = await listen(api);
    const proxy = localApiProxy({ port });
    metro = createServer((req, res) => proxy(req, res, () => { res.writeHead(418); res.end("metro"); }));
    origin = "http://127.0.0.1:" + await listen(metro);
  });
  afterAll(async () => { await close(metro); await close(api); });

  it("encaminha método, corpo, query, autenticação e identidade do banco", async () => {
    const response = await fetch(origin + "/brlift-api/api/reports/id?test=1", { method: "PUT", headers: { Authorization: "Bearer qa-test-only", "X-BRLIFT-Database": "local-test", "Content-Type": "application/json" }, body: JSON.stringify({ image: "a".repeat(100000) }) });
    expect(response.status).toBe(200);
    const value = await response.json();
    expect(value).toMatchObject({ local: true, url: "/api/reports/id?test=1", method: "PUT", authorization: "Bearer qa-test-only", database: "local-test" });
    expect(JSON.parse(value.body).image).toHaveLength(100000);
  });
  it("encaminha imagens/arquivos binários sem alterar os bytes", async () => {
    const response = await fetch(origin + "/brlift-api/api/media/test");
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("content-disposition")).toContain("test.png");
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([0, 1, 2, 255]);
  });
  it("não mascara falhas de permissão da API", async () => {
    const response = await fetch(origin + "/brlift-api/api/denied");
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Sem permissão" });
  });
  it("health identifica a API local; rotas do Expo continuam intactas", async () => {
    expect(await (await fetch(origin + "/brlift-api/health")).json()).toMatchObject({ local: true, url: "/health" });
    expect((await fetch(origin + "/status")).status).toBe(418);
    expect((await fetch(origin + "/brlift-api/private-files")).status).toBe(404);
  });
  it("permite apenas a origem do próprio preview, sem mudar CORS no backend", async () => {
    expect(await (await fetch(origin + "/brlift-api/api/echo", { headers: { Origin: origin } })).json()).toMatchObject({ local: true });
    expect((await fetch(origin + "/brlift-api/api/echo", { headers: { Origin: "https://foreign.example" } })).status).toBe(403);
  });
  it("API desligada retorna orientação, sem tentar produção", async () => {
    const unavailable = createServer(); const port = await listen(unavailable); await close(unavailable);
    const proxy = localApiProxy({ port });
    const server = createServer((req, res) => proxy(req, res, () => res.end()));
    const address = "http://127.0.0.1:" + await listen(server);
    try {
      const response = await fetch(address + "/brlift-api/api/auth/login", { method: "POST", body: "{}" });
      expect(response.status).toBe(502);
      expect((await response.json()).error).toContain("npm run dev");
    } finally { await close(server); }
  });
});
