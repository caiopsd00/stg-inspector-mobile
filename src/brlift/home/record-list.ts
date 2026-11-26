import { localDate, reportTeam, type Catalog, type Kind } from "@/contracts/domain";
import type { Inspection } from "@/features/inspections/domain/types";
import { getInspectionProgress } from "@/features/inspections/services/progressService";
import type { LocalEntry } from "../state";

export type ListFilters = { from: string; to: string; clientId: string; technicianId: string; status: "" | "draft" | "finalized" };
export const emptyListFilters = (): ListFilters => ({ from: "", to: "", clientId: "", technicianId: "", status: "" });
export const activeListFilterCount = (f: ListFilters) =>
  Number(!!(f.from || f.to)) + Number(!!f.clientId) + Number(!!f.technicianId) + Number(!!f.status);
export type RecordListItem = {
  id: string;
  kind: Kind;
  number: string;
  client: string;
  equipment: string;
  team: string;
  finalized: boolean;
  published: boolean;
  canDownload: boolean;
  updatedAt: string;
  date: string;
  clientId: string | null;
  technicianIds: string[];
  searchText: string;
  progress?: { completed: number; total: number; percent: number };
};

const searchable = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const currentName = (catalog: Catalog[], kind: Catalog["kind"], id?: string | null) => catalog.find((item) => item.kind === kind && item.id === id)?.name;
const sorted = (items: RecordListItem[]) => items.sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0) || a.id.localeCompare(b.id));

// Presentation only. Callers provide the already-authorized lists. Never
// mutate records, snapshots, synchronization metadata or offline evidence.
export function reportListItems(reports: LocalEntry[], catalog: Catalog[]): RecordListItem[] {
  return sorted(reports.map((entry) => {
    const payload = entry.payload as LocalEntry["payload"] & { clientSnapshot?: { name?: string }; teamSnapshot?: { technicianId: string; name: string }[] };
    const client = currentName(catalog, "clients", entry.clientId) || entry.clientName || payload.clientSnapshot?.name || "Cliente não informado";
    const team = reportTeam(entry).filter((person) => person.technicianId);
    const names = team.map((person) =>
      currentName(catalog, "technicians", person.technicianId) || payload.teamSnapshot?.find((p) => p.technicianId === person.technicianId)?.name || "Profissional");
    const equipment = [payload.equipment?.brand, payload.equipment?.model].filter(Boolean).join(" ");
    return {
      id: entry.id, kind: "reports", number: entry.number || "Sem número", client, equipment,
      team: names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0] || "Equipe não definida",
      finalized: entry.status === "finalized", published: entry.version > 0 && entry.syncedAt === entry.updatedAt,
      canDownload: entry.version > 0, updatedAt: entry.updatedAt,
      date: entry.date || "", clientId: entry.clientId, technicianIds: team.map((person) => person.technicianId),
      searchText: searchable([entry.number, client, equipment, ...names].join(" ")),
    };
  }));
}

export function inspectionListItems(inspections: Inspection[], meta: Record<string, Partial<LocalEntry>>, catalog: Catalog[]): RecordListItem[] {
  return sorted(inspections.map((inspection) => {
    const metadata = meta[inspection.id] || {};
    const number = inspection.documentFields["000"] || inspection.name || "Sem número";
    const client = currentName(catalog, "clients", metadata.clientId) || inspection.clientSnapshot?.name || "Cliente não informado";
    const equipment = [inspection.documentFields.equipmentBrand, inspection.documentFields["002"]].filter(Boolean).join(" ");
    const team = currentName(catalog, "technicians", metadata.technicianId) || inspection.documentFields["164"] || "Técnico não definido";
    const created = new Date(inspection.createdAt);
    return {
      id: inspection.id, kind: "inspections", number, client, equipment, team,
      finalized: !!inspection.finalizedAt, published: !!metadata.version && metadata.syncedAt === inspection.updatedAt,
      canDownload: !!metadata.version, updatedAt: inspection.updatedAt, progress: getInspectionProgress(inspection),
      date: metadata.date || (!metadata.version && Number.isFinite(created.getTime()) ? localDate(created) : ""),
      clientId: metadata.clientId || null, technicianIds: metadata.technicianId ? [metadata.technicianId] : [],
      searchText: searchable([number, inspection.name, client, equipment, team].join(" ")),
    };
  }));
}

export function filterRecords(items: RecordListItem[], query: string, filter: ListFilters = emptyListFilters()) {
  const words = query.trim().split(/\s+/).map(searchable).filter(Boolean);
  return items.filter((item) =>
    (!(filter.from || filter.to) || (!!item.date && (!filter.from || item.date >= filter.from) && (!filter.to || item.date <= filter.to))) &&
    (!filter.clientId || item.clientId === filter.clientId) &&
    (!filter.technicianId || item.technicianIds.includes(filter.technicianId)) &&
    (!filter.status || item.finalized === (filter.status === "finalized")) &&
    words.every((word) => item.searchText.includes(word)),
  );
}

export function recordDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}
