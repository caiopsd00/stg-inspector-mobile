import type { Inspection } from '@/features/inspections/domain/types';
import type { LocalEntry } from './state';
import { finalizationIssues } from '@/contracts/shared/finalization-issues';
import { normalizeInspectionResult } from '@/contracts/shared/inspection-template';
export type InspectionIssue = { key: string; message: string; target: 'details' | 'checklist' | 'signature'; section: string; path: string[] };
export function inspectionIssues(inspection: Inspection, meta: Partial<LocalEntry>): InspectionIssue[] {
  const entry = { id: inspection.id, kind: 'inspections' as const, number: inspection.documentFields['000'] || '', clientId: meta.clientId || null, technicianId: meta.technicianId || null, equipmentId: meta.equipmentId || null, date: meta.date || '', status: inspection.finalizedAt ? 'finalized' as const : 'draft' as const, version: meta.version || 0, createdAt: inspection.createdAt, updatedAt: inspection.updatedAt, payload: { ...inspection, documentFields: { ...inspection.documentFields, '011': normalizeInspectionResult(inspection.documentFields['011'] || '') } } };
  return finalizationIssues(entry).map((issue) => ({ ...issue, key: issue.key === 'number' ? '000' : issue.key.replace(/^document\./, ''), section: issue.path[0] || 'number', target: issue.path[0] === 'B' ? 'checklist' : issue.path[0] === 'C' ? 'signature' : 'details' }));
}
