module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      [
        require.resolve("expo/internal/babel-preset"),
        {
          // Metro wraps web dependencies in CommonJS; Zustand's ESM build
          // contains import.meta. Keep this compatibility transform web-only.
          web: { unstable_transformImportMeta: true },
        },
      ],
    ],
  };
};
