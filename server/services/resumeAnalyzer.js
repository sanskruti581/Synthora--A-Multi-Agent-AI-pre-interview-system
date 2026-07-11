import { askGroq, isGroqConfigured, MODELS } from './groqClient.js';

// ── Heuristic fallback (no Groq) ──────────────────────────────────────────────

function heuristicAnalyze(resumeText) {
  const emailMatch = resumeText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const phoneMatch = resumeText.match(/(\+?\d[\d\s\-().]{7,}\d)/);

  const lines = resumeText.split('\n').map((l) => l.trim()).filter(Boolean);
  const candidateName = lines[0] || '';

  const KNOWN_LANGUAGES = ['JavaScript', 'TypeScript', 'Python', 'Java', 'C++', 'C#', 'Go', 'Rust', 'Ruby', 'PHP', 'Swift', 'Kotlin', 'SQL', 'HTML', 'CSS', 'Bash', 'Shell', 'R', 'Scala', 'Dart'];
  const KNOWN_FRAMEWORKS = ['React', 'Vue', 'Angular', 'Next.js', 'Nuxt', 'Svelte', 'Express', 'NestJS', 'Django', 'Flask', 'FastAPI', 'Spring', 'Rails', 'Laravel', 'Flutter', 'React Native', 'Tailwind', 'Bootstrap', 'PyTorch', 'TensorFlow', 'Keras', 'Pandas', 'NumPy', 'Scikit-learn', 'LangChain', 'GraphQL', 'Electron'];

  const upperText = resumeText;
  const languages = KNOWN_LANGUAGES.filter((l) => new RegExp(`\\b${l}\\b`, 'i').test(upperText));
  const frameworks = KNOWN_FRAMEWORKS.filter((f) => new RegExp(`\\b${f.replace('.', '\\.')}\\b`, 'i').test(upperText));

  return {
    candidateName,
    email: emailMatch?.[0] || '',
    phone: phoneMatch?.[0]?.trim() || '',
    education: [],
    experience: [],
    projects: [],
    technicalSkills: [...languages, ...frameworks],
    softSkills: [],
    frameworks,
    languages,
    certifications: [],
    achievements: [],
    strengths: [],
    weaknesses: [],
    professionalSummary: 'Resume parsed — add GROQ_API_KEY for full AI analysis.',
    experienceLevel: 'Beginner',
    resumeScore: 40
  };
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function analyzeResume(resumeText) {
  if (!resumeText || !resumeText.trim()) {
    return heuristicAnalyze('');
  }

  if (!isGroqConfigured()) {
    return heuristicAnalyze(resumeText);
  }

  const prompt = [
    {
      role: 'system',
      content: `You are an expert resume analyst. Extract structured information from the resume text provided and return ONLY valid JSON with exactly these keys:
candidateName (string),
email (string),
phone (string),
education (array of {institution, degree, field, year}),
experience (array of {company, role, duration, description}),
projects (array of {name, description, technologies, url}),
technicalSkills (array of strings),
softSkills (array of strings),
frameworks (array of strings),
languages (array of strings — programming languages only),
certifications (array of strings),
achievements (array of strings),
strengths (array of strings),
weaknesses (array of strings),
professionalSummary (string — 2 to 3 sentences),
experienceLevel (one of: Beginner, Intermediate, Advanced),
resumeScore (integer 0-100 based on completeness, clarity, and depth).
Be accurate. Extract only what is present in the resume. Do not invent information.`
    },
    {
      role: 'user',
      content: resumeText.slice(0, 8000)
    }
  ];

  try {
    const content = await askGroq({
      model: MODELS.structural,
      messages: prompt,
      temperature: 0.1,
      json: true
    });

    const parsed = JSON.parse(content);
    return normalizeResumeIntelligence(parsed);
  } catch {
    return heuristicAnalyze(resumeText);
  }
}

// ── Normalizer ────────────────────────────────────────────────────────────────

function normalizeResumeIntelligence(parsed) {
  return {
    candidateName: String(parsed.candidateName || ''),
    email: String(parsed.email || ''),
    phone: String(parsed.phone || ''),
    education: toArray(parsed.education).map((e) => ({
      institution: String(e.institution || ''),
      degree: String(e.degree || ''),
      field: String(e.field || ''),
      year: String(e.year || '')
    })),
    experience: toArray(parsed.experience).map((e) => ({
      company: String(e.company || ''),
      role: String(e.role || ''),
      duration: String(e.duration || ''),
      description: String(e.description || '')
    })),
    projects: toArray(parsed.projects).map((p) => ({
      name: String(p.name || ''),
      description: String(p.description || ''),
      technologies: toArray(p.technologies).map(String),
      url: String(p.url || '')
    })),
    technicalSkills: toArray(parsed.technicalSkills).map(String),
    softSkills: toArray(parsed.softSkills).map(String),
    frameworks: toArray(parsed.frameworks).map(String),
    languages: toArray(parsed.languages).map(String),
    certifications: toArray(parsed.certifications).map(String),
    achievements: toArray(parsed.achievements).map(String),
    strengths: toArray(parsed.strengths).map(String),
    weaknesses: toArray(parsed.weaknesses).map(String),
    professionalSummary: String(parsed.professionalSummary || ''),
    experienceLevel: ['Beginner', 'Intermediate', 'Advanced'].includes(parsed.experienceLevel)
      ? parsed.experienceLevel
      : 'Beginner',
    resumeScore: typeof parsed.resumeScore === 'number'
      ? Math.min(100, Math.max(0, Math.round(parsed.resumeScore)))
      : 0
  };
}

function toArray(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'string') return [value];
  return [];
}
