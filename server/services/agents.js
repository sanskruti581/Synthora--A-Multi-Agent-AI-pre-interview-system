import { DOMAIN_PILLARS, markCompleted, updateSession } from '../store/sessionStore.js';
import CandidateProfile from '../models/CandidateProfile.js';
import { askGroq, isGroqConfigured, MODELS } from './groqClient.js';
import { retrieveCandidateContext } from './vectorSearchService.js';

const TRAP_KEYWORDS = [
  'jwt',
  'redis',
  'websocket',
  'websockets',
  'oauth',
  'csrf',
  'xss',
  'sql injection',
  'indexing',
  'transactions',
  'caching',
  'rate limiting',
  'queues',
  'docker',
  'kubernetes',
  'load balancer',
  'normalization',
  'denormalization',
  'react',
  'hooks',
  'node',
  'express'
];

const QUESTION_BANK = {
  'Frontend Engineering': [
    'What is the MERN stack, and what role does each technology play in a full-stack application?',
    'What is the difference between HTML, CSS, and JavaScript in a web page?',
    'What is React, and why do developers use components?'
  ],
  'Backend Engines & APIs': [
    'What is an API, and how does a frontend application communicate with a backend API?',
    'What is DNS, and what happens when a user enters a website URL in the browser?',
    'What is the difference between GET and POST requests?'
  ],
  'Database Systems': [
    'What is the difference between SQL and NoSQL databases?',
    'What is MongoDB, and why is it commonly used in MERN applications?',
    'What is a database index, and why can it make queries faster?'
  ],
  'Web Security': [
    'What is authentication, and how is it different from authorization?',
    'What is JWT, and why is it used in web applications?',
    'What are XSS and CSRF in simple terms?'
  ]
};

export async function generateInitialQuestion(session) {
  session.currentQuestionIndex = 1;
  session.currentPillar = DOMAIN_PILLARS[0];
  updateSession(session);
  return generateQuestionWithFallback(session, 'initial');
}

async function buildInterviewContext(session) {
  const context = {
    candidateProfile: null,
    retrievedResumeContext: [],
    targetRole: session.role || 'Full-Stack Developer'
  };

  try {
    const profile = await CandidateProfile.findOne({ userId: session.userId }).lean();
    context.candidateProfile = profile;
  } catch (error) {
    console.warn('[agents] MongoDB profile lookup failed for interview context:', error.message);
  }

  if (context.candidateProfile) {
    try {
      context.retrievedResumeContext = await retrieveCandidateContext(
        context.candidateProfile._id,
        context.targetRole
      );
    } catch (error) {
      console.warn('[agents] Vector context retrieval failed:', error.message);
    }
  }

  return context;
}

export async function generateNextQuestion(session, evaluation) {
  if (session.currentQuestionIndex >= session.maxQuestions) {
    markCompleted(session);
    return null;
  }

  session.currentQuestionIndex += 1;
  const pillarIndex = (session.currentQuestionIndex - 1) % DOMAIN_PILLARS.length;
  session.currentPillar = DOMAIN_PILLARS[pillarIndex];
  session.pendingTrapKeyword = null;
  updateSession(session);

  return generateQuestionWithFallback(session, 'normal', evaluation);
}

export async function generateTrapQuestion(session, keyword, transcript) {
  if (session.currentQuestionIndex >= session.maxQuestions) {
    markCompleted(session);
    return null;
  }

  session.currentQuestionIndex += 1;
  session.pendingTrapKeyword = keyword;
  updateSession(session);

  if (!isGroqConfigured()) {
    return `You mentioned ${keyword}. Can you explain it in simple terms and give one practical example of where it is used?`;
  }

  const prompt = [
    {
      role: 'system',
      content:
        'You are Agent 3, a full-stack interviewer. Generate exactly one concise verbal counter-question that tests whether the candidate truly understands the keyword. Keep it beginner-to-intermediate, do not ask for code, and do not include preamble.'
    },
    {
      role: 'user',
      content: JSON.stringify({
        role: session.role,
        pillar: session.currentPillar,
        keyword,
        candidateTranscript: transcript
      })
    }
  ];

  return askGroq({ model: MODELS.fast, messages: prompt, temperature: 0.35 });
}

export async function evaluateAnswer(session, transcript) {
  const detectedKeywords = extractKeywords(transcript);
  for (const keyword of detectedKeywords) {
    if (!session.metadataKeywords.includes(keyword)) {
      session.metadataKeywords.push(keyword);
    }
  }

  const evaluation = isGroqConfigured()
    ? await evaluateWithGroq(session, transcript, detectedKeywords)
    : localEvaluation(transcript, detectedKeywords);

  const trapKeyword = chooseTrapKeyword(session, detectedKeywords, evaluation);
  const record = {
    type: 'answer',
    index: session.currentQuestionIndex,
    pillar: session.currentPillar,
    transcript,
    evaluation,
    trapKeyword,
    at: new Date().toISOString()
  };

  session.history.push(record);
  updateSession(session);

  return {
    ...evaluation,
    detectedKeywords,
    trapKeyword
  };
}

export async function generateFinalEvaluation(session, visualScore = 0) {
  const answers = session.history.filter((entry) => entry.type === 'answer');
  const averageScore = answers.length
    ? Math.round(answers.reduce((sum, item) => sum + Number(item.evaluation?.score || 0), 0) / answers.length)
    : 0;
  const overallScore = Math.round(averageScore * 0.78 + Number(visualScore || 0) * 0.22);

  if (!isGroqConfigured()) {
    return buildLocalFinalEvaluation(session, answers, overallScore);
  }

  const prompt = [
    {
      role: 'system',
      content:
        'You are Synthora final evaluation agent. Return valid JSON only. Shape: overallScore number, domain string, strengths string[], weaknesses string[], corrections array of {question,userAnswer,correctAnswerExplanation}, suggestions string[]. Be specific, fair, concise, and educational. Use the candidate answers and evaluator notes. Do not invent details that are not supported by the transcript.'
    },
    {
      role: 'user',
      content: JSON.stringify({
        domain: session.role,
        computedOverallScore: overallScore,
        visualReadiness: session.visualMetrics,
        answers: answers.map((entry) => ({
          question: findQuestionForAnswer(session, entry.index),
          pillar: entry.pillar,
          userAnswer: entry.transcript,
          evaluation: entry.evaluation,
          trapKeyword: entry.trapKeyword
        }))
      })
    }
  ];

  try {
    const content = await askGroq({
      model: MODELS.structural,
      messages: prompt,
      temperature: 0.18,
      json: true
    });
    const parsed = tryParseJson(content);
    return normalizeFinalEvaluation(parsed, session.role, overallScore);
  } catch (error) {
    console.error('Groq final evaluation failed, using local final evaluator:', error.message);
    return buildLocalFinalEvaluation(session, answers, overallScore);
  }
}

async function generateQuestionWithFallback(session, mode, evaluation = null) {
  if (!isGroqConfigured()) {
    const lastAnswer = getLastAnswer(session);
    if (mode === 'normal' && lastAnswer && !isNonAnswerTranscript(lastAnswer.transcript)) {
      return buildLinkedFallbackQuestion(session, lastAnswer, evaluation);
    }
    const questions = QUESTION_BANK[session.currentPillar] || QUESTION_BANK[DOMAIN_PILLARS[0]];
    return questions[(session.currentQuestionIndex - 1) % questions.length];
  }

  const context = await buildInterviewContext(session);
  const lastAnswer = getLastAnswer(session);
  const previousAnswer = lastAnswer && !isNonAnswerTranscript(lastAnswer.transcript) ? lastAnswer.transcript : null;
  const prompt = [
    {
      role: 'system',
      content:
        'You are Agent 2, a technical interviewer for Synthora. Produce exactly one clean, beginner-to-intermediate spoken interview question for a Full-Stack Developer candidate. Use the candidate profile and retrieved resume context whenever available to personalize the question around their skills, projects, experience, missing skills, and target role. The question must test fundamentals first, such as MERN stack, DNS, HTTP, APIs, React basics, Node.js, Express, MongoDB, authentication, JWT, or web security. When prior answer context exists, make the next question feel connected to what the candidate just said, while still moving the interview forward. Do not ask the candidate to write code. Do not include code blocks, markdown, lists, scenario paragraphs, or preamble. Keep it short and natural.'
    },
    {
      role: 'user',
      content: JSON.stringify({
        mode,
        role: session.role,
        pillar: session.currentPillar,
        questionNumber: session.currentQuestionIndex,
        maxQuestions: session.maxQuestions,
        priorEvaluation: evaluation,
        previousQuestion: getPreviousQuestion(session),
        previousAnswer: getLastAnswer(session)?.transcript || null,
        knownKeywords: session.metadataKeywords,
        syllabusPillars: DOMAIN_PILLARS,
        interviewContext: {
          candidateProfile: context.candidateProfile ? {
            targetRole: context.candidateProfile.targetRole,
            professionalSummary: context.candidateProfile.professionalSummary,
            skills: context.candidateProfile.skills || [],
            projects: (context.candidateProfile.projects || []).slice(0, 3),
            experience: (context.candidateProfile.experience || []).slice(0, 3),
            strengths: context.candidateProfile.strengths || [],
            weaknesses: context.candidateProfile.weaknesses || [],
            missingSkills: context.candidateProfile.missingSkills || []
          } : null,
          retrievedResumeContext: context.retrievedResumeContext.slice(0, 5),
          targetRole: context.targetRole
        }
      })
    }
  ];

  return askGroq({ model: MODELS.fast, messages: prompt, temperature: 0.45 });
}

async function evaluateWithGroq(session, transcript, detectedKeywords) {
  const prompt = [
    {
      role: 'system',
      content:
        'You are Agent 4, a strict evaluator. Return valid JSON only with keys score, verdict, correctness, depth, risks, followUpSignal, extractedKeywords. score is 0-100. extractedKeywords should include high-value engineering keywords only.'
    },
    {
      role: 'user',
      content: JSON.stringify({
        role: session.role,
        pillar: session.currentPillar,
        question: session.currentQuestion,
        transcript,
        locallyDetectedKeywords: detectedKeywords
      })
    }
  ];

  try {
    const content = await askGroq({
      model: MODELS.structural,
      messages: prompt,
      temperature: 0.15,
      json: true
    });
    const parsed = tryParseJson(content);
    const extracted = Array.isArray(parsed.extractedKeywords) ? parsed.extractedKeywords : [];
    for (const keyword of extracted.map((item) => String(item).toLowerCase())) {
      if (keyword && !session.metadataKeywords.includes(keyword)) {
        session.metadataKeywords.push(keyword);
      }
    }
    return normalizeEvaluation(parsed);
  } catch (error) {
    console.error('Groq evaluation failed, using local evaluator:', error.message);
    return localEvaluation(transcript, detectedKeywords);
  }
}

function localEvaluation(transcript, detectedKeywords) {
  const words = transcript.split(/\s+/).filter(Boolean);
  const score = Math.max(35, Math.min(86, 40 + detectedKeywords.length * 7 + Math.floor(words.length / 8)));
  return normalizeEvaluation({
    score,
    verdict: score >= 70 ? 'Solid technical signal' : 'Needs more implementation detail',
    correctness: score >= 70 ? 'The answer covers relevant implementation concerns.' : 'The answer is directionally useful but shallow.',
    depth: detectedKeywords.length ? 'Mentions concrete systems concepts.' : 'Limited concrete terminology detected.',
    risks: words.length < 35 ? ['Answer may be too brief for confident evaluation.'] : [],
    followUpSignal: detectedKeywords.length ? 'probe_keyword_depth' : 'continue_syllabus',
    extractedKeywords: detectedKeywords
  });
}

function normalizeEvaluation(value) {
  return {
    score: clamp(Number(value.score || 0), 0, 100),
    verdict: String(value.verdict || 'Evaluation recorded'),
    correctness: String(value.correctness || 'No correctness note provided'),
    depth: String(value.depth || 'No depth note provided'),
    risks: Array.isArray(value.risks) ? value.risks.map(String).slice(0, 4) : [],
    followUpSignal: String(value.followUpSignal || 'continue_syllabus'),
    extractedKeywords: Array.isArray(value.extractedKeywords)
      ? value.extractedKeywords.map((item) => String(item).toLowerCase()).slice(0, 10)
      : []
  };
}

function extractKeywords(transcript) {
  const text = transcript.toLowerCase();
  return TRAP_KEYWORDS.filter((keyword) => text.includes(keyword));
}

function chooseTrapKeyword(session, detectedKeywords, evaluation) {
  const alreadyTrapped = new Set(
    session.history.filter((item) => item.trapKeyword).map((item) => item.trapKeyword)
  );
  const candidates = [...detectedKeywords, ...(evaluation.extractedKeywords || [])]
    .map((item) => String(item).toLowerCase())
    .filter((item) => TRAP_KEYWORDS.includes(item) && !alreadyTrapped.has(item));

  if (!candidates.length) return null;
  if (session.pendingTrapKeyword) return null;
  return candidates[0];
}

function getLastAnswer(session) {
  return [...session.history].reverse().find((entry) => entry.type === 'answer') || null;
}

function getPreviousQuestion(session) {
  return [...session.history].reverse().find((entry) => entry.type === 'question')?.question || null;
}

function isNonAnswerTranscript(transcript) {
  if (!transcript) return true;
  const normalized = transcript.trim().toLowerCase();
  return ['i don\'t know', 'dont know', 'i am not sure', 'i have no idea', 'no idea', 'i am not aware', 'not aware', 'i don\'t have any idea'].includes(normalized);
}

function buildLinkedFallbackQuestion(session, lastAnswer, evaluation) {
  const keyword = lastAnswer.trapKeyword || evaluation?.detectedKeywords?.[0] || session.metadataKeywords.at(-1);
  const pillar = session.currentPillar;

  if (keyword) {
    return `You mentioned ${keyword}. How does that connect to ${pillar} in a real full-stack application?`;
  }

  if (pillar === 'Backend Engines & APIs') {
    return 'Based on your previous answer, how would the frontend send data to the backend API?';
  }
  if (pillar === 'Database Systems') {
    return 'Based on your previous answer, what kind of data would you store in the database, and why?';
  }
  if (pillar === 'Web Security') {
    return 'Based on your previous answer, what security risk should a full-stack developer be careful about?';
  }
  return 'Can you extend your previous answer with one practical full-stack example?';
}

function buildLocalFinalEvaluation(session, answers, overallScore) {
  const strongAnswers = answers.filter((entry) => Number(entry.evaluation?.score || 0) >= 70);
  const weakAnswers = answers.filter((entry) => Number(entry.evaluation?.score || 0) < 70);
  const keywords = [...new Set(session.metadataKeywords)].slice(0, 6);

  return normalizeFinalEvaluation(
    {
      overallScore,
      domain: session.role,
      strengths: strongAnswers.length
        ? strongAnswers.slice(0, 3).map((entry) => `Clear understanding in ${entry.pillar}`)
        : ['Completed the interview flow and attempted the core full-stack questions'],
      weaknesses: weakAnswers.length
        ? weakAnswers.slice(0, 3).map((entry) => entry.evaluation?.depth || `Needs stronger explanation in ${entry.pillar}`)
        : ['Can improve by adding more production examples and trade-offs'],
      corrections: weakAnswers.slice(0, 3).map((entry) => ({
        question: findQuestionForAnswer(session, entry.index),
        userAnswer: entry.transcript,
        correctAnswerExplanation:
          'A stronger answer should define the concept clearly, explain where it is used in a full-stack application, and mention one practical example or trade-off.'
      })),
      suggestions: keywords.length
        ? keywords.map((keyword) => `Review ${keyword} with one real implementation example.`).slice(0, 4)
        : ['Review MERN fundamentals, DNS, REST APIs, MongoDB basics, JWT, and common web security concepts.']
    },
    session.role,
    overallScore
  );
}

function normalizeFinalEvaluation(value, domain, fallbackScore) {
  return {
    overallScore: clamp(Number(value.overallScore ?? fallbackScore), 0, 100),
    domain: String(value.domain || domain || 'Full-Stack Developer'),
    strengths: normalizeStringArray(value.strengths, ['Shows baseline full-stack understanding']).slice(0, 5),
    weaknesses: normalizeStringArray(value.weaknesses, ['Needs more detailed technical explanations']).slice(0, 5),
    corrections: Array.isArray(value.corrections)
      ? value.corrections.slice(0, 4).map((item) => ({
          question: String(item.question || 'Interview question'),
          userAnswer: String(item.userAnswer || 'No answer captured'),
          correctAnswerExplanation: String(
            item.correctAnswerExplanation ||
              'A complete answer should define the concept, explain why it matters, and include a practical example.'
          )
        }))
      : [],
    suggestions: normalizeStringArray(value.suggestions, [
      'Practice explaining each concept with definition, use case, and example.'
    ]).slice(0, 5)
  };
}

function normalizeStringArray(value, fallback) {
  if (!Array.isArray(value)) return fallback;
  const clean = value.map((item) => String(item).trim()).filter(Boolean);
  return clean.length ? clean : fallback;
}

function tryParseJson(value) {
  if (typeof value !== 'string') {
    throw new Error('Invalid response type for JSON parsing');
  }

  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error('Empty JSON response');
  }

  try {
    return JSON.parse(trimmed);
  } catch (error) {
    const match = trimmed.match(/^(\s*\{[\s\S]*\})(?:\s|\n)*$/);
    if (match) {
      try {
        return JSON.parse(match[1]);
      } catch {
        // fall through to fallback below
      }
    }
    throw new Error(`Unable to parse JSON response: ${error.message}`);
  }
}

function findQuestionForAnswer(session, index) {
  return session.history.find((entry) => entry.type === 'question' && entry.index === index)?.question || 'Question not recorded';
}

function clamp(value, min, max) {
  if (Number.isNaN(value)) return min;
  return Math.max(min, Math.min(max, value));
}
