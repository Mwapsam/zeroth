/* ==========================================================================
   ZEROTH BUSINESS SOLUTIONS · ETF MARKET HUB
   js/etf-hub.js
   ========================================================================== */
(function () {
    'use strict';

    const ETF = {};

    // Wallet starts at ZMW 0.00 as requested
    let walletBalanceZMW = 0.00;
    let portfolio = [];
    let watchlist = [];
    const COMMISSION_RATE = 0.015;

    const toZMW = {
        ZMW: 1,
        ZAR: 1.21,
        KES: 0.16,
        NGN: 0.028,
        TZS: 0.0085,
        UGX: 0.056,
        GHS: 1.70,
        BWP: 1.50,
        USD: 20.64,
        GBP: 27.06,
        EUR: 22.57,
        AOA: 0.024,
        MZN: 0.32,
        NAD: 1.21,
        LSL: 1.21,
        SZL: 1.21,
        MWK: 0.012,
        MGA: 0.0045,
        MUR: 0.45
    };

    const exchanges = [
        {
            id: 'luse',
            name: 'Lusaka Securities Exchange',
            shortName: 'LuSE Market',
            flag: '🇿🇲',
            currency: 'ZMW',
            badge: 'LuSE',
            description: 'Zambia · Lusaka',
            macro: {
                lasi: '24,419.60',
                lasiChange: -0.57,
                marketCapUSD: '$6,505,565,327',
                turnoverLocal: '4,934,158.31',
                turnoverUSD: 'USD 240,006.14',
                volume: '412,789',
                volumeNote: 'CECZ is 96.6% of turnover'
            },
            companies: [
                { ticker: 'AECI', name: 'AECI Zambia', price: 115.00, pct: 0.00, open: 114.50, high: 116.00, low: 114.00, volume: '2.1K', mktCap: 'ZMW 113.7M', pe: '9.4', about: 'Manufacturer of explosives and specialty chemicals for mining and agriculture.' },
                { ticker: 'ATEL', name: 'Airtel Zambia', price: 222.00, pct: 0.45, open: 221.00, high: 223.50, low: 220.00, volume: '55.4K', mktCap: 'ZMW 1.12B', pe: '14.2', about: 'Leading mobile telecommunications and mobile money provider in Zambia.' },
                { ticker: 'BATA', name: 'Bata Zambia', price: 9.53, pct: -0.31, open: 9.60, high: 9.70, low: 9.45, volume: '105K', mktCap: 'ZMW 35.1M', pe: '8.1', about: 'Footwear manufacturing and retail across Zambia and Southern Africa.' },
                { ticker: 'BATZ', name: 'British American Tobacco', price: 13.50, pct: 0.00, open: 13.45, high: 13.60, low: 13.40, volume: '199K', mktCap: 'ZMW 139.0M', pe: '11.8', about: 'Tobacco products manufacturer and distributor.' },
                { ticker: 'CEC', name: 'Copperbelt Energy Corp', price: 14.85, pct: -0.20, open: 14.90, high: 15.00, low: 14.80, volume: '324K', mktCap: 'ZMW 1.17B', pe: '12.6', about: 'Power transmission and distribution to Zambia\'s Copperbelt mining operations.' },
                { ticker: 'CHILANGA', name: 'Chilanga Cement', price: 47.00, pct: 0.85, open: 46.50, high: 47.30, low: 46.40, volume: '784K', mktCap: 'ZMW 455.5M', pe: '10.5', about: 'Cement manufacturing and distribution in Zambia.' },
                { ticker: 'MADISON', name: 'Madison Financial Services', price: 1.81, pct: 0.00, open: 1.80, high: 1.83, low: 1.79, volume: '0', mktCap: 'ZMW 1.8M', pe: '6.2', about: 'Financial services and insurance group.' },
                { ticker: 'NATBREW', name: 'National Breweries', price: 2.60, pct: 0.00, open: 2.60, high: 2.62, low: 2.58, volume: '28K', mktCap: 'ZMW 7.9M', pe: '7.8', about: 'Beverage brewing and bottling company.' },
                { ticker: 'PUMA', name: 'Puma Energy Zambia', price: 2.15, pct: 3.86, open: 2.07, high: 2.18, low: 2.06, volume: '1.5K', mktCap: 'ZMW 52.1M', pe: '9.8', about: 'Fuel storage, distribution, and retail network.' },
                { ticker: 'SCBL', name: 'Standard Chartered Bank Zambia', price: 1.18, pct: 1.72, open: 1.16, high: 1.20, low: 1.15, volume: '4.9K', mktCap: 'ZMW 119.1M', pe: '5.4', about: 'Commercial banking and financial services.' },
                { ticker: 'SHOPRITE', name: 'Shoprite Holdings', price: 350.00, pct: 0.00, open: 350.00, high: 352.00, low: 348.00, volume: '0', mktCap: 'ZMW 45.8M', pe: '18.0', about: 'Retail supermarket chain.' },
                { ticker: 'ZAFFICO', name: 'Zambia Forestry & Forest Ind.', price: 2.62, pct: -11.49, open: 2.96, high: 2.96, low: 2.60, volume: '3.7K', mktCap: 'ZMW 50.8M', pe: '4.9', about: 'Forestry and wood processing operations.' },
                { ticker: 'ZAMBEEF', name: 'Zambeef Products', price: 1.65, pct: 0.61, open: 1.64, high: 1.68, low: 1.63, volume: '13.3K', mktCap: 'ZMW 48.7M', pe: '6.5', about: 'Integrated agribusiness, beef, chicken, and crop production.' },
                { ticker: 'ZAMBIA RE', name: 'Zambia Reinsurance', price: 2.74, pct: 0.00, open: 2.74, high: 2.75, low: 2.72, volume: '75K', mktCap: 'ZMW 6.0M', pe: '7.1', about: 'Reinsurance and risk management services.' },
                { ticker: 'ZAMBREW', name: 'Zambian Breweries', price: 6.65, pct: 0.30, open: 6.60, high: 6.70, low: 6.58, volume: '38K', mktCap: 'ZMW 175.9M', pe: '12.3', about: 'Clear beer and beverage brewing.' },
                { ticker: 'ZAMEFA', name: 'Zambia Metal Fabricators', price: 33.50, pct: 0.00, open: 33.20, high: 33.80, low: 33.10, volume: '25K', mktCap: 'ZMW 44.0M', pe: '8.9', about: 'Copper and metal fabrication products.' },
                { ticker: 'ZANACO', name: 'Zanaco', price: 8.60, pct: -2.27, open: 8.80, high: 8.85, low: 8.55, volume: '3.4K', mktCap: 'ZMW 601.5M', pe: '4.8', about: 'Commercial bank offering retail and corporate banking.' },
                { ticker: 'ZCCM-IH', name: 'ZCCM Investments Holdings', price: 148.00, pct: 0.68, open: 147.00, high: 149.50, low: 146.50, volume: '9K', mktCap: 'ZMW 1.15B', pe: '10.2', about: 'Mining investment holding company with copper and gold interests.' },
                { ticker: 'ZSUG', name: 'Zambia Sugar', price: 67.94, pct: 0.00, open: 67.50, high: 68.20, low: 67.20, volume: '46K', mktCap: 'ZMW 1.04B', pe: '9.6', about: 'Sugar production, refining, and export.' },
                { ticker: 'REIZ', name: 'Real Estate Investments Zambia', price: 0.11, pct: -8.33, open: 0.12, high: 0.12, low: 0.11, volume: '8.6K', mktCap: 'ZMW 95.1M', pe: '7.2', about: 'Commercial and industrial property investments.' },
                { ticker: 'CCAF', name: 'CCAF (Quoted)', price: 0.66, pct: 0.00, open: 0.66, high: 0.67, low: 0.65, volume: '9.9K', mktCap: 'ZMW 52.0M', pe: '5.5', about: 'Financial services and investment holding.' },
                { ticker: 'PAMODZI', name: 'Pamodzi (Quoted)', price: 4.62, pct: 0.00, open: 4.60, high: 4.65, low: 4.58, volume: '0', mktCap: 'ZMW 22.4M', pe: '6.8', about: 'Hotel and hospitality group.' },
                { ticker: 'DCZM', name: 'Dangote Cement Zambia (Alt)', price: 27.30, pct: 0.00, open: 27.00, high: 27.60, low: 26.90, volume: '538K', mktCap: 'ZMW 13.2M', pe: '11.4', about: 'Cement manufacturing and distribution.' },
                { ticker: 'KLRE', name: 'Kolosa Real Estate (Alt)', price: 0.35, pct: -2.78, open: 0.36, high: 0.36, low: 0.34, volume: '49.9K', mktCap: 'ZMW 191.4M', pe: '9.1', about: 'Real estate development and property management.' }
            ]
        },
        {
            id: 'jse',
            name: 'Johannesburg Stock Exchange',
            shortName: 'JSE Market',
            flag: '🇿🇦',
            currency: 'ZAR',
            badge: 'JSE',
            description: 'South Africa · Johannesburg',
            macro: {
                lasi: '78,412.35',
                lasiChange: 0.64,
                marketCapUSD: '$1,012,400,000,000',
                turnoverLocal: '3,812,450,200',
                turnoverUSD: 'USD 3,150,785,289',
                volume: '312,450,100',
                volumeNote: 'NPN & MTN dominate turnover'
            },
            companies: [
                { ticker: 'NPN', name: 'Naspers Limited', price: 3250.00, pct: 1.20, open: 3210.00, high: 3275.00, low: 3205.00, volume: '340K', mktCap: 'ZAR 1.4T', pe: '22.1', about: 'Global internet group.' },
                { ticker: 'SOL', name: 'Sasol Limited', price: 185.40, pct: -1.80, open: 188.00, high: 189.50, low: 184.80, volume: '1.2M', mktCap: 'ZAR 118.6B', pe: '8.4', about: 'Integrated energy and chemical company.' },
                { ticker: 'MTN', name: 'MTN Group', price: 92.75, pct: 0.60, open: 92.10, high: 93.20, low: 91.80, volume: '2.8M', mktCap: 'ZAR 175.3B', pe: '12.5', about: 'Pan-African mobile telecommunications operator.' },
                { ticker: 'SBK', name: 'Standard Bank Group', price: 178.30, pct: 1.10, open: 176.50, high: 179.00, low: 176.00, volume: '1.5M', mktCap: 'ZAR 296.0B', pe: '9.2', about: 'Africa-focused banking and financial services group.' },
                { ticker: 'ABG', name: 'Absa Group Limited', price: 215.98, pct: 0.75, open: 214.20, high: 216.50, low: 213.80, volume: '980K', mktCap: 'ZAR 179.2B', pe: '8.6', about: 'Diversified financial services group across Africa.' },
                { ticker: 'AGL', name: 'Anglo American plc', price: 880.53, pct: -0.45, open: 884.00, high: 886.00, low: 878.00, volume: '1.1M', mktCap: 'ZAR 1.1T', pe: '11.0', about: 'Global diversified mining company.' },
                { ticker: 'BHG', name: 'BHP Group Limited', price: 698.73, pct: 0.30, open: 696.00, high: 701.00, low: 694.50, volume: '1.4M', mktCap: 'ZAR 1.8T', pe: '10.8', about: 'Global resources and mining company.' },
                { ticker: 'BIDCORP', name: 'Bid Corporation', price: 485.68, pct: -0.20, open: 486.50, high: 488.00, low: 484.00, volume: '420K', mktCap: 'ZAR 162.5B', pe: '16.4', about: 'International foodservice group.' },
                { ticker: 'BIDVEST', name: 'Bidvest Group', price: 245.59, pct: 0.85, open: 243.50, high: 246.50, low: 243.00, volume: '610K', mktCap: 'ZAR 83.5B', pe: '13.1', about: 'Diversified services, trading, and distribution.' },
                { ticker: 'BATS', name: 'British American Tobacco', price: 1028.93, pct: 0.15, open: 1027.00, high: 1032.00, low: 1024.00, volume: '310K', mktCap: 'ZAR 2.3T', pe: '10.2', about: 'Global tobacco and nicotine products group.' },
                { ticker: 'BOXER', name: 'Boxer Retail', price: 83.97, pct: 1.40, open: 82.80, high: 84.50, low: 82.50, volume: '890K', mktCap: 'ZAR 42.1B', pe: '15.8', about: 'Discount supermarket retailer in Southern Africa.' },
                { ticker: 'ASPEN', name: 'Aspen Pharmacare', price: 185.86, pct: -0.65, open: 187.00, high: 188.00, low: 185.00, volume: '720K', mktCap: 'ZAR 84.9B', pe: '14.7', about: 'Multinational pharmaceutical manufacturer.' },
                { ticker: 'ANG', name: 'AngloGold Ashanti', price: 1542.12, pct: 2.10, open: 1510.00, high: 1550.00, low: 1505.00, volume: '540K', mktCap: 'ZAR 62.4B', pe: '13.9', about: 'Global gold mining company.' }
            ]
        },
        {
            id: 'nse',
            name: 'Nairobi Securities Exchange',
            shortName: 'NSE Market',
            flag: '🇰🇪',
            currency: 'KES',
            badge: 'NSE',
            description: 'Kenya · Nairobi',
            macro: {
                lasi: '142.85',
                lasiChange: 0.92,
                marketCapUSD: '$24,850,000,000',
                turnoverLocal: '842,300,000',
                turnoverUSD: 'USD 6,510,400',
                volume: '41,250,000',
                volumeNote: 'SCOM leads trading volume'
            },
            companies: [
                { ticker: 'SCOM', name: 'Safaricom Plc', price: 32.85, pct: 1.25, open: 32.45, high: 33.10, low: 32.30, volume: '4.2M', mktCap: 'KES 1.32T', pe: '11.8', about: 'Leading telecommunications and M-PESA mobile money provider.' },
                { ticker: 'EQTY', name: 'Equity Group Holdings', price: 94.75, pct: 0.55, open: 94.20, high: 95.50, low: 93.80, volume: '1.8M', mktCap: 'KES 357.4B', pe: '5.2', about: 'Pan-African banking group.' },
                { ticker: 'KCB', name: 'KCB Group Plc', price: 87.25, pct: -0.40, open: 87.60, high: 88.20, low: 86.80, volume: '1.3M', mktCap: 'KES 280.3B', pe: '4.8', about: 'Regional commercial banking group.' },
                { ticker: 'COOP', name: 'Co-operative Bank', price: 36.50, pct: 0.80, open: 36.20, high: 36.80, low: 36.00, volume: '950K', mktCap: 'KES 214.2B', pe: '6.4', about: 'Retail and SME-focused commercial bank.' },
                { ticker: 'ABSA', name: 'ABSA Bank Kenya', price: 30.10, pct: 0.25, open: 30.00, high: 30.40, low: 29.80, volume: '620K', mktCap: 'KES 163.3B', pe: '7.1', about: 'Commercial banking and wealth management.' },
                { ticker: 'NCBA', name: 'NCBA Group Plc', price: 89.75, pct: 1.15, open: 88.75, high: 90.20, low: 88.50, volume: '410K', mktCap: 'KES 147.5B', pe: '5.9', about: 'Integrated banking and financial services.' },
                { ticker: 'EABL', name: 'East African Breweries', price: 275.50, pct: -0.75, open: 277.50, high: 278.00, low: 274.00, volume: '320K', mktCap: 'KES 218.0B', pe: '15.3', about: 'Leading beverage alcohol company in East Africa.' },
                { ticker: 'KPLC', name: 'Kenya Power & Lighting', price: 19.60, pct: 0.50, open: 19.50, high: 19.80, low: 19.35, volume: '780K', mktCap: 'KES 38.3B', pe: '4.2', about: 'Electricity transmission and distribution utility.' },
                { ticker: 'KEGN', name: 'KenGen Co. Plc', price: 9.64, pct: 1.05, open: 9.54, high: 9.75, low: 9.50, volume: '1.1M', mktCap: 'KES 63.5B', pe: '5.6', about: 'Kenya\'s largest electricity generation company.' },
                { ticker: 'BRIT', name: 'Britam Holdings', price: 18.00, pct: 0.00, open: 17.90, high: 18.20, low: 17.80, volume: '290K', mktCap: 'KES 45.4B', pe: '8.8', about: 'Insurance and asset management group.' },
                { ticker: 'KPC', name: 'Kenya Pipeline Company', price: 10.00, pct: 0.30, open: 9.97, high: 10.10, low: 9.90, volume: '510K', mktCap: 'KES 132.0B', pe: '6.9', about: 'Petroleum products storage and transportation.' },
                { ticker: 'NMG', name: 'Nation Media Group', price: 12.60, pct: -0.45, open: 12.65, high: 12.75, low: 12.50, volume: '180K', mktCap: 'KES 12.6B', pe: '7.4', about: 'Media and publishing group in East Africa.' }
            ]
        },
        {
            id: 'ngx',
            name: 'Nigerian Exchange Group',
            shortName: 'NGX Market',
            flag: '🇳🇬',
            currency: 'NGN',
            badge: 'NGX',
            description: 'Nigeria · Lagos',
            macro: {
                lasi: '98,420.15',
                lasiChange: 1.05,
                marketCapUSD: '$68,200,000,000',
                turnoverLocal: '8,420,500,000',
                turnoverUSD: 'USD 5,650,200',
                volume: '285,400,000',
                volumeNote: 'Banking stocks lead volume'
            },
            companies: [
                { ticker: 'ACCESSCORP', name: 'Access Holdings', price: 25.90, pct: 1.65, open: 25.48, high: 26.10, low: 25.30, volume: '12.4M', mktCap: 'NGN 921.2B', pe: '3.8', about: 'Leading pan-African banking and financial services group.' },
                { ticker: 'ARADEL', name: 'Aradel Holdings', price: 1166.40, pct: 0.85, open: 1156.00, high: 1175.00, low: 1150.00, volume: '890K', mktCap: 'NGN 5.1T', pe: '9.4', about: 'Integrated energy and petroleum company.' },
                { ticker: 'BERGER', name: 'Berger Paints', price: 147.10, pct: -0.30, open: 147.50, high: 148.50, low: 146.20, volume: '310K', mktCap: 'NGN 85.6B', pe: '14.2', about: 'Paint and coatings manufacturer.' },
                { ticker: 'BETAGLAS', name: 'Beta Glass', price: 511.50, pct: 2.10, open: 501.00, high: 515.00, low: 499.00, volume: '420K', mktCap: 'NGN 153.5B', pe: '11.8', about: 'Glass container manufacturing in West Africa.' },
                { ticker: 'CADBURY', name: 'Cadbury Nigeria', price: 62.70, pct: 0.45, open: 62.40, high: 63.10, low: 62.00, volume: '780K', mktCap: 'NGN 117.7B', pe: '16.5', about: 'Confectionery and beverage manufacturer.' },
                { ticker: 'DANGCEM', name: 'Dangote Cement', price: 650.00, pct: 1.10, open: 643.00, high: 655.00, low: 641.00, volume: '3.1M', mktCap: 'NGN 11.0T', pe: '12.1', about: 'Africa\'s largest cement producer.' },
                { ticker: 'ETI', name: 'Ecobank Transnational', price: 68.05, pct: -0.55, open: 68.40, high: 68.90, low: 67.60, volume: '4.8M', mktCap: 'NGN 1.25T', pe: '4.1', about: 'Pan-African banking group across 35 countries.' },
                { ticker: 'FBNH', name: 'FBN Holdings', price: 28.25, pct: 0.70, open: 28.05, high: 28.50, low: 27.95, volume: '6.2M', mktCap: 'NGN 1.01T', pe: '3.4', about: 'Diversified financial services holding company.' },
                { ticker: 'FCMB', name: 'FCMB Group', price: 12.50, pct: 1.20, open: 12.35, high: 12.65, low: 12.30, volume: '5.1M', mktCap: 'NGN 247.4B', pe: '3.2', about: 'Commercial banking and wealth management group.' },
                { ticker: 'FIDELITYBK', name: 'Fidelity Bank', price: 22.10, pct: -0.25, open: 22.15, high: 22.30, low: 21.95, volume: '7.4M', mktCap: 'NGN 641.5B', pe: '3.5', about: 'Commercial banking and financial services.' },
                { ticker: 'GTCO', name: 'Guaranty Trust Holding', price: 45.50, pct: 0.95, open: 45.07, high: 45.80, low: 45.00, volume: '8.9M', mktCap: 'NGN 1.34T', pe: '5.2', about: 'Pan-African banking and financial holding company.' },
                { ticker: 'MTNN', name: 'MTN Nigeria', price: 220.00, pct: 1.45, open: 216.80, high: 221.50, low: 216.00, volume: '2.2M', mktCap: 'NGN 4.5T', pe: '14.8', about: 'Leading mobile telecommunications operator in Nigeria.' },
                { ticker: 'NIGERIANEX', name: 'Nigerian Exchange Group', price: 157.10, pct: 0.60, open: 156.20, high: 158.00, low: 155.80, volume: '1.9M', mktCap: 'NGN 341.2B', pe: '18.4', about: 'The Nigerian Exchange Group holding company.' },
                { ticker: 'UNILEVER', name: 'Unilever Nigeria', price: 111.10, pct: -0.40, open: 111.50, high: 112.00, low: 110.50, volume: '1.1M', mktCap: 'NGN 628.5B', pe: '19.2', about: 'Consumer goods manufacturer.' },
                { ticker: 'ZENITHBANK', name: 'Zenith Bank', price: 62.00, pct: 1.25, open: 61.23, high: 62.40, low: 61.00, volume: '9.8M', mktCap: 'NGN 1.95T', pe: '4.2', about: 'Leading Nigerian commercial banking group.' }
            ]
        },
        {
            id: 'dse',
            name: 'Dar es Salaam Stock Exchange',
            shortName: 'DSE Market',
            flag: '🇹🇿',
            currency: 'TZS',
            badge: 'DSE',
            description: 'Tanzania · Dar es Salaam',
            macro: {
                lasi: '4,218.90',
                lasiChange: 0.35,
                marketCapUSD: '$12,450,000,000',
                turnoverLocal: '1,240,800,000',
                turnoverUSD: 'USD 475,200',
                volume: '6,420,000',
                volumeNote: 'CRDB & NMB active'
            },
            companies: [
                { ticker: 'CRDB', name: 'CRDB Bank', price: 2750.00, pct: 1.10, open: 2720.00, high: 2760.00, low: 2715.00, volume: '1.4M', mktCap: 'TZS 720.5B', pe: '4.6', about: 'Commercial banking and financial services in Tanzania.' },
                { ticker: 'NMB', name: 'NMB Bank', price: 1980.00, pct: 0.75, open: 1965.00, high: 1990.00, low: 1960.00, volume: '1.1M', mktCap: 'TZS 990.0B', pe: '4.2', about: 'Leading Tanzanian commercial bank.' },
                { ticker: 'TBL', name: 'Tanzania Breweries', price: 10000.00, pct: -0.25, open: 10025.00, high: 10050.00, low: 9975.00, volume: '210K', mktCap: 'TZS 990.0B', pe: '13.5', about: 'Leading beverage alcohol producer in Tanzania.' },
                { ticker: 'VODA', name: 'Vodacom Tanzania', price: 1530.00, pct: 0.65, open: 1520.00, high: 1540.00, low: 1515.00, volume: '680K', mktCap: 'TZS 3.43T', pe: '11.2', about: 'Mobile network and mobile money operator.' },
                { ticker: 'TCC', name: 'Tanzania Cigarette Company', price: 14100.00, pct: 0.35, open: 14050.00, high: 14150.00, low: 14000.00, volume: '145K', mktCap: 'TZS 1.41T', pe: '12.8', about: 'Tobacco manufacturing and distribution.' },
                { ticker: 'SWIS', name: 'Swissport', price: 2390.00, pct: 0.40, open: 2380.00, high: 2400.00, low: 2375.00, volume: '390K', mktCap: 'TZS 640.0B', pe: '14.0', about: 'Airport ground handling and cargo services.' },
                { ticker: 'TOL', name: 'TOL Gases', price: 1310.00, pct: 0.00, open: 1310.00, high: 1320.00, low: 1300.00, volume: '180K', mktCap: 'TZS 104.8B', pe: '9.5', about: 'Industrial and medical gases manufacturer.' },
                { ticker: 'DCB', name: 'DCB Commercial Bank', price: 435.00, pct: 0.25, open: 434.00, high: 438.00, low: 432.00, volume: '220K', mktCap: 'TZS 55.2B', pe: '3.8', about: 'Community-focused commercial bank.' },
                { ticker: 'TPCC', name: 'TPCC', price: 5270.00, pct: 0.95, open: 5220.00, high: 5290.00, low: 5210.00, volume: '160K', mktCap: 'TZS 2.31T', pe: '13.2', about: 'Cement manufacturing company in Tanzania.' },
                { ticker: 'AFRIPRISE', name: 'Afriprise', price: 675.00, pct: -0.15, open: 676.00, high: 680.00, low: 672.00, volume: '95K', mktCap: 'TZS 182.3B', pe: '8.8', about: 'Financial and investment services.' }
            ]
        },
        {
            id: 'use',
            name: 'Uganda Securities Exchange',
            shortName: 'USE Market',
            flag: '🇺🇬',
            currency: 'UGX',
            badge: 'USE',
            description: 'Uganda · Kampala',
            macro: {
                lasi: '1,240.50',
                lasiChange: 0.48,
                marketCapUSD: '$18,200,000,000',
                turnoverLocal: '2,840,500,000',
                turnoverUSD: 'USD 760,200',
                volume: '8,920,000',
                volumeNote: 'MTNU leads turnover'
            },
            companies: [
                { ticker: 'MTNU', name: 'MTN Uganda', price: 443.01, pct: 1.40, open: 436.90, high: 445.00, low: 435.50, volume: '1.2M', mktCap: 'UGX 9.9T', pe: '10.4', about: 'Leading mobile telecommunications and mobile money operator.' },
                { ticker: 'AIRTEL', name: 'Airtel Uganda', price: 177.00, pct: 0.85, open: 175.50, high: 178.50, low: 174.80, volume: '890K', mktCap: 'UGX 6.6T', pe: '11.2', about: 'Mobile telecommunications and mobile money services.' },
                { ticker: 'UMEME', name: 'Umeme', price: 105.00, pct: -0.30, open: 105.30, high: 106.00, low: 104.50, volume: '2.1M', mktCap: 'UGX 170.4B', pe: '5.8', about: 'Electricity distribution company in Uganda.' },
                { ticker: 'STANBIC', name: 'Stanbic Holdings', price: 106.00, pct: 0.50, open: 105.50, high: 107.00, low: 105.00, volume: '760K', mktCap: 'UGX 1.4T', pe: '6.2', about: 'Commercial banking and financial services.' },
                { ticker: 'DFCU', name: 'dfcu Limited', price: 348.00, pct: 0.75, open: 345.40, high: 350.00, low: 344.00, volume: '410K', mktCap: 'UGX 260.4B', pe: '4.9', about: 'Commercial banking and investment group.' },
                { ticker: 'QCIL', name: 'Quality Chemicals', price: 173.74, pct: 0.25, open: 173.30, high: 175.00, low: 172.50, volume: '340K', mktCap: 'UGX 425.5B', pe: '12.6', about: 'Pharmaceutical manufacturing in East Africa.' },
                { ticker: 'BOBU', name: 'Bank of Baroda', price: 86.00, pct: 0.00, open: 86.00, high: 86.50, low: 85.50, volume: '220K', mktCap: 'UGX 115.2B', pe: '4.5', about: 'Commercial banking operations in Uganda.' },
                { ticker: 'BATU', name: 'British American Tobacco', price: 11500.00, pct: 0.35, open: 11460.00, high: 11550.00, low: 11400.00, volume: '85K', mktCap: 'UGX 1.15T', pe: '10.8', about: 'Tobacco products manufacturer.' },
                { ticker: 'CENTUM', name: 'Centum Investments', price: 589.15, pct: -0.45, open: 591.80, high: 594.00, low: 586.00, volume: '190K', mktCap: 'UGX 390.1B', pe: '7.2', about: 'East African investment holding company.' },
                { ticker: 'JUBILEE', name: 'Jubilee Holdings', price: 12781.13, pct: 0.60, open: 12705.00, high: 12820.00, low: 12680.00, volume: '65K', mktCap: 'UGX 925.4B', pe: '8.4', about: 'Insurance and financial services group.' }
            ]
        },
        {
            id: 'gse',
            name: 'Ghana Stock Exchange',
            shortName: 'GSE Market',
            flag: '🇬🇭',
            currency: 'GHS',
            badge: 'GSE',
            description: 'Ghana · Accra',
            macro: {
                lasi: '3,812.45',
                lasiChange: 0.78,
                marketCapUSD: '$14,800,000,000',
                turnoverLocal: '92,450,000',
                turnoverUSD: 'USD 5,820,500',
                volume: '12,850,000',
                volumeNote: 'MTNGH dominates volume'
            },
            companies: [
                { ticker: 'MTNGH', name: 'Scancom PLC (MTN Ghana)', price: 5.40, pct: 1.25, open: 5.33, high: 5.45, low: 5.30, volume: '5.2M', mktCap: 'GHS 66.3B', pe: '9.8', about: 'Leading mobile telecommunications and mobile money operator in Ghana.' },
                { ticker: 'EGH', name: 'Ecobank Ghana', price: 49.50, pct: 0.65, open: 49.18, high: 49.90, low: 49.00, volume: '1.4M', mktCap: 'GHS 10.1B', pe: '5.2', about: 'Commercial banking and financial services.' },
                { ticker: 'GCB', name: 'GCB Bank Ltd', price: 27.06, pct: 0.85, open: 26.83, high: 27.30, low: 26.70, volume: '980K', mktCap: 'GHS 7.2B', pe: '4.8', about: 'Major Ghanaian commercial bank.' },
                { ticker: 'AGA', name: 'AngloGold Ashanti', price: 37.00, pct: 1.10, open: 36.60, high: 37.40, low: 36.50, volume: '620K', mktCap: 'GHS 18.5B', pe: '11.4', about: 'Global gold mining company with Ghana operations.' },
                { ticker: 'SCB', name: 'Standard Chartered Bank Ghana', price: 71.40, pct: 0.40, open: 71.10, high: 71.80, low: 70.80, volume: '310K', mktCap: 'GHS 9.6B', pe: '6.5', about: 'Commercial banking and wealth management.' },
                { ticker: 'GGBL', name: 'Guinness Ghana Breweries', price: 15.94, pct: -0.25, open: 15.98, high: 16.10, low: 15.85, volume: '420K', mktCap: 'GHS 5.2B', pe: '13.2', about: 'Beverage brewing and distribution.' },
                { ticker: 'EGL', name: 'Enterprise Group', price: 11.77, pct: 0.75, open: 11.68, high: 11.85, low: 11.60, volume: '540K', mktCap: 'GHS 4.1B', pe: '7.4', about: 'Insurance and financial services group.' },
                { ticker: 'TOTAL', name: 'Total Petroleum Ghana', price: 34.64, pct: 0.30, open: 34.54, high: 34.90, low: 34.40, volume: '290K', mktCap: 'GHS 3.8B', pe: '10.1', about: 'Petroleum products marketing and distribution.' },
                { ticker: 'UNIL', name: 'Unilever Ghana', price: 28.46, pct: -0.40, open: 28.57, high: 28.80, low: 28.30, volume: '210K', mktCap: 'GHS 3.6B', pe: '15.4', about: 'Consumer goods manufacturer.' },
                { ticker: 'ACCESS', name: 'Access Bank Ghana', price: 46.62, pct: 0.55, open: 46.36, high: 47.00, low: 46.20, volume: '380K', mktCap: 'GHS 2.8B', pe: '4.9', about: 'Commercial banking and financial services.' }
            ]
        },
        {
            id: 'bse',
            name: 'Botswana Stock Exchange',
            shortName: 'BSE Market',
            flag: '🇧🇼',
            currency: 'BWP',
            badge: 'BSE',
            description: 'Botswana · Gaborone',
            macro: {
                lasi: '8,920.40',
                lasiChange: 0.52,
                marketCapUSD: '$38,400,000,000',
                turnoverLocal: '42,850,000',
                turnoverUSD: 'USD 3,120,000',
                volume: '5,420,000',
                volumeNote: 'FNBB & Sechaba active'
            },
            companies: [
                { ticker: 'FNBB', name: 'First National Bank Botswana', price: 5.70, pct: 0.90, open: 5.65, high: 5.75, low: 5.62, volume: '1.5M', mktCap: 'BWP 17.8B', pe: '5.8', about: 'Leading commercial bank in Botswana.' },
                { ticker: 'SECHABA', name: 'Sechaba', price: 39.00, pct: 0.50, open: 38.80, high: 39.50, low: 38.60, volume: '420K', mktCap: 'BWP 11.5B', pe: '10.2', about: 'Beverage brewing and distribution.' },
                { ticker: 'BIHL', name: 'Botswana Insurance Holdings', price: 23.75, pct: 0.65, open: 23.60, high: 24.00, low: 23.50, volume: '510K', mktCap: 'BWP 8.9B', pe: '8.4', about: 'Insurance and asset management group.' },
                { ticker: 'CHOBE', name: 'Chobe Holdings', price: 18.65, pct: 1.10, open: 18.45, high: 18.80, low: 18.40, volume: '280K', mktCap: 'BWP 3.2B', pe: '9.6', about: 'Tourism and safari lodge operator.' },
                { ticker: 'ENGEN', name: 'Engen', price: 14.25, pct: 0.35, open: 14.20, high: 14.40, low: 14.10, volume: '340K', mktCap: 'BWP 2.1B', pe: '11.8', about: 'Petroleum products distribution and retail.' },
                { ticker: 'SEFALANA', name: 'Sefalana', price: 16.00, pct: 0.75, open: 15.88, high: 16.15, low: 15.80, volume: '390K', mktCap: 'BWP 3.9B', pe: '9.2', about: 'FMCG distribution and retail group.' },
                { ticker: 'STANCHART', name: 'Standard Chartered', price: 8.76, pct: 0.25, open: 8.74, high: 8.85, low: 8.70, volume: '620K', mktCap: 'BWP 5.5B', pe: '6.4', about: 'Commercial banking and financial services.' },
                { ticker: 'ABSA', name: 'Absa', price: 7.65, pct: 0.55, open: 7.61, high: 7.72, low: 7.58, volume: '740K', mktCap: 'BWP 4.8B', pe: '5.9', about: 'Retail and corporate banking.' },
                { ticker: 'LETSHEGO', name: 'Letshego', price: 0.85, pct: -0.50, open: 0.86, high: 0.87, low: 0.84, volume: '1.1M', mktCap: 'BWP 2.4B', pe: '4.8', about: 'Pan-African financial services group.' },
                { ticker: 'PRIMETIME', name: 'Primetime', price: 1.65, pct: 0.00, open: 1.65, high: 1.67, low: 1.63, volume: '450K', mktCap: 'BWP 1.3B', pe: '10.4', about: 'Property investment and management.' }
            ]
        }
    ];

    const luseBoardData = [
        { symbol: 'AECI', price: 115.00, change: '-', volume: '2', turnover: '219.8', mktCap: '113,694,055.52' },
        { symbol: 'ATEL', price: 222.00, change: '-', volume: '55', turnover: '12,020.0', mktCap: '1,118,550,457.83' },
        { symbol: 'BATA', price: 9.53, change: '-', volume: '105', turnover: '1,000.9', mktCap: '35,139,064.39' },
        { symbol: 'BATZ', price: 13.50, change: '-', volume: '199', turnover: '2,697.9', mktCap: '138,954,513.06' },
        { symbol: 'CEC', price: 14.85, change: '(0.03)', volume: '323,976', turnover: '4,766,202.4', mktCap: '1,169,093,496.70' },
        { symbol: 'CHILANGA', price: 47.00, change: '-', volume: '784', turnover: '36,848.00', mktCap: '455,495,154.69' },
        { symbol: 'MADISON', price: 1.81, change: '-', volume: '-', turnover: '-', mktCap: '1,773,835.48' },
        { symbol: 'NATBREW', price: 2.60, change: '-', volume: '28', turnover: '72.8', mktCap: '7,935,662.03' },
        { symbol: 'PUMA', price: 2.15, change: '0.08', volume: '1,505', turnover: '3,235.75', mktCap: '52,080,810.04' },
        { symbol: 'SCBL', price: 1.18, change: '0.02', volume: '4,956', turnover: '5,768.1', mktCap: '119,121,991.75' },
        { symbol: 'SHOPRITE', price: 350.00, change: '-', volume: '-', turnover: '-', mktCap: '45,782,665.57' },
        { symbol: 'ZAFFICO', price: 2.62, change: '(0.34)', volume: '3,775', turnover: '9,962.0', mktCap: '50,772,733.88' },
        { symbol: 'ZAMBEEF', price: 1.65, change: '-', volume: '13,346', turnover: '22,035.3', mktCap: '48,689,488.12' },
        { symbol: 'ZAMBIA RE', price: 2.74, change: '-', volume: '75', turnover: '205.5', mktCap: '5,973,547.79' },
        { symbol: 'ZAMBREW', price: 6.65, change: '-', volume: '38', turnover: '262.20', mktCap: '175,907,175.04' },
        { symbol: 'ZAMEFA', price: 33.50, change: '-', volume: '25', turnover: '837.5', mktCap: '43,966,782.13' },
        { symbol: 'ZANACO', price: 8.60, change: '(0.20)', volume: '3,419', turnover: '29,569.3', mktCap: '601,533,577.18' },
        { symbol: 'ZCCM-IH', price: 148.00, change: '-', volume: '9', turnover: '1,338.0', mktCap: '1,152,969,445.67' },
        { symbol: 'ZSUG', price: 67.94, change: '-', volume: '46', turnover: '3,090.8', mktCap: '1,041,819,249.89' },
        { symbol: 'REIZ', price: 0.11, change: '(0.01)', volume: '8,616', turnover: '959.66', mktCap: '95,141,296.36' },
        { symbol: 'CCAF', price: 0.66, change: '-', volume: '9,963', turnover: '6,576', mktCap: '51,959,710.96' },
        { symbol: 'PAMODZI', price: 4.62, change: '-', volume: '-', turnover: '-', mktCap: '22,382,636.50' },
        { symbol: 'DCZM', price: 27.30, change: '-', volume: '538', turnover: '14,633', mktCap: '13,226,103.39' },
        { symbol: 'KLRE', price: 0.35, change: '(0.01)', volume: '49,945', turnover: '17,583', mktCap: '191,396,976.89' }
    ];

    const luseNews = [
        'ZCCM-IH is progressing with a proposed Listing Optimisation Project involving its listings on the Lusaka Securities Exchange ("LuSE"), Euronext Access Paris and the London Stock Exchange ("LSE").',
        'ZCCM-IH Extraordinary General Meeting (EGM) will take place virtually and physically on 18 November 2026 at 10:00hrs at Mulungushi International Conference Centre, KK Wing, Banquet Hall 1, Lusaka, Zambia.',
        'ZCCM-IH released a Circular to its Shareholders concerning the Proposed Odd-lot Offer.',
        'Zambia Sugar PLC announced its results for the financial year ended 31 August 2026. Earnings per share decreased by 62% to 194.8 ngwee from 516.1 ngwee in the previous period.',
        'Zambia Sugar Plc 65th AGM will be held virtually and physically at The Pamodzi Hotel, Lusaka, Zambia on Thursday, 26 November 2026 at 10:00hrs.',
        'The net result after the conclusion of the Mandatory Offer by ZFI Holdings Limited in Madison is that the shareholding of ZFI in MFS has increased from 47.56% to 86.40% whilst the balance of 13.60% is still held by various institutional and retail investors.',
        'REIZ has announced the results of its Rights Offer, which successfully concluded on 4 November 2026, issuing 464.1 million new ordinary shares to support its proposed acquisition of a 51% controlling interest in Graduare Property Development Limited, the owner of EastPark Mall.',
        'Zambeef has released a trading update for the year ended 30 September 2026. The Group expects its results for the period to be released by the end of December 2026.'
    ];

    const luseDividends = [
        { company: 'CEC', period: '30-Jun-26', amount: '0.7618', recordDate: '20-Nov-26', payDate: '23-Nov-26' },
        { company: 'DCZM', period: '30-Jun-26', amount: '0.20', recordDate: '13-Nov-26', payDate: '16-Nov-26' }
    ];

    const luseMacro = [
        { label: 'Inflation (YoY | 29 October 2026)', value: '6.3%' },
        { label: 'Monetary Policy Rate (MPR | 30 September 2026)', value: '10.75%' },
        { label: 'GDP Growth (Annual | 2025)', value: '3.80%' },
        { label: 'GDP Growth (Projection | 2026)', value: '6.40%' },
        { label: '180 T-bill rate (12 November 2026)', value: '9.1%' },
        { label: 'Government Bond Yield (10Y | 25 September 2026)', value: '14.50%' }
    ];

    const luseFX = [
        { currency: 'USD', nov13: '20.6005', nov16: '20.6410', change: '0.20' },
        { currency: 'GBP', nov13: '27.0500', nov16: '27.0570', change: '0.03' },
        { currency: 'EUR', nov13: '22.6170', nov16: '22.5675', change: '-0.22' },
        { currency: 'ZAR', nov13: '1.2180', nov16: '1.2060', change: '-0.99' }
    ];

    let currentMarketDataExchange = exchanges[0];
    let currentMarketSubTab = 'board';
    const openExchangeIds = new Set(['luse', 'jse']);
    let activeTrade = { exchange: null, company: null, mode: 'buy' };

    let dom = {};

    function formatMoney(amount, currency = 'ZMW') {
        return `${currency} ${Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }

    function findCompany(exchangeId, ticker) {
        const ex = exchanges.find(e => e.id === exchangeId);
        if (!ex) return null;
        return ex.companies.find(c => c.ticker === ticker) || null;
    }

    function isWatched(exchangeId, ticker) {
        return watchlist.some(w => w.exchangeId === exchangeId && w.ticker === ticker);
    }

    function getPortfolioHolding(exchangeId, ticker) {
        return portfolio.find(p => p.exchangeId === exchangeId && p.ticker === ticker) || null;
    }

    function cacheDom() {
        dom = {
            modal: document.getElementById('etfModal'),
            closeBtn: document.getElementById('etfCloseBtn'),
            walletEl: document.getElementById('etfWalletBalance'),
            walletTrigger: document.getElementById('etfWalletTrigger'),
            portfolioValueEl: document.getElementById('etfPortfolioValue'),
            holdingsCountEl: document.getElementById('etfHoldingsCount'),
            watchlistCountEl: document.getElementById('etfWatchlistCount'),
            portfolioCountEl: document.getElementById('etfPortfolioCount'),
            tabs: Array.from(document.querySelectorAll('.etf-tab')),
            panels: Array.from(document.querySelectorAll('.etf-panel')),
            singleMarketDropdown: document.getElementById('etfSingleMarketDropdown'),
            singleMarketTrigger: document.getElementById('etfSingleMarketTrigger'),
            singleMarketMenu: document.getElementById('etfSingleMarketMenu'),
            singleMarketFlag: document.getElementById('etfSingleMarketFlag'),
            singleMarketLabel: document.getElementById('etfSingleMarketLabel'),
            searchInput: document.getElementById('etfSearchInput'),
            exchangesList: document.getElementById('etfExchangesList'),
            watchlistGrid: document.getElementById('etfWatchlistGrid'),
            watchlistEmpty: document.getElementById('etfWatchlistEmpty'),
            portfolioGrid: document.getElementById('etfPortfolioGrid'),
            portfolioEmpty: document.getElementById('etfPortfolioEmpty'),
            portfolioSummary: document.getElementById('etfPortfolioSummary'),
            marketDataContainer: document.getElementById('etfMarketDataContainer'),

            tradeModal: document.getElementById('etfTradeModal'),
            tradeBackBtn: document.getElementById('etfTradeBackBtn'),
            tradeCloseBtn: document.getElementById('etfTradeCloseBtn'),
            tradeHeaderTicker: document.getElementById('etfTradeHeaderTicker'),
            tradeHeaderName: document.getElementById('etfTradeHeaderName'),
            tradeStatOpen: document.getElementById('etfTradeStatOpen'),
            tradeStatHigh: document.getElementById('etfTradeStatHigh'),
            tradeStatLow: document.getElementById('etfTradeStatLow'),
            tradeStatVolume: document.getElementById('etfTradeStatVolume'),
            tradeStatMktCap: document.getElementById('etfTradeStatMktCap'),
            tradeStatPE: document.getElementById('etfTradeStatPE'),
            tradeAboutText: document.getElementById('etfTradeAboutText'),
            tradeTabBuy: document.getElementById('etfTradeTabBuy'),
            tradeTabSell: document.getElementById('etfTradeTabSell'),
            tradeSharesInput: document.getElementById('etfTradeSharesInput'),
            calcSharePrice: document.getElementById('etfCalcSharePrice'),
            calcQuantity: document.getElementById('etfCalcQuantity'),
            calcSubtotal: document.getElementById('etfCalcSubtotal'),
            calcCommission: document.getElementById('etfCalcCommission'),
            calcTotal: document.getElementById('etfCalcTotal'),
            tradeConfirmBtn: document.getElementById('etfTradeConfirmBtn'),
            tradeCancelBtn: document.getElementById('etfTradeCancelBtn'),

            payModal: document.getElementById('etfPayModal'),
            payCancelBtn: document.getElementById('etfPayCancelBtn'),
            paymentForm: document.getElementById('etfPaymentForm'),
            typeBtns: Array.from(document.querySelectorAll('.etf-type-btn')),
            transactionTypeInput: document.getElementById('etfSelectedTransactionType'),
            providerLabel: document.getElementById('etfProviderLabel'),
            submitBtn: document.getElementById('etfSubmitBtn'),
            amountInput: document.getElementById('etfAmountInput'),
            convertedResult: document.getElementById('etfConvertedResult'),
            conversionRate: document.getElementById('etfConversionRate'),
            fromCurrencyInput: document.getElementById('etfSelectedFromCurrency'),
            toCurrencyInput: document.getElementById('etfSelectedToCurrency'),
            payModalWalletBalance: document.getElementById('etfPayModalWalletBalance')
        };
    }

    function buildCompanyCard(exchange, company) {
        const card = document.createElement('div');
        card.className = 'etf-company-card';

        const pctClass = company.pct > 0 ? 'positive' : (company.pct < 0 ? 'negative' : 'neutral');
        const pctSign = company.pct > 0 ? '+' : '';
        const pctText = company.pct !== 0 ? `${pctSign}${company.pct.toFixed(2)}%` : '0.00%';
        const watched = isWatched(exchange.id, company.ticker);
        const badgeText = company.ticker.replace(/[^A-Z]/g, '').slice(0, 2) || company.ticker.slice(0, 2);

        card.innerHTML = `
            <div class="etf-cc-top">
                <div class="etf-cc-left">
                    <div class="etf-cc-ticker-badge">${badgeText}</div>
                    <div class="etf-cc-title-wrap">
                        <span class="etf-cc-ticker-label">${company.ticker}</span>
                        <span class="etf-cc-name">${company.name}</span>
                    </div>
                </div>
                <button class="etf-cc-star ${watched ? 'active' : ''}" aria-label="Toggle watchlist" title="Toggle Watchlist">
                    <i class="fas fa-star"></i>
                </button>
            </div>
            <div class="etf-cc-middle">
                <span class="etf-cc-price"><small>${exchange.currency}</small>${Number(company.price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                <span class="etf-cc-pct ${pctClass}">${pctText}</span>
            </div>
            <button class="etf-cc-trade-btn">
                <i class="fas fa-arrow-up"></i> Trade
            </button>
        `;

        card.querySelector('.etf-cc-star').addEventListener('click', (e) => {
            e.stopPropagation();
            toggleWatchlist(exchange.id, company.ticker);
        });

        card.querySelector('.etf-cc-trade-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            openTradeModal(exchange, company);
        });

        return card;
    }

    function renderExchangesList(filter = '') {
        dom.exchangesList.innerHTML = '';
        const lowerFilter = filter.trim().toLowerCase();

        exchanges.forEach(ex => {
            const filteredCompanies = ex.companies.filter(c => {
                if (!lowerFilter) return true;
                return ex.name.toLowerCase().includes(lowerFilter) ||
                    ex.shortName.toLowerCase().includes(lowerFilter) ||
                    ex.currency.toLowerCase().includes(lowerFilter) ||
                    c.ticker.toLowerCase().includes(lowerFilter) ||
                    c.name.toLowerCase().includes(lowerFilter);
            });

            if (lowerFilter && filteredCompanies.length === 0) return;

            const group = document.createElement('div');
            group.className = 'etf-exchange-group' + (openExchangeIds.has(ex.id) || lowerFilter ? ' open' : '');
            group.dataset.exchangeId = ex.id;

            const header = document.createElement('div');
            header.className = 'etf-exchange-header';
            header.innerHTML = `
                <span class="etf-exchange-flag">${ex.flag}</span>
                <div class="etf-exchange-info">
                    <div class="etf-exchange-name">${ex.name}</div>
                    <div class="etf-exchange-meta">
                        <span class="etf-exchange-badge">${ex.badge}</span>
                        <span>${ex.currency}</span>
                        <span>·</span>
                        <span>${ex.companies.length} companies</span>
                    </div>
                </div>
                <i class="fas fa-chevron-down etf-exchange-chevron"></i>
            `;

            header.addEventListener('click', () => {
                if (openExchangeIds.has(ex.id)) {
                    openExchangeIds.delete(ex.id);
                    group.classList.remove('open');
                } else {
                    openExchangeIds.add(ex.id);
                    group.classList.add('open');
                }
            });

            const companiesWrapper = document.createElement('div');
            companiesWrapper.className = 'etf-exchange-companies-wrapper';

            const grid = document.createElement('div');
            grid.className = 'etf-companies-list';

            filteredCompanies.forEach(company => {
                grid.appendChild(buildCompanyCard(ex, company));
            });

            companiesWrapper.appendChild(grid);
            group.appendChild(header);
            group.appendChild(companiesWrapper);
            dom.exchangesList.appendChild(group);
        });
    }

    function toggleWatchlist(exchangeId, ticker) {
        const idx = watchlist.findIndex(w => w.exchangeId === exchangeId && w.ticker === ticker);
        if (idx >= 0) watchlist.splice(idx, 1);
        else watchlist.push({ exchangeId, ticker });
        updateCounters();
        renderExchangesList(dom.searchInput ? dom.searchInput.value : '');
        renderWatchlistPanel();
    }

    function renderWatchlistPanel() {
        if (!dom.watchlistGrid) return;
        dom.watchlistGrid.innerHTML = '';
        if (watchlist.length === 0) {
            dom.watchlistEmpty.style.display = 'block';
            return;
        }
        dom.watchlistEmpty.style.display = 'none';

        watchlist.forEach(item => {
            const ex = exchanges.find(e => e.id === item.exchangeId);
            const company = findCompany(item.exchangeId, item.ticker);
            if (ex && company) dom.watchlistGrid.appendChild(buildCompanyCard(ex, company));
        });
    }

    function renderPortfolioPanel() {
        if (!dom.portfolioGrid) return;
        dom.portfolioGrid.innerHTML = '';
        dom.portfolioSummary.innerHTML = '';

        if (portfolio.length === 0) {
            dom.portfolioEmpty.style.display = 'block';
            return;
        }
        dom.portfolioEmpty.style.display = 'none';

        let totalValueZMW = 0;

        portfolio.forEach(holding => {
            const ex = exchanges.find(e => e.id === holding.exchangeId);
            const company = findCompany(holding.exchangeId, holding.ticker);
            if (!ex || !company) return;

            const currentValLocal = holding.shares * company.price;
            const currentValZMW = currentValLocal * (toZMW[ex.currency] || 1);
            totalValueZMW += currentValZMW;

            const card = document.createElement('div');
            card.className = 'etf-company-card';
            const badgeText = company.ticker.replace(/[^A-Z]/g, '').slice(0, 2) || company.ticker.slice(0, 2);

            card.innerHTML = `
                <div class="etf-cc-top">
                    <div class="etf-cc-left">
                        <div class="etf-cc-ticker-badge">${badgeText}</div>
                        <div class="etf-cc-title-wrap">
                            <span class="etf-cc-ticker-label">${company.ticker}</span>
                            <span class="etf-cc-name">${company.name}</span>
                        </div>
                    </div>
                    <span class="etf-cc-pct positive">${holding.shares} shares</span>
                </div>
                <div class="etf-cc-middle">
                    <span class="etf-cc-price"><small>${ex.currency}</small>${Number(company.price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    <span class="etf-cc-pct neutral">Avg ${Number(holding.avgPrice).toFixed(2)}</span>
                </div>
                <button class="etf-cc-trade-btn">
                    <i class="fas fa-arrow-up"></i> Trade
                </button>
            `;

            card.querySelector('.etf-cc-trade-btn').addEventListener('click', () => {
                openTradeModal(ex, company);
            });

            dom.portfolioGrid.appendChild(card);
        });

        dom.portfolioSummary.innerHTML = `
            <div style="background:#f0f7f2;border:1px solid #cfe6d8;border-radius:14px;padding:0.8rem 1rem;margin-bottom:0.5rem;display:flex;justify-content:space-between;align-items:center;">
                <span style="font-size:0.8rem;font-weight:700;color:#1f5e3a;">Total Portfolio Value (Est. ZMW)</span>
                <strong style="font-size:0.95rem;color:#0b2a4a;">${formatMoney(totalValueZMW, 'ZMW')}</strong>
            </div>
        `;
    }

    function updateCounters() {
        const formatted = formatMoney(walletBalanceZMW, 'ZMW');
        if (dom.walletEl) dom.walletEl.textContent = formatted;
        if (dom.payModalWalletBalance) dom.payModalWalletBalance.textContent = formatted;

        if (dom.watchlistCountEl) dom.watchlistCountEl.textContent = watchlist.length;
        if (dom.portfolioCountEl) dom.portfolioCountEl.textContent = portfolio.length;

        const totalHoldings = portfolio.reduce((acc, p) => acc + p.shares, 0);
        if (dom.holdingsCountEl) dom.holdingsCountEl.textContent = totalHoldings;

        let totalValZMW = 0;
        portfolio.forEach(h => {
            const ex = exchanges.find(e => e.id === h.exchangeId);
            const company = findCompany(h.exchangeId, h.ticker);
            if (ex && company) {
                totalValZMW += h.shares * company.price * (toZMW[ex.currency] || 1);
            }
        });
        if (dom.portfolioValueEl) dom.portfolioValueEl.textContent = formatMoney(totalValZMW, 'ZMW');

        const extWallet = document.getElementById('walletBalance');
        if (extWallet) extWallet.textContent = walletBalanceZMW.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    /* =====================================================================
       DROPDOWN: PORTAL-STYLE FIXED POSITIONING (NEVER HIDDEN/CLIPPED)
       ===================================================================== */
    function positionSingleMarketMenu() {
        if (!dom.singleMarketTrigger || !dom.singleMarketMenu) return;

        const triggerRect = dom.singleMarketTrigger.getBoundingClientRect();
        const menu = dom.singleMarketMenu;

        menu.style.top = '0px';
        menu.style.left = '0px';

        const menuWidth = Math.min(305, window.innerWidth - 24);
        const naturalHeight = menu.scrollHeight || 360;
        const menuHeight = Math.min(naturalHeight, 385);

        let left = triggerRect.right - menuWidth;
        if (left < 12) left = 12;
        if (left + menuWidth > window.innerWidth - 12) {
            left = window.innerWidth - menuWidth - 12;
        }

        const spaceBelow = window.innerHeight - triggerRect.bottom - 12;
        const spaceAbove = triggerRect.top - 12;
        let top;

        if (spaceBelow >= menuHeight || spaceBelow >= spaceAbove) {
            top = triggerRect.bottom + 8;
        } else {
            top = triggerRect.top - menuHeight - 8;
            if (top < 12) top = 12;
        }

        menu.style.left = `${left}px`;
        menu.style.top = `${top}px`;
        menu.style.width = `${menuWidth}px`;
    }

    function openSingleMarketDropdown() {
        dom.singleMarketDropdown.classList.add('open');
        dom.singleMarketTrigger.classList.add('active');
        dom.singleMarketTrigger.setAttribute('aria-expanded', 'true');
        positionSingleMarketMenu();
        requestAnimationFrame(positionSingleMarketMenu);
    }

    function closeSingleMarketDropdown() {
        dom.singleMarketDropdown.classList.remove('open');
        dom.singleMarketTrigger.classList.remove('active');
        dom.singleMarketTrigger.setAttribute('aria-expanded', 'false');
    }

    function renderSingleMarketMenu() {
        dom.singleMarketMenu.innerHTML = '';
        exchanges.forEach(ex => {
            const option = document.createElement('div');
            option.className = 'etf-single-market-option' + (ex.id === currentMarketDataExchange.id ? ' selected' : '');
            option.setAttribute('role', 'option');
            option.dataset.id = ex.id;
            option.innerHTML = `
                <span class="etf-single-market-option__flag">${ex.flag}</span>
                <div class="etf-single-market-option__info">
                    <span class="etf-single-market-option__name">${ex.shortName}</span>
                    <span class="etf-single-market-option__meta">
                        <span class="etf-single-market-option__badge">${ex.badge}</span>
                        <span>${ex.currency}</span>
                        <span>·</span>
                        <span>${ex.companies.length} companies</span>
                    </span>
                </div>
            `;
            option.addEventListener('click', (e) => {
                e.stopPropagation();
                selectMarketDataExchange(ex);
                closeSingleMarketDropdown();
            });
            dom.singleMarketMenu.appendChild(option);
        });
    }

    function updateSingleMarketTrigger(ex) {
        dom.singleMarketFlag.textContent = ex.flag;
        dom.singleMarketLabel.textContent = ex.shortName;
        dom.singleMarketTrigger.setAttribute('aria-expanded', 'false');
    }

    function selectMarketDataExchange(ex) {
        currentMarketDataExchange = ex;
        currentMarketSubTab = 'board';
        updateSingleMarketTrigger(ex);
        renderSingleMarketMenu();
        switchToMarketDataPanel();
        renderMarketDataPanel();
        openExchangeIds.add(ex.id);
        renderExchangesList(dom.searchInput ? dom.searchInput.value : '');
    }

    function switchToMarketDataPanel() {
        dom.tabs.forEach(t => {
            t.classList.remove('active');
            t.setAttribute('aria-selected', 'false');
        });
        dom.singleMarketTrigger.classList.add('active');

        dom.panels.forEach(p => p.classList.remove('active'));
        const panel = document.getElementById('etf-panel-marketdata');
        if (panel) panel.classList.add('active');
    }

    function renderMarketDataPanel() {
        const ex = currentMarketDataExchange;
        const macro = ex.macro || {
            lasi: '—', lasiChange: 0, marketCapUSD: '—',
            turnoverLocal: '—', turnoverUSD: '—', volume: '—',
            volumeNote: ex.shortName + ' summary'
        };

        let boardRows;
        if (ex.id === 'luse') {
            boardRows = luseBoardData;
        } else {
            boardRows = ex.companies.map(c => {
                const volNum = parseFloat(c.volume.replace(/[^0-9.]/g, '')) || 0;
                const mult = c.volume.includes('K') ? 1000 : c.volume.includes('M') ? 1000000 : 1;
                return {
                    symbol: c.ticker,
                    price: c.price,
                    change: c.pct !== 0 ? (c.pct > 0 ? `+${c.pct.toFixed(2)}%` : `${c.pct.toFixed(2)}%`) : '-',
                    volume: c.volume,
                    turnover: (c.price * volNum * mult).toLocaleString('en-US', { maximumFractionDigits: 0 }),
                    mktCap: c.mktCap
                };
            });
        }

        const gainers = ex.companies.filter(c => c.pct > 0).sort((a, b) => b.pct - a.pct).slice(0, 5);
        const losers = ex.companies.filter(c => c.pct < 0).sort((a, b) => a.pct - b.pct).slice(0, 5);

        const activityRows = [...ex.companies]
            .sort((a, b) => {
                const va = parseFloat(a.volume.replace(/[^0-9.]/g, '')) || 0;
                const vb = parseFloat(b.volume.replace(/[^0-9.]/g, '')) || 0;
                return (b.price * vb) - (a.price * va);
            })
            .slice(0, 6)
            .map(c => {
                const volNum = parseFloat(c.volume.replace(/[^0-9.]/g, '')) || 0;
                const mult = c.volume.includes('K') ? 1000 : c.volume.includes('M') ? 1000000 : 1;
                const localTurnover = c.price * volNum * mult;
                const usdTurnover = localTurnover * (toZMW[ex.currency] || 1) / 20.64;
                return {
                    symbol: c.ticker,
                    volume: c.volume,
                    turnoverLocal: localTurnover.toLocaleString('en-US', { maximumFractionDigits: 0 }),
                    turnoverUSD: usdTurnover.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                };
            });

        const newsItems = ex.id === 'luse' ? luseNews : [
            `${ex.name} (${ex.badge}) market summary: ${ex.companies.length} active counters across ${ex.description}.`,
            `${ex.shortName} trading session updates with ${gainers.length} gainers and ${losers.length} decliners.`,
            `${ex.companies[0]?.name || 'Top counter'} leads activity in ${ex.currency} on ${ex.shortName}.`,
            `Regional investors continue to monitor ${ex.shortName} liquidity and valuation metrics.`
        ];

        const dividends = ex.id === 'luse' ? luseDividends : [
            { company: ex.companies[0]?.ticker || '—', period: 'FY-26', amount: (ex.companies[0]?.price * 0.02 || 0).toFixed(2), recordDate: '20-Nov-26', payDate: '23-Nov-26' },
            { company: ex.companies[1]?.ticker || '—', period: 'FY-26', amount: (ex.companies[1]?.price * 0.015 || 0).toFixed(2), recordDate: '13-Nov-26', payDate: '16-Nov-26' }
        ];

        const macroStats = ex.id === 'luse' ? luseMacro : [
            { label: 'Inflation (YoY)', value: '6.3%' },
            { label: 'Policy Rate', value: '10.75%' },
            { label: 'GDP Growth (2025)', value: '3.80%' },
            { label: 'GDP Growth (2026 Proj)', value: '6.40%' },
            { label: 'T-bill rate', value: '9.1%' },
            { label: '10Y Bond Yield', value: '14.50%' }
        ];

        const fxRows = ex.id === 'luse' ? luseFX : [
            { currency: 'USD', nov13: '20.6005', nov16: '20.6410', change: '0.20' },
            { currency: 'GBP', nov13: '27.0500', nov16: '27.0570', change: '0.03' },
            { currency: 'EUR', nov13: '22.6170', nov16: '22.5675', change: '-0.22' },
            { currency: 'ZAR', nov13: '1.2180', nov16: '1.2060', change: '-0.99' }
        ];

        const changeClass = macro.lasiChange >= 0 ? 'positive' : 'negative';
        const changeIcon = macro.lasiChange >= 0 ? 'fa-arrow-up' : 'fa-arrow-down';

        dom.marketDataContainer.innerHTML = `
            <div class="etf-luse-metrics-banner">
                <div class="etf-luse-metric-card">
                    <span class="etf-lm-label">${ex.badge} All Share Index</span>
                    <span class="etf-lm-value">${macro.lasi}</span>
                    <span class="etf-lm-change ${changeClass}"><i class="fas ${changeIcon}"></i> ${Math.abs(macro.lasiChange)}%</span>
                </div>
                <div class="etf-luse-metric-card">
                    <span class="etf-lm-label">Market Cap (USD)</span>
                    <span class="etf-lm-value">${macro.marketCapUSD}</span>
                    <span class="etf-lm-sub">${ex.description}</span>
                </div>
                <div class="etf-luse-metric-card">
                    <span class="etf-lm-label">Total Turnover (${ex.currency})</span>
                    <span class="etf-lm-value">${macro.turnoverLocal}</span>
                    <span class="etf-lm-sub">${macro.turnoverUSD}</span>
                </div>
                <div class="etf-luse-metric-card">
                    <span class="etf-lm-label">Total Volume</span>
                    <span class="etf-lm-value">${macro.volume}</span>
                    <span class="etf-lm-sub">${macro.volumeNote}</span>
                </div>
            </div>

            <div class="etf-luse-sub-nav">
                <button class="etf-luse-nav-btn ${currentMarketSubTab === 'board' ? 'active' : ''}" data-luse-target="board">
                    <i class="fas fa-table"></i> Full Board
                </button>
                <button class="etf-luse-nav-btn ${currentMarketSubTab === 'movers' ? 'active' : ''}" data-luse-target="movers">
                    <i class="fas fa-arrow-trend-up"></i> Movers
                </button>
                <button class="etf-luse-nav-btn ${currentMarketSubTab === 'activity' ? 'active' : ''}" data-luse-target="activity">
                    <i class="fas fa-chart-bar"></i> Activity
                </button>
                <button class="etf-luse-nav-btn ${currentMarketSubTab === 'news' ? 'active' : ''}" data-luse-target="news">
                    <i class="fas fa-newspaper"></i> News & Dividends
                </button>
                <button class="etf-luse-nav-btn ${currentMarketSubTab === 'macro' ? 'active' : ''}" data-luse-target="macro">
                    <i class="fas fa-globe"></i> Macro & FX
                </button>
            </div>

            <div class="etf-luse-panels-wrapper">
                <div class="etf-luse-tab-content ${currentMarketSubTab === 'board' ? 'active' : ''}" id="etf-market-sub-board">
                    <div class="etf-luse-table-scroll">
                        <table class="etf-luse-data-table">
                            <thead>
                                <tr>
                                    <th>Symbol</th>
                                    <th>Price (${ex.currency})</th>
                                    <th>Change</th>
                                    <th>Volume</th>
                                    <th>Turnover (${ex.currency})</th>
                                    <th>Mkt Cap</th>
                                    <th>Action</th>
                                </tr>
                            </thead>
                            <tbody id="etf-market-board-body">
                                ${boardRows.map(row => `
                                    <tr>
                                        <td><strong>${row.symbol}</strong></td>
                                        <td>${typeof row.price === 'number' ? row.price.toFixed(2) : row.price}</td>
                                        <td>${row.change}</td>
                                        <td>${row.volume}</td>
                                        <td>${row.turnover}</td>
                                        <td>${row.mktCap}</td>
                                        <td>
                                            <button class="etf-cc-trade-btn etf-market-quick-trade" data-symbol="${row.symbol}" style="padding:0.32rem 0.65rem;font-size:0.68rem;width:auto;">
                                                <i class="fas fa-arrow-up"></i> Trade
                                            </button>
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div class="etf-luse-tab-content ${currentMarketSubTab === 'movers' ? 'active' : ''}" id="etf-market-sub-movers">
                    <div class="etf-luse-grid-2">
                        <div class="etf-luse-card-box">
                            <h4 class="etf-card-title etf-text-green"><i class="fas fa-caret-up"></i> Top Gainers</h4>
                            <ul class="etf-luse-list">
                                ${gainers.length ? gainers.map(g => `
                                    <li>
                                        <span><strong>${g.ticker}</strong> @ ${ex.currency} ${Number(g.price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                        <span class="etf-text-green">+${g.pct.toFixed(2)}%</span>
                                    </li>
                                `).join('') : '<li><span>No gainers recorded.</span><strong>—</strong></li>'}
                            </ul>
                        </div>
                        <div class="etf-luse-card-box">
                            <h4 class="etf-card-title etf-text-red"><i class="fas fa-caret-down"></i> Top Losers</h4>
                            <ul class="etf-luse-list">
                                ${losers.length ? losers.map(l => `
                                    <li>
                                        <span><strong>${l.ticker}</strong> @ ${ex.currency} ${Number(l.price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                        <span class="etf-text-red">${l.pct.toFixed(2)}%</span>
                                    </li>
                                `).join('') : '<li><span>No losers recorded.</span><strong>—</strong></li>'}
                            </ul>
                        </div>
                    </div>
                </div>

                <div class="etf-luse-tab-content ${currentMarketSubTab === 'activity' ? 'active' : ''}" id="etf-market-sub-activity">
                    <div class="etf-luse-card-box">
                        <table class="etf-luse-data-table">
                            <thead>
                                <tr>
                                    <th>Symbol</th>
                                    <th>Volume</th>
                                    <th>Turnover (${ex.currency})</th>
                                    <th>Turnover (USD)</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${activityRows.map(a => `
                                    <tr>
                                        <td><strong>${a.symbol}</strong></td>
                                        <td>${a.volume}</td>
                                        <td>${a.turnoverLocal}</td>
                                        <td>${a.turnoverUSD}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div class="etf-luse-tab-content ${currentMarketSubTab === 'news' ? 'active' : ''}" id="etf-market-sub-news">
                    <div class="etf-luse-card-box">
                        <h4 class="etf-card-title"><i class="fas fa-bullhorn"></i> Market Announcements</h4>
                        <ul class="etf-luse-news-list">
                            ${newsItems.map(n => `
                                <li>
                                    <i class="fas fa-circle" style="font-size:0.4rem;"></i>
                                    <span>${n}</span>
                                </li>
                            `).join('')}
                        </ul>

                        <h4 class="etf-card-title" style="margin-top: 24px;"><i class="fas fa-coins"></i> Dividend Payment Notice</h4>
                        <table class="etf-luse-data-table">
                            <thead>
                                <tr>
                                    <th>Company</th>
                                    <th>Period</th>
                                    <th>Amount (${ex.currency})</th>
                                    <th>Record Date</th>
                                    <th>Pay Date</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${dividends.map(d => `
                                    <tr>
                                        <td><strong>${d.company}</strong></td>
                                        <td>${d.period}</td>
                                        <td>${d.amount}</td>
                                        <td>${d.recordDate}</td>
                                        <td>${d.payDate}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div class="etf-luse-tab-content ${currentMarketSubTab === 'macro' ? 'active' : ''}" id="etf-market-sub-macro">
                    <div class="etf-luse-grid-2">
                        <div class="etf-luse-card-box">
                            <h4 class="etf-card-title"><i class="fas fa-percentage"></i> Macroeconomic Stats</h4>
                            <ul class="etf-luse-list">
                                ${macroStats.map(m => `
                                    <li>
                                        <span>${m.label}</span>
                                        <strong>${m.value}</strong>
                                    </li>
                                `).join('')}
                            </ul>
                        </div>
                        <div class="etf-luse-card-box">
                            <h4 class="etf-card-title"><i class="fas fa-dollar-sign"></i> Foreign Exchange</h4>
                            <table class="etf-luse-data-table">
                                <thead>
                                    <tr>
                                        <th>Currency</th>
                                        <th>13 Nov</th>
                                        <th>16 Nov</th>
                                        <th>Change</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${fxRows.map(f => `
                                        <tr>
                                            <td><strong>${f.currency}</strong></td>
                                            <td>${f.nov13}</td>
                                            <td>${f.nov16}</td>
                                            <td>${f.change}</td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>
        `;

        dom.marketDataContainer.querySelectorAll('.etf-luse-nav-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                currentMarketSubTab = btn.dataset.luseTarget;
                renderMarketDataPanel();
            });
        });

        dom.marketDataContainer.querySelectorAll('.etf-market-quick-trade').forEach(btn => {
            btn.addEventListener('click', () => {
                const sym = btn.dataset.symbol;
                let company = ex.companies.find(c => c.ticker === sym);
                if (!company) {
                    company = ex.companies.find(c => c.ticker.startsWith(sym.slice(0, 4))) || ex.companies[0];
                }
                if (company) openTradeModal(ex, company);
            });
        });
    }

    function openTradeModal(exchange, company) {
        activeTrade.exchange = exchange;
        activeTrade.company = company;
        activeTrade.mode = 'buy';

        dom.tradeHeaderTicker.textContent = company.ticker;
        dom.tradeHeaderName.textContent = company.name;
        dom.tradeStatOpen.textContent = Number(company.open).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        dom.tradeStatHigh.textContent = Number(company.high).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        dom.tradeStatLow.textContent = Number(company.low).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        dom.tradeStatVolume.textContent = company.volume;
        dom.tradeStatMktCap.textContent = company.mktCap;
        dom.tradeStatPE.textContent = company.pe;
        dom.tradeAboutText.textContent = company.about;

        dom.tradeSharesInput.value = 0;
        setTradeMode('buy');
        updateTradeCalculation();

        dom.tradeModal.hidden = false;
    }

    function setTradeMode(mode) {
        activeTrade.mode = mode;
        if (mode === 'buy') {
            dom.tradeTabBuy.classList.add('active-buy');
            dom.tradeTabBuy.classList.remove('active-sell');
            dom.tradeTabSell.classList.remove('active-buy', 'active-sell');
            dom.tradeConfirmBtn.classList.remove('sell-mode');
            dom.tradeConfirmBtn.innerHTML = '<i class="fas fa-check"></i> Confirm Buy';
        } else {
            dom.tradeTabSell.classList.add('active-sell');
            dom.tradeTabSell.classList.remove('active-buy');
            dom.tradeTabBuy.classList.remove('active-buy', 'active-sell');
            dom.tradeConfirmBtn.classList.add('sell-mode');
            dom.tradeConfirmBtn.innerHTML = '<i class="fas fa-check"></i> Confirm Sell';
        }
        updateTradeCalculation();
    }

    function updateTradeCalculation() {
        const company = activeTrade.company;
        const exchange = activeTrade.exchange;
        if (!company || !exchange) return;

        const qty = Math.max(0, parseInt(dom.tradeSharesInput.value || '0', 10));
        const priceLocal = company.price;
        const rateToZMW = toZMW[exchange.currency] || 1;

        const subtotalLocal = qty * priceLocal;
        const subtotalZMW = subtotalLocal * rateToZMW;
        const commissionZMW = subtotalZMW * COMMISSION_RATE;
        const totalZMW = subtotalZMW + commissionZMW;

        dom.calcSharePrice.textContent = formatMoney(priceLocal, exchange.currency);
        dom.calcQuantity.textContent = `${qty} shares`;
        dom.calcSubtotal.textContent = formatMoney(subtotalZMW, 'ZMW');
        dom.calcCommission.textContent = formatMoney(commissionZMW, 'ZMW');
        dom.calcTotal.textContent = formatMoney(totalZMW, 'ZMW');
    }

    function openWalletPaymentModal() {
        if (dom.payModalWalletBalance) {
            dom.payModalWalletBalance.textContent = formatMoney(walletBalanceZMW, 'ZMW');
        }
        dom.payModal.hidden = false;
    }

    function setupPayDropdown(dropdownId, triggerId, optionsId, displayId, hiddenInputId, callback) {
        const dropdown = document.getElementById(dropdownId);
        const trigger = document.getElementById(triggerId);
        const optionsList = document.getElementById(optionsId);
        const selectedDisplay = document.getElementById(displayId);
        const hiddenInput = document.getElementById(hiddenInputId);
        if (!dropdown || !trigger || !optionsList || !selectedDisplay || !hiddenInput) return;

        trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            document.querySelectorAll('.etf-pay-dropdown-options').forEach(el => {
                if (el !== optionsList) el.classList.remove('show');
            });
            document.querySelectorAll('.etf-pay-dropdown-trigger').forEach(el => {
                if (el !== trigger) el.classList.remove('active');
            });
            optionsList.classList.toggle('show');
            trigger.classList.toggle('active');
        });

        document.addEventListener('click', (e) => {
            if (!dropdown.contains(e.target)) {
                optionsList.classList.remove('show');
                trigger.classList.remove('active');
            }
        });

        const items = optionsList.querySelectorAll('.etf-pay-dropdown-item');
        items.forEach(item => {
            item.addEventListener('click', () => {
                const value = item.getAttribute('data-value');
                const textEl = item.querySelector('span');
                const text = textEl ? textEl.innerText : value;
                const imgContainer = item.querySelector('.etf-logo-container');

                hiddenInput.value = value;
                selectedDisplay.innerHTML = '';

                if (imgContainer) {
                    const newImgContainer = imgContainer.cloneNode(true);
                    const clonedImg = newImgContainer.querySelector('img');
                    if (clonedImg) clonedImg.removeAttribute('onerror');
                    selectedDisplay.appendChild(newImgContainer);
                }

                const newText = document.createElement('span');
                newText.innerText = text;
                selectedDisplay.appendChild(newText);

                items.forEach(i => i.classList.remove('selected'));
                item.classList.add('selected');

                optionsList.classList.remove('show');
                trigger.classList.remove('active');

                if (callback) callback();
            });
        });
    }

    async function convertCurrency() {
        const amount = parseFloat(dom.amountInput.value);
        const fromCurrency = dom.fromCurrencyInput.value;
        const toCurrency = dom.toCurrencyInput.value;

        if (!amount || amount <= 0) {
            dom.convertedResult.innerText = '';
            dom.conversionRate.innerText = '';
            return;
        }

        if (fromCurrency === toCurrency) {
            dom.convertedResult.innerText = `${amount.toFixed(2)} ${toCurrency}`;
            dom.conversionRate.innerText = '1:1 Exchange Rate';
            return;
        }

        dom.convertedResult.innerText = 'Fetching rate...';

        try {
            const response = await fetch(`https://open.er-api.com/v6/latest/${fromCurrency}`);
            const data = await response.json();
            if (data.result === 'success' && data.rates[toCurrency]) {
                const rate = data.rates[toCurrency];
                const convertedAmount = amount * rate;
                dom.convertedResult.innerText = `${convertedAmount.toFixed(2)} ${toCurrency}`;
                dom.conversionRate.innerText = `1 ${fromCurrency} = ${rate.toFixed(4)} ${toCurrency}`;
            } else {
                throw new Error('Rate unavailable');
            }
        } catch (error) {
            const fromToZMW = toZMW[fromCurrency] || 1;
            const toFromZMW = toZMW[toCurrency] || 1;
            const rate = fromToZMW / toFromZMW;
            const convertedAmount = amount * rate;
            dom.convertedResult.innerText = `${convertedAmount.toFixed(2)} ${toCurrency}`;
            dom.conversionRate.innerText = `1 ${fromCurrency} = ${rate.toFixed(4)} ${toCurrency} (est.)`;
        }
    }

    function bindEvents() {
        if (!dom.modal) return;

        if (dom.closeBtn) {
            dom.closeBtn.addEventListener('click', () => {
                closeSingleMarketDropdown();
                dom.modal.hidden = true;
            });
        }

        dom.modal.addEventListener('click', (e) => {
            if (e.target === dom.modal) {
                closeSingleMarketDropdown();
                dom.modal.hidden = true;
            }
        });

        // Tabs
        dom.tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                const tabName = tab.dataset.etfTab;
                dom.tabs.forEach(t => {
                    t.classList.remove('active');
                    t.setAttribute('aria-selected', 'false');
                });
                tab.classList.add('active');
                tab.setAttribute('aria-selected', 'true');
                dom.singleMarketTrigger.classList.remove('active');
                closeSingleMarketDropdown();

                dom.panels.forEach(p => p.classList.remove('active'));
                const activePanel = document.getElementById('etf-panel-' + tabName);
                if (activePanel) activePanel.classList.add('active');

                if (tabName === 'watchlist') renderWatchlistPanel();
                if (tabName === 'portfolio') renderPortfolioPanel();
            });
        });

        const openPortfolioBtn = dom.modal.querySelector('[data-action="openPortfolio"]');
        if (openPortfolioBtn) {
            openPortfolioBtn.addEventListener('click', () => {
                const portfolioTab = document.querySelector('[data-etf-tab="portfolio"]');
                if (portfolioTab) portfolioTab.click();
            });
        }

        // Single market dropdown trigger
        dom.singleMarketTrigger.addEventListener('click', (e) => {
            e.stopPropagation();
            if (dom.singleMarketDropdown.classList.contains('open')) {
                closeSingleMarketDropdown();
            } else {
                openSingleMarketDropdown();
            }
        });

        // Close dropdown on outside click
        document.addEventListener('click', (e) => {
            if (!dom.singleMarketDropdown.contains(e.target)) closeSingleMarketDropdown();
        });

        // Close on Escape
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && dom.singleMarketDropdown.classList.contains('open')) {
                closeSingleMarketDropdown();
            }
        });

        // Reposition on window resize / orientation change
        window.addEventListener('resize', () => {
            if (dom.singleMarketDropdown.classList.contains('open')) positionSingleMarketMenu();
        });
        window.addEventListener('orientationchange', () => {
            if (dom.singleMarketDropdown.classList.contains('open')) {
                setTimeout(positionSingleMarketMenu, 150);
            }
        });

        // Reposition when modal's internal content scrolls
        if (dom.modal) {
            dom.modal.addEventListener('scroll', () => {
                if (dom.singleMarketDropdown.classList.contains('open')) positionSingleMarketMenu();
            }, true);
        }

        // Search
        dom.searchInput.addEventListener('input', (e) => {
            renderExchangesList(e.target.value);
        });

        // Wallet payment trigger
        if (dom.walletTrigger) {
            dom.walletTrigger.addEventListener('click', openWalletPaymentModal);
            dom.walletTrigger.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openWalletPaymentModal();
                }
            });
        }

        // Trade modal
        dom.tradeTabBuy.addEventListener('click', () => setTradeMode('buy'));
        dom.tradeTabSell.addEventListener('click', () => setTradeMode('sell'));
        dom.tradeSharesInput.addEventListener('input', updateTradeCalculation);
        dom.tradeCloseBtn.addEventListener('click', () => { dom.tradeModal.hidden = true; });
        dom.tradeCancelBtn.addEventListener('click', () => { dom.tradeModal.hidden = true; });
        dom.tradeBackBtn.addEventListener('click', () => { dom.tradeModal.hidden = true; });
        dom.tradeModal.addEventListener('click', (e) => {
            if (e.target === dom.tradeModal) dom.tradeModal.hidden = true;
        });

        dom.tradeConfirmBtn.addEventListener('click', () => {
            const company = activeTrade.company;
            const exchange = activeTrade.exchange;
            if (!company || !exchange) return;

            const qty = parseInt(dom.tradeSharesInput.value || '0', 10);
            if (!qty || qty <= 0) {
                alert('Please enter a valid number of shares.');
                return;
            }

            const rateToZMW = toZMW[exchange.currency] || 1;
            const priceLocal = company.price;
            const subtotalZMW = qty * priceLocal * rateToZMW;
            const commissionZMW = subtotalZMW * COMMISSION_RATE;
            const totalZMW = subtotalZMW + commissionZMW;

            if (activeTrade.mode === 'buy') {
                if (walletBalanceZMW < totalZMW) {
                    alert(`Insufficient wallet balance. Required: ${formatMoney(totalZMW, 'ZMW')}, Available: ${formatMoney(walletBalanceZMW, 'ZMW')}.\n\nUse the Wallet Balance button to Deposit funds.`);
                    return;
                }
                walletBalanceZMW -= totalZMW;

                const existing = getPortfolioHolding(exchange.id, company.ticker);
                if (existing) {
                    const newShares = existing.shares + qty;
                    const newAvg = ((existing.shares * existing.avgPrice) + (qty * priceLocal)) / newShares;
                    existing.shares = newShares;
                    existing.avgPrice = newAvg;
                } else {
                    portfolio.push({
                        exchangeId: exchange.id,
                        ticker: company.ticker,
                        name: company.name,
                        currency: exchange.currency,
                        shares: qty,
                        avgPrice: priceLocal
                    });
                }
                alert(`Bought ${qty} shares of ${company.ticker} for ${formatMoney(totalZMW, 'ZMW')} (incl. 1.5% commission).`);
            } else {
                const existing = getPortfolioHolding(exchange.id, company.ticker);
                if (!existing || existing.shares < qty) {
                    alert(`You do not have enough shares of ${company.ticker} to sell.`);
                    return;
                }
                existing.shares -= qty;
                if (existing.shares === 0) {
                    const idx = portfolio.findIndex(p => p.exchangeId === exchange.id && p.ticker === company.ticker);
                    if (idx >= 0) portfolio.splice(idx, 1);
                }
                const netProceedsZMW = subtotalZMW - commissionZMW;
                walletBalanceZMW += netProceedsZMW;
                alert(`Sold ${qty} shares of ${company.ticker}. Net proceeds: ${formatMoney(netProceedsZMW, 'ZMW')}.`);
            }

            updateCounters();
            renderPortfolioPanel();
            renderExchangesList(dom.searchInput.value);
            dom.tradeModal.hidden = true;
        });

        // Payment modal
        if (dom.payCancelBtn) {
            dom.payCancelBtn.addEventListener('click', () => {
                dom.payModal.hidden = true;
            });
        }

        if (dom.payModal) {
            dom.payModal.addEventListener('click', (e) => {
                if (e.target === dom.payModal) dom.payModal.hidden = true;
            });
        }

        dom.typeBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                dom.typeBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');

                const type = btn.getAttribute('data-type');
                dom.transactionTypeInput.value = type;

                if (type === 'deposit') {
                    dom.providerLabel.innerText = 'Deposit Via';
                    dom.submitBtn.innerText = 'Proceed to Deposit';
                } else if (type === 'withdraw') {
                    dom.providerLabel.innerText = 'Withdraw To';
                    dom.submitBtn.innerText = 'Proceed to Withdraw';
                } else if (type === 'payment') {
                    dom.providerLabel.innerText = 'Payment Method';
                    dom.submitBtn.innerText = 'Proceed to Pay';
                }
            });
        });

        setupPayDropdown('etfFromCurrencyDropdown', 'etfFromCurrencyTrigger', 'etfFromCurrencyOptions', 'etfFromCurrencyDisplay', 'etfSelectedFromCurrency', convertCurrency);
        setupPayDropdown('etfToCurrencyDropdown', 'etfToCurrencyTrigger', 'etfToCurrencyOptions', 'etfToCurrencyDisplay', 'etfSelectedToCurrency', convertCurrency);
        setupPayDropdown('etfPaymentDropdown', 'etfPaymentTrigger', 'etfPaymentOptions', 'etfPaymentDisplay', 'etfSelectedPaymentValue', null);

        dom.amountInput.addEventListener('input', convertCurrency);

        dom.paymentForm.addEventListener('submit', (event) => {
            event.preventDefault();

            const transactionType = dom.transactionTypeInput.value;
            const amount = parseFloat(dom.amountInput.value);
            const fromCurr = dom.fromCurrencyInput.value;
            const selectedMethod = document.getElementById('etfSelectedPaymentValue').value;

            if (!amount || amount <= 0) {
                alert('Please enter a valid amount.');
                return;
            }
            if (!selectedMethod) {
                alert('Please select a provider/method.');
                return;
            }

            let zmwDelta = 0;
            if (transactionType === 'deposit') {
                zmwDelta = fromCurr === 'ZMW' ? amount : amount * (toZMW[fromCurr] || 1);
                walletBalanceZMW += zmwDelta;
                alert(`Deposit of ${formatMoney(zmwDelta, 'ZMW')} via ${selectedMethod.toUpperCase()} added to your wallet.`);
            } else if (transactionType === 'withdraw') {
                zmwDelta = fromCurr === 'ZMW' ? amount : amount * (toZMW[fromCurr] || 1);
                if (walletBalanceZMW < zmwDelta) {
                    alert(`Insufficient wallet balance for withdrawal. Available: ${formatMoney(walletBalanceZMW, 'ZMW')}`);
                    return;
                }
                walletBalanceZMW -= zmwDelta;
                alert(`Withdrawal of ${formatMoney(zmwDelta, 'ZMW')} via ${selectedMethod.toUpperCase()} processed.`);
            } else {
                zmwDelta = fromCurr === 'ZMW' ? amount : amount * (toZMW[fromCurr] || 1);
                if (walletBalanceZMW < zmwDelta) {
                    alert(`Insufficient wallet balance for payment. Required: ${formatMoney(zmwDelta, 'ZMW')}, Available: ${formatMoney(walletBalanceZMW, 'ZMW')}`);
                    return;
                }
                walletBalanceZMW -= zmwDelta;
                alert(`Payment of ${formatMoney(zmwDelta, 'ZMW')} via ${selectedMethod.toUpperCase()} completed.`);
            }

            updateCounters();
            dom.paymentForm.reset();
            document.getElementById('etfFromCurrencyDisplay').innerHTML = '<span style="color:#999;font-weight:normal;">Select</span>';
            document.getElementById('etfToCurrencyDisplay').innerHTML = '<span style="color:#999;font-weight:normal;">Select</span>';
            document.getElementById('etfPaymentDisplay').innerHTML = '<span style="color:#999;font-weight:normal;">-- Select a provider --</span>';
            document.getElementById('etfSelectedPaymentValue').value = '';
            dom.convertedResult.innerText = '';
            dom.conversionRate.innerText = '';
            dom.payModal.hidden = true;
        });
    }

    ETF.init = function () {
        if (!document.getElementById('etfModal')) return;
        cacheDom();
        bindEvents();

        renderSingleMarketMenu();
        updateSingleMarketTrigger(currentMarketDataExchange);
        renderExchangesList();
        renderMarketDataPanel();
        updateCounters();
    };

    ETF.open = function () {
        if (!document.getElementById('etfModal')) return;
        ETF.init();
        document.getElementById('etfModal').hidden = false;
        closeSingleMarketDropdown();
    };

    ETF.close = function () {
        const modal = document.getElementById('etfModal');
        if (modal) modal.hidden = true;
        closeSingleMarketDropdown();
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', ETF.init);
    } else {
        ETF.init();
    }

    window.ZBSEtfHub = ETF;
    window.openETF = function () { ETF.open(); };
})();