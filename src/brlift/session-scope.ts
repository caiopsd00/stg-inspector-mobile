import { useOperations } from "./state";

export function getSessionScope() {
  const { user, databaseId } = useOperations.getState();
  return { actorId: user?.id, databaseId };
}

export type SessionScope = ReturnType<typeof getSessionScope>;

export function sessionIsCurrent(scope: SessionScope) {
  const current = getSessionScope();
  return scope.actorId === current.actorId && scope.databaseId === current.databaseId;
}

export function assertCurrentSession(scope: SessionScope) {
  if (!sessionIsCurrent(scope))
    throw Error("A sessão mudou. Seus dados locais foram preservados.");
}
