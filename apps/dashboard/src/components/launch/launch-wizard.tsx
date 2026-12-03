'use client';

import { slugify } from '@commerceos/auth';
import { googleFontsHref, type Theme } from '@commerceos/blocks';
import type { Direction, ProgressItem } from '@commerceos/generator';
import { NICHES } from '@commerceos/generator/niches';
import { Button, Card, CardContent, cn, Field, FormMessage, Input, Select } from '@commerceos/ui';
import { ArrowLeft, Check, CircleAlert, Loader2, Minus, RefreshCw, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { checkSubdomain, getJob, resumeGeneration, startGeneration, suggestDirections, type JobView } from '@/app/w/[ws]/launch/actions';

type Defaults = {
  businessName: string;
  businessType: 'ecommerce' | 'services' | 'hybrid';
  niche: string;
  language: string;
  country: string | null;
  currency: string;
  subdomain: string;
  contactEmail: string;
};

const LANGUAGES = [
  { value: 'en', label: 'English' }, { value: 'fr', label: 'Français' }, { value: 'es', label: 'Español' },
  { value: 'de', label: 'Deutsch' }, { value: 'it', label: 'Italiano' }, { value: 'pt', label: 'Português' }, { value: 'nl', label: 'Nederlands' },
];
const STEPS = ['Your business', 'Your look', 'Products'] as const;

export function LaunchWizard({ ws, defaults, initialJobId, rootDomain }: { ws: string; defaults: Defaults; initialJobId: string | null; rootDomain: string }) {
  const [step, setStep] = useState(0);
  const [jobId, setJobId] = useState<string | null>(initialJobId);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Step 1
  const known = NICHES.find((n) => n.id === defaults.niche);
  const [businessName, setBusinessName] = useState(defaults.businessName);
  const [niche, setNiche] = useState<{ id: string; label: string }>(known ? { id: known.id, label: known.label } : { id: defaults.niche, label: defaults.niche });
  const [description, setDescription] = useState('');
  const [language, setLanguage] = useState(LANGUAGES.some((l) => l.value === defaults.language) ? defaults.language : 'en');
  const [subdomain, setSubdomain] = useState(defaults.subdomain);
  const [subdomainTouched, setSubdomainTouched] = useState(false);
  const [subdomainError, setSubdomainError] = useState<string | null>(null);

  // Step 2
  const [directions, setDirections] = useState<Direction[] | null>(null);
  const [directionNote, setDirectionNote] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [shuffle, setShuffle] = useState(0);
  const [loadingLooks, setLoadingLooks] = useState(false);

  // Step 3
  const [sampleProducts, setSampleProducts] = useState(true);
  const [contactEmail, setContactEmail] = useState(defaults.contactEmail);
  const [legalName, setLegalName] = useState('');
  const isServices = defaults.businessType === 'services';

  const loadLooks = useCallback(async (n: number) => {
    setLoadingLooks(true);
    setDirectionNote(null);
    const res = await suggestDirections(ws, { businessName, niche: niche.id || niche.label, nicheLabel: niche.label, description, businessType: defaults.businessType, language, shuffle: n });
    setLoadingLooks(false);
    if (!res.ok) return setError(res.error);
    setDirections(res.directions);
    setPicked(res.directions[0]?.id ?? null);
    if (res.note) setDirectionNote(res.note);
  }, [ws, businessName, niche, description, defaults.businessType, language]);

  const next = () =>
    start(async () => {
      setError(null);
      if (step === 0) {
        if (businessName.trim().length < 2) return setError('Give your business a name.');
        if ((niche.label || niche.id).trim().length < 2) return setError('Tell us what you sell. Pick a suggestion or type your own.');
        const check = await checkSubdomain(subdomain);
        if (!check.ok) return setSubdomainError(check.error ?? 'Choose another address.');
        setStep(1);
        if (!directions) void loadLooks(0);
        return;
      }
      if (step === 1) {
        if (!picked) return setError('Pick a look to continue.');
        return setStep(2);
      }
      const direction = directions?.find((d) => d.id === picked) ?? null;
      const res = await startGeneration(ws, {
        businessName: businessName.trim(),
        niche: niche.id || niche.label,
        nicheLabel: niche.label || niche.id,
        description: description.trim(),
        businessType: defaults.businessType,
        country: defaults.country,
        currency: defaults.currency,
        language,
        subdomain,
        direction,
        sampleProducts,
        contactEmail: contactEmail.trim() || undefined,
        legalName: legalName.trim() || undefined,
      });
      if (!res.ok) return setError(res.error);
      setJobId(res.jobId);
      window.history.replaceState(null, '', `?job=${res.jobId}`);
    });

  if (jobId) return <Generating ws={ws} jobId={jobId} onRestart={() => { setJobId(null); setStep(2); window.history.replaceState(null, '', '?'); }} />;

  const query = niche.label.trim().toLowerCase();
  // With nothing typed, show a spread across families rather than the first family only.
  const spread = [...new Map(NICHES.map((n) => [n.family, n])).values(), ...NICHES];
  const suggestions = [...new Set(query ? NICHES.filter((n) => n.label.toLowerCase().includes(query) || n.id.includes(query)) : spread)].slice(0, 12);

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <div>
        <p className="flex items-center gap-1.5 text-[13px] font-medium text-accent"><Sparkles className="size-4" /> Website generator</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight">Let’s create your website</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">Answer three quick questions. We’ll write your pages, pick a design and add everything you need to start selling. You can change all of it afterwards.</p>
      </div>
      <ol className="flex gap-2" aria-label="Steps">
        {STEPS.map((label, i) => (
          <li key={label} aria-current={i === step ? 'step' : undefined} className="flex-1">
            <span className={cn('block h-1 rounded-full', i <= step ? 'bg-accent' : 'bg-muted')} />
            <span className={cn('mt-1.5 block text-xs', i === step ? 'font-medium text-foreground' : 'text-muted-foreground')}>{i + 1}. {label}</span>
          </li>
        ))}
      </ol>

      <Card>
        <CardContent className="grid gap-5 p-5 sm:p-6">
          {error && <FormMessage>{error}</FormMessage>}

          {step === 0 && (
            <>
              <Field label="Business name" htmlFor="l-name">
                <Input id="l-name" value={businessName} maxLength={80} onChange={(e) => { setBusinessName(e.target.value); if (!subdomainTouched) setSubdomain(slugify(e.target.value).slice(0, 40)); }} />
              </Field>
              <div className="grid gap-2">
                <Field label={isServices ? 'What services do you offer?' : 'What do you sell?'} htmlFor="l-niche" hint="Pick the closest match or describe it in your own words.">
                  <Input id="l-niche" value={niche.label} maxLength={80} placeholder={isServices ? 'e.g. Photography' : 'e.g. Handmade candles'} onChange={(e) => setNiche({ id: '', label: e.target.value })} />
                </Field>
                <div className="flex flex-wrap gap-1.5" aria-label="Suggestions">
                  {suggestions.map((n) => (
                    <button key={n.id} type="button" onClick={() => setNiche({ id: n.id, label: n.label })}
                      className={cn('rounded-full border px-2.5 py-1 text-xs transition-colors', niche.id === n.id ? 'border-accent bg-accent/10 text-foreground' : 'border-border text-muted-foreground hover:border-input hover:text-foreground')}>
                      {n.label}
                    </button>
                  ))}
                </div>
              </div>
              <Field label="Describe your business in a sentence or two" htmlFor="l-desc" hint="Optional, but the more you tell us, the more your site sounds like you.">
                <textarea id="l-desc" value={description} maxLength={600} rows={3} onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. We hand-pour soy candles in small batches in Lyon, inspired by Mediterranean gardens."
                  className="rounded-control border border-input bg-surface-raised px-3 py-2 text-sm outline-none focus:border-accent focus:ring-3 focus:ring-accent/20" />
              </Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Website language" htmlFor="l-lang">
                  <Select id="l-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
                    {LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                  </Select>
                </Field>
                <Field label="Store address" htmlFor="l-sub" error={subdomainError}>
                  <div className="flex items-center rounded-control border border-input bg-surface-raised focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/20">
                    <input id="l-sub" value={subdomain} className="h-9 min-w-0 flex-1 bg-transparent px-3 text-sm outline-none"
                      onChange={(e) => { setSubdomainTouched(true); setSubdomainError(null); setSubdomain(slugify(e.target.value) || e.target.value.toLowerCase()); }} />
                    <span className="truncate pr-3 text-sm text-muted-foreground select-none">.{rootDomain}</span>
                  </div>
                </Field>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold">Pick a look</h2>
                  <p className="text-[13px] text-muted-foreground">Colors, fonts and a tagline. Fine-tune anything later in the theme editor.</p>
                </div>
                <Button variant="secondary" size="sm" disabled={loadingLooks} onClick={() => { const n = shuffle + 1; setShuffle(n); void loadLooks(n); }}>
                  <RefreshCw className={cn(loadingLooks && 'animate-spin')} /> Other options
                </Button>
              </div>
              {directionNote && <p className="rounded-control bg-muted px-3 py-2 text-[13px] text-muted-foreground">AI suggestions aren’t available right now ({directionNote}). Here are our designer themes instead.</p>}
              <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Looks" aria-busy={loadingLooks}>
                {loadingLooks || !directions
                  ? [0, 1, 2].map((i) => <div key={i} className="h-56 animate-pulse rounded-card bg-muted" />)
                  : directions.map((d) => <LookCard key={d.id} direction={d} businessName={businessName} selected={picked === d.id} onSelect={() => setPicked(d.id)} />)}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <fieldset className="grid gap-2">
                <legend className="mb-1 text-[15px] font-semibold">{isServices ? 'Your services' : 'Your products'}</legend>
                {[
                  { value: true, title: isServices ? 'Suggest a few services for me' : 'Add sample products', body: isServices ? 'We’ll add example services and packages so your site looks complete. Edit or replace them anytime.' : 'See your store filled in right away. Samples are marked so you can replace them with your own.' },
                  { value: false, title: isServices ? 'I’ll add my own services' : 'I’ll add my own products', body: 'Start with an empty catalog.' },
                ].map((o) => (
                  <label key={String(o.value)} className={cn('flex cursor-pointer gap-3 rounded-card border p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring', sampleProducts === o.value ? 'border-accent ring-1 ring-accent' : 'border-border hover:border-input')}>
                    <input type="radio" name="samples" checked={sampleProducts === o.value} onChange={() => setSampleProducts(o.value)} className="mt-1 accent-[var(--color-accent)]" />
                    <span><span className="block text-[13px] font-medium">{o.title}</span><span className="block text-[13px] text-muted-foreground">{o.body}</span></span>
                  </label>
                ))}
              </fieldset>
              <details className="rounded-card border border-border p-3 [&_summary]:cursor-pointer">
                <summary className="text-[13px] font-medium">Details for your contact and legal pages <span className="font-normal text-muted-foreground">(optional)</span></summary>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <Field label="Contact email shown on your site" htmlFor="l-email">
                    <Input id="l-email" type="email" value={contactEmail} maxLength={254} onChange={(e) => setContactEmail(e.target.value)} />
                  </Field>
                  <Field label="Registered company name" htmlFor="l-legal" hint="Used in your terms and legal notice.">
                    <Input id="l-legal" value={legalName} maxLength={200} onChange={(e) => setLegalName(e.target.value)} />
                  </Field>
                </div>
              </details>
            </>
          )}

          <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
            {step > 0 ? <Button variant="ghost" onClick={() => { setError(null); setStep(step - 1); }}><ArrowLeft /> Back</Button> : <Button asChild variant="ghost"><Link href={`/w/${ws}/website`}>Start from a template instead</Link></Button>}
            <Button size="lg" loading={pending} disabled={step === 1 && (loadingLooks || !picked)} onClick={next}>
              {step === 2 ? <><Sparkles /> Generate my website</> : 'Continue'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function LookCard({ direction, businessName, selected, onSelect }: { direction: Direction; businessName: string; selected: boolean; onSelect: () => void }) {
  const t: Theme = direction.theme;
  const radius = { none: '0', sm: '4px', md: '10px', lg: '16px', full: '999px' }[t.radius];
  return (
    <button type="button" role="radio" aria-checked={selected} onClick={onSelect} data-testid="look"
      className={cn('overflow-hidden rounded-card border text-left transition-shadow focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none', selected ? 'border-accent ring-2 ring-accent' : 'border-border hover:border-input')}>
      <link rel="stylesheet" href={googleFontsHref(t)} />
      <div className="grid h-40 content-center gap-2 p-4" style={{ background: t.colors.background, color: t.colors.text }}>
        <span className="truncate text-xs" style={{ color: t.colors.muted, fontFamily: `'${t.fonts.body}'` }}>{businessName}</span>
        <span className="line-clamp-2 text-lg leading-tight font-semibold" style={{ fontFamily: `'${t.fonts.heading}'` }}>{direction.tagline}</span>
        <span className="mt-1 inline-block justify-self-start px-3 py-1 text-xs font-medium"
          style={{ borderRadius: radius, fontFamily: `'${t.fonts.body}'`, ...(t.buttons === 'outline' ? { border: `1px solid ${t.colors.text}`, color: t.colors.text } : { background: t.colors.primary, color: t.colors.primaryText }) }}>
          Shop now
        </span>
      </div>
      <div className="flex h-2" aria-hidden>
        {[t.colors.background, t.colors.surface, t.colors.primary, t.colors.text].map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}
      </div>
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-medium">{direction.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{t.fonts.heading} · {t.fonts.body}</span>
        </span>
        {selected && <Check className="size-4 shrink-0 text-accent" />}
      </div>
    </button>
  );
}

const POLL_MS = 1500;

function Generating({ ws, jobId, onRestart }: { ws: string; jobId: string; onRestart: () => void }) {
  const [job, setJob] = useState<JobView | null>(null);
  const [missing, setMissing] = useState(false);
  const [retrying, startRetry] = useTransition();
  const lastResume = useRef(0);
  const router = useRouter();

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const j = await getJob(ws, jobId);
        if (!alive) return;
        if (!j) return setMissing(true);
        setJob(j);
        // The runner died (deploy, crash): pick the job up again from its last finished step.
        if (j.stale && Date.now() - lastResume.current > 15_000) {
          lastResume.current = Date.now();
          void resumeGeneration(ws, jobId);
        }
        if (j.status === 'completed' || j.status === 'failed') return;
      } catch {
        // network blip: keep polling
      }
      timer = setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => { alive = false; clearTimeout(timer); };
  }, [ws, jobId, retrying]);

  if (missing) {
    return (
      <Card className="mx-auto max-w-xl"><CardContent className="grid gap-3 p-6 text-[13px]">
        <p>We couldn’t find this generation.</p>
        <Button className="justify-self-start" onClick={onRestart}>Start again</Button>
      </CardContent></Card>
    );
  }

  const progress = job?.progress ?? [];
  const done = progress.filter((p) => p.status === 'done' || p.status === 'skipped').length;
  const pct = progress.length ? Math.round((done / progress.length) * 100) : 0;
  const notes = progress.filter((p) => p.note && /template/i.test(p.note));

  return (
    <div className="mx-auto grid w-full max-w-xl gap-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight" aria-live="polite">
          {job?.status === 'completed' ? 'Your website is ready' : job?.status === 'failed' ? 'Generation stopped' : 'Creating your website…'}
        </h1>
        <p className="mt-1 text-[13px] text-muted-foreground">
          {job?.status === 'completed' ? 'Review it in the editor, change anything you like, then publish when you’re happy.' : job?.status === 'failed' ? 'Something went wrong. Your progress is saved, so trying again continues where it stopped.' : 'This usually takes a minute or two. You can leave this page; we’ll keep going.'}
        </p>
      </div>
      <Card>
        <CardContent className="grid gap-4 p-5">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress">
            <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${job?.status === 'completed' ? 100 : pct}%` }} />
          </div>
          <ul className="grid gap-2.5" data-testid="progress">
            {progress.map((p) => <ProgressRow key={p.step} item={p} />)}
          </ul>
          {job?.status === 'failed' && job.error && <FormMessage>{job.error}</FormMessage>}
        </CardContent>
      </Card>
      {job?.status === 'completed' && notes.length > 0 && (
        <p className="rounded-control bg-muted px-3 py-2 text-[13px] text-muted-foreground">Some content comes from our templates because AI wasn’t available. Use “Rewrite with AI” in the editor later, or edit the text directly.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {job?.status === 'completed' && job.homePageId && (
          <>
            <Button size="lg" onClick={() => router.push(`/w/${ws}/website/editor/${job.homePageId}`)}>Review and edit</Button>
            <Button size="lg" variant="secondary" onClick={() => router.push(`/w/${ws}/website`)}>Go to Website</Button>
          </>
        )}
        {job?.status === 'failed' && (
          <Button loading={retrying} onClick={() => startRetry(async () => { await resumeGeneration(ws, jobId); setJob((j) => (j ? { ...j, status: 'running', error: null } : j)); })}>
            <RefreshCw /> Try again
          </Button>
        )}
      </div>
    </div>
  );
}

function ProgressRow({ item }: { item: ProgressItem }) {
  const icon = {
    pending: <span className="size-4 rounded-full border border-border" />,
    running: <Loader2 className="size-4 animate-spin text-accent" />,
    done: <Check className="size-4 text-success" />,
    skipped: <Minus className="size-4 text-muted-foreground" />,
    failed: <CircleAlert className="size-4 text-danger" />,
  }[item.status];
  return (
    <li className="flex items-start gap-3 text-[13px]" data-status={item.status}>
      <span className="mt-0.5 grid size-4 place-items-center">{icon}</span>
      <span className="min-w-0">
        <span className={cn(item.status === 'pending' && 'text-muted-foreground')}>{item.label}</span>
        {item.note && <span className="block truncate text-xs text-muted-foreground">{item.note}</span>}
      </span>
    </li>
  );
}
