import mongoose from 'mongoose';

const candidateProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true
    },
    targetRole: {
      type: String,
      trim: true,
      default: ''
    },
    resumeFileName: {
      type: String,
      default: ''
    },
    resumeText: {
      type: String,
      default: ''
    },
    resumeSummary: {
      type: String,
      default: ''
    },
    githubUrl: {
      type: String,
      trim: true,
      default: ''
    },
    githubSummary: {
      type: String,
      default: ''
    },
    skills: {
      type: [String],
      default: []
    },
    projects: {
      type: [
        {
          name: String,
          description: String,
          technologies: [String],
          url: String
        }
      ],
      default: []
    },
    experience: {
      type: [
        {
          company: String,
          role: String,
          duration: String,
          description: String
        }
      ],
      default: []
    },
    education: {
      type: [
        {
          institution: String,
          degree: String,
          field: String,
          year: String
        }
      ],
      default: []
    },
    certifications: {
      type: [String],
      default: []
    },
    strengths: {
      type: [String],
      default: []
    },
    weaknesses: {
      type: [String],
      default: []
    },
    missingSkills: {
      type: [String],
      default: []
    },
    professionalSummary: {
      type: String,
      default: ''
    },
    interviewDifficulty: {
      type: String,
      enum: ['Beginner', 'Intermediate', 'Advanced', ''],
      default: ''
    }
  },
  { timestamps: true }
);

export default mongoose.model('CandidateProfile', candidateProfileSchema);
