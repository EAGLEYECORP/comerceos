import { Badge, Card, PageHeader } from '@commerceos/ui';
import { Building2, ChevronRight, CreditCard, FileText, Globe, KeyRound, Palette, Percent, Receipt, Sparkles, Truck, Users, Wallet } from 'lucide-react';
import Link from 'next/link';

const SECTIONS = [
  { key: 'team', label: 'Team & roles', description: 'Invite teammates and manage what they can access.', icon: Users },
  { key: 'general', label: 'General', description: 'Business details, legal identity, timezone.', icon: Building2 },
  { key: 'brand', label: 'Brand kit', description: 'Logo, colors, fonts and brand voice for AI.', icon: Palette, release: 'Sprint 4' },
  { key: 'payments', label: 'Payments', description: 'Cards through Stripe, bank transfer, cash on delivery.', icon: Wallet },
  { key: 'shipping', label: 'Shipping & taxes', description: 'Zones, rates and tax rules.', icon: Truck },
  { key: 'discounts', label: 'Discounts', description: 'Discount codes for your store.', icon: Percent },
  { key: 'invoicing', label: 'Invoicing', description: 'Numbering, legal mentions and reminders.', icon: Receipt, release: 'Sprint 6' },
  { key: 'domains', label: 'Domains', description: 'Connect your own domain.', icon: Globe, release: 'Sprint 8' },
  { key: 'billing', label: 'Plan & billing', description: 'Your CommerceOS subscription and AI credits.', icon: CreditCard, release: 'Sprint 8' },
  { key: 'ai', label: 'AI', description: 'Default language, tone and credit usage.', icon: Sparkles },
  { key: 'notifications', label: 'Notifications', description: 'Order emails, templates and sender address.', icon: FileText, release: 'Sprint 6' },
  { key: 'api', label: 'API keys', description: 'Programmatic access and webhooks.', icon: KeyRound, release: 'V2' },
];

export default async function SettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  return (
    <>
      <PageHeader title="Settings" description="Manage your workspace." />
      <Card className="divide-y divide-border">
        {SECTIONS.map((s) => {
          const inner = (
            <>
              <span className="flex size-8 items-center justify-center rounded-control bg-muted text-muted-foreground"><s.icon className="size-4" aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium">{s.label}</span>
                <span className="block text-[13px] text-muted-foreground">{s.description}</span>
              </span>
              {s.release ? <Badge>{s.release}</Badge> : <ChevronRight className="size-4 text-muted-foreground" aria-hidden />}
            </>
          );
          return s.release ? (
            <div key={s.key} className="flex items-center gap-3 px-4 py-3 opacity-70">{inner}</div>
          ) : (
            <Link key={s.key} href={`/w/${ws}/settings/${s.key}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/60">{inner}</Link>
          );
        })}
      </Card>
    </>
  );
}
