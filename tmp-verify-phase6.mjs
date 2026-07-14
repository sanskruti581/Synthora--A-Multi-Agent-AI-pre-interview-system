import 'dotenv/config';
import mongoose from 'mongoose';
import User from './server/models/User.js';
import CandidateProfile from './server/models/CandidateProfile.js';
import { storeCandidateEmbeddings } from './server/services/embeddingService.js';
import { retrieveCandidateContext } from './server/services/vectorSearchService.js';
import { connectDB } from './server/config/db.js';
import { getAstraCollection } from './server/config/astradb.js';

await connectDB();

const email = 'phase6-check+' + Date.now() + '@example.com';
const user = await User.create({ name: 'Phase6 Checker', email, password: 'TestPass123!', role: 'candidate' });
const profile = await CandidateProfile.create({
  userId: user._id,
  targetRole: 'Full-Stack Developer',
  professionalSummary: 'Senior full-stack engineer focused on React, Node.js, MongoDB, and secure APIs.',
  skills: ['React', 'Node.js', 'MongoDB', 'JWT', 'REST APIs'],
  projects: [{ name: 'Synthora', description: 'Built a multi-agent interview platform.', technologies: ['React', 'Node.js', 'MongoDB'] }],
  experience: [{ company: 'Acme', role: 'Software Engineer', duration: '2022-present', description: 'Built and shipped scalable web apps.' }],
  strengths: ['Communication', 'Problem solving'],
  weaknesses: ['Deployments'],
  missingSkills: ['Docker', 'Kubernetes'],
  certifications: ['AWS Cloud Practitioner']
});

await storeCandidateEmbeddings(profile);
const collection = await getAstraCollection();
const docs = [];
const cursor = collection.find({ 'metadata.candidateId': String(profile._id) }, { limit: 10, includeSimilarity: true });
for await (const doc of cursor) docs.push(doc);
const context = await retrieveCandidateContext(String(profile._id), 'Full-Stack Developer');

console.log(JSON.stringify({
  userId: String(user._id),
  profileId: String(profile._id),
  astraDocsFound: docs.length,
  contextLength: context.length,
  firstDocType: docs[0]?.metadata?.chunkType || null
}, null, 2));

await mongoose.disconnect();
