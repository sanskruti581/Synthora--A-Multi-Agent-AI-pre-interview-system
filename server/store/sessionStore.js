import crypto from 'crypto';

const sessions = new Map();

export const DOMAIN_PILLARS = [
  'Frontend Engineering',
  'Backend Engines & APIs',
  'Database Systems',
  'Web Security'
];

export function createInterviewSession(socketId, options = {}) {
  const id = socketId;
  const now = new Date().toISOString();
  const session = {
    id,
    externalId: crypto.randomUUID(),
    socketId,
    role: options.role || 'Full-Stack Developer',
    userId: options.userId || null,
    status: 'active',
    currentQuestionIndex: 0,
    maxQuestions: 6,
    history: [],
    currentPillar: DOMAIN_PILLARS[0],
    metadataKeywords: [],
    pendingTrapKeyword: null,
    violations: 0,
    visualMetrics: {
      samples: 0,
      faceVisibleRatio: 0,
      averageBrightness: 0,
      stability: 0,
      readinessScore: 0,
      label: 'Not measured'
    },
    createdAt: now,
    updatedAt: now
  };
  sessions.set(id, session);
  return session;
}

export function getSession(id) {
  return sessions.get(id);
}

export function updateSession(session) {
  session.updatedAt = new Date().toISOString();
  sessions.set(session.id, session);
  return session;
}

export function markDisqualified(id, reason) {
  const session = sessions.get(id);
  if (!session) return null;
  session.status = 'disqualified';
  session.disqualificationReason = reason;
  updateSession(session);
  return session;
}

export function markCompleted(session) {
  session.status = 'completed';
  updateSession(session);
  return session;
}

export function resetSession(id) {
  sessions.delete(id);
}
