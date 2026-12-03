export type FamilyId = 'fashion' | 'beauty' | 'home' | 'food' | 'wellness' | 'services' | 'general';

/** Niche picker options (docs/03 §3.0) → template family. */
export const NICHES: { id: string; label: string; family: FamilyId }[] = [
  { id: 'clothing', label: 'Clothing', family: 'fashion' },
  { id: 'shoes', label: 'Shoes', family: 'fashion' },
  { id: 'jewelry', label: 'Jewelry', family: 'fashion' },
  { id: 'bags-accessories', label: 'Bags & accessories', family: 'fashion' },
  { id: 'kids-clothing', label: 'Kids’ clothing', family: 'fashion' },
  { id: 'vintage', label: 'Vintage & second-hand', family: 'fashion' },
  { id: 'skincare', label: 'Skincare', family: 'beauty' },
  { id: 'cosmetics', label: 'Makeup & cosmetics', family: 'beauty' },
  { id: 'haircare', label: 'Hair care', family: 'beauty' },
  { id: 'fragrance', label: 'Fragrance', family: 'beauty' },
  { id: 'nails', label: 'Nail care', family: 'beauty' },
  { id: 'home-decor', label: 'Home decor', family: 'home' },
  { id: 'furniture', label: 'Furniture', family: 'home' },
  { id: 'candles', label: 'Candles & home fragrance', family: 'home' },
  { id: 'kitchen', label: 'Kitchen & tableware', family: 'home' },
  { id: 'plants', label: 'Plants & garden', family: 'home' },
  { id: 'art-prints', label: 'Art & prints', family: 'home' },
  { id: 'ceramics', label: 'Ceramics & handmade', family: 'home' },
  { id: 'coffee-tea', label: 'Coffee & tea', family: 'food' },
  { id: 'bakery', label: 'Bakery & pastry', family: 'food' },
  { id: 'gourmet', label: 'Gourmet food', family: 'food' },
  { id: 'wine-spirits', label: 'Wine & spirits', family: 'food' },
  { id: 'chocolate', label: 'Chocolate & sweets', family: 'food' },
  { id: 'restaurant', label: 'Restaurant & café', family: 'food' },
  { id: 'fitness', label: 'Fitness equipment', family: 'wellness' },
  { id: 'supplements', label: 'Supplements & nutrition', family: 'wellness' },
  { id: 'yoga', label: 'Yoga & meditation', family: 'wellness' },
  { id: 'sportswear', label: 'Sportswear', family: 'wellness' },
  { id: 'pet', label: 'Pet supplies', family: 'general' },
  { id: 'electronics', label: 'Electronics & gadgets', family: 'general' },
  { id: 'books', label: 'Books & stationery', family: 'general' },
  { id: 'toys', label: 'Toys & games', family: 'general' },
  { id: 'digital', label: 'Digital products', family: 'general' },
  { id: 'consulting', label: 'Consulting', family: 'services' },
  { id: 'agency', label: 'Design or marketing agency', family: 'services' },
  { id: 'coaching', label: 'Coaching', family: 'services' },
  { id: 'photography', label: 'Photography', family: 'services' },
  { id: 'beauty-salon', label: 'Beauty salon & spa', family: 'services' },
  { id: 'personal-training', label: 'Personal training', family: 'services' },
  { id: 'cleaning', label: 'Cleaning & home services', family: 'services' },
  { id: 'tutoring', label: 'Tutoring & courses', family: 'services' },
];

export function nicheById(id: string) {
  return NICHES.find((n) => n.id === id);
}

/** Family for a niche id, or a best guess from free text (e.g. "handmade soap" → beauty). */
export function familyFor(niche: string, businessType?: string): FamilyId {
  if (businessType === 'services') return 'services';
  const known = nicheById(niche);
  if (known) return known.family;
  const t = niche.toLowerCase();
  const rules: [RegExp, FamilyId][] = [
    [/cloth|fashion|apparel|shoe|jewel|bag|wear|dress|shirt/, 'fashion'],
    [/skin|beauty|cosmetic|makeup|hair|soap|perfume|fragrance|nail/, 'beauty'],
    [/home|decor|furniture|candle|kitchen|plant|garden|ceramic|pottery|\bart\b|artwork|print/, 'home'],
    [/coffee|tea|food|bak|bread|cake|wine|chocolate|sweet|restaurant|café|cafe|gourmet|honey/, 'food'],
    [/fitness|gym|yoga|supplement|nutrition|sport|wellness|meditat/, 'wellness'],
    [/consult|agency|coach|photo|salon|spa|train|clean|tutor|course|service|design|marketing|repair/, 'services'],
  ];
  const hit = rules.find(([re]) => re.test(t));
  if (hit) return hit[1];
  return businessType === 'services' ? 'services' : 'general';
}
