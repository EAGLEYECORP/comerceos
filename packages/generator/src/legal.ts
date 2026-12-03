import { newSection, type Section } from '@commerceos/blocks';

/**
 * Starter legal pages. Deterministic templates (never AI-written): legal text
 * must be predictable and reviewable. Missing details become [bracketed
 * placeholders] that the setup checklist asks the merchant to fill in.
 * These are a starting point, not legal advice; the dashboard says so.
 */
export type LegalInput = {
  businessName: string;
  legalName?: string | null;
  contactEmail?: string | null;
  country?: string | null;      // ISO 3166-1 alpha-2
  language: string;
  sellsPhysical: boolean;
};

export type LegalPage = { key: 'terms' | 'privacy' | 'returns' | 'legal-notice'; title: string; path: string; sections: Section[] };

const EU = new Set(['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO']);
export const isEu = (country?: string | null) => !!country && EU.has(country.toUpperCase());

/** A placeholder the merchant must replace. The checklist looks for this pattern. */
export const PLACEHOLDER = /\[[^\]\n]{3,60}\]/;

type Block = [heading: string, body: string];
type Strings = { title: Record<LegalPage['key'], string>; terms: Block[]; privacy: Block[]; returns: Block[]; notice: Block[] };

function strings(lang: 'en' | 'fr', v: { name: string; legal: string; email: string; eu: boolean; physical: boolean }): Strings {
  if (lang === 'fr') {
    return {
      title: { terms: 'Conditions générales de vente', privacy: 'Politique de confidentialité', returns: 'Retours et remboursements', 'legal-notice': 'Mentions légales' },
      terms: [
        ['Objet', `Les présentes conditions régissent les ventes conclues sur le site de ${v.name}, exploité par ${v.legal}. Toute commande implique leur acceptation.`],
        ['Prix', 'Les prix sont indiqués toutes taxes comprises, hors frais de livraison, qui sont précisés avant la validation de la commande.'],
        ['Commande et paiement', 'La commande est ferme après confirmation du paiement. Un e-mail récapitulatif vous est envoyé.'],
        ...(v.physical ? ([['Livraison', 'Les délais de livraison sont indiqués lors de la commande. En cas de retard, contactez-nous.']] as Block[]) : []),
        ...(v.eu ? ([['Droit de rétractation', 'Vous disposez de 14 jours à compter de la réception pour exercer votre droit de rétractation, sans avoir à justifier de motif. Voir notre page Retours et remboursements.']] as Block[]) : []),
        ['Contact', `Pour toute question : ${v.email}.`],
      ],
      privacy: [
        ['Données collectées', 'Nous collectons les données nécessaires au traitement de vos commandes et à la relation client : nom, coordonnées, adresse de livraison et historique d’achat.'],
        ['Utilisation', 'Vos données servent à traiter vos commandes, à vous répondre et, si vous l’avez accepté, à vous envoyer nos actualités. Elles ne sont jamais vendues.'],
        ['Conservation', 'Les données sont conservées pendant la durée nécessaire à ces finalités et aux obligations légales.'],
        ['Vos droits', `${v.eu ? 'Conformément au RGPD, vous' : 'Vous'} pouvez accéder à vos données, les rectifier ou les supprimer en écrivant à ${v.email}.`],
        ['Cookies', 'Le site utilise des cookies nécessaires à son fonctionnement (panier, session). Aucun cookie publicitaire n’est déposé sans votre accord.'],
      ],
      returns: [
        ['Délai de retour', v.eu ? 'Vous disposez de 14 jours après réception pour nous retourner un article, sans justification.' : 'Vous disposez de 30 jours après réception pour nous retourner un article.'],
        ['Conditions', 'Les articles doivent être retournés dans leur état d’origine. Les frais de retour sont à votre charge, sauf article défectueux.'],
        ['Remboursement', 'Le remboursement est effectué sous 14 jours après réception du retour, avec le moyen de paiement utilisé lors de la commande.'],
        ['Comment faire', `Écrivez-nous à ${v.email} avec votre numéro de commande.`],
      ],
      notice: [
        ['Éditeur du site', `${v.legal}\n[Forme juridique et capital social]\n[Adresse du siège social]\n[Numéro SIREN / RCS]\n[Numéro de TVA intracommunautaire]\nContact : ${v.email}`],
        ['Directeur de la publication', '[Nom du directeur de la publication]'],
        ['Hébergement', 'Site hébergé par CommerceOS.'],
      ],
    };
  }
  return {
    title: { terms: 'Terms of sale', privacy: 'Privacy policy', returns: 'Returns & refunds', 'legal-notice': 'Legal notice' },
    terms: [
      ['About these terms', `These terms apply to every order placed with ${v.name}, operated by ${v.legal}. By placing an order you accept them.`],
      ['Prices', 'Prices include applicable taxes. Delivery costs, if any, are shown before you confirm your order.'],
      ['Orders and payment', 'Your order is confirmed once payment is received. We send a confirmation by email.'],
      ...(v.physical ? ([['Delivery', 'Estimated delivery times are shown at checkout. If your order is late, please contact us.']] as Block[]) : []),
      ...(v.eu ? ([['Right of withdrawal', 'You can cancel your purchase within 14 days of receiving it, without giving a reason. See our Returns & refunds page.']] as Block[]) : []),
      ['Contact', `Questions about an order? Email ${v.email}.`],
    ],
    privacy: [
      ['What we collect', 'We collect what we need to process orders and look after customers: your name, contact details, delivery address and order history.'],
      ['How we use it', 'We use your data to fulfil orders, answer your messages and, if you opted in, send you news. We never sell your data.'],
      ['How long we keep it', 'We keep your data only as long as needed for these purposes and our legal obligations.'],
      ['Your rights', `${v.eu ? 'Under the GDPR you' : 'You'} can access, correct or delete your data at any time by emailing ${v.email}.`],
      ['Cookies', 'We use cookies the site needs to work (cart, session). We do not set advertising cookies without your consent.'],
    ],
    returns: [
      ['Return window', v.eu ? 'You can return any item within 14 days of receiving it, no reason needed.' : 'You can return any item within 30 days of receiving it.'],
      ['Condition', 'Items must be returned unused and in their original condition. Return shipping is paid by you unless the item is faulty.'],
      ['Refunds', 'We refund you within 14 days of receiving your return, to the original payment method.'],
      ['How to return', `Email ${v.email} with your order number and we will send you the instructions.`],
    ],
    notice: [
      ['Site publisher', `${v.legal}\n[Company type and share capital]\n[Registered office address]\n[Company registration number]\n[VAT number]\nContact: ${v.email}`],
      ['Publication director', '[Name of the publication director]'],
      ['Hosting', 'Hosted by CommerceOS.'],
    ],
  };
}

function sectionsFor(blocks: Block[], title: string): Section[] {
  return blocks.map(([heading, body], i) => {
    const s = newSection('rich-text');
    return { ...s, props: { ...s.props, heading: i === 0 ? title : heading, body, align: 'left' }, style: { background: 'default', padding: 'sm' } };
  });
}

export function legalPages(input: LegalInput): LegalPage[] {
  const lang = input.language.slice(0, 2).toLowerCase() === 'fr' ? 'fr' : 'en';
  const eu = isEu(input.country);
  const s = strings(lang, {
    name: input.businessName,
    legal: input.legalName?.trim() || (lang === 'fr' ? '[Raison sociale]' : '[Registered company name]'),
    email: input.contactEmail?.trim() || (lang === 'fr' ? '[adresse e-mail de contact]' : '[contact email address]'),
    eu,
    physical: input.sellsPhysical,
  });
  const pages: LegalPage[] = [
    { key: 'terms', title: s.title.terms, path: '/terms', sections: sectionsFor(s.terms, s.title.terms) },
    { key: 'privacy', title: s.title.privacy, path: '/privacy', sections: sectionsFor(s.privacy, s.title.privacy) },
  ];
  if (input.sellsPhysical) pages.push({ key: 'returns', title: s.title.returns, path: '/returns', sections: sectionsFor(s.returns, s.title.returns) });
  // A legal notice ("mentions légales") is mandatory in France and expected across the EU.
  if (eu) pages.push({ key: 'legal-notice', title: s.title['legal-notice'], path: '/legal-notice', sections: sectionsFor(s.notice, s.title['legal-notice']) });
  return pages;
}
