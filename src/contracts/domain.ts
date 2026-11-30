import {
  dayPeriods,
  dayTotals,
  hasDayData,
  hasNumericReading,
  hasPeriodData,
  participantDay,
  setDayPresence,
  validateSchedule,
} from "./scheduleDomain";
export {
  dayParticipants,
  dayPeriods,
  dayTotals,
  hasDayData,
  hasPeriodData,
  localDate,
  newDay,
  participantDay,
  participantTotals,
  periodLabels,
  periodMinutes,
  periodNetMinutes,
  separateDayHours,
  separateDayVehicle,
  setDayPresence,
  validateDayParticipants,
  periodContinuityIssues,
  periodKm,
  periodReadingIssue,
  periodSummary,
  orderedPeriods,
  readingIssue,
  formatDuration,
  validateSchedule,
} from "./scheduleDomain";

export type Kind = "reports" | "inspections";
export const catalogKinds = ["clients", "technicians", "equipment", "parts", "vehicles", "rentalCompanies"] as const;
export type CatalogKind = (typeof catalogKinds)[number];
export type UserRole = "admin" | "technician" | "technician_admin";
export const canAdminister = (role?: string) => role === "admin" || role === "technician_admin";
export const isTechnician = (role?: string) => role === "technician" || role === "technician_admin";
export type YesNo = "" | "Sim" | "Não";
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
export type Media = {
  id?: string;
  uri: string;
  name: string;
  width?: number;
  height?: number;
  createdAt?: string;
  captureId?: string;
  signerName?: string;
};
export type Catalog = {
  id: string;
  kind: CatalogKind;
  name: string;
  identifier: string | null;
  clientId: string | null;
  data: CatalogData;
  active: boolean;
  version: number;
  permissions?: { edit: boolean; archive: boolean };
};
export type Period = { start: string; end: string };
export type PeriodKind = "outbound" | "work" | "inbound";
export type DayPeriod = Period & {
  id: string;
  kind: PeriodKind;
  pauseMinutes: string;
  odometerStart?: string;
  odometerEnd?: string;
};
export type DayParticipant = {
  technicianId: string;
  present: boolean;
  odometerStart: string;
  odometerEnd: string;
  periods: DayPeriod[];
  sameHoursAs: string | null;
  sameVehicleAs: string | null;
};
export type Day = {
  id: string;
  date: string;
  odometerStart: string;
  odometerEnd: string;
  hourmeter: string;
  hourmeterLower?: string;
  hourmeterUpper?: string;
  outbound: Period;
  work: Period;
  inbound: Period;
  pause: { period: "outbound" | "work" | "inbound"; minutes: string };
  /** Canonical schedule. Legacy fields remain only for existing/offline records. */
  periods?: DayPeriod[];
  notes?: string;
  /** Undefined only for legacy schedules with a single, unassigned timeline. */
  participants?: DayParticipant[];
};
export type Service = {
  id: string;
  description: string;
  notes: string;
  photos: Media[];
  completed?: YesNo;
};
export type Reason = {
  id: string;
  description: string;
  services: Service[];
  pending: string;
};
export type Part = {
  id: string;
  catalogId?: string;
  code: string;
  description: string;
  supplier: string;
  quantity: number;
  kind: "requested" | "replaced";
  codeHistory: string[];
};
export type TeamMember = {
  technicianId: string;
  role: "technician" | "auxiliary";
  charged?: YesNo;
};
export type Report = {
  formRevision?: 2;
  primaryTechnicianRole?: TeamMember["role"];
  primaryTechnicianCharged?: YesNo;
  type: string;
  operator: string;
  requester: string;
  location: string;
  auxiliaries: string[];
  // Optional for reports created before per-person roles were introduced.
  additionalTechnicians?: TeamMember[];
  equipment: Record<string, string>;
  reasons: Reason[];
  parts: Part[];
  days: Day[];
  concluded: string;
  released: string;
  photosSent: string;
  observations: string;
  technicianSignature?: Media;
  clientSignature?: Media;
};
export type Entry<TPayload = Report> = {
  id: string;
  kind: Kind;
  number: string;
  clientId: string | null;
  technicianId: string | null;
  equipmentId: string | null;
  vehicleId?: string | null;
  clientName?: string;
  technicianName?: string;
  date: string;
  status: "draft" | "finalized";
  payload: TPayload;
  version: number;
  createdAt: string;
  updatedAt: string;
};
export const equipmentFields = [
  ["type", "Tipo"],
  ["brand", "Marca"],
  ["model", "Modelo"],
  ["serial", "Série/chassi"],
  ["nominalCapacity", "Capacidade nominal"],
  ["year", "Ano de fabricação"],
  ["plate", "Placa"],
  ["fleet", "Frota"],
] as const;
export const equipmentTypes = ["Guindaste", "Caminhão Munck", "PTA", "Outro"];
// Editing the selected client must not discard the equipment or its readings.
export function changeEntryClient<TPayload extends object>(
  entry: Entry<TPayload>,
  clientId: string | null,
): Entry<TPayload> {
  if (clientId === entry.clientId) return entry;
  const payload = entry.payload as Record<string, unknown>;
  const documentFields = {
    ...((payload.documentFields as Record<string, string> | undefined) || {}),
  };
  for (const key of ["001", "002", "003", "004", "005", "006", "007", "008", "equipmentBrand", "equipmentPlate", "equipmentFleet", "hourmeterUpper"])
    documentFields[key] = "";
  return {
    ...entry,
    clientId,
    equipmentId: null,
    payload:
      entry.kind === "reports"
        ? ({ ...payload, equipment: {} } as TPayload)
        : ({ ...payload, documentFields } as TPayload),
  };
}
export function permanentEquipment(
  data: Record<string, unknown> = {},
): Record<string, string> {
  return Object.fromEntries(
    equipmentFields.map(([key]) => [
      key,
      typeof data[key] === "string" ? data[key] : "",
    ]),
  );
}
export function validateEquipment(data: Record<string, string>) {
  for (const [key, label] of equipmentFields.slice(0, 4))
    if (!data[key]?.trim())
      throw Error(`Informe ${label.toLowerCase()} do equipamento.`);
}
export function hasReportTravel(p: Report) {
  return p.days.some((d) =>
    d.participants !== undefined
      ? d.participants
          .filter((x) => x.present)
          .some((x) => {
            const resolved = participantDay(d, x.technicianId);
            return Boolean(
              resolved.odometerStart ||
              resolved.odometerEnd ||
              dayPeriods(resolved).some(
                (p) => p.kind !== "work" && hasPeriodData(p),
              ),
            );
          })
      : Boolean(
          d.odometerStart ||
          d.odometerEnd ||
          dayPeriods(d).some(
            (period) => period.kind !== "work" && hasPeriodData(period),
          ),
        ),
  );
}
export const reportTypeLabels: Record<string, string> = {
  externo: "Externo",
  interno: "Interno (Galpão BR LIFT)",
  remoto: "Remoto",
};
export const isNonTravelReport = (type: string) => type === "interno" || type === "remoto";
export function changeReportType(p: Report, type: string): Report {
  if (!isNonTravelReport(type)) return { ...p, type };
  return {
    ...p,
    type,
    location: type === "remoto" ? "Remoto" : "Galpão BR LIFT",
    days: p.days.map((d) => ({
      ...d,
      odometerStart: "",
      odometerEnd: "",
      outbound: { start: "", end: "" },
      inbound: { start: "", end: "" },
      periods: dayPeriods(d).filter((period) => period.kind === "work"),
      participants: d.participants?.map((x) => ({
        ...x,
        odometerStart: "",
        odometerEnd: "",
        sameVehicleAs: null,
        periods: x.periods.filter((p) => p.kind === "work"),
      })),
      pause: {
        period: "work",
        minutes: d.pause.period === "work" ? d.pause.minutes : "",
      },
    })),
  };
}
export function reportTeam(
  entry: Pick<Entry, "technicianId" | "payload">,
): TeamMember[] {
  const p = entry.payload as Report;
  const additional =
    p.additionalTechnicians ??
    [...new Set(p.auxiliaries || [])]
      .filter((id) => id !== entry.technicianId)
      .map((technicianId) => ({ technicianId, role: "auxiliary" as const }));
  return [
    { technicianId: entry.technicianId || "", role: p.primaryTechnicianRole || "technician", ...(p.primaryTechnicianCharged !== undefined ? { charged: p.primaryTechnicianCharged } : {}) },
    ...additional,
  ];
}
export function withReportTeam<
  T extends Pick<Entry, "technicianId" | "payload">,
>(entry: T, team: TeamMember[]): T {
  const additionalTechnicians = team.slice(1).map((member) => ({ ...member }));
  return {
    ...entry,
    technicianId: team[0]?.technicianId || null,
    payload: {
      ...entry.payload,
      primaryTechnicianRole: team[0]?.role || "technician",
      primaryTechnicianCharged: team[0]?.charged,
      days: (entry.payload.days || []).map((day: Day) => {
        if (day.participants === undefined) return day;
        let current = day;
        for (const person of day.participants)
          if (!team.some((m) => m.technicianId === person.technicianId))
            current = {
              ...current,
              participants: setDayPresence(current, person.technicianId, false),
            };
        return {
          ...current,
          participants: current.participants!.filter((p) =>
            team.some((m) => m.technicianId === p.technicianId),
          ),
        };
      }),
      additionalTechnicians,
      auxiliaries: additionalTechnicians
        .filter((m) => m.role === "auxiliary")
        .map((m) => m.technicianId),
    },
  };
}
export function validateReportTeam(
  entry: Pick<Entry, "technicianId" | "payload">,
) {
  const team = reportTeam(entry);
  if (team.length > 1 && team.some((m) => !m.technicianId))
    throw Error(
      "Selecione todos os profissionais da equipe ou remova as linhas vazias.",
    );
  const ids = team.map((m) => m.technicianId).filter(Boolean);
  if (new Set(ids).size !== ids.length)
    throw Error("Um profissional não pode aparecer mais de uma vez na equipe.");
  for (const day of (entry.payload as Report).days)
    for (const person of day.participants || [])
      if (!ids.includes(person.technicianId))
        throw Error(
          "Há profissional no cronograma que não pertence mais à equipe. Revise a participação nesse dia.",
        );
}
export function newReport(): Report {
  return {
    type: "externo",
    operator: "",
    requester: "",
    location: "",
    auxiliaries: [],
    equipment: {},
    reasons: [],
    parts: [],
    days: [],
    concluded: "",
    released: "",
    photosSent: "",
    observations: "",
  };
}
export function validateReport(p: Report, finalized: boolean) {
  validateSchedule(p.days, finalized, p.formRevision === 2);
  for (const key of [
    "odometer",
    "hourmeter",
    "hourmeterLower",
    "hourmeterUpper",
  ]) {
    const value = p.equipment?.[key];
    if (
      hasNumericReading(value) &&
      (!Number.isFinite(Number(value)) || Number(value) < 0)
    )
      throw Error("KM e horímetros devem ser números positivos ou N/A.");
  }
  if (
    !Array.isArray(p.reasons) ||
    !Array.isArray(p.parts) ||
    !Array.isArray(p.days)
  )
    throw new Error("Estrutura do atendimento inválida.");
  for (const day of p.days.filter(hasDayData)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date))
      throw new Error("Informe a data de cada dia preenchido.");
    dayTotals(day);
    if (
      finalized &&
      day.participants !== undefined &&
      !day.participants.some((x) => x.present)
    )
      throw Error("Selecione quem trabalhou em cada dia do cronograma.");
    if (
      finalized &&
      day.participants?.some(
        (x) =>
          x.present &&
          !dayPeriods(participantDay(day, x.technicianId)).some(
            (t) => t.start && t.end,
          ),
      )
    )
      throw Error("Informe os horários de cada profissional presente no dia.");
    if (
      finalized &&
      (day.participants === undefined
        ? [day]
        : day.participants
            .filter((x) => x.present)
            .map((x) => participantDay(day, x.technicianId))
      ).some((d) =>
        dayPeriods(d).some((t) => Boolean(t.start) !== Boolean(t.end)),
      )
    )
      throw new Error("Complete início e fim de cada período utilizado.");
  }
  for (const part of p.parts)
    if (
      !part.code.trim() ||
      !Number.isFinite(Number(part.quantity)) ||
      Number(part.quantity) <= 0 ||
      !["requested", "replaced"].includes(part.kind)
    )
      throw new Error(
        "Peças precisam de código, quantidade positiva e classificação.",
      );
  if (finalized) {
    if (isNonTravelReport(p.type) && hasReportTravel(p))
      throw Error(
        "Atendimento interno não utiliza KM de deslocamento nem períodos de ida/volta. Revise o cronograma.",
      );
    validateEquipment(p.equipment);
    if (!p.reasons.length || p.reasons.some((r) => !r.description.trim()))
      throw new Error("Informe os motivos do serviço.");
    if (
      p.reasons.some(
        (r) =>
          !r.services.length || r.services.some((s) => !s.description.trim()),
      )
    )
      throw new Error(
        "Descreva pelo menos um serviço em cada motivo; remova serviços vazios.",
      );
    if (p.formRevision === 2 && p.reasons.some((r) => r.services.length !== 1 || !r.services[0].completed))
      throw Error("Informe um único serviço e se ele foi concluído em cada motivo.");
    if (p.formRevision === 2 && (!p.primaryTechnicianCharged || p.additionalTechnicians?.some((member) => !member.charged)))
      throw Error("Informe se o serviço de cada profissional foi cobrado.");
    if (!p.concluded || !p.released)
      throw new Error("Preencha o status final.");
    if (!p.technicianSignature?.uri || !p.clientSignature?.uri)
      throw new Error(
        "Assinaturas do técnico e cliente são obrigatórias para finalizar.",
      );
  }
}
export function digits(value: string) {
  return value.replace(/\D/g, "");
}
export function canonicalDocument(kind: CatalogKind, value: string) {
  const v = kind === "clients" || kind === "vehicles"
    ? value.toUpperCase().replace(/[^A-Z0-9]/g, "")
    : kind === "technicians" ? digits(value) : value.trim().toUpperCase();
  if (kind === "clients" && !/^[A-Z0-9]{12}[0-9]{2}$/.test(v))
    throw new Error("CNPJ precisa ter 14 caracteres válidos.");
  if (kind === "technicians" && v.length !== 11)
    throw new Error("CPF precisa ter 11 dígitos.");
  if (kind === "parts" && !v) throw new Error("Informe o código da peça.");
  if (kind === "vehicles" && !/^[A-Z0-9]{1,20}$/.test(v)) throw Error("Informe uma placa válida.");
  return v;
}
export function singleService(reason: Reason): Service {
  const first = reason.services[0];
  return {
    id: first?.id || reason.id + "-service",
    description: reason.services.map((s) => s.description.trim()).filter(Boolean).join("\n\n"),
    notes: reason.services.map((s) => s.notes.trim()).filter(Boolean).join("\n\n"),
    photos: reason.services.flatMap((s) => s.photos),
    completed: reason.services.some((s) => s.completed === "Não") ? "Não" : reason.services.length && reason.services.every((s) => s.completed === "Sim") ? "Sim" : "",
  };
}
export function signatureDateTime(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(date);
}
