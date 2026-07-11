import 'dotenv/config';
import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import { createInterviewSession, getSession, markDisqualified, resetSession } from './store/sessionStore.js';
import {
  evaluateAnswer,
  generateFinalEvaluation,
  generateInitialQuestion,
  generateNextQuestion,
  generateTrapQuestion
} from './services/agents.js';
import { readResults, saveInterviewResult } from './services/localResultsStore.js';
import { connectDB } from './config/db.js';
import authRouter from './routes/auth.js';
import profileRouter from './routes/profile.js';

const PORT = Number(process.env.PORT || 4000);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

connectDB();

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN, credentials: true }));
app.use(express.json({ limit: '1mb' }));

app.use('/api/auth', authRouter);
app.use('/api/profile', profileRouter);

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: CLIENT_ORIGIN,
    methods: ['GET', 'POST'],
    credentials: true
  },
  transports: ['websocket', 'polling']
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'synthora-orchestrator',
    groqConfigured: Boolean(process.env.GROQ_API_KEY),
    time: new Date().toISOString()
  });
});

app.get('/api/sessions/:id', (req, res) => {
  const session = getSession(req.params.id);
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }
  return res.json({ session });
});

app.get('/api/results', async (_req, res) => {
  try {
    const results = await readResults();
    res.json({ results });
  } catch (error) {
    res.status(500).json({ error: 'Unable to read local results' });
  }
});

io.on('connection', (socket) => {
  socket.emit('connected', {
    socketId: socket.id,
    serverTime: Date.now()
  });

  socket.on('ping_check', (payload = {}, ack) => {
    const response = {
      clientSentAt: payload.clientSentAt || Date.now(),
      serverTime: Date.now()
    };
    if (typeof ack === 'function') {
      ack(response);
    } else {
      socket.emit('pong_check', response);
    }
  });

  socket.on('start_interview', async (payload = {}, ack) => {
    try {
      const session = createInterviewSession(socket.id, {
        role: payload.role || 'Full-Stack Developer',
        userId: payload.userId || null
      });

      socket.join(session.id);
      socket.emit('session_started', publicSession(session));

      const question = await generateInitialQuestion(session);
      dispatchQuestion(socket, session, question);

      if (typeof ack === 'function') {
        ack({ ok: true, sessionId: session.id });
      }
    } catch (error) {
      handleSocketError(socket, error, 'Unable to start interview');
      if (typeof ack === 'function') {
        ack({ ok: false, error: error.message });
      }
    }
  });

  socket.on('submit_answer', async (payload = {}, ack) => {
    const session = getSession(payload.sessionId || socket.id);
    if (!session || session.status !== 'active') {
      const message = 'No active interview session found';
      socket.emit('session_error', { message });
      if (typeof ack === 'function') ack({ ok: false, error: message });
      return;
    }

    try {
      const transcript = String(payload.transcript || '').trim();
      if (!transcript) {
        socket.emit('answer_rejected', {
          message: 'No speech transcript was captured. Please answer the question aloud.'
        });
        if (typeof ack === 'function') ack({ ok: false, error: 'Empty transcript' });
        return;
      }

      if (payload.visualMetrics) {
        session.visualMetrics = normalizeVisualMetrics(payload.visualMetrics);
      }

      const result = await evaluateAnswer(session, transcript);
      socket.emit('evaluation_result', {
        session: publicSession(session),
        result
      });

      if (session.status !== 'active') {
        await attachFinalEvaluation(session);
        await persistSessionResult(session);
        socket.emit('interview_complete', {
          session: publicSession(session),
          summary: buildCompletionSummary(session)
        });
        if (typeof ack === 'function') ack({ ok: true, complete: true });
        return;
      }

      const nextQuestion = result.trapKeyword
        ? await generateTrapQuestion(session, result.trapKeyword, transcript)
        : await generateNextQuestion(session, result);

      if (!nextQuestion || session.status !== 'active') {
        await attachFinalEvaluation(session);
        await persistSessionResult(session);
        socket.emit('interview_complete', {
          session: publicSession(session),
          summary: buildCompletionSummary(session)
        });
        if (typeof ack === 'function') ack({ ok: true, complete: true });
        return;
      }

      dispatchQuestion(socket, session, nextQuestion);
      if (typeof ack === 'function') ack({ ok: true });
    } catch (error) {
      handleSocketError(socket, error, 'Unable to evaluate answer');
      if (typeof ack === 'function') ack({ ok: false, error: error.message });
    }
  });

  socket.on('proctor_violation', (payload = {}) => {
    const session = getSession(payload.sessionId || socket.id);
    if (!session) return;

    session.violations = Math.max(Number(payload.violations || 0), session.violations + 1);
    session.history.push({
      type: 'proctor_violation',
      reason: payload.reason || 'unknown',
      at: new Date().toISOString()
    });

    if (session.violations >= 2) {
      markDisqualified(session.id, payload.reason || 'proctoring threshold exceeded');
      attachFinalEvaluation(session)
        .then(() => persistSessionResult(session))
        .catch((error) => {
        console.error('Unable to persist disqualified session:', error);
      });
      io.to(session.id).emit('session_terminated', {
        reason: 'Proctoring threshold exceeded',
        session: publicSession(session)
      });
    } else {
      io.to(session.id).emit('violation_warning', {
        violations: session.violations,
        maxViolations: 2,
        reason: payload.reason || 'proctoring event'
      });
    }
  });

  socket.on('reset_interview', () => {
    resetSession(socket.id);
    socket.emit('session_reset');
  });
});

function dispatchQuestion(socket, session, question) {
  session.currentQuestion = question;
  session.history.push({
    type: 'question',
    index: session.currentQuestionIndex,
    pillar: session.currentPillar,
    question,
    at: new Date().toISOString()
  });

  socket.emit('play_question', {
    session: publicSession(session),
    question
  });
}

function publicSession(session) {
  return {
    id: session.id,
    status: session.status,
    role: session.role,
    currentQuestionIndex: session.currentQuestionIndex,
    maxQuestions: session.maxQuestions,
    currentPillar: session.currentPillar,
    metadataKeywords: session.metadataKeywords,
    violations: session.violations,
    visualMetrics: session.visualMetrics,
    finalEvaluation: session.finalEvaluation,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt
  };
}

function buildCompletionSummary(session) {
  const answers = session.history.filter((entry) => entry.type === 'answer');
  const averageScore = answers.length
    ? Math.round(answers.reduce((sum, item) => sum + Number(item.evaluation?.score || 0), 0) / answers.length)
    : 0;
  const visualScore = Number(session.visualMetrics?.readinessScore || 0);
  const finalScore = Math.round(averageScore * 0.78 + visualScore * 0.22);

  return {
    answered: answers.length,
    averageScore,
    visualScore,
    finalScore,
    visualLabel: session.visualMetrics?.label || 'Not measured',
    finalEvaluation: session.finalEvaluation || null,
    keywords: [...new Set(session.metadataKeywords)].slice(0, 12),
    status: session.status
  };
}

async function attachFinalEvaluation(session) {
  if (session.finalEvaluation) return session.finalEvaluation;
  session.finalEvaluation = await generateFinalEvaluation(session, session.visualMetrics?.readinessScore || 0);
  return session.finalEvaluation;
}

async function persistSessionResult(session) {
  const summary = buildCompletionSummary(session);
  await saveInterviewResult({
    id: session.externalId,
    socketId: session.socketId,
    role: session.role,
    status: session.status,
    createdAt: session.createdAt,
    completedAt: new Date().toISOString(),
    disqualificationReason: session.disqualificationReason || null,
    summary,
    finalEvaluation: session.finalEvaluation,
    visualMetrics: session.visualMetrics,
    answers: session.history
      .filter((entry) => entry.type === 'answer')
      .map((entry) => ({
        index: entry.index,
        pillar: entry.pillar,
        transcript: entry.transcript,
        evaluation: entry.evaluation,
        trapKeyword: entry.trapKeyword,
        at: entry.at
      }))
  });
}

function normalizeVisualMetrics(value) {
  const readinessScore = clamp(Number(value.readinessScore || 0), 0, 100);
  return {
    samples: Math.max(0, Number(value.samples || 0)),
    faceVisibleRatio: clamp(Number(value.faceVisibleRatio || 0), 0, 1),
    averageBrightness: clamp(Number(value.averageBrightness || 0), 0, 255),
    stability: clamp(Number(value.stability || 0), 0, 100),
    readinessScore,
    label: String(value.label || labelVisualReadiness(readinessScore))
  };
}

function labelVisualReadiness(score) {
  if (score >= 78) return 'Confident and prepared';
  if (score >= 58) return 'Moderately prepared';
  if (score > 0) return 'Needs confidence';
  return 'Not measured';
}

function clamp(value, min, max) {
  if (Number.isNaN(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function handleSocketError(socket, error, fallbackMessage) {
  const message = error instanceof Error ? error.message : fallbackMessage;
  console.error(`[socket:${socket.id}] ${fallbackMessage}`, error);
  socket.emit('session_error', {
    message: message || fallbackMessage
  });
}

server.listen(PORT, () => {
  console.log(`Synthora orchestrator listening on http://localhost:${PORT}`);
});
