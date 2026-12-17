import { useState } from 'react';
import { AlertCircle, CheckCircle2, ShieldCheck, X } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import { apiRequest, setMemorySessionToken } from '../lib/api';
import type { BootstrapData, UserProfile } from '../types/nwu';

export type AuthModalMode =
  | 'login'
  | 'register-student'
  | 'register-supervisor'
  | 'claim-admin'
  | 'complete-profile'
  | 'verify-email';

interface AuthModalProps {
  isOpen: boolean;
  initialMode?: AuthModalMode;
  bootstrap: BootstrapData | null;
  currentUser: UserProfile | null;
  inviteToken?: string | null;
  onClose: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthModal({
  isOpen,
  initialMode = 'login',
  bootstrap,
  currentUser,
  inviteToken,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [verificationCodeHint, setVerificationCodeHint] = useState<string | null>(null);
  const [verificationCodeInput, setVerificationCodeInput] = useState('');

  // Form fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [facultyId, setFacultyId] = useState<number | ''>('');
  const [departmentId, setDepartmentId] = useState<number | ''>('');
  const [programmeId, setProgrammeId] = useState<number | ''>('');
  const [level, setLevel] = useState('400 Level');
  const [staffId, setStaffId] = useState('');
  const [title, setTitle] = useState('Dr.');
  const [specialization, setSpecialization] = useState('');
  const [supInviteToken, setSupInviteToken] = useState(inviteToken || '');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [profileRoleChoice, setProfileRoleChoice] = useState<'student' | 'supervisor'>('student');

  if (!isOpen) return null;

  const regConfig = bootstrap?.registrationNumberConfig;
  const filteredDepartments = (bootstrap?.departments ?? []).filter((d) =>
    facultyId ? d.facultyId === Number(facultyId) : true,
  );
  const filteredProgrammes = (bootstrap?.programmes ?? []).filter((p) =>
    departmentId ? p.departmentId === Number(departmentId) : true,
  );

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      setMemorySessionToken(null);
      await signInWithGoogle();
      const me = await apiRequest<{ user: UserProfile }>('/api/auth/me', {}, true);
      if (me.user.role === 'student' && !me.user.studentProfile && !me.user.supervisorProfile) {
        setFullName(me.user.fullName);
        setMode('complete-profile');
        onAuthenticated(me.user);
      } else {
        onAuthenticated(me.user);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setMemorySessionToken(res.token);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleStudentRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (regConfig) {
        const re = new RegExp(regConfig.regex, 'i');
        if (!re.test(registrationNumber.trim())) {
          throw new Error(
            `Registration number does not follow Northwest University's approved format (${regConfig.formatDescription}).`,
          );
        }
      }

      const res = await apiRequest<{
        token: string;
        user: UserProfile;
        verificationRequired: boolean;
        verificationCodePreview?: string;
      }>('/api/auth/register-student', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          registrationNumber,
          email,
          password,
          facultyId: facultyId ? Number(facultyId) : undefined,
          departmentId: departmentId ? Number(departmentId) : undefined,
          programmeId: programmeId ? Number(programmeId) : undefined,
          level,
        }),
      });
      setMemorySessionToken(res.token);
      onAuthenticated(res.user);
      if (res.verificationRequired && res.verificationCodePreview) {
        setVerificationCodeHint(res.verificationCodePreview);
        setNotice('Account created. Enter the verification code below to confirm your institutional email.');
        setMode('verify-email');
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSupervisorRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        token: string;
        user: UserProfile;
        verificationRequired: boolean;
      }>('/api/auth/register-supervisor', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email,
          password,
          staffId,
          title,
          facultyId: facultyId ? Number(facultyId) : undefined,
          departmentId: departmentId ? Number(departmentId) : undefined,
          specialization,
          inviteToken: supInviteToken || undefined,
        }),
      });
      setMemorySessionToken(res.token);
      onAuthenticated(res.user);
      if (res.verificationRequired) {
        setNotice(
          'Supervisor account created. An NWU administrator will verify your lecturer status shortly.',
        );
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Supervisor registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, password, adminPasscode }),
      });
      setMemorySessionToken(res.token);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Administrator setup failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>(
        '/api/auth/verify-email',
        {
          method: 'POST',
          body: JSON.stringify({ code: verificationCodeInput }),
        },
        true,
      );
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>(
        '/api/auth/complete-profile',
        {
          method: 'POST',
          body: JSON.stringify({
            fullName: fullName || currentUser?.fullName,
            accountType: profileRoleChoice,
            registrationNumber: profileRoleChoice === 'student' ? registrationNumber : undefined,
            staffId: profileRoleChoice === 'supervisor' ? staffId : undefined,
            title: profileRoleChoice === 'supervisor' ? title : undefined,
            facultyId: facultyId ? Number(facultyId) : undefined,
            departmentId: departmentId ? Number(departmentId) : undefined,
            programmeId: programmeId ? Number(programmeId) : undefined,
            specialization: profileRoleChoice === 'supervisor' ? specialization : undefined,
          }),
        },
        true,
      );
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save academic profile.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 sm:p-7 shadow-lg my-8">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              {mode === 'login' && 'Sign in to NWU Research Hub'}
              {mode === 'register-student' && 'Student Registration'}
              {mode === 'register-supervisor' && 'Supervisor / Lecturer Registration'}
              {mode === 'claim-admin' && 'Initialize NWU Administrator'}
              {mode === 'complete-profile' && 'Complete Institutional Profile'}
              {mode === 'verify-email' && 'Confirm Institutional Email'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Northwest University, Kano Unified Academic Portal
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode switch tabs */}
        {(mode === 'login' || mode === 'register-student' || mode === 'register-supervisor') && (
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg mt-4">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register-student');
                setError(null);
              }}
              className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'register-student' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Student Sign Up
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register-supervisor');
                setError(null);
              }}
              className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'register-supervisor' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Supervisor
            </button>
          </div>
        )}

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-900">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            <span>{notice}</span>
          </div>
        )}

        {mode === 'login' && (
          <div className="mt-5 space-y-4">
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleSignIn}
              className="w-full py-2.5 px-4 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg text-sm font-medium text-slate-800 flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-800" />
              Continue with Institutional / Google Account
            </button>

            <div className="relative flex items-center py-1">
              <div className="grow border-t border-slate-200" />
              <span className="shrink mx-3 text-xs text-slate-400">or sign in with email</span>
              <div className="grow border-t border-slate-200" />
            </div>

            <form onSubmit={handlePasswordLogin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@nwu.edu.ng"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-800/30 focus:border-emerald-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-800/30 focus:border-emerald-800"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>

            {!bootstrap?.hasAdminAccount && (
              <div className="pt-2 border-t border-slate-100 text-center">
                <button
                  type="button"
                  onClick={() => setMode('claim-admin')}
                  className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
                >
                  First-time setup: Claim NWU Administrator Account
                </button>
              </div>
            )}
          </div>
        )}

        {mode === 'register-student' && (
          <form onSubmit={handleStudentRegister} className="mt-5 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Amina Yusuf Abdullahi"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                University Registration Number
              </label>
              <input
                type="text"
                required
                value={registrationNumber}
                onChange={(e) => setRegistrationNumber(e.target.value)}
                placeholder={regConfig?.example || 'NWU/FCT/21/1042'}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-800"
              />
              {regConfig && (
                <p className="text-[11px] text-slate-500 mt-1">
                  Approved NWU format: {regConfig.formatDescription}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Faculty</label>
                <select
                  value={facultyId}
                  onChange={(e) => {
                    setFacultyId(e.target.value ? Number(e.target.value) : '');
                    setDepartmentId('');
                    setProgrammeId('');
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select faculty</option>
                  {bootstrap?.faculties.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                <select
                  value={departmentId}
                  onChange={(e) => {
                    setDepartmentId(e.target.value ? Number(e.target.value) : '');
                    setProgrammeId('');
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select department</option>
                  {filteredDepartments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Programme</label>
                <select
                  value={programmeId}
                  onChange={(e) =>
                    setProgrammeId(e.target.value ? Number(e.target.value) : '')
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select programme</option>
                  {filteredProgrammes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Level</label>
                <select
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="300 Level">300 Level</option>
                  <option value="400 Level">400 Level</option>
                  <option value="500 Level">500 Level</option>
                  <option value="Postgraduate">Postgraduate</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@nwu.edu.ng"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password (min 8 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create password"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {loading ? 'Creating Student Account...' : 'Create Student Account'}
            </button>
          </form>
        )}

        {mode === 'register-supervisor' && (
          <form onSubmit={handleSupervisorRegister} className="mt-5 space-y-3.5">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
                <select
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Prof.">Prof.</option>
                  <option value="Assoc. Prof.">Assoc. Prof.</option>
                  <option value="Dr.">Dr.</option>
                  <option value="Mallam">Mallam</option>
                  <option value="Malama">Malama</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ibrahim Musa Danjuma"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Staff ID</label>
                <input
                  type="text"
                  value={staffId}
                  onChange={(e) => setStaffId(e.target.value)}
                  placeholder="NWU/STF/0412"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                <select
                  value={departmentId}
                  onChange={(e) =>
                    setDepartmentId(e.target.value ? Number(e.target.value) : '')
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select department</option>
                  {bootstrap?.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Research Specialization
              </label>
              <input
                type="text"
                value={specialization}
                onChange={(e) => setSpecialization(e.target.value)}
                placeholder="e.g., Machine Learning, Cyber Security, Econometrics"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Invitation Token (Optional — if invited to review a student project)
              </label>
              <input
                type="text"
                value={supInviteToken}
                onChange={(e) => setSupInviteToken(e.target.value)}
                placeholder="Paste private supervisor review token"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Institutional Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="lecturer@nwu.edu.ng"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password (min 8 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create password"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {loading ? 'Registering Supervisor...' : 'Register Supervisor Account'}
            </button>
          </form>
        )}

        {mode === 'verify-email' && (
          <form onSubmit={handleVerifyEmail} className="mt-5 space-y-4">
            <p className="text-sm text-slate-600">
              Enter your verification code to activate institutional email confirmation.
              {verificationCodeHint && (
                <span className="block mt-2 font-mono text-xs bg-slate-100 p-2 rounded border border-slate-200 text-slate-800">
                  Preview Verification Code: {verificationCodeHint}
                </span>
              )}
            </p>
            <input
              type="text"
              required
              value={verificationCodeInput}
              onChange={(e) => setVerificationCodeInput(e.target.value)}
              placeholder="Enter verification code"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
            <div className="flex gap-3">
              <button
                type="submit"
                disabled={loading}
                className="flex-1 py-2.5 bg-emerald-900 text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Confirm Email
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 bg-slate-100 text-slate-700 text-sm font-medium rounded-lg cursor-pointer"
              >
                Verify Later
              </button>
            </div>
          </form>
        )}

        {mode === 'complete-profile' && (
          <form onSubmit={handleCompleteProfile} className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setProfileRoleChoice('student')}
                className={`py-2 text-xs font-medium rounded-md cursor-pointer ${
                  profileRoleChoice === 'student' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                I am a Student
              </button>
              <button
                type="button"
                onClick={() => setProfileRoleChoice('supervisor')}
                className={`py-2 text-xs font-medium rounded-md cursor-pointer ${
                  profileRoleChoice === 'supervisor' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                I am a Supervisor
              </button>
            </div>

            {profileRoleChoice === 'student' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  NWU Registration Number
                </label>
                <input
                  type="text"
                  required
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value)}
                  placeholder={regConfig?.example || 'NWU/FCT/21/1042'}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
                {regConfig && (
                  <p className="text-[11px] text-slate-500 mt-1">{regConfig.formatDescription}</p>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Staff ID</label>
                  <input
                    type="text"
                    value={staffId}
                    onChange={(e) => setStaffId(e.target.value)}
                    placeholder="NWU/STF/0102"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
              <select
                value={departmentId}
                onChange={(e) =>
                  setDepartmentId(e.target.value ? Number(e.target.value) : '')
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select department</option>
                {bootstrap?.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 bg-emerald-900 text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              Save Institutional Profile
            </button>
          </form>
        )}

        {mode === 'claim-admin' && (
          <form onSubmit={handleClaimAdmin} className="mt-5 space-y-3.5">
            <p className="text-xs text-slate-600">
              Initialize the primary NWU Research Hub administrator account. This setup locks once claimed.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Admin Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Server Passcode (if configured in environment)
              </label>
              <input
                type="password"
                value={adminPasscode}
                onChange={(e) => setAdminPasscode(e.target.value)}
                placeholder="Optional unless ADMIN_PASSCODE is set"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 bg-emerald-900 text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              Initialize Administrator
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
