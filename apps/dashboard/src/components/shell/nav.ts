import type { Permission } from '@commerceos/auth';
import {
  BarChart3, Boxes, FileText, Globe, Home, LayoutGrid, Megaphone, MessageCircle, Package, Search, Settings, Tag, Target, Users,
  type LucideIcon,
} from 'lucide-react';

export type NavItem = {
  key: string;
  label: string;
  href: (ws: string) => string;
  icon: LucideIcon;
  permission?: Permission;
  shortcut?: string;     // "g <key>"
  release?: string;      // when the module ships (docs/05-implementation-plan.md)
  description?: string;
};

export const NAV_SECTIONS: NavItem[][] = [
  [
    { key: 'home', label: 'Home', href: (ws) => `/w/${ws}`, icon: Home, shortcut: 'h' },
    { key: 'orders', label: 'Orders', href: (ws) => `/w/${ws}/orders`, icon: Package, permission: 'orders.read', shortcut: 'o', release: 'Sprint 5', description: 'Track every order from payment to delivery, with fulfillment, refunds and live tracking pages.' },
    { key: 'products', label: 'Products', href: (ws) => `/w/${ws}/products`, icon: Tag, permission: 'catalog.read', shortcut: 'p', release: 'Sprint 2', description: 'Your catalog with variants, collections and AI-written titles, descriptions and SEO.' },
    { key: 'inventory', label: 'Inventory', href: (ws) => `/w/${ws}/inventory`, icon: Boxes, permission: 'catalog.read', shortcut: 'i', release: 'Sprint 2', description: 'Stock levels per variant, movements and low-stock alerts.' },
    { key: 'customers', label: 'Customers', href: (ws) => `/w/${ws}/customers`, icon: Users, permission: 'customers.read', shortcut: 'c', release: 'Sprint 7', description: 'Customers and leads with order history, notes, tags and a full activity timeline.' },
    { key: 'invoices', label: 'Invoices', href: (ws) => `/w/${ws}/invoices`, icon: FileText, permission: 'invoices.read', shortcut: 'f', release: 'Sprint 6', description: 'Quotes, invoices and credit notes with PDF, payment links and automatic reminders.' },
  ],
  [
    { key: 'website', label: 'Website', href: (ws) => `/w/${ws}/website`, icon: Globe, permission: 'site.read', shortcut: 'w', release: 'Sprints 3–4', description: 'AI-generated website and store with a drag-and-drop section editor and custom domains.' },
    { key: 'marketing', label: 'Marketing', href: (ws) => `/w/${ws}/marketing`, icon: Megaphone, permission: 'marketing.read', shortcut: 'm', release: 'V2', description: 'Email and SMS campaigns, automations, segments and discount codes.' },
    { key: 'social', label: 'Social', href: (ws) => `/w/${ws}/social`, icon: MessageCircle, permission: 'social.read', release: 'V2', description: 'Create your brand’s social pages, then plan and schedule posts across every network.' },
    { key: 'ads', label: 'Ads', href: (ws) => `/w/${ws}/ads`, icon: Target, permission: 'ads.read', release: 'V2', description: 'Meta, Google and TikTok ads in one dashboard, with AI creatives and true ROAS.' },
    { key: 'seo', label: 'SEO', href: (ws) => `/w/${ws}/seo`, icon: Search, permission: 'seo.read', release: 'Sprint 7', description: 'Site audits with one-click AI fixes, plus automatic meta tags, schema and sitemaps.' },
    { key: 'analytics', label: 'Analytics', href: (ws) => `/w/${ws}/analytics`, icon: BarChart3, permission: 'analytics.read', shortcut: 'a', release: 'Sprint 8', description: 'Sales, traffic, funnel and marketing performance reports.' },
  ],
  [
    { key: 'apps', label: 'Apps', href: (ws) => `/w/${ws}/apps`, icon: LayoutGrid, release: 'V2', description: 'Integrations and add-ons for your workspace.' },
    { key: 'settings', label: 'Settings', href: (ws) => `/w/${ws}/settings`, icon: Settings, shortcut: 's' },
  ],
];

export const ALL_NAV = NAV_SECTIONS.flat();
export const MODULES_BY_KEY = new Map(ALL_NAV.map((n) => [n.key, n]));
