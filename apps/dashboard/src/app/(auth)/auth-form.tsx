'use client';

import { Button, Field, FormMessage, Input } from '@commerceos/ui';
import { useActionState } from 'react';
import type { ActionState } from '@/lib/errors';

type Mode = 'login' | 'signup';

export function AuthForm({
  mode,
  action,
  next,
}: {
  mode: Mode;
  action: (state: ActionState, form: FormData) => Promise<ActionState>;
  next?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});

  if (state.ok && state.message) {
    return <FormMessage tone="success">{state.message}</FormMessage>;
  }

  return (
    <form action={formAction} className="grid gap-4" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      {state.error && <FormMessage>{state.error}</FormMessage>}
      {mode === 'signup' && (
        <Field label="Your name" htmlFor="fullName">
          <Input id="fullName" name="fullName" autoComplete="name" required />
        </Field>
      )}
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" required autoFocus={mode === 'login'} />
      </Field>
      <Field label="Password" htmlFor="password" hint={mode === 'signup' ? 'At least 8 characters.' : undefined}>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          minLength={8}
          required
        />
      </Field>
      <Button type="submit" size="lg" loading={pending} className="mt-1 w-full">
        {mode === 'login' ? 'Sign in' : 'Create account'}
      </Button>
    </form>
  );
}
