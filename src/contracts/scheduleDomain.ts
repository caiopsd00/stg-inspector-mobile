import type {
  Day,
  DayParticipant,
  DayPeriod,
  Period,
  PeriodKind,
  TeamMember,
} from "./domain";

export const periodLabels: Record<PeriodKind, string> = {
  outbound: "Deslocamento de ida",
  work: "Trabalho",
  inbound: "Deslocamento de volta",
};

export function newDay(id: string): Day {
  return {
    id,
    date: localDate(),
    odometerStart: "",
    odometerEnd: "",
    hourmeter: "",
    hourmeterLower: "",
    hourmeterUpper: "",
    outbound: { start: "", end: "" },
    work: { start: "", end: "" },
    inbound: { start: "", end: "" },
    pause: { period: "work", minutes: "" },
  };
}

export function localDate(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function periodMinutes(period?: Period) {
  if (!period?.start || !period.end) return 0;
  const parse = (value: string) => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
      throw new Error("Horário inválido.");
    }
    const [hours, minutes] = value.split(":").map(Number);
    return hours * 60 + minutes;
  };
  const difference = parse(period.end) - parse(period.start);
  if (difference < 0) throw Error("O fim deve ser igual ou posterior ao início, no mesmo dia (até 23:59). Para continuar após meia-noite, adicione outro dia ao cronograma.");
  return difference;
}

export function dayPeriods(day: Day): DayPeriod[] {
  if (day.periods !== undefined) return day.periods;
  return (["outbound", "work", "inbound"] as const)
    .map((kind) => ({
      id: day.id + "-" + kind,
      kind,
      ...day[kind],
      pauseMinutes: day.pause.period === kind ? day.pause.minutes : "",
    }))
    .filter(hasPeriodData);
}

export function hasPeriodData(period: DayPeriod) {
  return Boolean(period.start || period.end || period.pauseMinutes || period.odometerStart || period.odometerEnd);
}

export function periodNetMinutes(period: DayPeriod) {
  for (const time of [period.start, period.end]) {
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      throw Error("Horário inválido.");
    }
  }
  const duration = periodMinutes(period);
  const pause = Number(period.pauseMinutes || 0);
  if (!Number.isFinite(pause) || pause < 0 || pause > duration) {
    throw Error("A pausa não pode ultrapassar o período relacionado.");
  }
  return duration - pause;
}

export function hasDayData(day: Day) {
  if (day.participants !== undefined) {
    return Boolean(day.notes?.trim() || day.participants.length);
  }
  return Boolean(
    day.notes?.trim() ||
      day.odometerStart ||
      day.odometerEnd ||
      day.hourmeter ||
      day.hourmeterLower ||
      day.hourmeterUpper ||
      dayPeriods(day).some(hasPeriodData),
  );
}

export function dayTotals(day: Day): {
  work: number;
  travel: number;
  km: number;
} {
  if (day.participants !== undefined) {
    validateDayParticipants(day);
    return day.participants
      .filter((person) => person.present)
      .reduce(
        (total, person) => {
          const totals = participantTotals(day, person.technicianId);
          return {
            work: total.work + totals.work,
            travel: total.travel + totals.travel,
            km: total.km + totals.km,
          };
        },
        { work: 0, travel: 0, km: 0 },
      );
  }

  const periods = { outbound: 0, work: 0, inbound: 0 };
  const schedule = dayPeriods(day);
  let km = 0;
  for (const period of schedule) {
    periods[period.kind] += periodNetMinutes(period);
    km += periodKm(period);
  }
  for (const key of [
    "odometerStart",
    "odometerEnd",
    "hourmeter",
    "hourmeterLower",
    "hourmeterUpper",
  ] as const) {
    if (
      hasNumericReading(day[key]) &&
      (!Number.isFinite(Number(day[key])) || Number(day[key]) < 0)
    ) {
      throw new Error("Leituras devem ser números positivos.");
    }
  }
  if (
    hasNumericReading(day.odometerStart) &&
    hasNumericReading(day.odometerEnd) &&
    Number(day.odometerEnd) < Number(day.odometerStart)
  ) {
    throw new Error("A leitura final de KM deve ser maior ou igual à inicial.");
  }
  return {
    work: periods.work,
    travel: periods.outbound + periods.inbound,
    km: schedule.some((p) => p.odometerStart || p.odometerEnd) ? km :
      hasNumericReading(day.odometerStart) &&
      hasNumericReading(day.odometerEnd)
        ? Number(day.odometerEnd) - Number(day.odometerStart)
        : 0,
  };
}

/** Assign legacy hours only to the primary professional, never invent attendance for the rest. */
export function dayParticipants(
  day: Day,
  team: TeamMember[],
): DayParticipant[] {
  if (day.participants !== undefined) return day.participants;
  const primary = team.find((person) => person.technicianId);
  return primary
    ? [
        {
          technicianId: primary.technicianId,
          present: true,
          odometerStart: day.odometerStart,
          odometerEnd: day.odometerEnd,
          periods: dayPeriods(day),
          sameHoursAs: null,
          sameVehicleAs: null,
        },
      ]
    : [];
}

export function participantDay(day: Day, technicianId: string): Day {
  const people = day.participants || [];
  const person = people.find((candidate) => candidate.technicianId === technicianId);
  if (!person) throw Error("Profissional não encontrado neste dia.");

  const resolve = (
    id: string,
    field: "sameHoursAs" | "sameVehicleAs",
    seen = new Set<string>(),
  ): DayParticipant => {
    if (seen.has(id)) throw Error("Referência circular entre profissionais do dia.");
    seen.add(id);
    const current = people.find(
      (candidate) => candidate.technicianId === id && candidate.present,
    );
    if (!current) {
      throw Error("O profissional de referência precisa estar presente neste dia.");
    }
    return current[field] ? resolve(current[field]!, field, seen) : current;
  };
  const periodsFor = (
    id: string,
    kind: PeriodKind,
    seen = new Set<string>(),
  ): DayPeriod[] => {
    if (seen.has(id)) throw Error("Referência circular entre profissionais do dia.");
    seen.add(id);
    const current = people.find(
      (candidate) => candidate.technicianId === id && candidate.present,
    );
    if (!current) {
      throw Error("O profissional de referência precisa estar presente neste dia.");
    }
    const reference =
      kind === "work"
        ? current.sameHoursAs
        : current.sameVehicleAs || current.sameHoursAs;
    const source = reference ? periodsFor(reference, kind, seen) : [];
    return reference
      ? source.map((period, index) => {
          if (kind !== "work" && current.sameVehicleAs) return { ...period };
          const own = current.periods.filter((p) => p.kind === kind)[index];
          return { ...period, id: own?.id || period.id, odometerStart: own?.odometerStart || "", odometerEnd: own?.odometerEnd || "" };
        })
      : current.periods.filter((period) => period.kind === kind);
  };

  const vehicle = person.present
    ? resolve(technicianId, "sameVehicleAs")
    : person;
  const periodOrder = [
    ...new Set<PeriodKind>([
      ...dayPeriods(day).map((period) => period.kind),
      ...person.periods.map((period) => period.kind),
      "outbound",
      "work",
      "inbound",
    ]),
  ];
  const periods = person.present
    ? periodOrder.flatMap((kind) => periodsFor(technicianId, kind))
    : person.periods;
  return {
    ...day,
    participants: undefined,
    notes: "",
    hourmeter: "",
    hourmeterLower: "",
    hourmeterUpper: "",
    periods,
    odometerStart: vehicle.odometerStart,
    odometerEnd: vehicle.odometerEnd,
  };
}

export function participantTotals(day: Day, id: string) {
  const totals = dayTotals(participantDay(day, id));
  return {
    ...totals,
    km: day.participants?.find((person) => person.technicianId === id)
      ?.sameVehicleAs
      ? 0
      : totals.km,
  };
}

export function validateDayParticipants(day: Day) {
  const people = day.participants || [];
  if (new Set(people.map((person) => person.technicianId)).size !== people.length) {
    throw Error("Profissional repetido no dia.");
  }
  for (const person of people) {
    dayTotals({
      ...day,
      participants: undefined,
      notes: "",
      hourmeter: "",
      hourmeterLower: "",
      hourmeterUpper: "",
      periods: person.periods,
      odometerStart: person.odometerStart,
      odometerEnd: person.odometerEnd,
    });
    if (person.present) participantDay(day, person.technicianId);
  }
}

/** Leaving a shortcut restores an existing independent schedule, or starts from the linked one. */
export function separateDayHours(
  day: Day,
  id: string,
): Pick<DayParticipant, "sameHoursAs" | "periods"> {
  const person = day.participants?.find((candidate) => candidate.technicianId === id);
  if (!person) throw Error("Profissional não encontrado neste dia.");
  return {
    sameHoursAs: null,
    periods: (person.periods.some(hasPeriodData)
      ? person.periods
      : dayPeriods(participantDay(day, id))
    ).map((period) => ({ ...period })),
  };
}

/** Keep previously entered independent travel, otherwise use the shared trip as an editable starting point. */
export function separateDayVehicle(
  day: Day,
  id: string,
): Pick<
  DayParticipant,
  "sameVehicleAs" | "periods" | "odometerStart" | "odometerEnd"
> {
  const person = day.participants?.find((candidate) => candidate.technicianId === id);
  if (!person) throw Error("Profissional não encontrado neste dia.");
  const resolved = participantDay(day, id);
  const ownTravel = person.periods.filter((period) => period.kind !== "work");
  return {
    sameVehicleAs: null,
    odometerStart: person.odometerStart || resolved.odometerStart,
    odometerEnd: person.odometerEnd || resolved.odometerEnd,
    periods: [
      ...person.periods.filter((period) => period.kind === "work"),
      ...(ownTravel.some(hasPeriodData)
        ? ownTravel
        : dayPeriods(resolved).filter((period) => period.kind !== "work")
      ).map((period) => ({ ...period })),
    ],
  };
}

/** Preserve dependent schedules if the reference leaves; no dangling links or lost hours. */
export function setDayPresence(
  day: Day,
  technicianId: string,
  present: boolean,
): DayParticipant[] {
  const people = day.participants || [];
  if (!people.some((person) => person.technicianId === technicianId)) {
    return [
      ...people,
      {
        technicianId,
        present,
        periods: [],
        odometerStart: "",
        odometerEnd: "",
        sameHoursAs: null,
        sameVehicleAs: null,
      },
    ];
  }
  return people.map((person) => {
    if (person.technicianId === technicianId) {
      return {
        ...person,
        present,
        ...(!present && person.present && person.sameHoursAs
          ? separateDayHours(day, person.technicianId)
          : {}),
        ...(!present ? { sameHoursAs: null, sameVehicleAs: null } : {}),
      };
    }
    if (present) return person;
    const detachedVehicle =
      person.sameVehicleAs === technicianId
        ? separateDayVehicle(day, person.technicianId)
        : {};
    return {
      ...person,
      ...detachedVehicle,
      ...(person.sameHoursAs === technicianId
        ? {
            sameHoursAs: null,
            periods: participantDay(day, person.technicianId).periods!.map(
              (period) => ({ ...period }),
            ),
          }
        : {}),
    };
  });
}

export function hasNumericReading(value?: string) {
  return value != null && value !== "" && value !== "N/A";
}
export function readingIssue(value?: string) {
  return value && value !== "N/A" && (!/^\d+(?:\.\d{1,3})?$/.test(value) || !Number.isFinite(Number(value)))
    ? "Informe um número não negativo, com até três casas decimais, ou N/A." : "";
}
export function periodReadingIssue(period: DayPeriod) {
  return readingIssue(period.odometerStart) || readingIssue(period.odometerEnd) ||
    (hasNumericReading(period.odometerStart) && hasNumericReading(period.odometerEnd) && Number(period.odometerEnd) < Number(period.odometerStart)
      ? "A leitura final de KM deve ser maior ou igual à inicial." : "");
}
export function periodKm(period: DayPeriod) {
  const error = periodReadingIssue(period);
  if (error) throw Error(error);
  return hasNumericReading(period.odometerStart) && hasNumericReading(period.odometerEnd)
    ? Number(period.odometerEnd) - Number(period.odometerStart) : 0;
}
export const orderedPeriods = (periods: DayPeriod[]) =>
  (["outbound", "work", "inbound"] as const).flatMap((kind) => periods.filter((p) => p.kind === kind));
export function periodContinuityIssues(periods: DayPeriod[]) {
  const issues: { id: string; field: "start" | "end" | "odometerStart" | "odometerEnd"; message: string }[] = [];
  let previousEnd: number | undefined;
  let previousKm: number | undefined;
  const minutes = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? Number(v.slice(0, 2)) * 60 + Number(v.slice(3)) : undefined;
  for (const p of orderedPeriods(periods)) {
    for (const field of ["odometerStart", "odometerEnd"] as const) {
      const value = p[field];
      if (!hasNumericReading(value) || readingIssue(value)) continue;
      const n = Number(value);
      if (previousKm !== undefined && n < previousKm) issues.push({ id: p.id, field, message: "O KM não pode retroceder em relação à leitura anterior do cronograma." });
      previousKm = Math.max(previousKm ?? n, n);
    }
    const start = minutes(p.start), end = minutes(p.end);
    if (start === undefined) continue;
    if (previousEnd !== undefined && start < previousEnd) issues.push({ id: p.id, field: "start", message: "O início deve ser igual ou posterior ao fim do período anterior." });
    if (end !== undefined && end < start) issues.push({ id: p.id, field: "end", message: "O fim deve ser igual ou posterior ao início, no mesmo dia (até 23:59). Para continuar após meia-noite, adicione outro dia ao cronograma." });
    previousEnd = Math.max(previousEnd ?? start, start, end ?? start);
  }
  return issues;
}
export function formatDuration(minutes: number) {
  if (!Number.isFinite(minutes) || minutes < 0) return "—";
  const seconds = Math.round(minutes * 60), extra = seconds % 60;
  return `${Math.floor(seconds / 3600)}h${String(Math.floor(seconds % 3600 / 60)).padStart(2, "0")}min${extra ? " " + extra + "s" : ""}`;
}
export function periodSummary(period: DayPeriod) {
  try {
    const duration = formatDuration(periodNetMinutes(period));
    const km = period.odometerStart === "N/A" || period.odometerEnd === "N/A" ? "N/A"
      : period.odometerStart && period.odometerEnd ? periodKm(period).toLocaleString("pt-BR", { maximumFractionDigits: 6 }) : "—";
    return `${duration} líquidos · ${km} km`;
  } catch (error) { return (error as Error).message; }
}
export function validateSchedule(days: Day[], finalized: boolean, requireKm = false) {
  for (const day of days.filter(hasDayData)) {
    dayTotals(day);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date)) throw Error("Informe a data de cada dia preenchido.");
    if (finalized && day.participants && !day.participants.some((p) => p.present)) throw Error("Selecione quem trabalhou em cada dia do cronograma.");
    const timelines = day.participants
      ? day.participants.filter((p) => p.present).map((p) => ({ day: participantDay(day, p.technicianId), sharedVehicle: !!p.sameVehicleAs }))
      : [{ day, sharedVehicle: false }];
    for (const timeline of timelines) {
      const periods = dayPeriods(timeline.day);
      const error = periodContinuityIssues(periods)[0];
      if (error) throw Error(error.message);
      if (finalized && (requireKm || day.participants) && !periods.some((p) => p.start && p.end)) throw Error("Informe os horários de cada profissional presente no dia.");
      if (finalized && periods.some((p) => !p.start || !p.end)) throw Error("Complete início e fim de cada período utilizado.");
      if (finalized && requireKm && !timeline.sharedVehicle && periods.some((p) => !p.odometerStart || !p.odometerEnd)) throw Error("Informe KM inicial e final ou N/A em cada período.");
    }
  }
}

/** Editing a shared clock's KM must not replace the independent clock kept offline. */
export function withOwnPeriodReading(own: DayPeriod[], resolved: DayPeriod[], period: DayPeriod, field: "odometerStart" | "odometerEnd", value: string): DayPeriod[] {
  const index = resolved.filter((p) => p.kind === period.kind).findIndex((p) => p.id === period.id);
  const original = own.find((p) => p.id === period.id) || own.filter((p) => p.kind === period.kind)[index];
  return original
    ? own.map((p) => p === original ? { ...p, [field]: value } : p)
    : [...own, { ...period, [field]: value }];
}
