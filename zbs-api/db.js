const fs = require('fs');
const path = require('path');
const config = require('./config');

const DB_PATH = path.resolve(config.DB_FILE);

function emptyDB() {
  return {
    users: [], wallets: [], transactions: [], payments: [],

    services: [
      { id: 'svc_agriculture', name: 'Agricultural Services', category: 'agricultural', icon: '🌱', description: 'Farming, produce, livestock, permits.', actions: ['openAgricultureHub'] },
      { id: 'svc_brokerage',   name: 'Brokerage Services',    category: 'brokerage',    icon: '⚙️', description: 'Stocks, education, insurance, trading, entertainment.', actions: ['openBrokerageHub'] },
      { id: 'svc_financial',   name: 'Financial Services',    category: 'financial',    icon: '💰', description: 'Loans, savings, investments, betting.', actions: ['openFinancialHub'] },
      { id: 'svc_education',   name: 'Education Hub',         category: 'brokerage',    icon: '🎓', description: 'Courses, tutors, online learning.', actions: ['openEducation'] },
      { id: 'svc_entertainment', name: 'Entertainment Hub',   category: 'brokerage',    icon: '🎬', description: 'Cartoons, music, movies, sports, TV.', actions: ['openEntertainment'] },
      { id: 'svc_betting',     name: 'Bet & Gaming',          category: 'financial',    icon: '🎲', description: 'Sports betting and games.', actions: ['openBetHub'] },
      { id: 'svc_etf',         name: 'ETF Market',            category: 'brokerage',    icon: '📈', description: 'Trade ETFs 24/7.', actions: ['openETF'] },
      { id: 'svc_rental',      name: 'Rental Property',       category: 'brokerage',    icon: '🏘️', description: 'Find and book rentals.', actions: ['openRentalHub'] },
      { id: 'svc_prohire',     name: 'ProHire Hub',           category: 'brokerage',    icon: '⚙️', description: 'Hire vetted professionals.', actions: ['openProHireHub'] },
      { id: 'svc_market',      name: 'Marketplace',           category: 'brokerage',    icon: '🛒', description: 'Buy and sell products.', actions: ['openMarketHub'] },
      { id: 'svc_consultation',name: 'Consultation Hub',      category: 'brokerage',    icon: '🧠', description: 'Expert consultations.', actions: ['openConsultationHub'] },
      { id: 'svc_construction',name: 'Construction & Survey', category: 'brokerage',    icon: '🏗️', description: 'Construction and survey services.', actions: ['openConstructionHub'] },
      { id: 'svc_advert',      name: 'Advertise',             category: 'brokerage',    icon: '📢', description: 'Post ads on Zeroth.', actions: ['openAdvertHub'] },
      { id: 'svc_chess',       name: 'Chess Tournaments',     category: 'financial',    icon: '♟️', description: 'Compete in chess tournaments.', actions: ['openChessHub'] }
    ],

    partners: [
      { id: 'AD1', code: 'AD1', name: 'Airtel Zambia', category: 'brokerage',   description: 'Mobile money, data, voice.', services: ['Airtel Money', 'Bundles', 'Bill payments'] },
      { id: 'AD2', code: 'AD2', name: 'MTN Zambia',    category: 'brokerage',   description: 'MoMo and connectivity.',    services: ['MTN MoMo', 'Data'] },
      { id: 'AD3', code: 'AD3', name: 'Zamtel',        category: 'brokerage',   description: 'Telecom & mobile money.',   services: ['Zamtel Money', 'Voice', 'Data'] },
      { id: 'AD4', code: 'AD4', name: 'ZESCO',         category: 'brokerage',   description: 'Prepaid electricity.',      services: ['Power tokens', 'Bill pay'] },
      { id: 'AD5', code: 'AD5', name: 'Zanaco',        category: 'financial',   description: 'Banking services.',         services: ['Accounts', 'Loans', 'Transfers'] },
      { id: 'AD6', code: 'AD6', name: 'Zambeef',       category: 'agricultural',description: 'Meat and agro products.',   services: ['Chicken', 'Beef', 'Dairy'] }
    ],

    shares: [
      { id: 'share_zbs',       name: 'ZBS Limited',               price: 5.00, currency: 'ZMW', minShares: 100 },
      { id: 'share_agri',      name: 'ZBS Agriculture Solutions', price: 3.50, currency: 'ZMW', minShares: 100 },
      { id: 'share_fin',       name: 'ZBS Financial Partners',    price: 8.00, currency: 'ZMW', minShares: 50  },
      { id: 'share_brokerage', name: 'ZBS Brokerage Solutions',   price: 6.50, currency: 'ZMW', minShares: 100 },
      { id: 'share_energy',    name: 'ZBS Energy Resources',      price: 4.00, currency: 'ZMW', minShares: 100 }
    ],

    shareApplications: [],
    adverts: [],
    partnerApplications: [],
    becomePartnerApplications: [],

    agriculture:  { products: [], orders: [], permits: [] },
    financial:    { loans: [], applications: [] },
    brokerage:    { orders: [] },
    entertainment:{ cartoons: [], music: [], movies: [], sports: [], tvStations: [] },
    education:    { courses: [], enrollments: [] },
    betting:      { events: [], bets: [] },
    etf:          { assets: [], orders: [] },
    chess:        { tournaments: [], entries: [] },
    rental:       { properties: [], bookings: [] },
    market:       { products: [], orders: [] },
    consultation: { experts: [], bookings: [] },
    prohire:      { workers: [], jobs: [] },
    construction: { services: [], requests: [] },
    social:       { posts: [] }
  };
}

let _db = null;

function load() {
  try {
    if (fs.existsSync(DB_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
      const base = emptyDB();
      _db = { ...base, ...parsed };
      for (const k of Object.keys(base)) {
        if (Array.isArray(base[k]) && !Array.isArray(_db[k])) _db[k] = [];
        if (!Array.isArray(base[k]) && typeof base[k] === 'object') {
          if (!_db[k] || typeof _db[k] !== 'object') _db[k] = {};
          for (const sub of Object.keys(base[k])) {
            if (!Array.isArray(_db[k][sub])) _db[k][sub] = [];
          }
        }
      }
    } else {
      _db = emptyDB();
      save();
    }
  } catch (e) {
    console.error('Failed to load DB, using empty', e);
    _db = emptyDB();
  }
  return _db;
}

function save() {
  try {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify(_db, null, 2));
  } catch (e) { console.error('Failed to save DB', e); }
}

function getDB()   { if (!_db) load(); return _db; }
function saveDB()  { if (!_db) load(); save(); }

module.exports = { getDB, saveDB };