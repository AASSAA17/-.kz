export function createSession(tasks) {
  return { currentId: tasks[0]?.id ?? null, startedAt: null, spent: [], completed: [] };
}

export function stageElapsed(session, id, now) {
  const recorded = session.spent.find((item) => item.id === id)?.ms || 0;
  return recorded + (session.currentId === id && session.startedAt !== null ? Math.max(0, now - session.startedAt) : 0);
}

export function pauseSession(session, now) {
  if (session.startedAt === null || session.currentId === null) return session;
  const ms = stageElapsed(session, session.currentId, now);
  return { ...session, startedAt: null, spent: [...session.spent.filter((item) => item.id !== session.currentId), { id: session.currentId, ms }] };
}

export function sessionAction(session, action, tasks) {
  const now = action.now;
  if (!Number.isFinite(now)) return session;
  if (action.type === "reset") return createSession(tasks);
  if (action.type === "pause") return pauseSession(session, now);
  if (action.type === "start") return session.currentId && session.startedAt === null ? { ...session, startedAt: now } : session;
  if (action.type === "select") return tasks.some((task) => task.id === action.id) ? { ...pauseSession(session, now), currentId: action.id } : session;
  if (action.type === "finish" && session.currentId !== null) {
    const paused = pauseSession(session, now);
    const completed = [...new Set([...paused.completed, session.currentId])];
    const index = tasks.findIndex((task) => task.id === session.currentId);
    const following = tasks.slice(index + 1).find((task) => !completed.includes(task.id)) || tasks.find((task) => !completed.includes(task.id));
    return { ...paused, completed, currentId: following?.id ?? null };
  }
  return session;
}

export function formatStopwatch(ms) {
  const seconds = Math.floor(Math.max(0, Number.isFinite(ms) ? ms : 0) / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60].map((part) => String(part).padStart(2, "0")).join(":");
}
