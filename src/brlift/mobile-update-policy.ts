export const updateFeatures = ["pdf", "finalize", "registrations"] as const;
export type UpdateFeature = typeof updateFeatures[number];
export type UpdatePolicy = {
  latest: number;
  minimum?: number;
  features?: Partial<Record<UpdateFeature, number>>;
  version: string;
  downloadUrl: string;
  message?: string;
};

export function isAndroidBuild(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 2_100_000_000;
}

export function isUpdateDownload(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      ((url.hostname === "admin.brlift.com.br" && url.pathname.startsWith("/updates/") && url.pathname.endsWith(".apk")) ||
        (url.hostname === "expo.dev" && url.pathname.startsWith("/artifacts/eas/")));
  } catch { return false; }
}

export function parseUpdatePolicy(input: unknown): UpdatePolicy | null {
  if (!input || typeof input !== "object") return null;
  const p = input as Record<string, unknown>;
  if (!isAndroidBuild(p.latest) || !isUpdateDownload(p.downloadUrl) ||
      typeof p.version !== "string" || !p.version.trim() || p.version.length > 32) return null;
  const latest = p.latest;
  const validMinimum = (v: unknown): v is number => isAndroidBuild(v) && v <= latest;
  if (p.minimum !== undefined && !validMinimum(p.minimum)) return null;
  if (p.features !== undefined && (!p.features || typeof p.features !== "object" || Array.isArray(p.features))) return null;
  const features: UpdatePolicy["features"] = {};
  for (const [key, value] of Object.entries(p.features ?? {})) {
    if (!updateFeatures.includes(key as UpdateFeature)) continue;
    if (!validMinimum(value)) return null;
    features[key as UpdateFeature] = value;
  }
  return { latest, downloadUrl: p.downloadUrl, version: p.version,
    ...(validMinimum(p.minimum) ? { minimum: p.minimum } : {}),
    features, message: typeof p.message === "string" ? p.message.slice(0, 240) : undefined };
}

export function decideUpdate(policy: UpdatePolicy | null, installed: number | null, feature?: UpdateFeature) {
  if (installed === null || !policy || installed >= policy.latest) return "current";
  if (installed < (policy.minimum ?? 0)) return "required";
  if (feature && installed < (policy.features?.[feature] ?? 0)) return "restricted";
  return "suggested";
}

export function decideUpdatePrompt(
  policy: UpdatePolicy | null,
  installed: number | null,
  feature?: UpdateFeature,
  dismissedBuild?: number | null,
) {
  const decision = decideUpdate(policy, installed, feature);
  // Dismissing a suggestion never dismisses a restriction.
  if (decision === "suggested" && policy?.latest === dismissedBuild) return "current";
  return decision;
}
