import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Activity,
  AlertTriangle,
  Blocks,
  Camera,
  ChevronDown,
  CheckCircle2,
  Database,
  Eye,
  Gauge,
  Lock,
  Mic,
  MonitorUp,
  Play,
  Radio,
  Radar,
  Server,
  ShieldAlert,
  ScanFace,
  Sparkles,
  Terminal,
  Wifi,
  XCircle
} from 'lucide-react';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:4000';
const MAX_VIOLATIONS = 2;
const ANSWER_SILENCE_MS = 7000;

const tracks = [
  {
    title: 'Full-Stack Developer',
    status: 'Operational',
    active: true,
    icon: Blocks,
    detail: 'React, Node, APIs, databases, security, and realtime systems.'
  },
  {
    title: 'Data Engineer',
    status: 'Soon',
    active: false,
    icon: Database,
    detail: 'Pipelines, orchestration, warehouses, and reliability.'
  },
  {
    title: 'DevOps Engineer',
    status: 'Soon',
    active: false,
    icon: Server,
    detail: 'Containers, CI/CD, observability, and cloud operations.'
  },
  {
    title: 'Security Analyst',
    status: 'Soon',
    active: false,
    icon: Lock,
    detail: 'Threat modeling, secure coding, audits, and incident response.'
  }
];

export default function App() {
  const socketRef = useRef(null);
  const recognitionRef = useRef(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const videoStreamRef = useRef(null);
  const visualTimerRef = useRef(null);
  const previousFrameRef = useRef(null);
  const visualAccumulatorRef = useRef({
    samples: 0,
    faceVisibleSamples: 0,
    brightnessTotal: 0,
    motionTotal: 0
  });
  const visualMetricsRef = useRef(null);
  const answerTimerRef = useRef(null);
  const answerSubmittedRef = useRef(false);
  const transcriptRef = useRef('');
  const lastViolationRef = useRef({ reason: '', at: 0 });
  const sessionRef = useRef(null);
  const micPermissionPendingRef = useRef(false);
  const videoPermissionPendingRef = useRef(false);
  const proctorGraceUntilRef = useRef(0);

  const [view, setView] = useState('landing');
  const [connection, setConnection] = useState('connecting');
  const [session, setSession] = useState(null);
  const [question, setQuestion] = useState('');
  const [transcript, setTranscript] = useState('');
  const [evaluation, setEvaluation] = useState(null);
  const [violations, setViolations] = useState(0);
  const [ping, setPing] = useState('--');
  const [voiceState, setVoiceState] = useState('idle');
  const [visualMetrics, setVisualMetrics] = useState({
    samples: 0,
    faceVisibleRatio: 0,
    averageBrightness: 0,
    stability: 0,
    readinessScore: 0,
    label: 'Not measured'
  });
  const [notice, setNotice] = useState('');
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  useEffect(() => {
    visualMetricsRef.current = visualMetrics;
  }, [visualMetrics]);

  useEffect(() => {
    if (view !== 'interview' || !videoRef.current || !videoStreamRef.current) return;
    videoRef.current.srcObject = videoStreamRef.current;
    videoRef.current.play().catch(() => {
      setNotice('Camera preview is available, but autoplay was blocked. Click the video area if needed.');
    });
    startVisualAnalysis();
  }, [view]);

  useEffect(() => {
    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 8
    });
    socketRef.current = socket;

    socket.on('connect', () => setConnection('online'));
    socket.on('disconnect', () => setConnection('offline'));
    socket.on('connect_error', () => setConnection('degraded'));
    socket.on('session_started', (payload) => {
      setSession(payload);
      setViolations(payload.violations || 0);
      setView('interview');
    });
    socket.on('play_question', ({ session: nextSession, question: nextQuestion }) => {
      setSession(nextSession);
      setQuestion(nextQuestion);
      setTranscript('');
      setEvaluation(null);
      speakQuestion(nextQuestion);
    });
    socket.on('evaluation_result', ({ session: nextSession, result }) => {
      setSession(nextSession);
      setEvaluation(result);
    });
    socket.on('violation_warning', (payload) => {
      setViolations(payload.violations);
      setNotice(`Warning ${payload.violations}/${MAX_VIOLATIONS}: ${payload.reason}`);
    });
    socket.on('session_terminated', ({ session: nextSession, reason }) => {
      stopVoiceSystems();
      stopCamera();
      setSession(nextSession);
      setViolations(MAX_VIOLATIONS);
      setNotice(reason);
      exitFullscreen();
      setView('disqualified');
    });
    socket.on('interview_complete', ({ session: nextSession, summary: nextSummary }) => {
      stopVoiceSystems();
      stopCamera();
      setSession(nextSession);
      setSummary(nextSummary);
      saveResultLocally(nextSummary);
      setVoiceState('complete');
      exitFullscreen();
      setView('complete');
    });
    socket.on('answer_rejected', ({ message }) => {
      setNotice(message);
      startRecognition();
    });
    socket.on('session_error', ({ message }) => {
      setNotice(message);
      setVoiceState('error');
    });

    const pingTimer = window.setInterval(() => {
      const clientSentAt = Date.now();
      socket.timeout(1500).emit('ping_check', { clientSentAt }, (error) => {
        if (error) {
          setPing('lost');
          return;
        }
        setPing(`${Date.now() - clientSentAt}ms`);
      });
    }, 2500);

    return () => {
      window.clearInterval(pingTimer);
      stopVoiceSystems();
      stopCamera();
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    if (view !== 'interview') return undefined;

    const blockContext = (event) => event.preventDefault();
    const blockKeys = (event) => {
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && ['c', 'v', 'x', 'a', 's', 'p'].includes(key)) {
        event.preventDefault();
        registerViolation(`Blocked hotkey: ${key.toUpperCase()}`);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        registerViolation('Tab switch detected');
      }
    };
    const onBlur = () => registerViolation('Window focus changed');
    const onFullscreen = () => {
      if (micPermissionPendingRef.current || videoPermissionPendingRef.current || Date.now() < proctorGraceUntilRef.current) {
        return;
      }
      if (!document.fullscreenElement) {
        registerViolation('Fullscreen exited');
        requestFullscreen();
      }
    };

    document.addEventListener('contextmenu', blockContext);
    document.addEventListener('keydown', blockKeys);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    document.addEventListener('fullscreenchange', onFullscreen);
    requestFullscreen();

    return () => {
      document.removeEventListener('contextmenu', blockContext);
      document.removeEventListener('keydown', blockKeys);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('fullscreenchange', onFullscreen);
    };
  }, [view]);

  const startInterview = useCallback(async () => {
    setNotice('');
    setViolations(0);
    setSummary(null);
    proctorGraceUntilRef.current = Date.now() + 4000;
    await requestFullscreen();
    await requestMicrophoneAccess();
    await startCamera();
    socketRef.current?.emit('start_interview', { role: 'Full-Stack Developer' });
  }, []);

  const registerViolation = useCallback((reason) => {
    const now = Date.now();
    if (now < proctorGraceUntilRef.current || micPermissionPendingRef.current || videoPermissionPendingRef.current) {
      return;
    }
    if (lastViolationRef.current.reason === reason && now - lastViolationRef.current.at < 1200) {
      return;
    }
    lastViolationRef.current = { reason, at: now };

    setViolations((current) => {
      const next = Math.min(MAX_VIOLATIONS, current + 1);
      setNotice(`Warning ${next}/${MAX_VIOLATIONS}: ${reason}`);
      socketRef.current?.emit('proctor_violation', {
        sessionId: sessionRef.current?.id,
        reason,
        violations: next
      });
      if (next >= MAX_VIOLATIONS) {
        stopVoiceSystems();
        stopCamera();
        exitFullscreen();
        setView('disqualified');
      }
      return next;
    });
  }, []);

  function speakQuestion(nextQuestion) {
    if (!nextQuestion) return;
    stopVoiceSystems();
    answerSubmittedRef.current = false;
    transcriptRef.current = '';

    if (!('speechSynthesis' in window)) {
      setNotice('Speech synthesis is not available in this browser. The question is shown on screen.');
      startRecognition();
      return;
    }

    const utterance = new SpeechSynthesisUtterance(nextQuestion);
    utterance.rate = 0.94;
    utterance.pitch = 1;
    utterance.volume = 1;
    utterance.onstart = () => setVoiceState('speaking');
    utterance.onerror = () => {
      setVoiceState('listening');
      startRecognition();
    };
    utterance.onend = () => {
      setVoiceState('listening');
      startRecognition();
    };
    window.speechSynthesis.speak(utterance);
  }

  function startRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setNotice('Speech recognition requires Chrome or Edge. Use the manual answer box below.');
      setVoiceState('manual');
      return;
    }

    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;
    recognition.lang = navigator.language || 'en-US';
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.maxAlternatives = 3;

    const finalChunks = [];
    recognition.onstart = () => {
      micPermissionPendingRef.current = false;
      setVoiceState('listening');
    };
    recognition.onresult = (event) => {
      if (isUserTypingRef.current) {
        return;
      }

      const interimChunks = [];
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const fragment = getBestRecognitionTranscript(event.results[index]);
        const trimmed = fragment.trim();
        if (!trimmed) continue;
        if (event.results[index].isFinal) {
          finalChunks.push(trimmed);
        } else {
          interimChunks.push(trimmed);
        }
      }
      const combined = normalizeTranscript([...finalChunks, ...interimChunks].join(' '));
      setTranscript(combined);
      transcriptRef.current = combined;
      scheduleAnswerSubmission();
    };
    recognition.onerror = (event) => {
      micPermissionPendingRef.current = false;
      setNotice(`Voice capture issue: ${event.error}. You can submit manually.`);
      setVoiceState('manual');
    };
    recognition.onend = () => {
      micPermissionPendingRef.current = false;
      if (!answerSubmittedRef.current) {
        setVoiceState('manual');
        if (transcriptRef.current.trim()) {
          setNotice('Voice capture paused. Continue speaking if it resumes, or submit your answer manually.');
        }
      }
    };

    try {
      micPermissionPendingRef.current = true;
      recognition.start();
    } catch (error) {
      micPermissionPendingRef.current = false;
      setNotice(error.message);
      setVoiceState('manual');
    }
  }

  function submitAnswer(answerText = transcript) {
    const clean = answerText.trim();
    if (!clean) {
      setNotice('Answer transcript is empty.');
      return;
    }
    if (answerSubmittedRef.current) {
      return;
    }
    answerSubmittedRef.current = true;
    window.clearTimeout(answerTimerRef.current);
    setVoiceState('processing');
    socketRef.current?.emit('submit_answer', {
      sessionId: sessionRef.current?.id,
      transcript: clean,
      visualMetrics: visualMetricsRef.current
    });
  }

  function scheduleAnswerSubmission() {
    window.clearTimeout(answerTimerRef.current);
    answerTimerRef.current = window.setTimeout(() => {
      const answer = transcriptRef.current.trim();
      if (!answerSubmittedRef.current && answer.split(/\s+/).length >= 8) {
        setNotice('Auto-submitting your answer after pause. Review it before pressing submit if needed.');
        submitAnswer(answer);
      } else if (!answerSubmittedRef.current) {
        setVoiceState('manual');
        setNotice('Please complete your answer, then press Submit Answer.');
      }
    }, ANSWER_SILENCE_MS * 1.5);
  }

  function getBestRecognitionTranscript(result) {
    if (!result || !result.length) return '';
    const alternatives = Array.from(result).filter((item) => item.transcript?.trim());
    const highest = alternatives.sort((a, b) => (b.confidence || 0) - (a.confidence || 0))[0];
    return highest?.transcript?.trim() || '';
  }

  function normalizeTranscript(value) {
    return value.replace(/\s+/g, ' ').trim();
  }

  function stopVoiceSystems() {
    window.clearTimeout(answerTimerRef.current);
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        recognitionRef.current = null;
      }
    }
  }

  async function requestFullscreen() {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      setNotice('Fullscreen permission is required for the active interview stage.');
    }
  }

  async function exitFullscreen() {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Browser may reject exit requests during event transitions.
    }
  }

  function saveResultLocally(nextSummary) {
    try {
      const existing = JSON.parse(window.localStorage.getItem('synthora_results') || '[]');
      const result = {
        id: `${Date.now()}`,
        savedAt: new Date().toISOString(),
        sessionId: sessionRef.current?.id || null,
        summary: nextSummary
      };
      window.localStorage.setItem('synthora_latest_result', JSON.stringify(result));
      window.localStorage.setItem('synthora_results', JSON.stringify([result, ...existing].slice(0, 25)));
    } catch {
      setNotice('Result generated, but browser local storage is unavailable.');
    }
  }

  async function requestMicrophoneAccess() {
    if (!navigator.mediaDevices?.getUserMedia) {
      return;
    }

    micPermissionPendingRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      setNotice('');
    } catch {
      setNotice('Microphone permission is required for automatic voice capture. Manual answer entry remains available.');
    } finally {
      micPermissionPendingRef.current = false;
      proctorGraceUntilRef.current = Date.now() + 2500;
    }
  }

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setNotice('Camera access is not available in this browser.');
      return;
    }

    videoPermissionPendingRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 360 },
          facingMode: 'user'
        }
      });
      videoStreamRef.current = stream;
      resetVisualAccumulator();
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        startVisualAnalysis();
      }
      setNotice('');
    } catch {
      setNotice('Camera permission is required for expression readiness scoring. The technical interview can continue.');
    } finally {
      videoPermissionPendingRef.current = false;
      proctorGraceUntilRef.current = Date.now() + 2500;
    }
  }

  function stopCamera() {
    window.clearInterval(visualTimerRef.current);
    if (videoStreamRef.current) {
      videoStreamRef.current.getTracks().forEach((track) => track.stop());
      videoStreamRef.current = null;
    }
  }

  function resetVisualAccumulator() {
    visualAccumulatorRef.current = {
      samples: 0,
      faceVisibleSamples: 0,
      brightnessTotal: 0,
      motionTotal: 0
    };
    previousFrameRef.current = null;
  }

  function startVisualAnalysis() {
    window.clearInterval(visualTimerRef.current);
    visualTimerRef.current = window.setInterval(analyzeVideoFrame, 1200);
  }

  async function analyzeVideoFrame() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) return;

    const width = 160;
    const height = 90;
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(video, 0, 0, width, height);
    const frame = context.getImageData(0, 0, width, height);
    const stats = calculateFrameStats(frame.data);
    const faceVisible = await detectFacePresence(video, stats.averageBrightness);
    const accumulator = visualAccumulatorRef.current;

    accumulator.samples += 1;
    accumulator.faceVisibleSamples += faceVisible ? 1 : 0;
    accumulator.brightnessTotal += stats.averageBrightness;
    accumulator.motionTotal += stats.motion;

    const nextMetrics = buildVisualMetrics(accumulator);
    setVisualMetrics(nextMetrics);
  }

  async function detectFacePresence(video, averageBrightness) {
    if ('FaceDetector' in window) {
      try {
        const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 1 });
        const faces = await detector.detect(video);
        return faces.length > 0;
      } catch {
        return averageBrightness > 30;
      }
    }

    return averageBrightness > 30;
  }

  function calculateFrameStats(data) {
    let brightnessTotal = 0;
    let motionTotal = 0;
    const previous = previousFrameRef.current;
    const compactFrame = new Uint8ClampedArray(data.length / 4);

    for (let index = 0, pixel = 0; index < data.length; index += 4, pixel += 1) {
      const brightness = Math.round((data[index] + data[index + 1] + data[index + 2]) / 3);
      brightnessTotal += brightness;
      compactFrame[pixel] = brightness;
      if (previous) {
        motionTotal += Math.abs(brightness - previous[pixel]);
      }
    }

    previousFrameRef.current = compactFrame;
    return {
      averageBrightness: brightnessTotal / compactFrame.length,
      motion: previous ? motionTotal / compactFrame.length : 0
    };
  }

  function buildVisualMetrics(accumulator) {
    const samples = accumulator.samples;
    const faceVisibleRatio = samples ? accumulator.faceVisibleSamples / samples : 0;
    const averageBrightness = samples ? accumulator.brightnessTotal / samples : 0;
    const averageMotion = samples ? accumulator.motionTotal / samples : 0;
    const brightnessScore = averageBrightness >= 45 && averageBrightness <= 210 ? 100 : averageBrightness > 0 ? 55 : 0;
    const stability = Math.max(0, Math.min(100, 100 - averageMotion * 2.2));
    const readinessScore = Math.round(faceVisibleRatio * 45 + brightnessScore * 0.2 + stability * 0.35);

    return {
      samples,
      faceVisibleRatio: Number(faceVisibleRatio.toFixed(2)),
      averageBrightness: Math.round(averageBrightness),
      stability: Math.round(stability),
      readinessScore,
      label: labelVisualReadiness(readinessScore)
    };
  }

  function labelVisualReadiness(score) {
    if (score >= 78) return 'Confident and prepared';
    if (score >= 58) return 'Moderately prepared';
    if (score > 0) return 'Needs confidence';
    return 'Not measured';
  }

  const statusLabel = useMemo(() => {
    if (view === 'interview') return 'Interview active';
    if (view === 'complete') return 'Completed';
    if (view === 'disqualified') return 'Disqualified';
    return 'Ready';
  }, [view]);

  return (
    <div className={view === 'interview' ? 'select-none' : ''}>
      <Shell
        connection={connection}
        statusLabel={statusLabel}
        violations={violations}
        ping={ping}
        voiceState={voiceState}
      />

      {view === 'landing' && <Landing onStart={startInterview} />}
      {view === 'interview' && (
        <Interview
          question={question}
          session={session}
          transcript={transcript}
          setTranscript={setTranscript}
          submitAnswer={submitAnswer}
          evaluation={evaluation}
          voiceState={voiceState}
          videoRef={videoRef}
          canvasRef={canvasRef}
          visualMetrics={visualMetrics}
          notice={notice}
        />
      )}
      {view === 'disqualified' && <Disqualified reason={notice} />}
      {view === 'complete' && <Complete summary={summary} onDone={() => setView('landing')} />}
    </div>
  );
}

function Shell({ connection, statusLabel, violations, ping, voiceState }) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-md bg-indigo-600 shadow-lg shadow-indigo-200">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <div>
            <p className="text-sm font-bold tracking-wide text-slate-950">Synthora</p>
            <p className="text-xs text-slate-500">AI pre-interview studio</p>
          </div>
        </div>

        <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 lg:flex">
          {['Use Cases', 'Resources', 'Pricing', 'Contact Us'].map((item) => (
            <button key={item} type="button" className="group inline-flex items-center gap-1 transition hover:text-indigo-600">
              {item}
              <ChevronDown className="h-3.5 w-3.5 transition group-hover:translate-y-0.5" />
            </button>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <StatusPill icon={Activity} label={statusLabel} tone="indigo" />
          <StatusPill icon={AlertTriangle} label={`${violations}/2 warnings`} tone={violations ? 'amber' : 'slate'} />
          <Waveform active={voiceState === 'speaking' || voiceState === 'listening'} />
          <StatusPill icon={Wifi} label={ping} tone={connection === 'online' ? 'emerald' : 'amber'} />
          <button type="button" className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-indigo-200 transition hover:bg-indigo-500">
            Sign Up
          </button>
        </div>
      </div>
    </header>
  );
}

function Landing({ onStart }) {
  return (
    <main className="mx-auto min-h-[calc(100vh-4rem)] max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <section className="mx-auto max-w-4xl text-center">
        <div className="mx-auto mb-5 inline-flex w-fit items-center gap-2 rounded-full border border-indigo-100 bg-white px-4 py-2 text-xs font-semibold text-indigo-700 shadow-sm">
          <Radio className="h-4 w-4" />
          Live multi-agent practice engine
        </div>
        <h1 className="text-4xl font-bold leading-tight tracking-tight text-slate-950 sm:text-6xl">
          Practice real scenarios, improve communication, get instant feedback
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-slate-600">
          Enter a focused virtual testing studio for the Full-Stack Developer track, powered by voice streaming, adaptive follow-ups, proctoring, and structured final feedback.
        </p>
      </section>

      <section className="mt-10 grid gap-4 md:grid-cols-4">
        {tracks.map((track) => (
          <TrackCard key={track.title} track={track} />
        ))}
      </section>

      <section className="mx-auto mt-8 max-w-3xl rounded-2xl border border-indigo-100 bg-white p-6 text-center shadow-2xl shadow-slate-200/70">
        <div className="flex flex-wrap justify-center gap-2">
          {['Frontend Engines', 'Backend Design', 'APIs', 'System Security'].map((badge) => (
            <span key={badge} className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              {badge}
            </span>
          ))}
        </div>
        <button
          type="button"
          onClick={onStart}
          className="mx-auto mt-6 inline-flex items-center gap-2 rounded-full bg-indigo-600 px-8 py-4 text-base font-bold text-white shadow-xl shadow-indigo-200 transition hover:-translate-y-0.5 hover:bg-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-200"
        >
          Start Practice <Play className="h-4 w-4" />
        </button>
        <p className="mt-4 inline-flex items-center gap-2 text-sm text-slate-500">
          <ShieldAlert className="h-4 w-4 text-amber-500" />
          Fullscreen proctoring begins only after launch.
        </p>
      </section>
    </main>
  );
}

function TrackCard({ track }) {
  const Icon = track.icon;
  return (
    <article
      className={`rounded-2xl border p-5 transition ${
        track.active
          ? 'border-indigo-200 bg-white shadow-xl shadow-indigo-100/80'
          : 'border-slate-200 bg-white/70 opacity-70 shadow-sm'
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="grid h-11 w-11 place-items-center rounded-xl border border-slate-200 bg-slate-50">
          <Icon className={track.active ? 'h-5 w-5 text-indigo-600' : 'h-5 w-5 text-slate-400'} />
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
            track.active ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'
          }`}
        >
          {track.status}
        </span>
      </div>
      <h2 className="mt-5 text-lg font-bold text-slate-950">{track.title}</h2>
      <p className="mt-2 text-sm leading-6 text-slate-500">{track.detail}</p>
    </article>
  );
}

function Interview({
  question,
  session,
  transcript,
  setTranscript,
  submitAnswer,
  evaluation,
  voiceState,
  videoRef,
  canvasRef,
  visualMetrics,
  notice
}) {
  const activeMetric = voiceState === 'speaking' ? 'Domain Knowledge' : voiceState === 'listening' ? 'Communication' : evaluation ? 'Articulation' : 'Domain Knowledge';

  return (
    <main className="mx-auto min-h-[calc(100vh-4rem)] max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl shadow-slate-200">
        <div className="grid gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-4 md:grid-cols-3 md:items-center">
          <p className="text-sm font-bold text-slate-950">
            Question {session?.currentQuestionIndex || 1} of {session?.maxQuestions || 6}
          </p>
          <p className="text-center text-sm font-semibold text-indigo-700">Full-Stack Developer Path</p>
          <div className="flex items-center justify-start gap-3 md:justify-end">
            <span className="rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-700">
              Warnings: {session?.violations || 0} / 2
            </span>
            <button type="button" className="text-xs font-bold text-red-600 hover:text-red-500">
              Terminate Session
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-7">
          <div className="relative overflow-hidden rounded-2xl border border-slate-900 bg-slate-950">
            <div className="grid aspect-video place-items-center">
              <div className="relative grid h-44 w-44 place-items-center rounded-full border border-indigo-400/30 bg-indigo-500/10">
                <span className="absolute h-36 w-36 animate-ping rounded-full border border-indigo-300/40" />
                <span className="absolute h-24 w-24 animate-pulse rounded-full bg-indigo-500/20" />
                <Radar className="relative h-20 w-20 text-indigo-200" />
              </div>
            </div>
            <div className="absolute bottom-4 left-4 rounded-full border border-white/10 bg-white/10 px-4 py-2 text-xs font-semibold text-white backdrop-blur">
              Senior Technical Interviewer Agent (Voice Stream Active)
            </div>
            <div className="absolute right-4 top-4 rounded-full bg-emerald-400/15 px-3 py-1.5 text-xs font-bold text-emerald-200">
              {voiceState === 'listening' ? 'Microphone Online' : voiceState === 'speaking' ? 'AI Speaking' : 'Processing'}
            </div>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {['Domain Knowledge', 'Articulation', 'Communication'].map((metric) => (
              <MetricTab key={metric} label={metric} active={activeMetric === metric} />
            ))}
          </div>

          <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-indigo-600">{session?.currentPillar || 'Initializing'}</p>
            <p className="mx-auto mt-3 max-w-3xl text-2xl font-bold leading-10 text-slate-950">
              {question || 'Preparing the first question...'}
            </p>

            <div className="mt-6 flex flex-col items-center justify-center gap-3">
              <VoiceWave state={voiceState} />
              <p className={`text-sm font-semibold ${voiceState === 'listening' ? 'animate-pulse text-emerald-600' : 'text-indigo-600'}`}>
                {voiceState === 'listening' ? 'Microphone Online - System Listening...' : voiceState === 'speaking' ? 'AI interviewer speaking...' : 'Voice stream standby'}
              </p>
            </div>
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_260px]">
            <div>
              <label className="text-sm font-bold text-slate-700" htmlFor="transcript">
                Live response transcript
              </label>
              <textarea
                id="transcript"
                value={transcript}
                onFocus={() => {
                  isUserTypingRef.current = true;
                  setVoiceState('manual');
                  stopVoiceSystems();
                }}
                onClick={() => {
                  isUserTypingRef.current = true;
                }}
                onPointerDown={() => {
                  isUserTypingRef.current = true;
                }}
                onMouseDown={() => {
                  isUserTypingRef.current = true;
                }}
                onKeyDown={() => {
                  isUserTypingRef.current = true;
                  setVoiceState('manual');
                }}
                onInput={(event) => {
                  const value = event.target.value;
                  isUserTypingRef.current = true;
                  setTranscript(value);
                  transcriptRef.current = value;
                }}
                onChange={(event) => {
                  const value = event.target.value;
                  isUserTypingRef.current = true;
                  setTranscript(value);
                  transcriptRef.current = value;
                }}
                onBlur={() => {
                  isUserTypingRef.current = false;
                }}
                className="mt-3 h-36 w-full resize-none rounded-2xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-800 shadow-inner outline-none transition focus:border-indigo-300 focus:ring-4 focus:ring-indigo-100"
                placeholder="Your speech transcript will appear here. Manual fallback is available when browser speech recognition is unavailable."
              />
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => submitAnswer()}
                  className="inline-flex items-center gap-2 rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-indigo-200 transition hover:bg-indigo-500"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Submit Answer
                </button>
                {notice && <p className="text-sm font-medium text-amber-600">{notice}</p>}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Camera className="h-4 w-4 text-indigo-600" />
                  Candidate Signal
                </h3>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">
                  {visualMetrics.readinessScore}/100
                </span>
              </div>
              <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
                <video ref={videoRef} muted playsInline className="aspect-video w-full scale-x-[-1] object-cover" />
              </div>
              <canvas ref={canvasRef} className="hidden" />
              <p className="mt-3 flex items-center gap-2 text-xs font-medium text-slate-500">
                <Eye className="h-4 w-4 text-indigo-600" />
                {visualMetrics.label}
              </p>
            </div>
          </div>

          {evaluation && (
            <div className="mt-5 rounded-2xl border border-indigo-100 bg-indigo-50 p-4">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-950">
                    <Gauge className="h-4 w-4 text-indigo-600" />
                    Live Evaluation Signal
                  </h3>
                  <p className="mt-2 text-sm text-slate-600">{evaluation.verdict}</p>
                </div>
                <p className="text-3xl font-bold text-indigo-700">{evaluation.score}</p>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

function MetricTab({ label, active }) {
  return (
    <div className={`relative rounded-2xl px-4 py-3 text-center text-sm font-bold transition ${active ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-200' : 'bg-slate-100 text-slate-600'}`}>
      {label}
      {active && <span className="absolute -top-2 left-1/2 h-0 w-0 -translate-x-1/2 border-b-8 border-l-8 border-r-8 border-b-indigo-600 border-l-transparent border-r-transparent" />}
    </div>
  );
}

function VoiceWave({ state }) {
  const active = state === 'speaking' || state === 'listening';
  const color = state === 'listening' ? 'bg-emerald-500' : 'bg-indigo-600';
  return (
    <div className="flex h-12 items-center gap-1.5 rounded-full bg-white px-5 shadow-sm">
      {[0, 1, 2, 3, 4, 5, 6].map((bar) => (
        <span
          key={bar}
          className={`w-1.5 rounded-full ${color} ${active ? 'animate-waveform' : 'opacity-30'}`}
          style={{ height: `${14 + (bar % 4) * 6}px`, animationDelay: `${bar * 70}ms` }}
        />
      ))}
    </div>
  );
}

function Metric({ label, value }) {
  return (
    <div className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-2">
      <p className="text-zinc-500">{label}</p>
      <p className="mt-1 font-semibold text-zinc-100">{value}</p>
    </div>
  );
}

function AgentLine({ label, text, active }) {
  return (
    <div className="flex items-center justify-between rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2">
      <span className="font-medium text-zinc-300">{label}</span>
      <span className={active ? 'text-cyan-300' : 'text-zinc-500'}>{text}</span>
    </div>
  );
}

function Disqualified({ reason }) {
  return (
    <main className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-3xl place-items-center px-4">
      <section className="w-full rounded-lg border border-red-400/30 bg-red-950/20 p-8 text-center">
        <XCircle className="mx-auto h-12 w-12 text-red-300" />
        <h1 className="mt-5 text-3xl font-semibold text-zinc-50">Session Disqualified</h1>
        <p className="mt-3 text-zinc-300">{reason || 'The proctoring threshold was exceeded.'}</p>
      </section>
    </main>
  );
}

function Complete({ summary, onDone }) {
  const report = summary?.finalEvaluation;

  return (
    <main className="mx-auto min-h-[calc(100vh-4rem)] max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <section className="rounded-lg border border-zinc-800 bg-zinc-900/80 p-6">
        <div className="flex flex-col gap-5 border-b border-zinc-800 pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-md border border-emerald-400/25 bg-emerald-400/10 px-3 py-2 text-sm font-medium text-emerald-200">
              <CheckCircle2 className="h-4 w-4" />
              Interview Complete
            </div>
            <h1 className="mt-4 text-3xl font-semibold text-zinc-50">Final Evaluation Report</h1>
            <p className="mt-2 text-zinc-400">{report?.domain || 'Full-Stack Developer'}</p>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <ScoreBox label="Overall" value={report?.overallScore ?? summary?.finalScore ?? 0} tone="cyan" />
            <ScoreBox label="Technical" value={summary?.averageScore || 0} tone="zinc" />
            <ScoreBox label="Visual" value={summary?.visualScore || 0} tone="zinc" />
          </div>
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <ReportPanel title="Strengths" items={report?.strengths || []} tone="emerald" />
          <ReportPanel title="Weaknesses" items={report?.weaknesses || []} tone="amber" />
        </div>

        <div className="mt-5 rounded-lg border border-zinc-800 bg-zinc-950 p-5">
          <h2 className="text-lg font-semibold text-zinc-100">Corrections</h2>
          <div className="mt-4 space-y-4">
            {(report?.corrections?.length ? report.corrections : []).map((item, index) => (
              <article key={`${item.question}-${index}`} className="rounded-md border border-zinc-800 bg-zinc-900 p-4">
                <p className="text-sm font-semibold text-cyan-200">{item.question}</p>
                <p className="mt-3 text-xs uppercase tracking-[0.18em] text-zinc-500">Your answer</p>
                <p className="mt-1 text-sm leading-6 text-zinc-300">{item.userAnswer}</p>
                <p className="mt-3 text-xs uppercase tracking-[0.18em] text-zinc-500">Correct explanation</p>
                <p className="mt-1 text-sm leading-6 text-zinc-300">{item.correctAnswerExplanation}</p>
              </article>
            ))}
            {!report?.corrections?.length && (
              <p className="text-sm text-zinc-500">No major corrections were generated for this session.</p>
            )}
          </div>
        </div>

        <div className="mt-5 rounded-lg border border-zinc-800 bg-zinc-950 p-5">
          <h2 className="text-lg font-semibold text-zinc-100">Suggestions</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(report?.suggestions || []).map((item) => (
              <div key={item} className="rounded-md border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm text-zinc-300">
                {item}
              </div>
            ))}
          </div>
        </div>

        <p className="mt-5 text-sm text-zinc-500">
          {summary?.answered || 0} answers evaluated. Visual readiness: {summary?.visualLabel || 'Not measured'}.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onDone}
            className="inline-flex items-center gap-2 rounded-md bg-cyan-300 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-cyan-200"
          >
            <CheckCircle2 className="h-4 w-4" />
            Back to Dashboard
          </button>
          <a
            href="http://localhost:4000/api/results"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-200 transition hover:border-cyan-300/60"
          >
            <Database className="h-4 w-4" />
            Open Local Results
          </a>
        </div>
      </section>
    </main>
  );
}

function ScoreBox({ label, value, tone }) {
  const color = tone === 'cyan' ? 'text-cyan-200 border-cyan-400/30 bg-cyan-400/10' : 'text-zinc-200 border-zinc-800 bg-zinc-950';
  return (
    <div className={`min-w-24 rounded-lg border px-4 py-3 ${color}`}>
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-1 text-3xl font-semibold">{value}</p>
    </div>
  );
}

function ReportPanel({ title, items, tone }) {
  const accent = tone === 'emerald' ? 'bg-emerald-300' : 'bg-amber-300';
  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-950 p-5">
      <h2 className="text-lg font-semibold text-zinc-100">{title}</h2>
      <div className="mt-4 space-y-3">
        {items.length ? (
          items.map((item) => (
            <div key={item} className="flex gap-3 rounded-md border border-zinc-800 bg-zinc-900 px-4 py-3">
              <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${accent}`} />
              <p className="text-sm leading-6 text-zinc-300">{item}</p>
            </div>
          ))
        ) : (
          <p className="text-sm text-zinc-500">No items recorded.</p>
        )}
      </div>
    </section>
  );
}

function StatusPill({ icon: Icon, label, tone }) {
  const tones = {
    cyan: 'border-cyan-400/25 bg-cyan-400/10 text-cyan-200',
    emerald: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200',
    amber: 'border-amber-400/25 bg-amber-400/10 text-amber-200',
    zinc: 'border-zinc-700 bg-zinc-900 text-zinc-300'
  };
  return (
    <div className={`inline-flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium ${tones[tone] || tones.zinc}`}>
      <Icon className="h-4 w-4" />
      <span className="capitalize">{label}</span>
    </div>
  );
}

function Waveform({ active }) {
  return (
    <div className="inline-flex h-9 items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-3" aria-label="listening waveform">
      {[0, 1, 2, 3, 4].map((bar) => (
        <span
          key={bar}
          className={`h-4 w-1 rounded-full bg-cyan-300 ${active ? 'animate-waveform' : 'opacity-30'}`}
          style={{ animationDelay: `${bar * 90}ms` }}
        />
      ))}
    </div>
  );
}
