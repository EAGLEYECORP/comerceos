import 'server-only';

/**
 * Transactional email via Resend. Returns false when email isn't configured so
 * callers can fall back (e.g. show the invite link to copy).
 */
export async function sendEmail(input: { to: string; subject: string; html: string; text: string }): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM ?? 'CommerceOS <hello@commerceos.io>', ...input }),
  });
  if (!res.ok) {
    console.error('[email] Resend rejected message', res.status, await res.text().catch(() => ''));
    return false;
  }
  return true;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function inviteEmail(p: { workspace: string; inviter: string; role: string; url: string }) {
  const w = escapeHtml(p.workspace);
  const i = escapeHtml(p.inviter);
  return {
    subject: `${p.inviter} invited you to ${p.workspace} on CommerceOS`,
    text: `${p.inviter} invited you to join ${p.workspace} on CommerceOS as ${p.role}.\n\nAccept the invitation: ${p.url}\n\nThis link expires in 7 days.`,
    html: `<div style="font-family:Inter,system-ui,sans-serif;font-size:14px;color:#18181b;max-width:480px">
      <p><strong>${i}</strong> invited you to join <strong>${w}</strong> on CommerceOS as ${escapeHtml(p.role)}.</p>
      <p><a href="${escapeHtml(p.url)}" style="display:inline-block;background:#4f46e5;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Accept invitation</a></p>
      <p style="color:#71717a;font-size:13px">This link expires in 7 days. If you weren’t expecting it, you can ignore this email.</p></div>`,
  };
}
