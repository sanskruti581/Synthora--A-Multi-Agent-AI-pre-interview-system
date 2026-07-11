import { analyzeResume } from './resumeAnalyzer.js';
import { analyzeGitHub } from './githubAnalyzer.js';
import { askGroq, isGroqConfigured, MODELS } from './groqClient.js';

export async function generateCandidateProfile({ resumeText, githubUrl, targetRole }) {
  // ── Step 1: Resume Intelligence ─────────────────────────────────────────────
  let resumeIntelligence = null;
  try {
    resumeIntelligence = await analyzeResume(resumeText);
  } catch {
    resumeIntelligence = null; // profile agent continues with raw text
  }

  // ── Step 2: GitHub Intelligence ─────────────────────────────────────────────
  let github = null;
  if (githubUrl) {
    try {
      github = await analyzeGitHub(githubUrl);
    } catch {
      github = null;
    }
  }

  // ── Step 3: Groq — combine both intelligence sources ────────────────────────
  if (!isGroqConfigured()) {
    return buildFallbackProfile({ resumeText, resumeIntelligence, targetRole, github });
  }

  const prompt = [
    {
      role: 'system',
      content: `You are a professional candidate profile generator.
You are given structured Resume Intelligence and GitHub Intelligence for a candidate.
Combine both sources and return a single unified JSON candidate profile.
Return ONLY valid JSON with exactly these keys:
candidateName, targetRole,
technicalSkills (array), frameworks (array), languages (array),
projects (array of {name, description, technologies, url}),
education (array of {institution, degree, field, year}),
experience (array of {company, role, duration, description}),
certifications (array of strings),
achievements (array of strings),
strengths (array of strings),
weaknesses (array of strings),
missingSkills (array of strings — skills expected for the target role but absent),
professionalSummary (string),
resumeSummary (string — 1 to 2 sentences about the resume),
githubSummary (string — 1 to 2 sentences about the GitHub profile),
interviewDifficulty (one of: Beginner, Intermediate, Advanced).
Base everything only on the provided data. Do not invent information.`
    },
    {
      role: 'user',
      content: JSON.stringify({
        targetRole,
        resumeIntelligence: resumeIntelligence ?? { rawText: resumeText.slice(0, 6000) },
        githubIntelligence: github
      })
    }
  ];

  try {
    const content = await askGroq({
      model: MODELS.structural,
      messages: prompt,
      temperature: 0.2,
      json: true
    });

    const parsed = JSON.parse(content);
    return normalizeProfile(parsed, targetRole, github);
  } catch {
    return buildFallbackProfile({ resumeText, resumeIntelligence, targetRole, github });
  }
}

// ── Normalizer ────────────────────────────────────────────────────────────────

function normalizeProfile(parsed, targetRole, github) {
  return {
    targetRole: parsed.targetRole || targetRole || '',
    resumeSummary: parsed.resumeSummary || '',
    githubSummary: parsed.githubSummary || github?.summary || '',
    skills: [
      ...toArray(parsed.technicalSkills),
      ...toArray(parsed.frameworks),
      ...toArray(parsed.languages)
    ].filter(Boolean),
    projects: toArray(parsed.projects).map((p) => ({
      name: String(p.name || ''),
      description: String(p.description || ''),
      technologies: toArray(p.technologies),
      url: String(p.url || '')
    })),
    experience: toArray(parsed.experience).map((e) => ({
      company: String(e.company || ''),
      role: String(e.role || ''),
      duration: String(e.duration || ''),
      description: String(e.description || '')
    })),
    education: toArray(parsed.education).map((e) => ({
      institution: String(e.institution || ''),
      degree: String(e.degree || ''),
      field: String(e.field || ''),
      year: String(e.year || '')
    })),
    certifications: toArray(parsed.certifications).map(String),
    achievements: toArray(parsed.achievements).map(String),
    strengths: toArray(parsed.strengths).map(String),
    weaknesses: toArray(parsed.weaknesses).map(String),
    missingSkills: toArray(parsed.missingSkills).map(String),
    professionalSummary: parsed.professionalSummary || '',
    interviewDifficulty: ['Beginner', 'Intermediate', 'Advanced'].includes(parsed.interviewDifficulty)
      ? parsed.interviewDifficulty
      : 'Beginner'
  };
}

// ── Fallback (Groq not configured or Groq call failed) ────────────────────────

function buildFallbackProfile({ resumeText, resumeIntelligence, targetRole, github }) {
  const ri = resumeIntelligence;
  return {
    targetRole: targetRole || '',
    resumeSummary: resumeText ? 'Resume uploaded and parsed successfully.' : '',
    githubSummary: github?.summary || '',
    skills: [
      ...toArray(ri?.technicalSkills),
      ...toArray(ri?.frameworks),
      ...toArray(ri?.languages),
      ...toArray(github?.skills)
    ].filter(Boolean),
    projects: ri?.projects?.length
      ? ri.projects
      : (github?.topProjects || []).slice(0, 5).map((r) => ({
          name: r.name,
          description: r.description,
          technologies: r.language ? [r.language] : [],
          url: ''
        })),
    experience: ri?.experience || [],
    education: ri?.education || [],
    certifications: ri?.certifications || [],
    achievements: ri?.achievements || [],
    strengths: ri?.strengths?.length
      ? ri.strengths
      : ['Resume provided', ...(github?.languages?.length ? [`Experience with ${github.languages.join(', ')}`] : [])],
    weaknesses: ri?.weaknesses?.length
      ? ri.weaknesses
      : ['Profile generated without full AI analysis — add GROQ_API_KEY for complete profiling'],
    missingSkills: [],
    professionalSummary: ri?.professionalSummary || `Candidate targeting ${targetRole || 'a software role'}.`,
    interviewDifficulty: ri?.experienceLevel || github?.experienceLevel || 'Beginner'
  };
}

// ── Utility ───────────────────────────────────────────────────────────────────

function toArray(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'string') return [value];
  return [];
}
