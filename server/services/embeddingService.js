import { getAstraCollection } from '../config/astradb.js';

// ── Profile → text chunks ─────────────────────────────────────────────────────

function buildChunks(profile) {
  const chunks = [];

  const push = (type, text) => {
    const clean = text?.trim();
    if (clean) chunks.push({ type, text: clean });
  };

  push('professionalSummary', profile.professionalSummary);

  if (profile.skills?.length) {
    push('skills', `Skills: ${profile.skills.join(', ')}`);
  }

  if (profile.projects?.length) {
    const text = profile.projects
      .map((p) => `${p.name}: ${p.description}${p.technologies?.length ? ` [${p.technologies.join(', ')}]` : ''}`)
      .join(' | ');
    push('projects', `Projects: ${text}`);
  }

  if (profile.education?.length) {
    const text = profile.education
      .map((e) => `${e.degree} in ${e.field} at ${e.institution} (${e.year})`)
      .join(' | ');
    push('education', `Education: ${text}`);
  }

  if (profile.experience?.length) {
    const text = profile.experience
      .map((e) => `${e.role} at ${e.company} (${e.duration}): ${e.description}`)
      .join(' | ');
    push('experience', `Experience: ${text}`);
  }

  if (profile.certifications?.length) {
    push('certifications', `Certifications: ${profile.certifications.join(', ')}`);
  }

  if (profile.achievements?.length) {
    push('achievements', `Achievements: ${profile.achievements.join(', ')}`);
  }

  if (profile.strengths?.length) {
    push('strengths', `Strengths: ${profile.strengths.join(', ')}`);
  }

  if (profile.weaknesses?.length) {
    push('weaknesses', `Weaknesses: ${profile.weaknesses.join(', ')}`);
  }

  return chunks;
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function storeCandidateEmbeddings(candidateProfile) {
  const chunks = buildChunks(candidateProfile);

  if (!chunks.length) {
    console.warn('[embeddingService] No chunks generated for profile:', candidateProfile._id);
    return { success: false, reason: 'no_chunks' };
  }

  const collection = await getAstraCollection();

  const documents = chunks.map((chunk) => ({
    _id: `${String(candidateProfile._id)}_${chunk.type}`,
    $vectorize: chunk.text,           // Astra DB generates the embedding server-side
    text: chunk.text,
    metadata: {
      candidateId: String(candidateProfile._id),
      userId:      String(candidateProfile.userId),
      targetRole:  candidateProfile.targetRole || '',
      chunkType:   chunk.type,
      createdAt:   new Date().toISOString()
    }
  }));

  // upsertMany — overwrites existing chunks on re-registration
  await collection.insertMany(documents, { ordered: false });

  console.log(`[embeddingService] Stored ${documents.length} chunks for candidate ${candidateProfile._id}`);
  return { success: true, chunks: documents.length };
}
