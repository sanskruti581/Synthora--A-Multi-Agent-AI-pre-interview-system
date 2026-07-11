import CandidateProfile from '../models/CandidateProfile.js';
import { getAstraCollection } from '../config/astradb.js';

function buildSearchText(profile, targetRole) {
  const parts = [];

  if (targetRole) {
    parts.push(`target role ${targetRole}`);
  }

  if (profile?.professionalSummary) {
    parts.push(profile.professionalSummary);
  }

  if (profile?.skills?.length) {
    parts.push(`skills ${profile.skills.join(', ')}`);
  }

  if (profile?.projects?.length) {
    const projects = profile.projects
      .slice(0, 3)
      .map((project) => `${project.name}${project.technologies?.length ? ` (${project.technologies.join(', ')})` : ''}`)
      .join(' | ');
    if (projects) parts.push(`projects ${projects}`);
  }

  if (profile?.experience?.length) {
    const experience = profile.experience
      .slice(0, 3)
      .map((item) => `${item.role} at ${item.company}`)
      .join(' | ');
    if (experience) parts.push(`experience ${experience}`);
  }

  if (profile?.strengths?.length) {
    parts.push(`strengths ${profile.strengths.join(', ')}`);
  }

  if (profile?.weaknesses?.length) {
    parts.push(`weaknesses ${profile.weaknesses.join(', ')}`);
  }

  return parts.join(' | ').trim();
}

function normalizeContextDoc(doc) {
  const similarity = typeof doc?.$similarity === 'number' ? doc.$similarity : null;
  const text = typeof doc?.text === 'string' ? doc.text.trim() : '';
  const metadata = doc?.metadata || {};

  return {
    id: doc?._id || null,
    text,
    similarity,
    chunkType: metadata.chunkType || 'resume-chunk',
    candidateId: metadata.candidateId || null,
    targetRole: metadata.targetRole || null,
    createdAt: metadata.createdAt || null
  };
}

export async function retrieveCandidateContext(candidateId, targetRole) {
  const candidateKey = String(candidateId || '').trim();
  if (!candidateKey) {
    return [];
  }

  let profile = null;
  try {
    profile = await CandidateProfile.findById(candidateKey).lean();
  } catch (error) {
    console.warn('[vectorSearchService] Unable to load candidate profile for search:', error.message);
  }

  const searchText = buildSearchText(profile, targetRole);

  try {
    const collection = await getAstraCollection();
    const cursor = collection.find(
      { 'metadata.candidateId': candidateKey },
      {
        sort: { $vectorize: searchText || `resume context for ${targetRole || 'candidate'}` },
        includeSimilarity: true,
        limit: 8
      }
    );

    const docs = [];
    for await (const doc of cursor) {
      const normalized = normalizeContextDoc(doc);
      if (normalized.text) docs.push(normalized);
    }

    return docs.sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0));
  } catch (error) {
    console.warn('[vectorSearchService] Astra vector search failed:', error.message);
    return [];
  }
}
