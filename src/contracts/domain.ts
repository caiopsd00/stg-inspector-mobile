// Rules come from the API, in ./shared, copied by its contracts:sync. Change
// them there. Here is only what the app types more strictly or does differently.
import * as shared from "./shared/domain";

export * from "./shared/domain";

export type CatalogData = {
  type?: string;
  brand?: string;
  model?: string;
  serial?: string;
  year?: string;
  plate?: string;
  fleet?: string;
  supplier?: string;
  codeHistory?: string[];
  [key: string]: unknown;
};
export type Catalog = Omit<shared.Catalog, "data"> & { data: CatalogData };
export type Entry<TPayload = shared.Report> = shared.Entry<TPayload>;

/** The app keeps the answer when all the services being joined agree on it. */
export function singleService(reason: shared.Reason): shared.Service {
  const service = shared.singleService(reason);
  if (reason.services.length < 2) return service;
  const answers = reason.services.map((item) => item.completed);
  return {
    ...service,
    completed: answers.includes("Não")
      ? "Não"
      : answers.every((answer) => answer === "Sim")
        ? "Sim"
        : "",
  };
}
