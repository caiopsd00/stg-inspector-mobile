import type { Inspection } from "@/features/inspections/domain/types";
import type { Catalog } from "@/contracts/domain";

// Identity is a current catalog projection by ID, never a name/CPF match.
// This returns a view/DTO; it does not rewrite stored evidence or draft text.
export function currentInspectionIdentity(inspection: Inspection, meta: { clientId?: string | null; technicianId?: string | null; vehicleId?: string | null }, catalog: Catalog[]): Inspection {
  const client = catalog.find((c) => c.kind === "clients" && c.id === meta.clientId);
  const technician = catalog.find((c) => c.kind === "technicians" && c.id === meta.technicianId);
  const approver = catalog.find((c) => c.kind === "technicians" && c.id === inspection.approvedByTechnicianId);
  const vehicle = catalog.find((c) => c.kind === "vehicles" && c.id === meta.vehicleId);
  return { ...inspection,
    clientSnapshot: client ? { id: client.id, name: client.name, identifier: client.identifier } : meta.clientId === null ? null : inspection.clientSnapshot,
    vehicleSnapshot: vehicle ? { plate: vehicle.identifier || vehicle.name, model: String(vehicle.data.model || ""), color: String(vehicle.data.color || ""), rentalCompany: String(vehicle.data.rentalCompanyName || "") } : meta.vehicleId === null ? null : inspection.vehicleSnapshot,
    documentFields: { ...inspection.documentFields,
      ...(technician ? { "009": technician.name, "164": technician.name } : {}),
      ...(approver ? { "165": approver.name } : {}),
    },
  };
}
