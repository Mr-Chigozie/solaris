'use client';

import { PLAN_DEAL_TYPES, type DealTypeName } from '@solaris/validation';
import { Portal } from '@/components/ui/portal';
import { ClipboardCheck, Loader2, MessageSquare, Users, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/features/auth/auth-context';
import type { DesignSummary } from '@/features/designs/types';
import { stateLabel, useStates } from '@/features/marketplace/states';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/format';

interface Props {
  deal: { id: string; type: DealTypeName; title: string; organization: { id: string; name: string } };
  soldOut: boolean;
}

export function DealActions({ deal, soldOut }: Props) {
  const { status, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [mode, setMode] = useState<'enquire' | 'apply' | null>(null);
  const isPlan = PLAN_DEAL_TYPES.includes(deal.type);
  const isGroup = deal.type === 'GROUP_BUY';
  const ownBusiness = Boolean(user?.memberships.some((m) => m.organization.id === deal.organization.id));

  const open = (m: 'enquire' | 'apply') => {
    if (status !== 'authenticated') return router.push(`/login?next=${encodeURIComponent(pathname)}`);
    setMode(m);
  };

  if (ownBusiness) return <p className="rounded-2xl bg-white/[0.04] p-4 text-sm text-ink-300">This is your business’s deal. Manage it from My business → Deals.</p>;
  if (soldOut) return <p className="rounded-2xl bg-white/[0.04] p-4 text-sm text-ink-300">This deal has been fully taken.</p>;

  return (
    <>
      <div className="flex flex-col gap-2">
        {isPlan || isGroup ? (
          <button type="button" onClick={() => open('apply')} className="btn btn-primary w-full py-3.5 text-base">
            {isGroup ? <><Users className="h-4 w-4" /> Join the group</> : <><ClipboardCheck className="h-4 w-4" /> Apply for this plan</>}
          </button>
        ) : (
          <button type="button" onClick={() => open('enquire')} className="btn btn-primary w-full py-3.5 text-base"><MessageSquare className="h-4 w-4" /> Get this deal</button>
        )}
        {(isPlan || isGroup) && <button type="button" onClick={() => open('enquire')} className="btn btn-ghost w-full">Ask a question first</button>}
      </div>
      {mode === 'enquire' && <EnquireDialog deal={deal} onClose={() => setMode(null)} />}
      {mode === 'apply' && <ApplyDialog deal={deal} onClose={() => setMode(null)} />}
    </>
  );
}

function Dialog({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <Portal>
<div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="card max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-b-none p-6 sm:rounded-[var(--brand-radius)]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white">{title}</h2>
            {sub && <p className="mt-0.5 text-sm text-ink-400">{sub}</p>}
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost px-2" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
</Portal>
  );
}

function EnquireDialog({ deal, onClose }: { deal: Props['deal']; onClose: () => void }) {
  const router = useRouter();
  const [msg, setMsg] = useState(`Hi, I'm interested in “${deal.title}”. `);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ conversationId: string }>(`/deals/${deal.id}/enquire`, { method: 'POST', body: { message: msg } }).catch(async (e) => {
        // Plan / group deals use apply for the record, but questions go to a normal chat.
        if (e instanceof ApiError && e.status === 400) {
          const c = await api<{ id: string }>('/conversations', { method: 'POST', body: { organizationId: deal.organization.id, subject: `Question: ${deal.title}`, message: msg } });
          return { data: { conversationId: c.data.id } };
        }
        throw e;
      });
      router.push(`/messages?c=${r.data.conversationId}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send');
      setBusy(false);
    }
  }
  return (
    <Dialog title={`Message ${deal.organization.name}`} sub="They’ll reply in your SOLARIS inbox — usually with a quotation." onClose={onClose}>
      <textarea className="field mt-5 min-h-[130px]" value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={2000} />
      {error && <p className="mt-3 rounded-xl bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={send} disabled={busy || !msg.trim()}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Send</button>
      </div>
    </Dialog>
  );
}

function ApplyDialog({ deal, onClose }: { deal: Props['deal']; onClose: () => void }) {
  const router = useRouter();
  const { user } = useAuth();
  const states = useStates();
  const [designs, setDesigns] = useState<DesignSummary[]>([]);
  const [f, setF] = useState({
    fullName: user ? `${user.firstName} ${user.lastName}` : '',
    phone: user?.phone ?? '',
    state: user?.state ?? '',
    city: '',
    address: '',
    useCase: 'HOME',
    employment: '',
    monthlyIncomeRange: '',
    designId: '',
    message: '',
  });
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const isGroup = deal.type === 'GROUP_BUY';

  useEffect(() => {
    api<DesignSummary[]>('/solar/designs?pageSize=20').then((r) => setDesigns(r.data)).catch(() => undefined);
  }, []);

  async function submit() {
    setBusy(true);
    setErrors({});
    setError(null);
    const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== ''));
    try {
      const r = await api<{ conversationId: string }>(`/deals/${deal.id}/apply`, { method: 'POST', body });
      router.push(`/messages?c=${r.data.conversationId}`);
    } catch (e) {
      if (e instanceof ApiError && e.issues.length) setErrors(e.fieldErrors());
      setError(e instanceof ApiError ? (e.issues.length ? 'Please complete the highlighted fields.' : e.message) : 'Could not submit');
      setBusy(false);
    }
  }

  const input = (k: keyof typeof f, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className="label">{label}</span>
      <input className={cn('field', errors[k] && 'border-red-400/60')} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...props} />
      {errors[k] && <span className="mt-1 block text-xs text-red-300">{errors[k]}</span>}
    </label>
  );

  return (
    <Dialog
      title={isGroup ? 'Join this group buy' : `Apply: ${deal.title}`}
      sub={isGroup ? 'No payment now. The seller will quote everyone once enough people join.' : `${deal.organization.name} reviews your application. If approved you’ll get a plan to review — nothing is charged until you accept.`}
      onClose={onClose}
    >
      <fieldset disabled={busy} className="mt-5 grid gap-3 sm:grid-cols-2">
        {input('fullName', 'Full name')}
        {input('phone', 'Phone', { type: 'tel' })}
        <label className="block">
          <span className="label">State</span>
          <select className={cn('field', errors.state && 'border-red-400/60')} value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })}>
            <option value="">Select…</option>
            {states.map((s) => <option key={s.stateCode} value={s.state}>{stateLabel(s.state)}</option>)}
          </select>
        </label>
        {input('city', 'City / area')}
        <div className="sm:col-span-2">{input('address', 'Installation address')}</div>
        <label className="block">
          <span className="label">Where will it be used?</span>
          <select className="field" value={f.useCase} onChange={(e) => setF({ ...f, useCase: e.target.value })}>
            {[['HOME', 'Home'], ['SHOP', 'Shop'], ['OFFICE', 'Office'], ['SCHOOL', 'School'], ['CLINIC', 'Clinic'], ['FARM', 'Farm'], ['OTHER', 'Other']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        {!isGroup && (
          <label className="block">
            <span className="label">Employment (optional)</span>
            <select className="field" value={f.employment} onChange={(e) => setF({ ...f, employment: e.target.value })}>
              <option value="">Prefer not to say</option>
              {[['SALARIED', 'Salaried'], ['SELF_EMPLOYED', 'Self-employed'], ['BUSINESS_OWNER', 'Business owner'], ['STUDENT', 'Student'], ['RETIRED', 'Retired'], ['OTHER', 'Other']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        )}
        {!isGroup && (
          <label className="block sm:col-span-2">
            <span className="label">Monthly income range (optional — helps the provider assess affordability)</span>
            <select className="field" value={f.monthlyIncomeRange} onChange={(e) => setF({ ...f, monthlyIncomeRange: e.target.value })}>
              <option value="">Prefer not to say</option>
              {[['UNDER_100K', 'Under ₦100k'], ['100K_300K', '₦100k–₦300k'], ['300K_700K', '₦300k–₦700k'], ['700K_1_5M', '₦700k–₦1.5M'], ['OVER_1_5M', 'Over ₦1.5M']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        )}
        {designs.length > 0 && (
          <label className="block sm:col-span-2">
            <span className="label">Attach a saved solar design (optional)</span>
            <select className="field" value={f.designId} onChange={(e) => setF({ ...f, designId: e.target.value })}>
              <option value="">None</option>
              {designs.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
            </select>
          </label>
        )}
        <label className="block sm:col-span-2">
          <span className="label">Anything else? (optional)</span>
          <textarea className="field min-h-[80px]" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} maxLength={1000} />
        </label>
      </fieldset>
      <p className="mt-3 text-xs text-ink-400">Shared only with {deal.organization.name} to assess your application. We never ask for your BVN or bank PIN.</p>
      {error && <p className="mt-3 rounded-xl bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={submit} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} {isGroup ? 'Join' : 'Submit application'}</button>
      </div>
    </Dialog>
  );
}
