const http = require('node:http');

const PREFIX = '/brlift-api';
const hopHeaders = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade']);
function cleanHeaders(headers) {
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !hopHeaders.has(name.toLowerCase()) && !name.toLowerCase().startsWith('x-forwarded-')));
}

function localApiProxy({ port = 3333 } = {}) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('BRLIFT_LOCAL_API_PORT inválida.');
  return (req, res, next) => {
    const raw = req.url || '/';
    if (raw !== PREFIX && !raw.startsWith(PREFIX + '/')) return next();
    const path = raw.slice(PREFIX.length) || '/';
    const send = (status, error) => {
      if (res.headersSent || res.destroyed) return;
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error }));
    };
    const pathname = new URL(path, 'http://localhost').pathname;
    if (!(pathname === '/health' || pathname.startsWith('/api/'))) return send(404, 'Rota local não disponível.');

    const headers = cleanHeaders(req.headers);
    delete headers.host;
    // The browser preview is same-origin through Metro; native requests have
    // no Origin. Do not relax backend CORS globally or allow foreign websites.
    if (headers.origin) {
      try {
        if (new URL(headers.origin).host !== req.headers.host) return send(403, 'Origem do preview não autorizada.');
      } catch { return send(403, 'Origem do preview inválida.'); }
      delete headers.origin;
    }
    const upstream = http.request({ hostname: '127.0.0.1', port, method: req.method, path, headers }, (response) => {
      res.writeHead(response.statusCode || 502, cleanHeaders(response.headers));
      response.on('error', () => res.destroy());
      response.pipe(res);
    });
    upstream.setTimeout(65000, () => upstream.destroy(Error('API local demorou para responder.')));
    upstream.on('error', () => {
      if (res.headersSent) res.destroy();
      else send(502, 'API local indisponível. Na pasta stg-inspector-api, ligue o PostgreSQL e execute npm run dev.');
    });
    req.on('aborted', () => upstream.destroy());
    res.on('close', () => { if (!res.writableFinished) upstream.destroy(); });
    req.pipe(upstream);
  };
}

module.exports = { localApiProxy, PREFIX };
