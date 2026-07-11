import { analyzeGitHub } from './githubAnalyzer.js';
import { askGroq, isGroqConfigured, MODELS } from './groqClient.js';

export async function generateCandidateProfile({ resumeText, githubUrl, targetRole }) {
  let github = null;

  if (githubUrl) {
    try {
      github = await analyzeGitHub(githubUrl);
    } catch {
      github = null;
    }
  }

  if (!isGroqConfigured()) {
    return buildFallbackProfile({ resumeText, targetRole, github });
  }

  const prompt = [
    {
      role: 'system',
      content: `You are a professional candidate profile analyzer.
Analyze the provided resume text and GitHub intelligence data, then return a structured JSON profile.
Return ONLY valid JSON with exactly these keys:
candidateName, targetRole, technicalSkills (array), frameworks (array), languages (array),
projects (array of {name, description, technologies, url}),
education (array of {institution, degree, field, year}),
experience (array of {company, role, duration, description}),
certifications (array of strings),
strengths (array of strings),
weaknesses (array of strings),
missingSkills (array of strings),
professionalSummary (string),
resumeSummary (string),
githubSummary (string),
interviewDifficulty (one of: Beginner, Intermediate, Advanced).
Be accurate, concise, and base everything only on the provided data.`
    },
    {
      role: 'user',
      content: JSON.stringify({
        targetRole,
        resumeText: resumeText.slice(0, 6000),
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
    return buildFallbackProfile({ resumeText, targetRole, github });
  }
}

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
    strengths: toArray(parsed.strengths).map(String),
    weaknesses: toArray(parsed.weaknesses).map(String),
    missingSkills: toArray(parsed.missingSkills).map(String),
    professionalSummary: parsed.professionalSummary || '',
    interviewDifficulty: ['Beginner', 'Intermediate', 'Advanced'].includes(parsed.interviewDifficulty)
      ? parsed.interviewDifficulty
      : 'Beginner'
  };
}

function buildFallbackProfile({ resumeText, targetRole, github }) {
  return {
    targetRole: targetRole || '',
    resumeSummary: resumeText ? 'Resume uploaded and parsed successfully.' : '',
    githubSummary: github?.summary || '',
    skills: github?.skills || [],
    projects: (github?.topProjects || []).slice(0, 5).map((r) => ({
      name: r.name,
      description: r.description,
      technologies: r.language ? [r.language] : [],
      url: ''
    })),
    experience: [],
    education: [],
    certifications: [],
    strengths: [
      'Resume provided',
      ...(github?.languages?.length ? [`Experience with ${github.languages.join(', ')}`] : [])
    ],
    weaknesses: ['Profile generated without AI analysis — add GROQ_API_KEY for full analysis'],
    missingSkills: [],
    professionalSummary: `Candidate targeting ${targetRole || 'a software role'}.`,
    interviewDifficulty: github?.experienceLevel || 'Beginner'
  };
}

function toArray(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'string') return [value];
  return [];
}
