import type { Entry } from '@/contracts/domain';
import { finalizationIssues } from './finalizationIssues';
export type FormIssue = { key: string; section: string; message: string; path?: string[] };
export const issueFor = (issues: FormIssue[], key: string) => issues.find((issue) => issue.key === key)?.message;
export function reportIssues(entry: Entry): FormIssue[] {
  return finalizationIssues(entry).map((issue) => ({ ...issue, section: issue.path[0] || 'number' }));
}
