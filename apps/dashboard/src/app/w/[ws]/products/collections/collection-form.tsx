'use client';

import type { CollectionRule } from '@commerceos/db/types';
import { Button, cn, Field, FormMessage, Input, Select, Textarea } from '@commerceos/ui';
import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { ActionState } from '@/lib/errors';
import { createCollection, updateCollection } from './actions';

const FIELDS: { value: CollectionRule['field']; label: string }[] = [
  { value: 'tag', label: 'Tag is' },
  { value: 'product_type', label: 'Category is' },
  { value: 'vendor', label: 'Brand is' },
  { value: 'title', label: 'Title contains' },
];

export function CollectionForm({
  ws,
  collection,
}: {
  ws: string;
  collection?: { id: string; title: string; description_html: string | null; rules: CollectionRule[] | null };
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(collection ? updateCollection : createCollection, {});
  const [type, setType] = useState<'manual' | 'smart'>(collection?.rules ? 'smart' : 'manual');
  const [rules, setRules] = useState<CollectionRule[]>(collection?.rules?.length ? collection.rules : [{ field: 'tag', value: '' }]);

  const router = useRouter();
  useEffect(() => {
    if (!state.ok || !state.message) return;
    toast.success(state.message);
    router.refresh();
  }, [state, router]);

  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="ws" value={ws} />
      {collection && <input type="hidden" name="id" value={collection.id} />}
      {state.error && <FormMessage>{state.error}</FormMessage>}
      <Field label="Name" htmlFor="title">
        <Input id="title" name="title" defaultValue={collection?.title} placeholder="Summer essentials" required />
      </Field>
      <Field label="Description" htmlFor="description" hint="Shown at the top of the collection page.">
        <Textarea id="description" name="description" rows={3} defaultValue={collection?.description_html?.replace(/<[^>]+>/g, '') ?? ''} />
      </Field>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-[13px] font-medium">How products are added</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(['manual', 'smart'] as const).map((t) => (
            <label key={t} className={cn('cursor-pointer rounded-card border p-3', type === t ? 'border-accent bg-accent-subtle' : 'border-border hover:bg-muted')}>
              <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />
              <span className="block text-[13px] font-medium">{t === 'manual' ? 'Manually' : 'Automatically'}</span>
              <span className="block text-xs text-muted-foreground">{t === 'manual' ? 'Pick products one by one.' : 'Products that match all conditions are included.'}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {type === 'smart' && (
        <div className="grid gap-2">
          {rules.map((r, i) => (
            <div key={i} className="flex gap-2">
              <Select name="rule_field" aria-label={`Condition ${i + 1} field`} value={r.field} className="w-40" onChange={(e) => setRules(rules.map((x, j) => (j === i ? { ...x, field: e.target.value as CollectionRule['field'] } : x)))}>
                {FIELDS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
              </Select>
              <Input name="rule_value" aria-label={`Condition ${i + 1} value`} value={r.value} onChange={(e) => setRules(rules.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
              <Button type="button" variant="ghost" size="icon" aria-label="Remove condition" disabled={rules.length === 1} onClick={() => setRules(rules.filter((_, j) => j !== i))}><Trash2 /></Button>
            </div>
          ))}
          {rules.length < 10 && <Button type="button" variant="secondary" size="sm" className="justify-self-start" onClick={() => setRules([...rules, { field: 'tag', value: '' }])}><Plus /> Add condition</Button>}
        </div>
      )}
      <Button type="submit" loading={pending} className="justify-self-start">{collection ? 'Save collection' : 'Create collection'}</Button>
    </form>
  );
}
