import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

export const AccordionParent = createContext<string[]>([]);
const Context = createContext<{ active: string[]; reveal: (path: string[]) => void } | null>(null);
export const useMobileAccordion = () => useContext(Context);
export const useMobileAccordionPath = () => useContext(AccordionParent);
export const isAccordionPathOpen = (active: string[], path: string[]) => path.length > 0 && path.every((part, index) => active[index] === part);
export const toggleAccordionPath = (active: string[], path: string[]) => isAccordionPathOpen(active, path) ? path.slice(0, -1) : path;

// Only the active branch is open. UI state is never persisted with the record.
export function MobileAccordion({ children, active, onChange }: { children: ReactNode; active?: string[]; onChange?: (path: string[]) => void }) {
  const [local, setLocal] = useState<string[]>([]);
  const value = useMemo(() => ({ active: active ?? local, reveal: onChange ?? setLocal }), [active, local, onChange]);
  return <Context.Provider value={value}><AccordionParent.Provider value={[]}>{children}</AccordionParent.Provider></Context.Provider>;
}
