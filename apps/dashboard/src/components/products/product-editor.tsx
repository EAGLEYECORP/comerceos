'use client';

import type { ProductContent, ProductFacts } from '@commerceos/ai';
import { slugify } from '@commerceos/auth';
import { formatMoney, type ProductOption, type VariantDraft } from '@commerceos/commerce';
import type { ProductAiContent, ProductDetail, ProductStatus, SaveProductPayload } from '@commerceos/db/types';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Checkbox, Field, Input, Label, Select, Textarea } from '@commerceos/ui';
import { Check, ChevronLeft, Copy, RefreshCw, Sparkles, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { generateProductContent, generateProductField, recordAiOutcome, saveProduct, type AiField } from '@/app/w/[ws]/products/actions';
import { AiReviewSheet, type ReviewField } from './ai-review';
import { MediaManager, type MediaItem } from './media-manager';
import { RichText } from './rich-text';
import { TagInput } from './tag-input';
import { VariantsEditor } from './variants-editor';

type State = {
  id?: string;
  title: string;
  handle: string;
  handleAuto: boolean;
  status: ProductStatus;
  kind: 'physical' | 'digital' | 'service';
  description_html: string;
  bullets: string[];
  vendor: string;
  product_type: string;
  tags: string[];
  options: ProductOption[];
  variants: VariantDraft[];
  meta_title: string;
  meta_description: string;
  ai_content: ProductAiContent;
  media: MediaItem[];
  collection_ids: string[];
};

type Applied = Partial<Record<ReviewField, { generationId: string; value: string }>>;

function fromDetail(p: ProductDetail | null): State {
  if (!p) {
    return {
      title: '', handle: '', handleAuto: true, status: 'draft', kind: 'physical', description_html: '', bullets: [], vendor: '',
      product_type: '', tags: [], options: [], meta_title: '', meta_description: '', ai_content: {}, media: [], collection_ids: [],
      variants: [{ title: 'Default', option_values: {}, price: null, compare_at_price: null, sku: '', on_hand: 0, track_inventory: true }],
    };
  }
  return {
    id: p.id, title: p.title, handle: p.handle, handleAuto: false, status: p.status, kind: p.kind,
    description_html: p.description_html ?? '', bullets: p.bullets ?? [], vendor: p.vendor ?? '', product_type: p.product_type ?? '',
    tags: p.tags ?? [], options: p.options ?? [], meta_title: p.seo?.meta_title ?? '', meta_description: p.seo?.meta_description ?? '',
    ai_content: p.ai_content ?? {}, media: p.media, collection_ids: p.collection_ids ?? [],
    variants: p.variants.map((v) => ({
      id: v.id, title: v.title, option_values: v.option_values ?? {}, price: v.price, compare_at_price: v.compare_at_price,
      sku: v.sku ?? '', on_hand: v.on_hand, track_inventory: v.track_inventory,
    })),
  };
}

const serialise = (s: State) => JSON.stringify(s);
const asText = (v: string | string[]) => (Array.isArray(v) ? v.join('\n') : v);

export function ProductEditor({
  ws,
  product,
  currency,
  collections,
  canEdit,
  canAi,
}: {
  ws: string;
  product: ProductDetail | null;
  currency: string;
  collections: { id: string; title: string }[];
  canEdit: boolean;
  canAi: boolean;
}) {
  const router = useRouter();
  const initial = useMemo(() => fromDetail(product), [product]);
  const [state, setState] = useState<State>(initial);
  const [savedSnapshot, setSavedSnapshot] = useState(() => serialise(initial));
  const [saving, startSave] = useTransition();
  const [applied, setApplied] = useState<Applied>({});

  // AI: "Generate all" review
  const [review, setReview] = useState<{ open: boolean; generationId?: string; suggestion: ProductContent | null; loading: boolean }>({ open: false, suggestion: null, loading: false });
  // AI: per-field suggestions
  const [fieldAi, setFieldAi] = useState<{ field: AiField; generationId: string; output: Record<string, unknown> } | null>(null);
  const [fieldLoading, setFieldLoading] = useState<AiField | null>(null);

  const dirty = serialise(state) !== savedSnapshot;
  const set = <K extends keyof State>(key: K, value: State[K]) => setState((s) => ({ ...s, [key]: value }));

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const facts = (notes?: string): ProductFacts => {
    const prices = state.variants.map((v) => v.price).filter((p): p is number => p != null);
    return {
      title: state.title.trim() || 'Untitled product',
      description: state.description_html || undefined,
      productType: state.product_type || undefined,
      vendor: state.vendor || undefined,
      tags: state.tags.length ? state.tags : undefined,
      options: state.options.filter((o) => o.name && o.values.length).length ? state.options.filter((o) => o.name && o.values.length) : undefined,
      price: prices.length ? formatMoney(Math.min(...prices), currency) : undefined,
      notes,
    };
  };

  const creditsToast = (credits: number, cached: boolean) => {
    toast.success(cached ? 'Reused a recent result. No credits used.' : `Used ${credits} AI ${credits === 1 ? 'credit' : 'credits'}`);
    router.refresh(); // update the credit balance in the sidebar
  };

  const runGenerateAll = async (regenerate = false) => {
    if (!state.title.trim()) return toast.error('Add a product title first. The AI uses it as the starting point.');
    if (regenerate && review.generationId) recordAiOutcome(ws, review.generationId, 'regenerated');
    setReview((r) => ({ ...r, open: true, loading: true, suggestion: regenerate ? r.suggestion : null }));
    const res = await generateProductContent(ws, facts(), state.id, regenerate);
    if (!res.ok) {
      toast.error(res.error);
      return setReview({ open: false, suggestion: null, loading: false });
    }
    setReview({ open: true, generationId: res.generationId, suggestion: res.output, loading: false });
    creditsToast(res.credits, res.cached);
  };

  const applyReview = (fields: ReviewField[]) => {
    const s = review.suggestion;
    if (!s || !review.generationId) return;
    const genId = review.generationId;
    setState((st) => ({
      ...st,
      ...Object.fromEntries(fields.map((f) => [f, s[f]])),
      ai_content: { ad_copy: s.ad_copy, social_posts: s.social_posts },
    }));
    setApplied((a) => ({ ...a, ...Object.fromEntries(fields.map((f) => [f, { generationId: genId, value: asText(s[f]) }])) }));
    setReview({ open: false, suggestion: null, loading: false });
    toast.success('AI content added. Review it, then save.');
  };

  const runField = async (field: AiField, regenerate = false) => {
    if (!state.title.trim()) return toast.error('Add a product title first.');
    if (regenerate && fieldAi) recordAiOutcome(ws, fieldAi.generationId, 'regenerated');
    setFieldLoading(field);
    const res = await generateProductField(ws, field, facts(), state.id, regenerate);
    setFieldLoading(null);
    if (!res.ok) return toast.error(res.error);
    setFieldAi({ field, generationId: res.generationId, output: res.output });
    creditsToast(res.credits, res.cached);
  };

  const applyFieldSuggestion = (patch: Partial<State>, appliedFields: ReviewField[]) => {
    if (!fieldAi) return;
    setState((s) => ({ ...s, ...patch }));
    const merged = { ...state, ...patch };
    setApplied((a) => ({ ...a, ...Object.fromEntries(appliedFields.map((f) => [f, { generationId: fieldAi.generationId, value: asText(merged[f]) }])) }));
    setFieldAi(null);
  };

  const dismissField = () => {
    if (fieldAi) recordAiOutcome(ws, fieldAi.generationId, 'discarded');
    setFieldAi(null);
  };

  const save = () =>
    startSave(async () => {
      const payload: SaveProductPayload = {
        id: state.id,
        title: state.title.trim(),
        handle: state.handleAuto ? slugify(state.title) || 'product' : state.handle,
        handle_auto: state.handleAuto,
        status: state.status,
        kind: state.kind,
        description_html: state.description_html || null,
        bullets: state.bullets.map((b) => b.trim()).filter(Boolean),
        vendor: state.vendor.trim() || null,
        product_type: state.product_type.trim() || null,
        tags: state.tags,
        options: state.options.filter((o) => o.name.trim() && o.values.length),
        seo: { meta_title: state.meta_title.trim() || undefined, meta_description: state.meta_description.trim() || undefined },
        ai_content: state.ai_content,
        variants: state.variants.map((v) => ({
          id: v.id,
          title: v.title,
          sku: v.sku.trim() || null,
          option_values: v.option_values,
          price: v.price ?? -1, // rejected by validation with a clear message
          compare_at_price: v.compare_at_price,
          track_inventory: v.track_inventory,
          on_hand: v.track_inventory ? (v.on_hand ?? 0) : null,
        })),
        media: state.media.map((m) => ({ asset_id: m.asset_id, alt_text: m.alt_text })),
        collection_ids: state.collection_ids,
      };
      if (payload.variants.some((v) => v.price < 0)) return void toast.error('Every variant needs a price.');

      // AI quality loop: was each applied suggestion kept as-is or edited?
      const outcomes = new Map<string, 'accepted' | 'edited'>();
      for (const [field, a] of Object.entries(applied) as [ReviewField, { generationId: string; value: string }][]) {
        const edited = asText(state[field]) !== a.value;
        if (edited || !outcomes.has(a.generationId)) outcomes.set(a.generationId, edited ? 'edited' : outcomes.get(a.generationId) ?? 'accepted');
      }

      const res = await saveProduct(ws, payload, [...outcomes].map(([generationId, outcome]) => ({ generationId, outcome })));
      if (!res.ok) return void toast.error(res.error);
      setApplied({});
      toast.success(state.id ? 'Product saved' : 'Product created');
      if (!state.id) {
        setSavedSnapshot(serialise(state));
        router.replace(`/w/${ws}/products/${res.id}`);
      } else {
        setSavedSnapshot(serialise(state));
        router.refresh();
      }
    });

  const aiButton = (field: AiField, label: string) =>
    canAi && canEdit ? (
      <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-accent" loading={fieldLoading === field} onClick={() => runField(field)} title={`${label} with AI`}>
        {fieldLoading !== field && <Sparkles />} {label}
      </Button>
    ) : null;

  const suggestionFor = (field: AiField) => (fieldAi?.field === field ? fieldAi.output : null);
  const handlePreview = state.handleAuto ? slugify(state.title) || 'product' : state.handle;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Link href={`/w/${ws}/products`} aria-label="Back to products" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
            <ChevronLeft className="size-5" />
          </Link>
          <h1 className="truncate text-xl font-semibold tracking-tight">{state.id ? state.title || 'Untitled product' : 'Add product'}</h1>
          {state.id && <Badge tone={state.status === 'active' ? 'success' : state.status === 'draft' ? 'neutral' : 'warning'} className="capitalize">{state.status}</Badge>}
          {product?.is_sample && <Badge tone="info">Sample</Badge>}
        </div>
        {canEdit && (
          <div className="flex items-center gap-2">
            {dirty && <span className="text-[13px] text-muted-foreground">Unsaved changes</span>}
            {canAi && (
              <Button type="button" variant="secondary" onClick={() => runGenerateAll()} loading={review.loading && !review.open}>
                <Sparkles className="text-accent" /> Generate with AI
              </Button>
            )}
            <Button type="button" onClick={save} loading={saving} disabled={!dirty && !!state.id}>Save</Button>
          </div>
        )}
      </div>

      <fieldset disabled={!canEdit} className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="grid min-w-0 content-start gap-6">
          <Card>
            <CardContent className="grid gap-5 p-5">
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="title">Title</Label>
                  {aiButton('title', 'Suggest')}
                </div>
                <Input id="title" value={state.title} placeholder="Short sleeve linen shirt" onChange={(e) => set('title', e.target.value)} />
                {suggestionFor('title') && (
                  <Suggestion onRegenerate={() => runField('title', true)} onDismiss={dismissField} loading={fieldLoading === 'title'}>
                    <ul className="grid gap-1">
                      {(suggestionFor('title')!.options as string[]).map((t) => (
                        <li key={t}>
                          <button type="button" className="w-full rounded px-2 py-1.5 text-left hover:bg-background" onClick={() => applyFieldSuggestion({ title: t }, ['title'])}>{t}</button>
                        </li>
                      ))}
                    </ul>
                  </Suggestion>
                )}
              </div>

              <div className="grid gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="description">Description</Label>
                  {aiButton('description', 'Write')}
                </div>
                <RichText id="description" value={state.description_html} onChange={(html) => set('description_html', html)} placeholder="Description" />
                {suggestionFor('description') && (
                  <Suggestion onUse={() => applyFieldSuggestion({ description_html: suggestionFor('description')!.description_html as string }, ['description_html'])} onRegenerate={() => runField('description', true)} onDismiss={dismissField} loading={fieldLoading === 'description'}>
                    <div className="[&_li]:ml-4 [&_ol]:list-decimal [&_p]:my-1 [&_ul]:list-disc" dangerouslySetInnerHTML={{ __html: suggestionFor('description')!.description_html as string }} />
                  </Suggestion>
                )}
              </div>

              <div className="grid gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="bullets">Key benefits</Label>
                  {aiButton('bullets', 'Write')}
                </div>
                <Textarea id="bullets" rows={5} value={state.bullets.join('\n')} placeholder={'One per line\nBreathable linen\nRelaxed fit'} onChange={(e) => set('bullets', e.target.value.split('\n').slice(0, 10))} />
                {suggestionFor('bullets') && (
                  <Suggestion onUse={() => applyFieldSuggestion({ bullets: suggestionFor('bullets')!.bullets as string[] }, ['bullets'])} onRegenerate={() => runField('bullets', true)} onDismiss={dismissField} loading={fieldLoading === 'bullets'}>
                    <ul className="ml-4 list-disc">{(suggestionFor('bullets')!.bullets as string[]).map((b) => <li key={b}>{b}</li>)}</ul>
                  </Suggestion>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Media</CardTitle></CardHeader>
            <CardContent>
              <MediaManager ws={ws} value={state.media} onChange={(media) => set('media', media)} productTitle={state.title} canAi={canAi && canEdit} onAiUsed={creditsToast} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{state.options.length ? 'Options & variants' : 'Pricing & stock'}</CardTitle>
            </CardHeader>
            <CardContent>
              <VariantsEditor options={state.options} variants={state.variants} currency={currency} onChange={({ options, variants }) => setState((s) => ({ ...s, options, variants }))} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Search engine listing</CardTitle>
                {aiButton('seo', 'Write')}
              </div>
              <CardDescription>How this product appears in Google results.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="rounded-control border border-border bg-background p-3" aria-label="Search result preview">
                <p className="truncate text-xs text-muted-foreground">yourstore.com › products › {handlePreview}</p>
                <p className="truncate text-[15px] text-[#1a0dab] dark:text-[#8ab4f8]">{state.meta_title || state.title || 'Product title'}</p>
                <p className="line-clamp-2 text-[13px] text-muted-foreground">{state.meta_description || 'Add a meta description to control the text shown in search results.'}</p>
              </div>
              {suggestionFor('seo') && (
                <Suggestion
                  onUse={() => applyFieldSuggestion({ meta_title: suggestionFor('seo')!.meta_title as string, meta_description: suggestionFor('seo')!.meta_description as string }, ['meta_title', 'meta_description'])}
                  onRegenerate={() => runField('seo', true)} onDismiss={dismissField} loading={fieldLoading === 'seo'}
                >
                  <p className="font-medium">{suggestionFor('seo')!.meta_title as string}</p>
                  <p className="text-muted-foreground">{suggestionFor('seo')!.meta_description as string}</p>
                </Suggestion>
              )}
              <Field label="Meta title" htmlFor="meta_title" hint={<Counter value={state.meta_title} max={60} />}>
                <Input id="meta_title" value={state.meta_title} onChange={(e) => set('meta_title', e.target.value)} />
              </Field>
              <Field label="Meta description" htmlFor="meta_description" hint={<Counter value={state.meta_description} max={155} />}>
                <Textarea id="meta_description" rows={3} value={state.meta_description} onChange={(e) => set('meta_description', e.target.value)} />
              </Field>
              <Field label="URL handle" htmlFor="handle" hint={state.handleAuto ? 'Generated from the title.' : undefined}>
                <div className="flex items-center gap-2">
                  <Input id="handle" value={handlePreview} onChange={(e) => setState((s) => ({ ...s, handleAuto: false, handle: slugify(e.target.value) || e.target.value.toLowerCase() }))} />
                  {!state.handleAuto && <Button type="button" variant="ghost" size="sm" onClick={() => set('handleAuto', true)}>Reset</Button>}
                </div>
              </Field>
            </CardContent>
          </Card>

          {(state.ai_content.ad_copy || state.ai_content.social_posts?.length) && (
            <Card>
              <CardHeader>
                <CardTitle>Marketing copy</CardTitle>
                <CardDescription>Generated with the product content. Scheduling and ads arrive in V2.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3">
                {state.ai_content.ad_copy && (
                  <CopyBlock label="Ad" text={`${state.ai_content.ad_copy.headline}\n\n${state.ai_content.ad_copy.primary_text}\n\n${state.ai_content.ad_copy.description}`} />
                )}
                {state.ai_content.social_posts?.map((p, i) => <CopyBlock key={i} label={p.network} text={p.text} />)}
              </CardContent>
            </Card>
          )}
        </div>

        <div className="grid content-start gap-6">
          <Card>
            <CardHeader><CardTitle>Status</CardTitle></CardHeader>
            <CardContent className="grid gap-3">
              <Select aria-label="Status" value={state.status} onChange={(e) => set('status', e.target.value as ProductStatus)}>
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="archived">Archived</option>
              </Select>
              <p className="text-[13px] text-muted-foreground">
                {state.status === 'active' ? 'Visible in your store once it’s published.' : state.status === 'draft' ? 'Hidden from your store.' : 'Hidden and removed from collections.'}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Organization</CardTitle></CardHeader>
            <CardContent className="grid gap-4">
              <Field label="Product type" htmlFor="kind">
                <Select id="kind" value={state.kind} onChange={(e) => set('kind', e.target.value as State['kind'])}>
                  <option value="physical">Physical product</option>
                  <option value="digital">Digital product</option>
                  <option value="service">Service</option>
                </Select>
              </Field>
              <Field label="Category" htmlFor="product_type">
                <Input id="product_type" value={state.product_type} placeholder="Shirts" onChange={(e) => set('product_type', e.target.value)} />
              </Field>
              <Field label="Brand" htmlFor="vendor">
                <Input id="vendor" value={state.vendor} onChange={(e) => set('vendor', e.target.value)} />
              </Field>
              <Field label="Tags" htmlFor="tags">
                <TagInput id="tags" value={state.tags} lowercase placeholder="summer, linen" onChange={(tags) => set('tags', tags)} />
              </Field>
              {collections.length > 0 && (
                <fieldset className="grid gap-1.5">
                  <legend className="mb-1 text-[13px] font-medium">Collections</legend>
                  {collections.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-[13px]">
                      <Checkbox
                        checked={state.collection_ids.includes(c.id)}
                        onChange={(e) => set('collection_ids', e.target.checked ? [...state.collection_ids, c.id] : state.collection_ids.filter((x) => x !== c.id))}
                      />
                      {c.title}
                    </label>
                  ))}
                </fieldset>
              )}
            </CardContent>
          </Card>
        </div>
      </fieldset>

      <AiReviewSheet
        open={review.open}
        suggestion={review.suggestion}
        regenerating={review.loading}
        current={{ title: state.title, description_html: state.description_html, bullets: state.bullets, meta_title: state.meta_title, meta_description: state.meta_description }}
        onApply={applyReview}
        onRegenerate={() => runGenerateAll(true)}
        onDismiss={() => {
          if (review.generationId) recordAiOutcome(ws, review.generationId, 'discarded');
          setReview({ open: false, suggestion: null, loading: false });
        }}
      />
    </div>
  );
}

function Suggestion({ children, onUse, onRegenerate, onDismiss, loading }: { children: React.ReactNode; onUse?: () => void; onRegenerate: () => void; onDismiss: () => void; loading: boolean }) {
  return (
    <div className="rounded-control border border-accent/30 bg-accent-subtle/60 p-3 text-[13px]" role="region" aria-label="AI suggestion">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-accent"><Sparkles className="size-3.5" /> AI suggestion{!onUse && ': pick one'}</p>
      {children}
      <div className="mt-2 flex gap-1">
        {onUse && <Button type="button" size="sm" onClick={onUse}><Check /> Use this</Button>}
        <Button type="button" size="sm" variant="ghost" loading={loading} onClick={onRegenerate}>{!loading && <RefreshCw />} Regenerate</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDismiss}><X /> Dismiss</Button>
      </div>
    </div>
  );
}

function Counter({ value, max }: { value: string; max: number }) {
  const over = value.length > max;
  return <span className={over ? 'text-warning' : undefined}>{value.length} of {max} characters{over ? '. Search engines may cut it off.' : ''}</span>;
}

function CopyBlock({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-control border border-border p-3">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground capitalize">{label}</span>
        <Button type="button" variant="ghost" size="sm" className="h-7" onClick={() => navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {})}>
          {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <p className="text-[13px] whitespace-pre-line">{text}</p>
    </div>
  );
}
