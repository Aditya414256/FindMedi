import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { UserPlus, Loader2, Upload, FileText, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from './useAuth';
import { supabase } from '../../lib/supabase';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { BRAND } from '../../config/brand';
import { ACCEPTED_PRESCRIPTION_TYPES, MAX_PRESCRIPTION_SIZE } from '../../config/constants';

export function SignupPage() {
  const { signUp, session, profile, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    email: '',
    password: '',
    full_name: '',
    phone: '',
    role: 'customer' as 'customer' | 'store_owner',
    drug_license_number: '',
  });
  const [storeCertFile, setStoreCertFile] = useState<File | null>(null);
  const [legalDocFile, setLegalDocFile] = useState<File | null>(null);
  const storeCertRef = useRef<HTMLInputElement>(null);
  const legalDocRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface">
        <Loader2 className="h-8 w-8 animate-spin text-primary-600" />
      </div>
    );
  }
  if (session && profile) {
    return <Navigate to={profile.role === 'store_owner' ? '/dashboard' : '/catalog'} replace />;
  }

  const update = (field: string, value: string) => setForm(f => ({ ...f, [field]: value }));

  const validateDocFile = (file: File): boolean => {
    if (!ACCEPTED_PRESCRIPTION_TYPES.includes(file.type)) {
      toast.error('Only JPG, PNG, or PDF files are accepted.');
      return false;
    }
    if (file.size > MAX_PRESCRIPTION_SIZE) {
      toast.error('File must be under 5 MB.');
      return false;
    }
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }
    if (form.role === 'store_owner') {
      if (!form.drug_license_number.trim()) {
        toast.error('Please enter your Drug License / Store Registration number');
        return;
      }
      if (!storeCertFile) {
        toast.error('Please upload your Store Certificate / Drug License');
        return;
      }
      if (!legalDocFile) {
        toast.error('Please upload your other legal document (GST / Shop Act / Pharmacist Reg.)');
        return;
      }
    }

    setLoading(true);
    try {
      const { userId, hasSession } = await signUp(form.email, form.password, {
        full_name: form.full_name,
        phone: form.phone,
        role: form.role,
        ...(form.role === 'store_owner'
          ? { drug_license_number: form.drug_license_number.trim() }
          : {}),
      });

      if (form.role === 'store_owner' && userId && hasSession && storeCertFile && legalDocFile) {
        const certExt = storeCertFile.name.split('.').pop() || 'pdf';
        const legalExt = legalDocFile.name.split('.').pop() || 'pdf';
        const certPath = `${userId}/store-certificate-${Date.now()}.${certExt}`;
        const legalPath = `${userId}/legal-document-${Date.now()}.${legalExt}`;

        const [{ error: certErr }, { error: legalErr }] = await Promise.all([
          supabase.storage.from('store-documents').upload(certPath, storeCertFile, { upsert: false }),
          supabase.storage.from('store-documents').upload(legalPath, legalDocFile, { upsert: false }),
        ]);

        if (certErr) throw certErr;
        if (legalErr) throw legalErr;

        const { error: profileErr } = await supabase
          .from('profiles')
          .update({
            drug_license_number: form.drug_license_number.trim(),
            store_certificate_path: certPath,
            legal_document_path: legalPath,
          })
          .eq('id', userId);
        if (profileErr) throw profileErr;
      }

      toast.success('Account created! Logging you in…');
      navigate(form.role === 'store_owner' ? '/dashboard/setup' : '/catalog');
    } catch (err: any) {
      toast.error(err.message || 'Signup failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-primary-800">{BRAND.name}</h1>
          <p className="mt-1 text-sm text-neutral-500">Create your account</p>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-lg font-semibold">Sign up</h2>
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <Input label="Full name" required value={form.full_name} onChange={e => update('full_name', e.target.value)} placeholder="Your full name" />
            <Input label="Phone" type="tel" required value={form.phone} onChange={e => update('phone', e.target.value)} placeholder="9876543210" />
            <Input label="Email" type="email" required value={form.email} onChange={e => update('email', e.target.value)} placeholder="you@example.com" autoComplete="email" />
            <Input label="Password" type="password" required value={form.password} onChange={e => update('password', e.target.value)} placeholder="At least 6 characters" autoComplete="new-password" />

            <fieldset>
              <legend className="mb-2 text-sm font-medium text-neutral-700">I am a</legend>
              <div className="flex flex-col sm:flex-row gap-3">
                {(['customer', 'store_owner'] as const).map(r => (
                  <label
                    key={r}
                    className={`flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${
                      form.role === r
                        ? 'border-primary-600 bg-primary-50 text-primary-800'
                        : 'border-neutral-300 bg-white text-neutral-600 hover:bg-neutral-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="role"
                      value={r}
                      checked={form.role === r}
                      onChange={() => update('role', r)}
                      className="sr-only"
                    />
                    {r === 'customer' ? 'Customer' : 'Store Owner'}
                  </label>
                ))}
              </div>
            </fieldset>

            {form.role === 'store_owner' && (
              <div className="space-y-3 rounded-lg border border-neutral-200 bg-neutral-50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-neutral-600">
                  Store legal documents
                </p>

                <Input
                  label="Drug license number"
                  required
                  value={form.drug_license_number}
                  onChange={e => update('drug_license_number', e.target.value)}
                  placeholder="e.g. DL-MH-123456"
                />

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-neutral-700">
                    Store certificate (Drug License)
                  </label>
                  <input
                    ref={storeCertRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.pdf"
                    className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      if (f && validateDocFile(f)) setStoreCertFile(f);
                    }}
                  />
                  {!storeCertFile ? (
                    <button
                      type="button"
                      onClick={() => storeCertRef.current?.click()}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-neutral-300 bg-white px-3 py-2.5 text-xs font-medium text-neutral-600 hover:border-primary-400 hover:bg-primary-50/50 transition-colors"
                    >
                      <Upload className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                      Upload Store Certificate (JPG, PNG, PDF)
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2">
                      <FileText className="h-4 w-4 shrink-0 text-primary-600" strokeWidth={1.5} />
                      <span className="flex-1 min-w-0 break-words text-xs font-medium text-neutral-800">
                        {storeCertFile.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setStoreCertFile(null);
                          if (storeCertRef.current) storeCertRef.current.value = '';
                        }}
                        className="rounded p-1 text-neutral-400 hover:text-accent"
                        aria-label="Remove store certificate"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-neutral-700">
                    Other legal document (GST / Shop Act / Pharmacist Reg.)
                  </label>
                  <input
                    ref={legalDocRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.pdf"
                    className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      if (f && validateDocFile(f)) setLegalDocFile(f);
                    }}
                  />
                  {!legalDocFile ? (
                    <button
                      type="button"
                      onClick={() => legalDocRef.current?.click()}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-neutral-300 bg-white px-3 py-2.5 text-xs font-medium text-neutral-600 hover:border-primary-400 hover:bg-primary-50/50 transition-colors"
                    >
                      <Upload className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                      Upload Legal Document (JPG, PNG, PDF)
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2">
                      <FileText className="h-4 w-4 shrink-0 text-primary-600" strokeWidth={1.5} />
                      <span className="flex-1 min-w-0 break-words text-xs font-medium text-neutral-800">
                        {legalDocFile.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setLegalDocFile(null);
                          if (legalDocRef.current) legalDocRef.current.value = '';
                        }}
                        className="rounded p-1 text-neutral-400 hover:text-accent"
                        aria-label="Remove legal document"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            <Button type="submit" loading={loading} className="w-full" icon={<UserPlus className="h-4 w-4" strokeWidth={1.5} />}>
              Create account
            </Button>
          </form>
          <p className="mt-4 text-center text-xs text-neutral-500">
            Already have an account?{' '}
            <Link to="/login" className="font-medium text-primary-700 hover:underline">
              Log in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
