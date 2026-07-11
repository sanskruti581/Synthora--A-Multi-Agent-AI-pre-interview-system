import fs from 'fs';
import CandidateProfile from '../models/CandidateProfile.js';
import { uploadResume, extractTextFromPdf } from '../services/resumeParser.js';
import { generateCandidateProfile } from '../services/profileAgent.js';
import { storeCandidateEmbeddings } from '../services/embeddingService.js';

export async function createProfile(req, res) {
  uploadResume(req, res, async (uploadErr) => {
    if (uploadErr) {
      return res.status(400).json({ error: uploadErr.message });
    }

    const { githubUrl, targetRole } = req.body;

    if (!req.file) {
      return res.status(400).json({ error: 'Resume PDF is required' });
    }
    if (!targetRole || !targetRole.trim()) {
      return res.status(400).json({ error: 'targetRole is required' });
    }

    let resumeText = '';
    try {
      resumeText = await extractTextFromPdf(req.file.path);
    } catch {
      return res.status(422).json({ error: 'Failed to parse PDF. Ensure the file is a valid, text-based PDF.' });
    } finally {
      try { fs.unlinkSync(req.file.path); } catch { /* ignore cleanup errors */ }
    }

    let generated;
    try {
      generated = await generateCandidateProfile({
        resumeText,
        githubUrl: githubUrl || '',
        targetRole: targetRole.trim()
      });
    } catch {
      return res.status(500).json({ error: 'Profile generation failed. Please try again.' });
    }

    try {
      const profile = await CandidateProfile.findOneAndUpdate(
        { userId: req.user._id },
        {
          $set: {
            userId: req.user._id,
            targetRole: generated.targetRole,
            resumeFileName: req.file.originalname,
            resumeText,
            resumeSummary: generated.resumeSummary,
            githubUrl: githubUrl || '',
            githubSummary: generated.githubSummary,
            skills: generated.skills,
            projects: generated.projects,
            experience: generated.experience,
            education: generated.education,
            certifications: generated.certifications,
            strengths: generated.strengths,
            weaknesses: generated.weaknesses,
            missingSkills: generated.missingSkills,
            professionalSummary: generated.professionalSummary,
            interviewDifficulty: generated.interviewDifficulty
          }
        },
        { new: true, upsert: true, runValidators: true }
      );

      // Fire-and-forget — Astra DB failure must never block registration
      storeCandidateEmbeddings(profile).catch((err) =>
        console.error('[profileController] Astra DB embedding failed:', err?.message || err)
      );

      return res.status(201).json({ profile });
    } catch {
      return res.status(500).json({ error: 'Failed to save profile to database.' });
    }
  });
}

export async function getProfile(req, res) {
  const { userId } = req.params;

  if (String(req.user._id) !== userId) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const profile = await CandidateProfile.findOne({ userId });
  if (!profile) {
    return res.status(404).json({ error: 'Profile not found' });
  }
  return res.json({ profile });
}

export async function updateProfile(req, res) {
  const { userId } = req.params;

  if (String(req.user._id) !== userId) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const allowed = [
    'targetRole', 'githubUrl', 'skills', 'projects', 'experience',
    'education', 'certifications', 'strengths', 'weaknesses',
    'missingSkills', 'professionalSummary', 'interviewDifficulty'
  ];

  const update = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) update[key] = req.body[key];
  }

  const profile = await CandidateProfile.findOneAndUpdate(
    { userId },
    { $set: update },
    { new: true, runValidators: true }
  );

  if (!profile) {
    return res.status(404).json({ error: 'Profile not found' });
  }
  return res.json({ profile });
}
