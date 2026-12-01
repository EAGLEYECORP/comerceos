'use client';

import { useState } from 'react';

/** Posts to the storefront's /api/forms endpoint. A hidden honeypot field filters simple bots. */
export function StorefrontForm({
  form,
  layout,
  buttonLabel,
  success,
  disabled,
}: {
  form: 'newsletter' | 'contact';
  layout: 'inline' | 'stacked';
  buttonLabel: string;
  success: string;
  disabled?: boolean;
}) {
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');

  if (state === 'done') return <p role="status" className="mt-6 text-lg font-medium">{success}</p>;

  return (
    <form
      className={layout === 'inline' ? 'mx-auto mt-8 flex max-w-md flex-col gap-3 sm:flex-row' : 'grid gap-4'}
      onSubmit={async (e) => {
        e.preventDefault();
        if (disabled) return;
        setState('sending');
        const data = Object.fromEntries(new FormData(e.currentTarget));
        try {
          const res = await fetch('/api/forms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ form, data }) });
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          if (!res.ok) throw new Error(body.error ?? 'Something went wrong. Please try again.');
          setState('done');
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
          setState('error');
        }
      }}
    >
      <input type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      {form === 'contact' && (
        <label className="grid gap-1.5 text-sm font-medium">Name<input name="name" className="cos-input" autoComplete="name" maxLength={100} /></label>
      )}
      <label className={layout === 'inline' ? 'flex-1' : 'grid gap-1.5 text-sm font-medium'}>
        {layout === 'inline' ? <span className="sr-only">Email</span> : 'Email'}
        <input name="email" type="email" required className="cos-input" placeholder={layout === 'inline' ? 'you@example.com' : undefined} autoComplete="email" maxLength={254} />
      </label>
      {form === 'contact' && (
        <label className="grid gap-1.5 text-sm font-medium">Message<textarea name="message" required rows={5} className="cos-input" maxLength={4000} /></label>
      )}
      <button type="submit" className="cos-btn" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : buttonLabel || 'Send'}</button>
      {state === 'error' && <p role="alert" className="text-sm" style={{ color: '#b42318' }}>{error}</p>}
    </form>
  );
}
