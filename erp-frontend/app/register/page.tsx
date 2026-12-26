'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import {
  Loader2,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  Building2,
  FileCheck2,
  UserCheck,
  Eye,
  EyeOff,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../hooks/useRedux';
import { registerUser, clearError } from '../../store/slices/authSlice';
import AuthShell from '../../components/auth/AuthShell';

// ── Schemas per step ─────────────────────────────────────────────────────────
const step1Schema = z.object({
  businessName: z.string().min(2, 'Business name is required'),
  ownerName: z.string().min(2, 'Owner name is required'),
  businessType: z.enum(['Retail', 'Wholesale', 'Service', 'Medical', 'Manufacturing', 'Other']),
  financialYearLabel: z.string().min(2, 'Financial year name is required'),
});

const step2Schema = z.object({
  gstin: z.string().max(15).optional().or(z.literal('')),
  pan: z.string().max(10).optional().or(z.literal('')),
  isCompositionScheme: z.boolean().optional(),
});

const step3Schema = z.object({
  mobile: z.string().regex(/^\d{10}$/, 'Enter a valid 10-digit mobile number'),
  email: z.string().email('Enter a valid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Za-z]/, 'Password must include a letter')
    .regex(/[0-9]/, 'Password must include a number'),
  city: z.string().optional(),
  state: z.string().min(1, 'Please select your state'),
  pinCode: z.string().optional(),
});

const STEPS = [
  { label: 'Business Info', icon: Building2 },
  { label: 'Tax & GST', icon: FileCheck2 },
  { label: 'Account Setup', icon: UserCheck },
];

const STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa',
  'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland',
  'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Delhi', 'Jammu & Kashmir', 'Ladakh',
  'Puducherry', 'Chandigarh',
];

const schemas = [step1Schema, step2Schema, step3Schema];

const INPUT_CLS =
  'w-full px-3.5 py-2.5 rounded-xl bg-slate-50/70 border border-slate-200 text-slate-900 placeholder:text-slate-400 text-sm font-medium focus:bg-white focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all';

function RegisterField({
  label,
  name,
  register,
  errors,
  type = 'text',
  placeholder = '',
  required = false,
}: {
  label: string;
  name: string;
  register: any;
  errors: any;
  type?: string;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <div>
      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
        {label}
        {required && <span className="text-rose-500 ml-1">*</span>}
      </label>
      <input
        {...register(name)}
        type={type}
        placeholder={placeholder}
        className={INPUT_CLS}
      />
      {errors?.[name] && (
        <p className="mt-1 text-xs font-medium text-rose-600">
          {errors[name]?.message}
        </p>
      )}
    </div>
  );
}

export default function RegisterPage() {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const { loading, error, token } = useAppSelector((s) => s.auth);
  const [step, setStep] = useState(0);
  const [formData, setFormData] = useState<Record<string, any>>({
    businessType: 'Retail',
    financialYearLabel: 'FY 2026-27',
  });
  const [showPass, setShowPass] = useState(false);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
    reset,
  } = useForm({
    resolver: zodResolver(schemas[step] as any),
    defaultValues: formData,
  });

  useEffect(() => {
    if (token) router.replace('/dashboard');
  }, [token, router]);

  useEffect(() => {
    if (error) {
      toast.error(error);
      dispatch(clearError());
    }
  }, [error, dispatch]);

  const handleBack = () => {
    const merged = { ...formData, ...getValues() };
    setFormData(merged);
    setStep((s) => Math.max(0, s - 1));
    reset(merged);
  };

  const onNext = (data: any) => {
    const merged = { ...formData, ...data };
    setFormData(merged);

    if (step < STEPS.length - 1) {
      setStep((s) => s + 1);
      reset(merged);
    } else {
      const payload = {
        businessName: merged.businessName,
        ownerName: merged.ownerName,
        businessType: merged.businessType,
        financialYearLabel: merged.financialYearLabel,
        gstin: merged.gstin || undefined,
        pan: merged.pan || undefined,
        isCompositionScheme: !!merged.isCompositionScheme,
        mobile: merged.mobile,
        email: merged.email,
        password: merged.password,
        address: {
          city: merged.city || '',
          state: merged.state || '',
          pinCode: merged.pinCode || '',
        },
      };
      dispatch(registerUser(payload)).then((res: any) => {
        if (!res.error) toast.success('Business registered! Welcome to BizERP 🎉');
      });
    }
  };

  return (
    <AuthShell mode="register" registerStep={step}>
      <div className="w-full max-w-[520px]">
        {/* Visual Stepper */}
        <div className="mb-5 px-2">
          <div className="flex items-center justify-between">
            {STEPS.map((s, i) => {
              const Icon = s.icon;
              const done = i < step;
              const active = i === step;
              return (
                <div key={s.label} className="flex items-center flex-1 last:flex-none">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold transition-all duration-300 ${
                        done
                          ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/25'
                          : active
                          ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30 ring-4 ring-indigo-500/15'
                          : 'bg-white border border-slate-200 text-slate-400'
                      }`}
                    >
                      {done ? <CheckCircle2 className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                    </div>
                    <div className="hidden sm:block">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 leading-none">
                        Step {i + 1}
                      </p>
                      <p
                        className={`text-xs font-bold mt-0.5 ${
                          active ? 'text-slate-900' : done ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {s.label}
                      </p>
                    </div>
                  </div>
                  {i < STEPS.length - 1 && (
                    <div className="flex-1 mx-3 h-1 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          done ? 'w-full bg-emerald-500' : 'w-0 bg-indigo-600'
                        }`}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Form Card */}
        <div className="rounded-3xl bg-white/95 backdrop-blur-xl border border-slate-200/80 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.1)] p-6 sm:p-8">
          <div className="mb-6">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-700 text-[11px] font-bold uppercase tracking-wider mb-2.5">
              <Sparkles className="w-3 h-3" /> Step {step + 1} of {STEPS.length}
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              {STEPS[step].label}
            </h2>
            <p className="text-slate-500 text-xs sm:text-sm mt-1">
              {step === 0 && 'Tell us about your business so we can tailor your ERP.'}
              {step === 1 && 'Optional tax details — you can update these anytime in Settings.'}
              {step === 2 && 'Set up your owner login credentials and location.'}
            </p>
          </div>

          <form onSubmit={handleSubmit(onNext)} className="space-y-4">
            {/* Step 1 — Business Info */}
            {step === 0 && (
              <>
                <RegisterField
                  label="Business Name"
                  name="businessName"
                  register={register}
                  errors={errors}
                  placeholder="e.g. Jamco Home Decor"
                  required
                />
                <RegisterField
                  label="Owner Name"
                  name="ownerName"
                  register={register}
                  errors={errors}
                  placeholder="e.g. Rajesh Sharma"
                  required
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <RegisterField
                    label="Financial Year"
                    name="financialYearLabel"
                    register={register}
                    errors={errors}
                    placeholder="e.g. FY 2026-27"
                    required
                  />
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Business Type <span className="text-rose-500">*</span>
                    </label>
                    <select {...register('businessType')} className={INPUT_CLS}>
                      {['Retail', 'Wholesale', 'Service', 'Medical', 'Manufacturing', 'Other'].map(
                        (t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                </div>
              </>
            )}

            {/* Step 2 — Tax & GST */}
            {step === 1 && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <RegisterField label="GSTIN (Optional)" name="gstin" register={register} errors={errors} placeholder="22AAAAA0000A1Z5" />
                  <RegisterField label="PAN Number (Optional)" name="pan" register={register} errors={errors} placeholder="ABCDE1234F" />
                </div>
                <label
                  htmlFor="comp"
                  className="flex items-start gap-3 p-4 rounded-2xl bg-slate-50/80 hover:bg-indigo-50/40 border border-slate-200 cursor-pointer transition"
                >
                  <input
                    type="checkbox"
                    {...register('isCompositionScheme')}
                    id="comp"
                    className="mt-0.5 w-4 h-4 accent-indigo-600 rounded"
                  />
                  <div>
                    <span className="text-sm font-semibold text-slate-800 block">
                      GST Composition Scheme
                    </span>
                    <span className="text-xs text-slate-500">
                      Enable if your business is registered under the GST composition scheme.
                    </span>
                  </div>
                </label>
              </>
            )}

            {/* Step 3 — Contact & Account */}
            {step === 2 && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <RegisterField
                    label="Mobile Number"
                    name="mobile"
                    register={register}
                    errors={errors}
                    placeholder="9876543210"
                    required
                  />
                  <RegisterField
                    label="Email Address"
                    name="email"
                    type="email"
                    register={register}
                    errors={errors}
                    placeholder="owner@business.com"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Password <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      {...register('password')}
                      type={showPass ? 'text' : 'password'}
                      placeholder="Min 6 characters"
                      className={`${INPUT_CLS} pr-11`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(!showPass)}
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {(errors as any).password && (
                    <p className="mt-1 text-xs font-medium text-rose-600">
                      {(errors as any).password?.message}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    State <span className="text-rose-500">*</span>
                  </label>
                  <select {...register('state')} className={INPUT_CLS}>
                    <option value="">— Select State —</option>
                    {STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  {(errors as any).state && (
                    <p className="mt-1 text-xs font-medium text-rose-600">
                      {(errors as any).state?.message}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <RegisterField label="City" name="city" register={register} errors={errors} placeholder="Surat / Mumbai" />
                  <RegisterField label="PIN Code" name="pinCode" register={register} errors={errors} placeholder="395001" />
                </div>
              </>
            )}

            {/* Navigation Buttons */}
            <div className="flex gap-3 pt-2">
              {step > 0 && (
                <button
                  type="button"
                  onClick={handleBack}
                  className="px-5 py-3 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300 font-semibold text-sm flex items-center justify-center gap-1.5 transition"
                >
                  <ChevronLeft className="w-4 h-4" /> Back
                </button>
              )}
              <button
                type="submit"
                disabled={loading}
                className="flex-1 py-3 px-5 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-indigo-600 hover:from-indigo-500 hover:via-violet-500 hover:to-indigo-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/25 hover:shadow-xl active:scale-[0.99] disabled:opacity-60 transition-all duration-200"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {step < STEPS.length - 1 ? (
                  <>
                    Continue <ChevronRight className="w-4 h-4" />
                  </>
                ) : loading ? (
                  'Creating Workspace...'
                ) : (
                  'Create Business Account'
                )}
              </button>
            </div>
          </form>

          {/* Footer Switch */}
          <div className="mt-6 pt-5 border-t border-slate-100 text-center">
            <p className="text-slate-500 text-sm">
              Already have an account?{' '}
              <Link
                href="/login"
                className="text-indigo-600 hover:text-indigo-700 font-bold inline-flex items-center gap-1 hover:underline underline-offset-4 transition"
              >
                Sign in
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </p>
          </div>
        </div>
      </div>
    </AuthShell>
  );
}
