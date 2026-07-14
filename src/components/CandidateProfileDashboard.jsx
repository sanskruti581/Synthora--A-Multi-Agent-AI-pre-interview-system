import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  AlertCircle,
  BookOpen,
  Briefcase,
  Code2,
  FileText,
  GraduationCap,
  LoaderCircle,
  Medal,
  Sparkles,
  Star,
  Trophy,
  UserRound,
  Wrench
} from 'lucide-react';
import { getProfile } from '../services/profileApi.js';

function getStoredUserId(token) {
  try {
    if (!token) return null;
    const payload = token.split('.')[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    const decoded = JSON.parse(atob(padded));
    return decoded.id || decoded.userId || null;
  } catch {
    return null;
  }
}

function getStoredUser() {
  try {
    const raw = localStorage.getItem('synthora_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const LANGUAGE_KEYWORDS = ['javascript', 'typescript', 'python', 'java', 'c#', 'c++', 'c ', 'go', 'ruby', 'php', 'kotlin', 'swift', 'sql', 'html', 'css', 'dart', 'scala', 'rust'];
const FRAMEWORK_KEYWORDS = ['react', 'next', 'vue', 'angular', 'node', 'express', 'nestjs', 'django', 'flask', 'fastapi', 'spring', '.net', 'tailwind', 'bootstrap', 'redux', 'svelte', 'laravel', 'ember', 'meteor'];

function getCompletionPercent(profile = null) {
  if (!profile) return 0;
  const fields = [
    profile.targetRole,
    profile.professionalSummary,
    profile.resumeSummary,
    profile.githubSummary,
    profile.skills?.length,
    profile.projects?.length,
    profile.education?.length,
    profile.experience?.length,
    profile.certifications?.length,
    profile.achievements?.length,
    profile.strengths?.length,
    profile.weaknesses?.length,
    profile.interviewDifficulty
  ];
  const filled = fields.filter(Boolean).length;
  return Math.min(100, Math.round((filled / fields.length) * 100));
}

export default function CandidateProfileDashboard() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const token = localStorage.getItem('synthora_token');
  const user = useMemo(() => getStoredUser(), []);
  const userId = token ? getStoredUserId(token) : null;

  useEffect(() => {
    let isMounted = true;

    async function loadProfile() {
      if (!userId) {
        if (isMounted) {
          setLoading(false);
          setError('Invalid authentication token. Please sign in again.');
          setProfile(null);
        }
        return;
      }

      try {
        const data = await getProfile({ token, userId });
        if (isMounted) {
          setProfile(data?.profile || null);
          setError('');
        }
      } catch (err) {
        if (!isMounted) return;
        if (err?.response?.status === 404) {
          setProfile(null);
          setError('');
        } else {
          setProfile(null);
          setError(err?.response?.data?.error || 'Unable to load the candidate profile right now.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    loadProfile();
    return () => {
      isMounted = false;
    };
  }, [token, userId]);

  const sectionCards = useMemo(() => {
    const skills = Array.isArray(profile?.skills) ? profile.skills : [];
    const languages = filterSkills(skills, LANGUAGE_KEYWORDS);
    const frameworks = filterSkills(skills, FRAMEWORK_KEYWORDS);
    const technicalSkills = skills.filter((skill) => !languages.includes(skill) && !frameworks.includes(skill));
    const completion = getCompletionPercent(profile);
    const cards = [
      {
        title: 'Candidate Information',
        items: [
          ['Candidate Name', user?.name || 'Not available'],
          ['Email', user?.email || 'Not available'],
          ['Target Role', profile?.targetRole || 'Not available'],
          ['Resume Filename', profile?.resumeFileName || 'Not available']
        ]
      },
      {
        title: 'Professional Summary',
        value: profile?.professionalSummary || profile?.resumeSummary || 'No professional summary available yet.'
      },
      {
        title: 'Resume Score',
        value: profile?.resumeSummary ? 'Available in profile summary' : 'Not available from the current profile data.'
      },
      {
        title: 'Interview Difficulty',
        value: profile?.interviewDifficulty || 'Not available'
      },
      {
        title: 'Technical Skills',
        items: technicalSkills.length > 0 ? technicalSkills : ['No technical skills captured yet.']
      },
      {
        title: 'Soft Skills',
        items: Array.isArray(profile?.strengths) && profile.strengths.length > 0 ? profile.strengths : ['No soft skills captured yet.']
      },
      {
        title: 'Programming Languages',
        items: languages.length > 0 ? languages : ['No programming languages captured yet.']
      },
      {
        title: 'Frameworks',
        items: frameworks.length > 0 ? frameworks : ['No frameworks captured yet.']
      },
      {
        title: 'Projects',
        items: Array.isArray(profile?.projects) && profile.projects.length > 0
          ? profile.projects.map((project) => ({
              title: project.name || 'Untitled project',
              description: project.description || 'No description available.',
              tags: Array.isArray(project.technologies) && project.technologies.length > 0 ? project.technologies : ['No technologies listed'],
              link: project.url || null
            }))
          : ['No projects captured yet.']
      },
      {
        title: 'Education',
        items: Array.isArray(profile?.education) && profile.education.length > 0
          ? profile.education.map((item) => `${item.institution || 'Institution'} • ${item.degree || 'Degree'} • ${item.year || 'Year unavailable'}`)
          : ['No education details captured yet.']
      },
      {
        title: 'Experience',
        items: Array.isArray(profile?.experience) && profile.experience.length > 0
          ? profile.experience.map((item) => `${item.role || 'Role'} at ${item.company || 'Company'} • ${item.duration || 'Duration unavailable'}`)
          : ['No experience details captured yet.']
      },
      {
        title: 'Certifications',
        items: Array.isArray(profile?.certifications) && profile.certifications.length > 0 ? profile.certifications : ['No certifications captured yet.']
      },
      {
        title: 'Achievements',
        items: Array.isArray(profile?.achievements) && profile.achievements.length > 0 ? profile.achievements : ['No achievements captured yet.']
      },
      {
        title: 'Strengths',
        items: Array.isArray(profile?.strengths) && profile.strengths.length > 0 ? profile.strengths : ['No strengths captured yet.']
      },
      {
        title: 'Weaknesses',
        items: Array.isArray(profile?.weaknesses) && profile.weaknesses.length > 0 ? profile.weaknesses : ['No weaknesses captured yet.']
      },
      {
        title: 'GitHub Information',
        items: [
          ['GitHub Profile URL', profile?.githubUrl || 'Not provided'],
          ['Repository Count', 'Not available from current profile data'],
          ['Top Languages', languages.length > 0 ? languages.slice(0, 3).join(', ') : 'Not available'],
          ['Total Stars', 'Not available from current profile data'],
          ['GitHub Summary', profile?.githubSummary || 'No GitHub summary available yet.']
        ]
      },
      {
        title: 'Missing Skills',
        items: Array.isArray(profile?.missingSkills) && profile.missingSkills.length > 0 ? profile.missingSkills : ['No missing skills captured yet.']
      }
    ];

    return { cards, completion };
  }, [profile, user]);

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  return (
    <section className="mx-auto mt-8 max-w-6xl rounded-3xl border border-slate-200 bg-white/90 p-6 shadow-2xl shadow-slate-200/70 sm:p-8">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-indigo-700">
            <Sparkles className="h-3.5 w-3.5" />
            Candidate dashboard
          </div>
          <h2 className="text-2xl font-bold text-slate-950">Your generated profile</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            This dashboard pulls your profile data from MongoDB through the existing profile API. Astra DB remains reserved for interview-time vector search.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          <p className="font-semibold text-slate-900">Signed in as</p>
          <p>{user?.name || 'Candidate'}</p>
          <p>{user?.email || 'No email available'}</p>
        </div>
      </div>

      {!loading && !error && profile && (
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-indigo-100 bg-indigo-50 p-4">
            <p className="text-sm font-semibold text-indigo-700">Profile Completion</p>
            <p className="mt-2 text-3xl font-bold text-slate-950">{sectionCards.completion}%</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-sm font-semibold text-slate-700">Target Role</p>
            <p className="mt-2 text-lg font-bold text-slate-950">{profile?.targetRole || 'Not available'}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-sm font-semibold text-slate-700">Interview Difficulty</p>
            <p className="mt-2 text-lg font-bold text-slate-950">{profile?.interviewDifficulty || 'Not available'}</p>
          </div>
        </div>
      )}

      {loading && (
        <div className="mt-8 flex items-center justify-center gap-3 rounded-2xl border border-indigo-100 bg-indigo-50 px-4 py-10 text-sm font-medium text-indigo-700">
          <LoaderCircle className="h-5 w-5 animate-spin" />
          Loading your candidate profile...
        </div>
      )}

      {!loading && error && (
        <div className="mt-8 rounded-2xl border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-700">
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="h-4 w-4" />
            {error}
          </div>
        </div>
      )}

      {!loading && !error && !profile && (
        <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center text-sm text-slate-600">
          Candidate profile has not been generated yet.
        </div>
      )}

      {!loading && !error && profile && (
        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          {sectionCards.cards.map((section) => (
            <article key={section.title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center gap-2">
                <SectionIcon title={section.title} />
                <h3 className="text-lg font-semibold text-slate-900">{section.title}</h3>
              </div>
              {section.items ? (
                <div className="space-y-2 text-sm text-slate-600">
                  {section.items.map((item, idx) => (
                    <div key={`${section.title}-${idx}`} className="rounded-xl bg-slate-50 px-3 py-2">
                      {Array.isArray(item) ? (
                        <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                          <span className="font-medium text-slate-700">{item[0]}</span>
                          <span className="text-slate-600">{item[1]}</span>
                        </div>
                      ) : (
                        typeof item === 'object' ? (
                          <div className="space-y-2">
                            <div className="font-semibold text-slate-800">{item.title}</div>
                            {item.description && <p className="text-slate-600">{item.description}</p>}
                            {item.tags && (
                              <div className="flex flex-wrap gap-2">
                                {item.tags.map((tag) => (
                                  <span key={`${item.title}-${tag}`} className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">{tag}</span>
                                ))}
                              </div>
                            )}
                            {item.link && (
                              <a href={item.link} target="_blank" rel="noreferrer" className="text-sm font-medium text-indigo-600 hover:text-indigo-500">
                                View project ↗
                              </a>
                            )}
                          </div>
                        ) : (
                          item
                        )
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm leading-7 text-slate-600">{section.value}</p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function filterSkills(skills, keywords) {
  return skills.filter((skill) => {
    const normalized = String(skill).toLowerCase();
    return keywords.some((keyword) => normalized.includes(keyword));
  });
}

function SectionIcon({ title }) {
  if (title.includes('Candidate')) return <UserRound className="h-4 w-4 text-indigo-600" />;
  if (title.includes('Professional')) return <Sparkles className="h-4 w-4 text-indigo-600" />;
  if (title.includes('Resume')) return <FileText className="h-4 w-4 text-amber-500" />;
  if (title.includes('Interview')) return <Briefcase className="h-4 w-4 text-emerald-600" />;
  if (title.includes('Technical')) return <Code2 className="h-4 w-4 text-sky-600" />;
  if (title.includes('Soft')) return <Trophy className="h-4 w-4 text-violet-600" />;
  if (title.includes('Programming')) return <Wrench className="h-4 w-4 text-cyan-600" />;
  if (title.includes('Frameworks')) return <Wrench className="h-4 w-4 text-cyan-600" />;
  if (title.includes('Projects')) return <Medal className="h-4 w-4 text-amber-600" />;
  if (title.includes('Education')) return <GraduationCap className="h-4 w-4 text-emerald-600" />;
  if (title.includes('Experience')) return <Briefcase className="h-4 w-4 text-indigo-600" />;
  if (title.includes('Certifications')) return <BookOpen className="h-4 w-4 text-rose-600" />;
  if (title.includes('Achievements')) return <Trophy className="h-4 w-4 text-amber-500" />;
  if (title.includes('Strengths')) return <Star className="h-4 w-4 text-emerald-600" />;
  if (title.includes('Weaknesses')) return <AlertCircle className="h-4 w-4 text-rose-600" />;
  if (title.includes('GitHub')) return <Code2 className="h-4 w-4 text-slate-700" />;
  if (title.includes('Missing')) return <AlertCircle className="h-4 w-4 text-amber-600" />;
  return <Sparkles className="h-4 w-4 text-slate-600" />;
}
