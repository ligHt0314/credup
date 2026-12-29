import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CreditReportImportSchema,
  type CreditReportImport,
  type PersonaId,
  type PersonaSummary,
} from "@credup/shared-types";

export interface PersonaFixture {
  id: PersonaId;
  name: string;
  shortLabel: string;
  focusTag: string;
  summary: string;
  report: CreditReportImport;
}

const PERSONA_FILES = [
  "ntc-beginner.json",
  "utilization-trapped.json",
  "delinquency-recovery.json",
  "report-error.json",
];

function resolvePersonasDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, "../../../../../fixtures/personas"),
    path.resolve(here, "../../../../fixtures/personas"),
    path.resolve(process.cwd(), "fixtures/personas"),
    path.resolve(process.cwd(), "../../fixtures/personas"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(`Could not locate fixtures/personas directory. Checked: ${candidates.join(", ")}`);
}

let cachedPersonas: PersonaFixture[] | null = null;

export function loadAllPersonas(): PersonaFixture[] {
  if (cachedPersonas) return cachedPersonas;
  const dir = resolvePersonasDir();
  cachedPersonas = PERSONA_FILES.map((fileName) => {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, fileName), "utf-8"));
    const validatedReport = CreditReportImportSchema.parse(raw.report);
    return {
      id: raw.id as PersonaId,
      name: raw.name as string,
      shortLabel: raw.shortLabel as string,
      focusTag: raw.focusTag as string,
      summary: raw.summary as string,
      report: validatedReport,
    };
  });
  return cachedPersonas;
}

export function listPersonaSummaries(): PersonaSummary[] {
  return loadAllPersonas().map((p) => ({
    id: p.id,
    name: p.name,
    shortLabel: p.shortLabel,
    summary: p.summary,
    reportedScore: p.report.reportedScore ?? null,
    accountCount: p.report.accounts.length,
    focusTag: p.focusTag,
  }));
}

export function getPersonaFixture(personaId: PersonaId): PersonaFixture | undefined {
  return loadAllPersonas().find((p) => p.id === personaId);
}
