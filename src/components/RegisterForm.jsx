import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { registerUser } from '../services/authApi.js';
import { createProfile } from '../services/profileApi.js';

const TARGET_ROLES = [
  'AI Engineer',
  'Machine Learning Engineer',
  'Data Scientist',
  'Backend Developer',
  'Frontend Developer',
  'Full Stack Developer',
  'Java Developer',
  'Python Developer',
  'DevOps Engineer',
  'Cyber Security Engineer',
  'Cloud Engineer'
];

const STEPS = ['Account', 'Resume & Profile', 'Creating Profile'];

function validate(fields) {
  const errors = {};
  if (!fields.name.trim()) errors.name = 'Full name is required';
  if (!fields.email.trim()) errors.email = 'Email is required';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) errors.email = 'Enter a valid email';
  if (!fields.password) errors.password = 'Password is required';
  else if (fields.password.length < 8) errors.password = 'Password must be at least 8 characters';
  if (!fields.confirmPassword) errors.confirmPassword = 'Please confirm your password';
  else if (fields.password !== fields.confirmPassword) errors.confirmPassword = 'Passwords do not match';
  if (!fields.resume) errors.resume = 'Resume PDF is required';
  else if (fields.resume.type !== 'application/pdf') errors.resume = 'Only PDF files are accepted';
  if (!fields.targetRole) errors.targetRole = 'Please select a target role';
  if (fields.githubUrl && !/^https?:\/\/(www\.)?github\.com\/[a-zA-Z0-9_-]+/.test(fields.githubUrl)) {
    errors.githubUrl = 'Enter a valid GitHub profile URL';
  }
  return errors;
}

export default function RegisterForm() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [fields, setFields] = useState({
    name: '', email: '', password: '', confirmPassword: '',
    resume: null, githubUrl: '', targetRole: ''
  });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  function handleChange(e) {
    const { name, value, files } = e.target;
    setFields((prev) => ({ ...prev, [name]: files ? files[0] : value }));
    setErrors((prev) => ({ ...prev, [name]: '' }));
    setServerError('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const validationErrors = validate(fields);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setLoading(true);
    setStep(2);
    setServerError('');

    try {
      // Step 1 — Register
      const authData = await registerUser({
        name: fields.name.trim(),
        email: fields.email.trim(),
        password: fields.password
      });

      // Step 2 — Create profile
      await createProfile({
        token: authData.token,
        resumeFile: fields.resume,
        githubUrl: fields.githubUrl.trim(),
        targetRole: fields.targetRole
      });

      setSuccess(true);
      setTimeout(() => navigate('/login'), 2000);
    } catch (err) {
      const message = err?.response?.data?.error || 'Registration failed. Please try again.';
      setServerError(message);
      setStep(0);
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <div className="flex flex-col items-center gap-4 py-10 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
          <svg className="h-8 w-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h2 className="text-xl font-bold text-slate-900">Profile Created Successfully!</h2>
        <p className="text-sm text-slate-500">Redirecting you to login...</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {/* Progress Steps */}
      <div className="flex items-center justify-between mb-6">
        {STEPS.map((label, i) => (
          <div key={label} className="flex flex-1 items-center">
            <div className="flex flex-col items-center gap-1">
              <div className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                i < step ? 'bg-indigo-600 text-white' :
                i === step ? 'bg-indigo-600 text-white ring-4 ring-indigo-100' :
                'bg-slate-100 text-slate-400'
              }`}>
                {i < step ? (
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                ) : i + 1}
              </div>
              <span className={`text-xs font-medium ${i === step ? 'text-indigo-600' : 'text-slate-400'}`}>{label}</span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={`mx-2 h-0.5 flex-1 transition-colors ${i < step ? 'bg-indigo-600' : 'bg-slate-200'}`} />
            )}
          </div>
        ))}
      </div>

      {/* Server error */}
      {serverError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {serverError}
        </div>
      )}

      {/* Loading state */}
      {loading && (
        <div className="flex flex-col items-center gap-3 py-6">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-600" />
          <p className="text-sm font-medium text-slate-600">Generating your candidate profile with AI...</p>
          <p className="text-xs text-slate-400">This may take up to 30 seconds</p>
        </div>
      )}

      {!loading && (
        <>
          {/* Account fields */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Account Details</h3>

            <Field label="Full Name" error={errors.name}>
              <input name="name" type="text" value={fields.name} onChange={handleChange}
                placeholder="Jane Smith"
                className={inputClass(errors.name)} />
            </Field>

            <Field label="Email Address" error={errors.email}>
              <input name="email" type="email" value={fields.email} onChange={handleChange}
                placeholder="jane@example.com"
                className={inputClass(errors.email)} />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Password" error={errors.password}>
                <input name="password" type="password" value={fields.password} onChange={handleChange}
                  placeholder="Min. 8 characters"
                  className={inputClass(errors.password)} />
              </Field>
              <Field label="Confirm Password" error={errors.confirmPassword}>
                <input name="confirmPassword" type="password" value={fields.confirmPassword} onChange={handleChange}
                  placeholder="Repeat password"
                  className={inputClass(errors.confirmPassword)} />
              </Field>
            </div>
          </div>

          {/* Profile fields */}
          <div className="space-y-4 pt-2">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Profile Details</h3>

            <Field label="Target Role" error={errors.targetRole}>
              <select name="targetRole" value={fields.targetRole} onChange={handleChange}
                className={inputClass(errors.targetRole)}>
                <option value="">Select a role...</option>
                {TARGET_ROLES.map((role) => (
                  <option key={role} value={role}>{role}</option>
                ))}
              </select>
            </Field>

            <Field label="Resume (PDF only)" error={errors.resume}>
              <input name="resume" type="file" accept="application/pdf" onChange={handleChange}
                className="block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-indigo-50 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100" />
              {fields.resume && (
                <p className="mt-1 text-xs text-slate-500">{fields.resume.name}</p>
              )}
            </Field>

            <Field label="GitHub Profile URL (optional)" error={errors.githubUrl}>
              <input name="githubUrl" type="url" value={fields.githubUrl} onChange={handleChange}
                placeholder="https://github.com/username"
                className={inputClass(errors.githubUrl)} />
            </Field>
          </div>

          <button type="submit"
            className="w-full rounded-lg bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-200 transition hover:bg-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-200">
            Create Account & Generate Profile
          </button>

          <p className="text-center text-sm text-slate-500">
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-indigo-600 hover:text-indigo-500">Sign in</Link>
          </p>
        </>
      )}
    </form>
  );
}

function Field({ label, error, children }) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-slate-700">{label}</label>
      {children}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

function inputClass(error) {
  return `w-full rounded-lg border px-3 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:ring-4 ${
    error
      ? 'border-red-300 bg-red-50 focus:border-red-400 focus:ring-red-100'
      : 'border-slate-200 bg-white focus:border-indigo-400 focus:ring-indigo-100'
  }`;
}
