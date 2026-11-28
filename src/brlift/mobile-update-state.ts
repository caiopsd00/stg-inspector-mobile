import { decideUpdate, type UpdateFeature, type UpdatePolicy } from "./mobile-update-policy";

let installed: number | null = null;
let reload: (() => Promise<void>) | undefined;
let state: { policy: UpdatePolicy | null; requested?: UpdateFeature } = { policy: null };
const listeners = new Set<() => void>();

export function configureMobileUpdates(build: number | null, refresh: () => Promise<void>) {
  installed = build;
  reload = refresh;
}

export function subscribeMobileUpdates(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const mobileUpdateSnapshot = () => state;
const publish = (next: typeof state) => {
  state = next;
  listeners.forEach((listener) => listener());
};

export function setMobileUpdatePolicy(policy: UpdatePolicy | null) {
  publish({ ...state, policy });
}
export function closeFeatureUpdate() {
  if (state.requested) publish({ policy: state.policy });
}
export function requestMobileUpdateCheck() {
  void reload?.();
}
export function androidUpdateHeaders(): Record<string, string> {
  return installed === null ? {} : { "X-BRLIFT-Android-Build": String(installed) };
}

export function mobileUpdateBlocks(feature?: UpdateFeature) {
  const decision = decideUpdate(state.policy, installed, feature);
  return decision === "required" || decision === "restricted";
}

export function permitMobileFeature(feature: UpdateFeature) {
  if (!mobileUpdateBlocks(feature)) return true;
  if (!mobileUpdateBlocks()) publish({ ...state, requested: feature });
  return false;
}
