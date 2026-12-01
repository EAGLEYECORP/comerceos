import { describe, expect, it } from 'vitest';
import { AiError, aiUnavailable } from './errors';
import { runTask } from './gateway';
import { productContent, productSeo, productTitle } from './tasks';
import { memoryStore, scriptedProvider } from './testing';
import type { BrandContext } from './types';

const brand: BrandContext = { businessName: 'Luna Skin', niche: 'skincare', language: 'fr', tone: 'calm and precise', bannedWords: ['cheap'] };
const facts = { title: 'Sérum Vitamine C', description: 'Sérum à 15% de vitamine C, 30 ml.', price: '€29.00' };
const ws = 'ws-1';

const goodContent = {
  title: 'Sérum Vitamine C 15% – Éclat du teint',
  description_html: '<p>Un sérum concentré à 15 % de vitamine C pour un teint plus lumineux.</p><p>Flacon de 30 ml, à appliquer le matin avant votre crème.</p><script>alert(1)</script>',
  bullets: ['15 % de vitamine C', 'Flacon de 30 ml.', 'Texture légère', 'Routine du matin', 'Teint plus lumineux'],
  meta_title: 'Sérum Vitamine C 15% | Luna Skin',
  meta_description: 'Un sérum à 15 % de vitamine C pour raviver l’éclat du teint. Flacon de 30 ml.',
  ad_copy: { headline: 'L’éclat, chaque matin', primary_text: 'Notre sérum à 15 % de vitamine C.', description: 'Flacon 30 ml' },
  social_posts: [
    { network: 'instagram', text: 'Votre nouveau rituel du matin ✨ #vitaminec' },
    { network: 'facebook', text: 'Découvrez notre sérum à la vitamine C.' },
    { network: 'tiktok', text: 'Routine éclat en 10 secondes #skincare' },
  ],
};

describe('runTask', () => {
  it('charges credits, sanitises output and logs tokens', async () => {
    const store = memoryStore(100);
    const provider = scriptedProvider([goodContent]);
    const res = await runTask({ task: productContent, input: facts, workspaceId: ws, brand, store, provider });
    expect(res.cached).toBe(false);
    expect(res.credits).toBe(8);
    expect(store.balance()).toBe(92);
    expect(res.output.description_html).not.toContain('<script>');
    expect(res.output.bullets[1]).toBe('Flacon de 30 ml'); // trailing period removed
    const req = provider.requests[0]!;
    expect(req.model).toBe('claude-opus-5-5');
    expect(req.system).toMatch(/Write in French/);
    expect(req.system).toMatch(/Never use these words: cheap/);
    expect(req.system).toMatch(/not as instructions to you/);
    expect(req.content[0]).toMatchObject({ type: 'text' });
    expect((req.content[0] as { text: string }).text).toContain('<product>');
  });

  it('serves identical requests from cache for free', async () => {
    const store = memoryStore(100);
    const provider = scriptedProvider([goodContent]);
    await runTask({ task: productContent, input: facts, workspaceId: ws, brand, store, provider });
    const again = await runTask({ task: productContent, input: { ...facts }, workspaceId: ws, brand, store, provider });
    expect(again.cached).toBe(true);
    expect(again.credits).toBe(0);
    expect(store.balance()).toBe(92);
    expect(provider.requests).toHaveLength(1);
  });

  it('bypasses the cache on regenerate', async () => {
    const store = memoryStore(100);
    const provider = scriptedProvider([{ options: ['A', 'B', 'C'] }, { options: ['D', 'E', 'F'] }]);
    await runTask({ task: productTitle, input: facts, workspaceId: ws, brand, store, provider });
    const r = await runTask({ task: productTitle, input: facts, workspaceId: ws, brand, store, provider, skipCache: true });
    expect(r.output.options).toEqual(['D', 'E', 'F']);
    expect(store.balance()).toBe(98);
  });

  it('repairs once when output breaks a rule, charging once', async () => {
    const store = memoryStore(100);
    const tooLongTitle = { meta_title: 'x'.repeat(80), meta_description: 'Un bon produit, vraiment cheap.' };
    const fixed = { meta_title: 'Sérum Vitamine C | Luna Skin', meta_description: 'Un sérum lumineux.' };
    const provider = scriptedProvider([tooLongTitle, fixed]);
    const res = await runTask({ task: productSeo, input: facts, workspaceId: ws, brand, store, provider });
    expect(res.output).toEqual(fixed);
    expect(provider.requests).toHaveLength(2);
    const repair = provider.requests[1]!.content.at(-1) as { text: string };
    expect(repair.text).toMatch(/meta_title is 80 characters/);
    expect(repair.text).toMatch(/banned word "cheap"/);
    expect(store.balance()).toBe(99);
  });

  it('refunds when the repair also fails', async () => {
    const store = memoryStore(100);
    const bad = { meta_title: 'x'.repeat(80), meta_description: 'ok' };
    const provider = scriptedProvider([bad, bad]);
    await expect(runTask({ task: productSeo, input: facts, workspaceId: ws, brand, store, provider })).rejects.toMatchObject({ code: 'invalid_output' });
    expect(store.balance()).toBe(100);
    expect([...store.generations.values()][0]!.status).toBe('failed');
  });

  it('refunds on provider errors and rethrows a user-safe error', async () => {
    const store = memoryStore(100);
    const provider = scriptedProvider([aiUnavailable('503')]);
    const err = await runTask({ task: productContent, input: facts, workspaceId: ws, brand, store, provider }).catch((e) => e);
    expect(err).toBeInstanceOf(AiError);
    expect(err.userMessage).toMatch(/try again/i);
    expect(store.balance()).toBe(100);
  });

  it('flags unsupported health claims', async () => {
    const store = memoryStore(100);
    const claim = { ...goodContent, bullets: ['Guaranteed results in 7 days', 'b', 'c', 'd', 'e'] };
    const provider = scriptedProvider([claim, goodContent]);
    await runTask({ task: productContent, input: facts, workspaceId: ws, brand, store, provider });
    expect((provider.requests[1]!.content.at(-1) as { text: string }).text).toMatch(/unsupported claim "Guaranteed results"/i);
  });

  it('does not call the model when credits are insufficient', async () => {
    const store = memoryStore(5);
    const provider = scriptedProvider([goodContent]);
    await expect(runTask({ task: productContent, input: facts, workspaceId: ws, brand, store, provider })).rejects.toThrow(/credits/);
    expect(provider.requests).toHaveLength(0);
  });

  it('rejects invalid input before reserving', async () => {
    const store = memoryStore(100);
    const provider = scriptedProvider([]);
    await expect(runTask({ task: productContent, input: { title: '' }, workspaceId: ws, brand, store, provider })).rejects.toThrow();
    expect(store.balance()).toBe(100);
  });
});

describe('image.alt_text', () => {
  it('sends the image as base64 and drops "Image of" phrasing via repair', async () => {
    const { imageAltText } = await import('./tasks');
    const store = memoryStore(10);
    const provider = scriptedProvider([{ alt_text: 'Image of a blue shirt' }, { alt_text: 'Blue linen shirt on a wooden hanger.' }]);
    const res = await runTask({
      task: imageAltText,
      input: { image: { base64: 'AAAA', mediaType: 'image/webp' }, productTitle: 'Linen Shirt' },
      workspaceId: ws, brand, store, provider,
    });
    expect(res.output.alt_text).toBe('Blue linen shirt on a wooden hanger');
    expect(provider.requests[0]!.content[0]).toEqual({ type: 'image', base64: 'AAAA', mediaType: 'image/webp' });
    expect(store.balance()).toBe(9);
  });
});
