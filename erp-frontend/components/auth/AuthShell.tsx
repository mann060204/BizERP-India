'use client';
import React from 'react';
import {
  Receipt,
  IndianRupee,
  Layers,
  BarChart3,
  ShieldCheck,
  TrendingUp,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';

interface AuthShellProps {
  children: React.ReactNode;
  mode: 'login' | 'register';
  registerStep?: number;
}

const FEATURES = [
  { label: 'GST & e-Invoicing', sub: 'GSTR-1, 3B & HSN ready', icon: Receipt, color: 'text-cyan-300 bg-cyan-500/15 border-cyan-400/20' },
  { label: 'UPI & Bank Sync', sub: 'Instant payment tracking', icon: IndianRupee, color: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/20' },
  { label: 'Batch & Units', sub: 'Live rack & multi-unit stock', icon: Layers, color: 'text-violet-300 bg-violet-500/15 border-violet-400/20' },
  { label: 'Smart Analytics', sub: 'P&L, aging & party 360°', icon: BarChart3, color: 'text-amber-300 bg-amber-500/15 border-amber-400/20' },
];

const ONBOARD_MILESTONES = [
  { title: 'Business Profile', desc: 'Company name, industry type & financial year' },
  { title: 'Tax & Compliance', desc: 'GSTIN, PAN & composition preferences' },
  { title: 'Owner Account', desc: 'Secure login credentials & registered state' },
];

export default function AuthShell({ children, mode, registerStep = 0 }: AuthShellProps) {
  return (
    <div className="min-h-screen flex bg-[#F8FAFC] selection:bg-indigo-600 selection:text-white">
      {/* Left Creative Showcase Panel */}
      <aside className="hidden lg:flex lg:w-[50%] xl:w-[52%] relative overflow-hidden bg-[#090D1A] text-white flex-col justify-between p-10 xl:p-14">
        {/* Atmospheric Aurora Glows */}
        <div
          className="pointer-events-none absolute -top-28 -left-24 w-[480px] h-[480px] rounded-full opacity-35 blur-3xl"
          style={{ background: 'radial-gradient(circle, #6366f1 0%, transparent 70%)' }}
        />
        <div
          className="pointer-events-none absolute top-1/3 -right-24 w-[420px] h-[420px] rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, #06b6d4 0%, transparent 70%)' }}
        />
        <div
          className="pointer-events-none absolute -bottom-32 left-1/4 w-[420px] h-[420px] rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, #10b981 0%, transparent 70%)' }}
        />

        {/* Subtle Architectural Grid */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.6) 1px, transparent 1px)',
            backgroundSize: '42px 42px',
          }}
        />

        {/* Brand Header */}
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md flex items-center justify-center p-2 shadow-lg shadow-indigo-950/50">
              <img src="/logo.png" alt="BizERP Logo" width={28} height={28} className="w-full h-full object-contain" />
            </div>
            <div>
              <span className="text-xl font-extrabold tracking-tight text-white block leading-none">
                BizERP
              </span>
              <span className="text-[11px] font-medium text-indigo-300 tracking-wide">
                Business OS · India
              </span>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.07] border border-white/10 backdrop-blur-md text-xs font-medium text-slate-200">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            GST &amp; E-Invoice Ready
          </div>
        </div>

        {/* Center Editorial Hero + Visual Preview */}
        <div className="relative z-10 my-auto py-8 space-y-7 max-w-xl">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-400/25 text-indigo-200 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
              {mode === 'login' ? 'Smart Billing, Inventory & Accounts' : 'Launch your digital workspace in 60 seconds'}
            </div>

            <h1 className="text-4xl xl:text-[2.75rem] font-extrabold tracking-tight leading-[1.12] text-white">
              {mode === 'login' ? (
                <>
                  Run your enterprise{' '}
                  <span className="bg-gradient-to-r from-cyan-300 via-indigo-300 to-emerald-300 bg-clip-text text-transparent">
                    with crystal clarity.
                  </span>
                </>
              ) : (
                <>
                  Everything your shop{' '}
                  <span className="bg-gradient-to-r from-emerald-300 via-cyan-300 to-indigo-300 bg-clip-text text-transparent">
                    needs to scale faster.
                  </span>
                </>
              )}
            </h1>

            <p className="text-slate-300 text-[15px] leading-relaxed max-w-md">
              {mode === 'login'
                ? 'Manage GST invoicing, multi-unit batches, estimation books, and real-time ledgers from one unified dashboard.'
                : 'Set up your company profile, tax preferences, and start generating compliant GST bills in under a minute.'}
            </p>
          </div>

          {mode === 'login' ? (
            /* Floating Mini Live Dashboard Card */
            <div className="rounded-2xl bg-white/[0.06] border border-white/12 backdrop-blur-xl p-5 shadow-2xl shadow-black/40 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                    Live Business Pulse
                  </p>
                  <div className="flex items-baseline gap-2.5 mt-1">
                    <span className="text-2xl font-extrabold text-white tracking-tight">₹1,48,920</span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-400/20">
                      <TrendingUp className="w-3 h-3" /> +18.4%
                    </span>
                  </div>
                </div>
                <div className="flex items-end gap-1.5 h-10">
                  {[38, 56, 44, 72, 62, 88, 100].map((h, idx) => (
                    <div
                      key={idx}
                      className="w-2 rounded-full bg-gradient-to-t from-indigo-500 to-cyan-300 transition-all"
                      style={{ height: `${h}%`, opacity: idx === 6 ? 1 : 0.65 }}
                    />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                {FEATURES.map((f) => {
                  const Icon = f.icon;
                  return (
                    <div
                      key={f.label}
                      className="rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 p-3 flex items-center gap-3 transition"
                    >
                      <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${f.color}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{f.label}</p>
                        <p className="text-[11px] text-slate-400 truncate">{f.sub}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Live Interactive Onboarding Checklist for Register */
            <div className="rounded-2xl bg-white/[0.06] border border-white/12 backdrop-blur-xl p-5 shadow-2xl shadow-black/40 space-y-3">
              <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
                Setup Progress
              </p>
              {ONBOARD_MILESTONES.map((m, idx) => {
                const done = idx < registerStep;
                const active = idx === registerStep;
                return (
                  <div
                    key={m.title}
                    className={`rounded-xl p-3.5 border flex items-center gap-3.5 transition-all ${
                      active
                        ? 'bg-indigo-500/20 border-indigo-400/40 shadow-lg shadow-indigo-950/40'
                        : done
                        ? 'bg-emerald-500/10 border-emerald-400/25'
                        : 'bg-white/[0.03] border-white/10 opacity-70'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        done
                          ? 'bg-emerald-500 text-white'
                          : active
                          ? 'bg-indigo-500 text-white ring-4 ring-indigo-400/25'
                          : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {done ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white">{m.title}</p>
                      <p className="text-xs text-slate-300/80">{m.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="relative z-10 flex items-center justify-between text-xs text-slate-400 border-t border-white/10 pt-5">
          <span>© {new Date().getFullYear()} BizERP India. Built for growing businesses.</span>
          <span className="inline-flex items-center gap-1.5 text-slate-300 font-medium">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            256-bit Encrypted
          </span>
        </div>
      </aside>

      {/* Right Form Surface */}
      <main className="flex-1 flex flex-col justify-center items-center p-5 sm:p-8 lg:p-12 relative overflow-y-auto bg-gradient-to-br from-slate-50 via-white to-indigo-50/50">
        {/* Soft Background Accents */}
        <div
          className="pointer-events-none absolute top-0 right-0 w-96 h-96 rounded-full opacity-40 blur-3xl"
          style={{ background: 'radial-gradient(circle, #e0e7ff 0%, transparent 70%)' }}
        />
        <div
          className="pointer-events-none absolute bottom-0 left-0 w-80 h-80 rounded-full opacity-35 blur-3xl"
          style={{ background: 'radial-gradient(circle, #cffafe 0%, transparent 70%)' }}
        />

        <div className="relative z-10 w-full flex flex-col items-center">
          {/* Mobile Brand Header */}
          <div className="flex items-center gap-2.5 mb-7 lg:hidden">
            <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center p-1.5 shadow-md">
              <img src="/logo.png" alt="BizERP Logo" width={28} height={28} className="w-full h-full object-contain" />
            </div>
            <div>
              <span className="text-slate-900 font-extrabold text-lg block leading-none">BizERP</span>
              <span className="text-[10px] font-semibold text-indigo-600 uppercase tracking-wider">India</span>
            </div>
          </div>

          {children}
        </div>
      </main>
    </div>
  );
}
