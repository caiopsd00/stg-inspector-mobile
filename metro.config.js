const { getDefaultConfig } = require('expo/metro-config');
const { localApiProxy } = require('./scripts/local-api-proxy.cjs');

const config = getDefaultConfig(__dirname);

config.resolver.assetExts.push('docx');

// Development only: the phone reaches this loopback-only API through the same
// LAN address / Expo tunnel as Metro. This middleware is not bundled in APKs.
const previousEnhancer = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const next = previousEnhancer ? previousEnhancer(middleware, server) : middleware;
  const proxy = localApiProxy({ port: Number(process.env.BRLIFT_LOCAL_API_PORT || 3333) });
  return (req, res, onError) => proxy(req, res, () => next(req, res, onError));
};

module.exports = config;
