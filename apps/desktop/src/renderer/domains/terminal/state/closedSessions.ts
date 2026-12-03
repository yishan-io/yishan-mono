const MEMORY_MS = 5_000;

const forgetAtById = new Map<string, number>();

/** Remembers for a moment that the user closed this session, so a late "created" event does not bring it back. */
export function rememberClosedSession(id: string): void {
  const now = Date.now();
  for (const [closedId, forgetAt] of forgetAtById) {
    if (now > forgetAt) forgetAtById.delete(closedId);
  }
  forgetAtById.set(id, now + MEMORY_MS);
}

/** Whether the user just closed this session. Answers yes once: a session is created once. */
export function takeClosedSession(id: string): boolean {
  const forgetAt = forgetAtById.get(id);
  forgetAtById.delete(id);
  return forgetAt !== undefined && Date.now() <= forgetAt;
}

export function resetClosedSessionsForTests(): void {
  forgetAtById.clear();
}
