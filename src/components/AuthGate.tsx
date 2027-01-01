import { ShieldCheck, CalendarDays, ClipboardCheck, FileSpreadsheet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function AuthGate() {
  const { signInWithGoogle, signingIn, authError } = useAuth();

  return (
    <main className="min-h-screen bg-[#F6F7F9] flex flex-col lg:flex-row">
      {/* Mobile-only compact brand header */}
      <div className="lg:hidden bg-[#0F2547] text-white px-6 py-4 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
          <span className="font-display font-bold text-xs tracking-tight text-white">CN</span>
        </div>
        <span className="font-display text-base font-semibold tracking-tight whitespace-nowrap">
          Code Nexts CRM
        </span>
      </div>

      {/* Left Brand / Compliance Overview (below sign-in card on mobile) */}
      <section className="order-2 lg:order-1 lg:w-[54%] bg-[#0F2547] text-white px-6 py-10 lg:px-16 lg:py-16 flex flex-col justify-between">
        <div>
          <div className="hidden lg:flex items-center gap-3 mb-14">
            <div className="w-9 h-9 rounded-lg bg-white/10 border border-white/20 flex items-center justify-center">
              <span className="font-display font-bold text-sm tracking-tight text-white">CN</span>
            </div>
            <span className="font-display text-lg font-semibold tracking-tight whitespace-nowrap">
              Code Nexts CRM
            </span>
          </div>

          <div className="max-w-xl">
            <p className="text-xs font-medium tracking-wide text-slate-300 mb-3 lg:mb-4">
              Consent-first outreach workspace
            </p>
            <h1 className="text-2xl lg:text-4xl font-semibold leading-tight tracking-tight text-white mb-4 lg:mb-5">
              Manage business leads, consent records, and follow-ups with clarity.
            </h1>
            <p className="text-sm lg:text-[15px] leading-relaxed text-slate-300 mb-8 lg:mb-10">
              Built for disciplined teams that document every lawful basis, confirm every manual
              send, respect Sunday non-working days, and permanently honor suppression requests.
            </p>

            <div className="grid sm:grid-cols-2 gap-6 pt-8 border-t border-white/15">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <ShieldCheck className="w-4 h-4 text-slate-300 shrink-0" />
                  <span>Documented consent gates</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-300">
                  Requires basis, evidence, and date before outreach eligibility. Permanent suppression enforced.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <ClipboardCheck className="w-4 h-4 text-slate-300 shrink-0" />
                  <span>Manual send logging</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-300">
                  No automated bulk blasts or mailbox rotation. Every logged email requires explicit confirmation.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <CalendarDays className="w-4 h-4 text-slate-300 shrink-0" />
                  <span>Business-day scheduling</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-300">
                  Default cap of two follow-ups, Sunday non-working calendar, and automatic stop on reply.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <FileSpreadsheet className="w-4 h-4 text-slate-300 shrink-0" />
                  <span>Auditable exports</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-300">
                  Duplicate-safe CSV import/export, PDF reports, change logs, and full JSON backups.
                </p>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400 mt-10 lg:mt-12">
          Protected by Firebase Authentication and scoped Cloud Firestore security rules.
        </p>
      </section>

      {/* Right Sign-In Card (above the fold on mobile) */}
      <section className="order-1 lg:order-2 flex-1 flex items-center justify-center p-6 lg:p-16">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-7 lg:p-10">
          <h2 className="text-2xl font-semibold text-[#0F2547] tracking-tight mb-2">
            Sign in to workspace
          </h2>
          <p className="text-sm text-slate-600 mb-7 leading-relaxed">
            Use your authorized Google account to access your private leads, compliance logs, and follow-up schedule.
          </p>

          {authError && (
            <div
              role="alert"
              className="mb-6 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
            >
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            disabled={signingIn}
            className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-lg bg-[#0F2547] text-white text-sm font-medium hover:bg-[#17345E] transition-colors disabled:opacity-60"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#FFFFFF"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#E2E8F0"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#CBD5E1"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#FFFFFF"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            <span className="whitespace-nowrap">
              {signingIn ? 'Signing in...' : 'Continue with Google'}
            </span>
          </button>

          <div className="mt-7 pt-5 border-t border-slate-100 text-xs text-slate-500 leading-relaxed space-y-1.5">
            <p>Each workspace is isolated to the verified account owner.</p>
            <p>Email tracking is strictly manual and excludes open-rate tracking pixels.</p>
          </div>
        </div>
      </section>
    </main>
  );
}
