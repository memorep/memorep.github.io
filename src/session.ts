import type { Line, Session } from './types';

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function newSession(lines: Line[]): Session {
  const queue = shuffle(lines.map(l => l.id));
  return { phase: 'main', queue, index: 0, failed: [], mainTotal: queue.length, startedAt: Date.now() };
}

/**
 * After a re-import some lines may be gone and new ones may exist.
 * Drop the missing ones from the remaining queue and mix new ones in.
 */
export function reconcile(session: Session, lines: Line[]): Session {
  const ids = new Set(lines.map(l => l.id));
  const done = session.queue.slice(0, session.index);
  const remaining = session.queue.slice(session.index).filter(id => ids.has(id));
  let fresh: string[] = [];
  if (session.phase === 'main') {
    const known = new Set(session.queue);
    fresh = lines.map(l => l.id).filter(id => !known.has(id));
  }
  const queue = [...done, ...shuffle([...remaining, ...fresh])];
  return {
    ...session,
    queue,
    failed: session.failed.filter(id => ids.has(id)),
    mainTotal: session.phase === 'main' ? queue.length : session.mainTotal,
  };
}

/** Records the result of the current line and moves on. Returns null when the session is complete. */
export function advance(session: Session, failed: boolean, retry: boolean): Session | null {
  const s: Session = { ...session, failed: [...session.failed] };
  const id = s.queue[s.index];
  if (failed && s.phase === 'main' && !s.failed.includes(id)) s.failed.push(id);
  s.index++;
  if (s.index < s.queue.length) return s;
  if (retry && s.phase === 'main' && s.failed.length) {
    return { ...s, phase: 'retry', queue: shuffle(s.failed), index: 0 };
  }
  return null;
}

export function currentLineId(s: Session): string | undefined {
  return s.queue[s.index];
}
