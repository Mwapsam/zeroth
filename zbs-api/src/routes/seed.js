const db = require('./db');
const bcrypt = require('bcryptjs');

/* ---------------- Partners: AD1 … AD30 ---------------- */
const PARTNERS = [
  ['Zambeef Products', 'agricultural', 'Suppliers of beef, chicken, pork and crop products across Zambia.'],
  ['Zamtan Holdings', 'agricultural', 'Agro-processing and livestock feed manufacturer.'],
  ['Airtel Zambia', 'technology', 'Mobile money and connectivity partner.'],
  ['MTN Zambia', 'technology', 'MoMo mobile money and data bundles.'],
  ['Zamtel', 'technology', 'Fixed and mobile network services.'],
  ['ZESCO', 'utility', 'National electricity supplier.'],
  ['Zanaco', 'financial', 'Retail and commercial banking partner.'],
  ['Absa Zambia', 'financial', 'Banking, insurance and investment services.'],
  ['Stanbic Bank', 'financial', 'Corporate and personal banking.'],
  ['Indo-Zambia Bank', 'financial', 'SME and trade finance specialist.'],
  ['Madison Financial Services', 'financial', 'Life insurance and pensions.'],
  ['Pangaea Securities', 'brokerage', 'Stockbroking and investment advisory.'],
  ['Lusaka Securities Exchange', 'brokerage', 'Official exchange listing and trading.'],
  ['Zambezi River Authority', 'utility', 'Water and hydro-energy management.'],
  ['Zambia Sugar', 'agricultural', 'Sugar and by-products producer.'],
  ['NWK Agri-Services', 'agricultural', 'Farmer inputs and grain trading.'],
  ['ETG Zambia', 'agricultural', 'Commodity trading and processing.'],
  ['Afgri Zambia', 'agricultural', 'Agricultural equipment and finance.'],
  ['CFAO Motors', 'brokerage', 'Vehicle sales, logistics and aftersales.'],
  ['Zambezi Rapids', 'construction', 'Civil engineering and earthworks.'],
  ['Builders Warehouse', 'construction', 'Building materials retailer.'],
  ['Lafarge Zambia', 'construction', 'Cement and construction solutions.'],
  ['ZSIC', 'financial', 'General insurance provider.'],
  ['Madison Life', 'financial', 'Life insurance and savings.'],
  ['Nkana Water', 'utility', 'Water utility for the Copperbelt.'],
  ['Lusaka Water', 'utility', 'Water and sanitation services.'],
  ['Zamtel Broadband', 'technology', 'Enterprise fibre and VSAT.'],
  ['Freshview Farms', 'agricultural', 'Fresh produce grower and packer.'],
  ['Zambezi Farming', 'agricultural', 'Commercial farming and agronomy.'],
  ['ZBS Capital', 'financial', 'Zeroth’s in-house capital and investment arm.'],
];

const upsertPartner = db.prepare(`
  INSERT INTO partners (slot, name, category, logo_url, description, services, sort_order)
  VALUES (?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(slot) DO UPDATE SET
    name=excluded.name, category=excluded.category, logo_url=excluded.logo_url,
    description=excluded.description, services=excluded.services, sort_order=excluded.sort_order
`);

PARTNERS.forEach(([name, category, description], i) => {
  const slot = `AD${i + 1}`;
  upsertPartner.run(
    slot, name, category,
    `images/partners/${slot.toLowerCase()}.png`,
    description,
    JSON.stringify(['Consultation', 'Advisory', 'Product supply']),
    i + 1
  );
});

/* ---------------- Companies (ZBS-Stocks) ---------------- */
const COMPANIES = [
  ['ZBS Limited', 'ZBS', 5.00, 100],
  ['ZBS Agriculture Solutions', 'ZBSA', 3.50, 100],
  ['ZBS Financial Partners', 'ZBSF', 8.00, 50],
  ['ZBS Brokerage Solutions', 'ZBSB', 6.50, 100],
  ['ZBS Energy Resources', 'ZBSE', 4.00, 100],
];
for (const [name, symbol, price, min] of COMPANIES) {
  db.prepare(`INSERT INTO companies (name, symbol, price, min_shares)
              VALUES (?,?,?,?) ON CONFLICT(name) DO UPDATE SET price=excluded.price`)
    .run(name, symbol, price, min);
}

/* ---------------- ETF assets ---------------- */
const ETFS = [
  ['ZAMETF', 'Zambezi Blue Chip ETF', 42.50, 1.2],
  ['AGRI', 'Agri Growth ETF', 18.75, -0.4],
  ['TECHZ', 'Tech Zambia ETF', 91.10, 2.6],
  ['BONDZ', 'Zambian Bond ETF', 12.30, 0.1],
];
for (const [symbol, name, price, change] of ETFS) {
  db.prepare(`INSERT INTO etf_assets (symbol, name, price, change_pct)
              VALUES (?,?,?,?) ON CONFLICT(symbol) DO UPDATE SET price=excluded.price`)
    .run(symbol, name, price, change);
}

/* ---------------- Bet markets ---------------- */
const MARKETS = [
  ['Zambia vs Zimbabwe', 'football', 1.85, 3.20, 3.80],
  ['Zesco United vs Nkana FC', 'football', 2.10, 3.10, 2.90],
  ['Lusaka Derby — Boxing', 'boxing', 1.50, 0, 2.40],
];
for (const [title, cat, h, d, a] of MARKETS) {
  const exists = db.prepare('SELECT id FROM bet_markets WHERE title = ?').get(title);
  if (!exists) db.prepare(`INSERT INTO bet_markets (title, category, odds_home, odds_draw, odds_away)
                           VALUES (?,?,?,?,?)`).run(title, cat, h, d, a);
}

/* ---------------- Entertainment samples ---------------- */
const ENT = [
  ['cartoon', 'Akili & Me', 'Animated adventure series for kids.'],
  ['cartoon', 'Zambezi Kids', 'Safari-themed cartoon shorts.'],
  ['music', 'Kalindula Classics', 'Traditional Zambian kalindula playlist.'],
  ['movie', 'The Copperbelt Story', 'Award-winning Zambian drama.'],
  ['sport', 'Zambia Premier League Highlights', 'Weekly football highlights.'],
];
for (const [kind, title, description] of ENT) {
  const exists = db.prepare("SELECT id FROM hub_items WHERE hub='entertainment' AND title=?").get(title);
  if (!exists) db.prepare(`INSERT INTO hub_items (hub, kind, title, description, status, featured)
                           VALUES ('entertainment', ?, ?, ?, 'active', 1)`).run(kind, title, description);
}
const TV = [
  ['Netflix', 'streaming', 'https://netflix.com', '🎬'],
  ['MovieBox', 'streaming', 'https://moviebox.app', '🎥'],
  ['ESPN', 'live', 'https://espn.com', '🏆'],
];
for (const [title, type, url, emoji] of TV) {
  const exists = db.prepare("SELECT id FROM hub_items WHERE hub='entertainment' AND kind='tvstation' AND title=?").get(title);
  if (!exists) db.prepare(`INSERT INTO hub_items (hub, kind, title, status, meta)
                           VALUES ('entertainment','tvstation',?, 'active', ?)`)
    .run(title, JSON.stringify({ type, url, emoji }));
}

/* ---------------- Generic hub samples ---------------- */
const SAMPLE_ITEMS = [
  ['agriculture', 'produce', 'Fresh Tomatoes (crate)', 120, 'Lusaka'],
  ['agriculture', 'livestock', 'Bee Hives (each)', 700, 'Central Province'],
  ['agriculture', 'inputs', 'Hybrid Maize Seed 10 kg', 340, 'Chipata'],
  ['market', 'electronics', 'Solar Home Kit 200W', 2450, 'Lusaka'],
  ['market', 'fashion', 'Chitenge Fabric — 6 yards', 180, 'Lusaka'],
  ['education', 'course', 'Financial Literacy Bootcamp', 350, 'Online'],
  ['education', 'scholarship', 'ZBS Merit Scholarship 2026', 0, 'Nationwide'],
  ['prohire', 'plumber', 'Certified Plumber — Lusaka', 250, 'Lusaka'],
  ['prohire', 'electrician', 'Licensed Electrician — Kitwe', 300, 'Kitwe'],
  ['construction', 'survey', 'Land Surveyor — 1 day', 1800, 'Lusaka'],
  ['construction', 'materials', 'Cement 50 kg (bulk)', 165, 'Lusaka'],
  ['chess', 'tournament', 'ZBS Open Chess Championship', 50, 'Lusaka'],
  ['social', 'cause', 'Clean Water Initiative', 0, 'Southern Province'],
];
for (const [hub, kind, title, price, location] of SAMPLE_ITEMS) {
  const exists = db.prepare('SELECT id FROM hub_items WHERE hub=? AND title=?').get(hub, title);
  if (!exists) db.prepare(`INSERT INTO hub_items (hub, kind, title, price, location, status)
                           VALUES (?,?,?,?,?, 'active')`).run(hub, kind, title, price, location);
}

/* ---------------- Rentals ---------------- */
const RENTALS = [
  ['2-Bedroom Apartment', 'Kabulonga, Lusaka', 4500, 2, 1],
  ['3-Bedroom House', 'Riverside, Kitwe', 6200, 3, 2],
  ['Bachelor Flat', 'Mass Media, Lusaka', 2200, 1, 1],
  ['Office Space — 80 m²', 'Cairo Road, Lusaka', 9800, 0, 2],
];
for (const [title, location, price, beds, baths] of RENTALS) {
  const exists = db.prepare('SELECT id FROM rentals WHERE title=? AND location=?').get(title, location);
  if (!exists) db.prepare(`INSERT INTO rentals (title, location, price, bedrooms, bathrooms, images)
                           VALUES (?,?,?,?,?, '[]')`).run(title, location, price, beds, baths);
}

/* ---------------- Demo user ---------------- */
const demoEmail = 'demo@zeroth.com';
if (!db.prepare('SELECT id FROM users WHERE email = ?').get(demoEmail)) {
  const hash = bcrypt.hashSync('demo123', 10);
  const info = db.prepare(`INSERT INTO users (full_name, email, password_hash, country, currency, role)
                           VALUES ('Demo User', ?, ?, 'ZM', 'ZMW', 'user')`).run(demoEmail, hash);
  db.prepare('INSERT INTO wallets (user_id, balance, currency) VALUES (?, 5000, ?)').run(info.lastInsertRowid, 'ZMW');
  console.log('✅ Demo user created → demo@zeroth.com / demo123 (balance ZMW 5,000)');
}

console.log('✅ Seed complete: 30 partner slots, 5 companies, ETFs, bet markets, entertainment, hubs, rentals.');