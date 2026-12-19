import type { Entry } from '@/contracts/domain';
import { finalizationIssues } from '@/contracts/shared/finalization-issues';
export type FormIssue = { key: string; section: string; message: string; path?: string[] };
export function reportIssues(entry: Entry): FormIssue[] {
  return finalizationIssues(entry).map((issue) => ({ ...issue, section: issue.path[0] || 'number' }));
}
