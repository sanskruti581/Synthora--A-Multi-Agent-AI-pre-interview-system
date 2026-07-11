import https from 'https';
import { askGroq, isGroqConfigured, MODELS } from './groqClient.js';

// ── HTTP helper ────────────────────────────────────────────────────────────────

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const options = {
      headers: {
        'User-Agent': 'Synthora-GitHub-Analyzer',
        Accept: 'application/vnd.github+json',
        ...(process.env.GITHUB_TOKEN
          ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }
          : {})
      }
    };
    https.get(url, options, (res) => {
      let raw = '';
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        if (res.statusCode === 404) return reject(new Error('GITHUB_USER_NOT_FOUND'));
        if (res.statusCode === 403) return reject(new Error('GITHUB_RATE_LIMITED'));
        try { resolve(JSON.parse(raw)); } catch { resolve({}); }
      });
    }).on('error', reject);
  });
}

// ── URL validation & username extraction ──────────────────────────────────────

function extractUsername(githubUrl) {
  if (!githubUrl || typeof githubUrl !== 'string') return null;
  const match = githubUrl.trim().match(/^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/?$/);
  return match ? match[1] : null;
}

// ── Language / framework detection ────────────────────────────────────────────

const FRAMEWORK_KEYWORDS = [
  'react', 'vue', 'angular', 'svelte', 'nextjs', 'next.js', 'nuxt',
  'express', 'fastapi', 'django', 'flask', 'spring', 'rails', 'laravel',
  'nestjs', 'nest.js', 'graphql', 'tailwind', 'bootstrap', 'pytorch',
  'tensorflow', 'keras', 'scikit', 'pandas', 'numpy', 'langchain',
  'electron', 'tauri', 'flutter', 'react-native', 'expo'
];

const TOOL_KEYWORDS = [
  'docker', 'kubernetes', 'k8s', 'terraform', 'ansible', 'jenkins',
  'github-actions', 'ci-cd', 'aws', 'gcp', 'azure', 'mongodb', 'postgres',
  'postgresql', 'mysql', 'redis', 'kafka', 'rabbitmq', 'nginx', 'vite',
  'webpack', 'jest', 'pytest', 'cypress'
];

function detectFromTopics(topics = []) {
  const frameworks = [];
  const tools = [];
  for (const t of topics) {
    const lower = t.toLowerCase();
    if (FRAMEWORK_KEYWORDS.some((f) => lower.includes(f))) frameworks.push(t);
    else if (TOOL_KEYWORDS.some((k) => lower.includes(k))) tools.push(t);
  }
  return { frameworks, tools };
}

function aggregateIntelligence(repos) {
  const langCount = {};
  const frameworkSet = new Set();
  const toolSet = new Set();

  for (const repo of repos) {
    if (repo.language) {
      langCount[repo.language] = (langCount[repo.language] || 0) + 1;
    }
    const { frameworks, tools } = detectFromTopics(repo.topics || []);
    frameworks.forEach((f) => frameworkSet.add(f));
    tools.forEach((t) => toolSet.add(t));
  }

  const languages = Object.entries(langCount)
    .sort((a, b) => b[1] - a[1])
    .map(([lang]) => lang);

  return {
    languages,
    frameworks: [...frameworkSet],
    tools: [...toolSet]
  };
}

// ── Experience level heuristic (used in fallback) ─────────────────────────────

function inferExperienceLevel(profile, repos) {
  const repoCount = profile.public_repos || 0;
  const totalStars = repos.reduce((s, r) => s + (r.stargazers_count || 0), 0);
  const followers = profile.followers || 0;

  if (repoCount >= 30 || totalStars >= 50 || followers >= 100) return 'Advanced';
  if (repoCount >= 10 || totalStars >= 10 || followers >= 20) return 'Intermediate';
  return 'Beginner';
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function analyzeGitHub(githubUrl) {
  const username = extractUsername(githubUrl);
  if (!username) {
    throw new Error('INVALID_GITHUB_URL');
  }

  let profile, repos;
  try {
    [profile, repos] = await Promise.all([
      fetchJson(`https://api.github.com/users/${username}`),
      fetchJson(`https://api.github.com/users/${username}/repos?sort=pushed&per_page=50`)
    ]);
  } catch (err) {
    throw err; // propagate GITHUB_USER_NOT_FOUND / GITHUB_RATE_LIMITED / network errors
  }

  if (!Array.isArray(repos)) repos = [];

  // Sort: stars desc, then push date desc
  const sortedRepos = [...repos].sort((a, b) => {
    const starDiff = (b.stargazers_count || 0) - (a.stargazers_count || 0);
    if (starDiff !== 0) return starDiff;
    return new Date(b.pushed_at || 0) - new Date(a.pushed_at || 0);
  });

  const topRepos = sortedRepos.slice(0, 10);
  const { languages, frameworks, tools } = aggregateIntelligence(sortedRepos);

  const profileData = {
    name: profile.name || username,
    bio: profile.bio || '',
    followers: profile.followers || 0,
    following: profile.following || 0,
    publicRepositories: profile.public_repos || 0
  };

  const topProjects = topRepos.map((r) => ({
    name: r.name || '',
    description: r.description || '',
    language: r.language || '',
    stars: r.stargazers_count || 0,
    forks: r.forks_count || 0,
    topics: r.topics || []
  }));

  // ── Groq-enhanced analysis ─────────────────────────────────────────────────
  if (isGroqConfigured()) {
    try {
      const prompt = [
        {
          role: 'system',
          content: `You are a GitHub profile analyst. Given a developer's GitHub data, return ONLY valid JSON with exactly these keys:
skills (array of strings),
experienceLevel (one of: Beginner, Intermediate, Advanced),
summary (string, 2-3 sentences about the developer based on their GitHub activity).
Be concise and accurate.`
        },
        {
          role: 'user',
          content: JSON.stringify({
            profile: profileData,
            languages,
            frameworks,
            tools,
            topProjects
          })
        }
      ];

      const content = await askGroq({
        model: MODELS.structural,
        messages: prompt,
        temperature: 0.2,
        json: true
      });

      const ai = JSON.parse(content);

      return {
        profile: profileData,
        languages,
        frameworks,
        tools,
        topProjects,
        skills: Array.isArray(ai.skills) ? ai.skills.map(String) : languages,
        experienceLevel: ['Beginner', 'Intermediate', 'Advanced'].includes(ai.experienceLevel)
          ? ai.experienceLevel
          : inferExperienceLevel(profile, repos),
        summary: typeof ai.summary === 'string' ? ai.summary : profileData.bio
      };
    } catch {
      // fall through to heuristic result
    }
  }

  // ── Fallback (no Groq or Groq error) ──────────────────────────────────────
  return {
    profile: profileData,
    languages,
    frameworks,
    tools,
    topProjects,
    skills: [...new Set([...languages, ...frameworks])],
    experienceLevel: inferExperienceLevel(profile, repos),
    summary: profileData.bio || `${username} has ${profileData.publicRepositories} public repositories on GitHub.`
  };
}
