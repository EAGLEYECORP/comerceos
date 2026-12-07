import { describe, expect, it } from 'vitest';
import { formEncode, signPayload, verifyWebhook } from './stripe';

describe('formEncode', () => {
  it('encodes nested objects and arrays the Stripe way', () => {
    expect(formEncode({ mode: 'payment', line_items: [{ quantity: 1, price_data: { unit_amount: 500 } }], metadata: { a: 'x y' }, skip: undefined }))
      .toBe('mode=payment&line_items%5B0%5D%5Bquantity%5D=1&line_items%5B0%5D%5Bprice_data%5D%5Bunit_amount%5D=500&metadata%5Ba%5D=x%20y');
  });
});

describe('verifyWebhook', () => {
  const secret = 'whsec_test';
  const payload = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', data: { object: { id: 'cs_1' } } });
  it('accepts a valid signature', async () => {
    const t = Math.floor(Date.now() / 1000);
    const sig = await signPayload(payload, secret, t);
    const ev = await verifyWebhook(payload, `t=${t},v1=${sig}`, secret);
    expect(ev.id).toBe('evt_1');
  });
  it('rejects tampering, wrong secrets and replays', async () => {
    const t = Math.floor(Date.now() / 1000);
    const sig = await signPayload(payload, secret, t);
    await expect(verifyWebhook(payload.replace('cs_1', 'cs_2'), `t=${t},v1=${sig}`, secret)).rejects.toThrow('Bad signature');
    await expect(verifyWebhook(payload, `t=${t},v1=${sig}`, 'whsec_other')).rejects.toThrow('Bad signature');
    const old = t - 3600;
    await expect(verifyWebhook(payload, `t=${old},v1=${await signPayload(payload, secret, old)}`, secret)).rejects.toThrow('too old');
    await expect(verifyWebhook(payload, null, secret)).rejects.toThrow('Missing');
  });
});
