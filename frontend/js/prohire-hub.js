/* =========================================================
   PROHIRE HUB — JavaScript Controller (FULLY RESPONSIVE)
   All Locations → full city/town list dropdown
   ========================================================= */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  /* -------------------------------------------------------
     DOM REFERENCES
     ------------------------------------------------------- */
  const modal          = $('prohireModal');
  const closeBtn       = $('prohireCloseBtn');
  const applyModal     = $('prohireApplyModal');
  const applyCloseBtn  = $('prohireApplyCloseBtn');
  const applyCancelBtn = $('prohireApplyCancelBtn');
  const becomeProBtn   = $('prohireBecomeProBtn');

  const searchInput    = $('prohireSearch');
  const searchSubmit   = $('prohireSearchSubmitBtn');
  const addBtn         = $('prohireAddBtn');
  const addMenu        = $('prohireAddMenu');
  const filtersBtn     = $('prohireFiltersBtn');
  const filtersMenu    = $('prohireFiltersMenu');

  const catBar         = $('prohireCatBar');
  const grid           = $('prohireGrid');
  const emptyState     = $('prohireEmpty');
  const resultCount    = $('prohireResultCount');

  const locationSelect = $('prohireLocationSelect');
  const sortSelect     = $('prohireSortSelect');
  const categorySelect = $('prohireCategorySelect');

  const filterAllLocations  = $('prohireFilterAllLocations');
  const filterUseMyLocation = $('prohireFilterUseMyLocation');
  const filterTopRated      = $('prohireFilterTopRated');
  const filterAllCategories = $('prohireFilterAllCategories');

  const vehiclesSection = $('prohireVehiclesSection');
  const vehiclesGrid    = $('prohireVehiclesGrid');
  const occasionBar     = $('prohireOccasionBar');

  const applyForm       = $('prohireApplyForm');
  const applyProgress   = $('applyProgressBar');
  const applyStatusMsg  = $('applyStatusMessage');
  const applySubmitBtn  = $('prohireApplySubmitBtn');

  /* -------------------------------------------------------
     CITY / TOWN DATABASE
     Grouped by country so "All Locations" can show a full list
     ------------------------------------------------------- */
  const CITIES = [
    // Kenya
    { key: 'nairobi',      label: 'Nairobi, Kenya',        lat: -1.2921,  lon: 36.8219 },
    { key: 'mombasa',      label: 'Mombasa, Kenya',        lat: -4.0435,  lon: 39.6682 },
    { key: 'kisumu',       label: 'Kisumu, Kenya',         lat: -0.0917,  lon: 34.7680 },
    { key: 'nakuru',       label: 'Nakuru, Kenya',         lat: -0.3031,  lon: 36.0800 },
    { key: 'eldoret',      label: 'Eldoret, Kenya',        lat: 0.5143,   lon: 35.2698 },
    { key: 'thika',        label: 'Thika, Kenya',          lat: -1.0333,  lon: 37.0693 },
    // Tanzania
    { key: 'dar-es-salaam',label: 'Dar es Salaam, Tanzania', lat: -6.7924, lon: 39.2083 },
    { key: 'arusha',       label: 'Arusha, Tanzania',      lat: -3.3869,  lon: 36.6830 },
    { key: 'dodoma',       label: 'Dodoma, Tanzania',      lat: -6.1630,  lon: 35.7516 },
    { key: 'mwanza',       label: 'Mwanza, Tanzania',      lat: -2.5164,  lon: 32.9175 },
    { key: 'zanzibar',     label: 'Zanzibar, Tanzania',    lat: -6.1659,  lon: 39.2026 },
    // Uganda
    { key: 'kampala',      label: 'Kampala, Uganda',       lat: 0.3476,   lon: 32.5825 },
    { key: 'entebbe',      label: 'Entebbe, Uganda',       lat: 0.0512,   lon: 32.4637 },
    { key: 'gulu',         label: 'Gulu, Uganda',          lat: 2.7746,   lon: 32.2990 },
    // Rwanda
    { key: 'kigali',       label: 'Kigali, Rwanda',        lat: -1.9441,  lon: 30.0619 },
    { key: 'butare',       label: 'Butare, Rwanda',        lat: -2.5967,  lon: 29.7394 },
    // Zambia
    { key: 'lusaka',       label: 'Lusaka, Zambia',        lat: -15.3875, lon: 28.3228 },
    { key: 'kitwe',        label: 'Kitwe, Zambia',         lat: -12.8024, lon: 28.2132 },
    { key: 'ndola',        label: 'Ndola, Zambia',         lat: -12.9587, lon: 28.6366 },
    { key: 'kabwe',        label: 'Kabwe, Zambia',         lat: -14.4469, lon: 28.4464 },
    { key: 'chingola',     label: 'Chingola, Zambia',      lat: -12.5289, lon: 27.8839 },
    { key: 'solwezi',      label: 'Solwezi, Zambia',       lat: -12.1688, lon: 26.3894 },
    { key: 'livingstone',  label: 'Livingstone, Zambia',   lat: -17.8419, lon: 25.8544 },
    { key: 'chipata',      label: 'Chipata, Zambia',       lat: -13.6333, lon: 32.6500 },
    { key: 'mongu',        label: 'Mongu, Zambia',         lat: -15.2500, lon: 23.1333 },
    { key: 'kasama',       label: 'Kasama, Zambia',        lat: -10.2129, lon: 31.1808 },
    { key: 'choma',        label: 'Choma, Zambia',         lat: -16.8089, lon: 26.9875 },
    { key: 'mazabuka',     label: 'Mazabuka, Zambia',      lat: -15.8563, lon: 27.7481 },
    // Zimbabwe
    { key: 'harare',       label: 'Harare, Zimbabwe',      lat: -17.8252, lon: 31.0335 },
    { key: 'bulawayo',     label: 'Bulawayo, Zimbabwe',    lat: -20.1539, lon: 28.5799 },
    { key: 'mutare',       label: 'Mutare, Zimbabwe',      lat: -18.9707, lon: 32.6709 },
    { key: 'gweru',        label: 'Gweru, Zimbabwe',       lat: -19.4500, lon: 29.8167 },
    // Malawi
    { key: 'lilongwe',     label: 'Lilongwe, Malawi',      lat: -13.9626, lon: 33.7741 },
    { key: 'blantyre',     label: 'Blantyre, Malawi',      lat: -15.7861, lon: 35.0058 },
    { key: 'mzuzu',        label: 'Mzuzu, Malawi',         lat: -11.4656, lon: 34.0211 },
    // Mozambique
    { key: 'maputo',       label: 'Maputo, Mozambique',    lat: -25.9692, lon: 32.5732 },
    { key: 'beira',        label: 'Beira, Mozambique',     lat: -19.8436, lon: 34.8389 },
    { key: 'nampula',      label: 'Nampula, Mozambique',   lat: -15.1165, lon: 39.2666 },
    // South Africa
    { key: 'johannesburg', label: 'Johannesburg, South Africa', lat: -26.2041, lon: 28.0473 },
    { key: 'capetown',     label: 'Cape Town, South Africa',    lat: -33.9249, lon: 18.4241 },
    { key: 'durban',       label: 'Durban, South Africa',       lat: -29.8587, lon: 31.0218 },
    { key: 'pretoria',     label: 'Pretoria, South Africa',     lat: -25.7479, lon: 28.2293 },
    { key: 'portelizabeth',label: 'Port Elizabeth, South Africa', lat: -33.9608, lon: 25.6022 },
    { key: 'bloemfontein', label: 'Bloemfontein, South Africa', lat: -29.0852, lon: 26.1596 },
    // Botswana
    { key: 'gaborone',     label: 'Gaborone, Botswana',    lat: -24.6282, lon: 25.9231 },
    { key: 'francistown',  label: 'Francistown, Botswana', lat: -21.1670, lon: 27.5000 },
    { key: 'maun',         label: 'Maun, Botswana',        lat: -19.9833, lon: 23.4167 },
    // Namibia
    { key: 'windhoek',     label: 'Windhoek, Namibia',     lat: -22.5609, lon: 17.0658 },
    { key: 'swakopmund',   label: 'Swakopmund, Namibia',   lat: -22.6792, lon: 14.5272 },
    { key: 'walvisbay',    label: 'Walvis Bay, Namibia',   lat: -22.9575, lon: 14.5053 },
    // Eswatini / Lesotho
    { key: 'mbabane',      label: 'Mbabane, Eswatini',     lat: -26.3054, lon: 31.1367 },
    { key: 'maseru',       label: 'Maseru, Lesotho',       lat: -29.3151, lon: 27.4869 },
    // Nigeria
    { key: 'lagos',        label: 'Lagos, Nigeria',        lat: 6.5244,   lon: 3.3792 },
    { key: 'abuja',        label: 'Abuja, Nigeria',        lat: 9.0765,   lon: 7.3986 },
    { key: 'kano',         label: 'Kano, Nigeria',         lat: 12.0022,  lon: 8.5920 },
    { key: 'ibadan',       label: 'Ibadan, Nigeria',       lat: 7.3775,   lon: 3.9470 },
    { key: 'port-harcourt',label: 'Port Harcourt, Nigeria',lat: 4.8156,   lon: 7.0498 },
    // Ghana
    { key: 'accra',        label: 'Accra, Ghana',          lat: 5.6037,   lon: -0.1870 },
    { key: 'kumasi',       label: 'Kumasi, Ghana',         lat: 6.6885,   lon: -1.6244 },
    { key: 'tamale',       label: 'Tamale, Ghana',         lat: 9.4008,   lon: -0.8393 },
    // Senegal / West Africa
    { key: 'dakar',        label: 'Dakar, Senegal',        lat: 14.7167,  lon: -17.4677 },
    { key: 'abidjan',      label: 'Abidjan, Ivory Coast',  lat: 5.3600,   lon: -4.0083 },
    { key: 'bamako',       label: 'Bamako, Mali',          lat: 12.6392,  lon: -8.0029 },
    // Ethiopia / East
    { key: 'addis-ababa',  label: 'Addis Ababa, Ethiopia', lat: 9.0300,   lon: 38.7400 },
    { key: 'kigali2',      label: 'Kigali, Rwanda',        lat: -1.9441,  lon: 30.0619 },
    // North Africa
    { key: 'cairo',        label: 'Cairo, Egypt',          lat: 30.0444,  lon: 31.2357 },
    { key: 'alexandria',   label: 'Alexandria, Egypt',     lat: 31.2001,  lon: 29.9187 },
    { key: 'casablanca',   label: 'Casablanca, Morocco',   lat: 33.5731,  lon: -7.5898 },
    { key: 'marrakesh',    label: 'Marrakesh, Morocco',    lat: 31.6295,  lon: -7.9811 },
    { key: 'tunis',        label: 'Tunis, Tunisia',        lat: 36.8065,  lon: 10.1815 },
    // Middle East
    { key: 'dubai',        label: 'Dubai, UAE',            lat: 25.2048,  lon: 55.2708 },
    { key: 'abudhabi',     label: 'Abu Dhabi, UAE',        lat: 24.4539,  lon: 54.3773 },
    { key: 'riyadh',       label: 'Riyadh, Saudi Arabia',  lat: 24.7136,  lon: 46.6753 },
    { key: 'jeddah',       label: 'Jeddah, Saudi Arabia',  lat: 21.4858,  lon: 39.1925 },
    { key: 'doha',         label: 'Doha, Qatar',           lat: 25.2854,  lon: 51.5310 },
    // Europe
    { key: 'london',       label: 'London, UK',            lat: 51.5074,  lon: -0.1278 },
    { key: 'manchester',   label: 'Manchester, UK',        lat: 53.4808,  lon: -2.2426 },
    { key: 'paris',        label: 'Paris, France',         lat: 48.8566,  lon: 2.3522 },
    { key: 'berlin',       label: 'Berlin, Germany',       lat: 52.5200,  lon: 13.4050 },
    { key: 'madrid',       label: 'Madrid, Spain',         lat: 40.4168,  lon: -3.7038 },
    { key: 'rome',         label: 'Rome, Italy',           lat: 41.9028,  lon: 12.4964 },
    // North America
    { key: 'newyork',      label: 'New York, USA',         lat: 40.7128,  lon: -74.0060 },
    { key: 'losangeles',   label: 'Los Angeles, USA',      lat: 34.0522,  lon: -118.2437 },
    { key: 'chicago',      label: 'Chicago, USA',          lat: 41.8781,  lon: -87.6298 },
    { key: 'houston',      label: 'Houston, USA',          lat: 29.7604,  lon: -95.3698 },
    { key: 'toronto',      label: 'Toronto, Canada',       lat: 43.6532,  lon: -79.3832 },
    { key: 'vancouver',    label: 'Vancouver, Canada',     lat: 49.2827,  lon: -123.1207 },
    // Asia / Oceania
    { key: 'mumbai',       label: 'Mumbai, India',         lat: 19.0760,  lon: 72.8777 },
    { key: 'delhi',        label: 'Delhi, India',          lat: 28.6139,  lon: 77.2090 },
    { key: 'bangalore',    label: 'Bangalore, India',      lat: 12.9716,  lon: 77.5946 },
    { key: 'singapore',    label: 'Singapore',             lat: 1.3521,   lon: 103.8198 },
    { key: 'sydney',       label: 'Sydney, Australia',     lat: -33.8688, lon: 151.2093 },
    { key: 'melbourne',    label: 'Melbourne, Australia',  lat: -37.8136, lon: 144.9631 },
  ];

  /* -------------------------------------------------------
     DATA — PROS (each pro assigned to a city key)
     ------------------------------------------------------- */
  const PROS = [
    { id: 1,  name: 'Dr. Amina Okonkwo',   category: 'doctor',        spec: 'General Practitioner',      rating: 4.9, reviews: 132, distance: 2.1, price: 45,  experience: 12, quals: ['MBBS','MD'],               location: 'nairobi',     initials: 'AO' },
    { id: 2,  name: 'Dr. James Mwangi',    category: 'doctor',        spec: 'Cardiologist',              rating: 4.8, reviews: 98,  distance: 5.4, price: 80,  experience: 15, quals: ['MBBS','Cardiology'],       location: 'nairobi',     initials: 'JM' },
    { id: 3,  name: 'Dr. Sarah Chen',      category: 'doctor',        spec: 'Pediatrician',              rating: 4.7, reviews: 76,  distance: 3.8, price: 60,  experience: 8,  quals: ['MBBS','Pediatrics'],       location: 'london',      initials: 'SC' },
    { id: 4,  name: 'Nurse Grace Banda',   category: 'nurse',         spec: 'Registered Nurse',          rating: 4.9, reviews: 210, distance: 1.2, price: 25,  experience: 10, quals: ['RN','BSc Nursing'],        location: 'lusaka',      initials: 'GB' },
    { id: 5,  name: 'Nurse Peter Ndlovu',  category: 'nurse',         spec: 'ICU Nurse',                 rating: 4.6, reviews: 64,  distance: 4.5, price: 30,  experience: 6,  quals: ['RN','ICU Cert'],           location: 'harare',      initials: 'PN' },
    { id: 6,  name: 'Mike Phiri',          category: 'electrician',   spec: 'Certified Electrician',     rating: 4.7, reviews: 88,  distance: 6.2, price: 35,  experience: 9,  quals: ['Trade Cert','Licensed'],   location: 'lusaka',      initials: 'MP' },
    { id: 7,  name: 'David Okafor',        category: 'electrician',   spec: 'Industrial Electrician',    rating: 4.5, reviews: 42,  distance: 8.1, price: 40,  experience: 11, quals: ['Trade Cert'],              location: 'lagos',       initials: 'DO' },
    { id: 8,  name: 'John Kamau',          category: 'mechanic',      spec: 'Auto Mechanic',             rating: 4.8, reviews: 156, distance: 3.0, price: 30,  experience: 14, quals: ['Trade Cert','Diagnostics'],location: 'nairobi',     initials: 'JK' },
    { id: 9,  name: 'Tendai Moyo',         category: 'mechanic',      spec: 'Diesel Mechanic',           rating: 4.4, reviews: 37,  distance: 7.3, price: 28,  experience: 7,  quals: ['Trade Cert'],              location: 'bulawayo',    initials: 'TM' },
    { id: 10, name: 'Mary Wanjiku',        category: 'cleaner',       spec: 'Deep Cleaning Specialist',  rating: 4.9, reviews: 203, distance: 1.8, price: 15,  experience: 5,  quals: ['Certified'],               location: 'nairobi',     initials: 'MW' },
    { id: 11, name: 'Grace Tembo',         category: 'cleaner',       spec: 'Domestic Cleaner',          rating: 4.6, reviews: 71,  distance: 2.9, price: 12,  experience: 4,  quals: ['Training Cert'],           location: 'lusaka',      initials: 'GT' },
    { id: 12, name: 'Samuel Osei',         category: 'plumber',       spec: 'Master Plumber',            rating: 4.8, reviews: 118, distance: 4.1, price: 38,  experience: 16, quals: ['Master Plumber'],          location: 'accra',       initials: 'SO' },
    { id: 13, name: 'Daniel Mutua',        category: 'plumber',       spec: 'Emergency Plumber',         rating: 4.5, reviews: 53,  distance: 5.7, price: 32,  experience: 6,  quals: ['Certified'],               location: 'mombasa',     initials: 'DM' },
    { id: 14, name: 'Kofi Mensah',         category: 'barber',        spec: 'Master Barber',             rating: 4.9, reviews: 312, distance: 0.8, price: 20,  experience: 8,  quals: ['Master Barber'],           location: 'accra',       initials: 'KM' },
    { id: 15, name: 'Brian Otieno',        category: 'barber',        spec: 'Fade Specialist',           rating: 4.7, reviews: 145, distance: 3.3, price: 18,  experience: 5,  quals: ['Certified'],               location: 'nairobi',     initials: 'BO' },
    { id: 16, name: 'Fatima Diallo',       category: 'hairdresser',   spec: 'Braiding & Weaves',         rating: 4.8, reviews: 189, distance: 2.5, price: 35,  experience: 10, quals: ['Certified'],               location: 'dakar',       initials: 'FD' },
    { id: 17, name: 'Linda Nkosi',         category: 'cosmetologist', spec: 'Skincare & Makeup',         rating: 4.9, reviews: 98,  distance: 1.9, price: 40,  experience: 7,  quals: ['CIDESCO'],                 location: 'johannesburg',initials: 'LN' },
    { id: 18, name: 'Joseph Banda',        category: 'bricklayer',    spec: 'Bricklaying & Masonry',     rating: 4.6, reviews: 62,  distance: 9.2, price: 25,  experience: 12, quals: ['Trade Cert'],              location: 'lusaka',      initials: 'JB' },
    { id: 19, name: 'Peter Nyathi',        category: 'carpenter',     spec: 'Custom Furniture',          rating: 4.8, reviews: 104, distance: 6.8, price: 30,  experience: 15, quals: ['Master Carpenter'],        location: 'bulawayo',    initials: 'PN' },
    { id: 20, name: 'Isaac Mwale',         category: 'driver',        spec: 'Personal Driver',           rating: 4.7, reviews: 87,  distance: 3.6, price: 22,  experience: 9,  quals: ['Class C License'],         location: 'lusaka',      initials: 'IM' },
    { id: 21, name: 'Emmanuel Kariuki',    category: 'security',      spec: 'Security Guard',            rating: 4.5, reviews: 45,  distance: 4.9, price: 18,  experience: 6,  quals: ['Certified'],               location: 'nairobi',     initials: 'EK' },
    { id: 22, name: 'Luxury Rides Ltd',    category: 'vehicles',      spec: 'Luxury Vehicle Hire',       rating: 4.9, reviews: 167, distance: 2.0, price: 150, experience: 8,  quals: ['Licensed'],                location: 'nairobi',     initials: 'LR' },
    { id: 23, name: 'Alice Mumba',         category: 'other',         spec: 'Event Planner',             rating: 4.8, reviews: 76,  distance: 5.1, price: 55,  experience: 7,  quals: ['Certified'],               location: 'lusaka',      initials: 'AM' },
    // extra spread across more towns to make the city filter useful
    { id: 24, name: 'Dr. Tunde Adebayo',   category: 'doctor',        spec: 'Dermatologist',             rating: 4.7, reviews: 54,  distance: 4.2, price: 70,  experience: 10, quals: ['MBBS','Dermatology'],      location: 'lagos',       initials: 'TA' },
    { id: 25, name: 'Nurse Chipo Dube',    category: 'nurse',         spec: 'Pediatric Nurse',           rating: 4.8, reviews: 91,  distance: 2.3, price: 28,  experience: 7,  quals: ['RN','Pediatrics'],         location: 'bulawayo',    initials: 'CD' },
    { id: 26, name: 'Peter Otieno',        category: 'electrician',   spec: 'Solar Installer',           rating: 4.6, reviews: 47,  distance: 5.0, price: 42,  experience: 6,  quals: ['Solar Cert'],              location: 'kisumu',      initials: 'PO' },
    { id: 27, name: 'Aisha Mohamed',       category: 'cleaner',       spec: 'Office Cleaning',           rating: 4.7, reviews: 63,  distance: 3.1, price: 16,  experience: 5,  quals: ['Certified'],               location: 'mombasa',     initials: 'AM' },
    { id: 28, name: 'Joseph Kariuki',      category: 'plumber',       spec: 'Pipe Fitter',               rating: 4.5, reviews: 39,  distance: 6.4, price: 30,  experience: 8,  quals: ['Trade Cert'],              location: 'nakuru',      initials: 'JK' },
    { id: 29, name: 'Michael Adeyemi',     category: 'mechanic',      spec: 'Auto Electrician',          rating: 4.8, reviews: 112, distance: 4.8, price: 33,  experience: 11, quals: ['Trade Cert'],              location: 'abuja',       initials: 'MA' },
    { id: 30, name: 'Grace Mwangi',        category: 'hairdresser',   spec: 'Natural Hair Stylist',      rating: 4.9, reviews: 156, distance: 1.6, price: 38,  experience: 9,  quals: ['Certified'],               location: 'nairobi',     initials: 'GM' },
    { id: 31, name: 'David Nkosi',         category: 'carpenter',     spec: 'Kitchen Cabinets',          rating: 4.7, reviews: 74,  distance: 7.2, price: 34,  experience: 13, quals: ['Master Carpenter'],        location: 'johannesburg',initials: 'DN' },
    { id: 32, name: 'Thabo Molefe',        category: 'barber',        spec: 'Beard Specialist',          rating: 4.6, reviews: 58,  distance: 2.0, price: 22,  experience: 6,  quals: ['Certified'],               location: 'gaborone',    initials: 'TM' },
  ];

  const VEHICLES = [
    { id: 1, name: 'Mercedes-Benz S-Class', capacity: 4,  price: 250, occasions: ['wedding','vip','corporate'], location: 'Nairobi, Kenya',      icon: 'fa-car-side' },
    { id: 2, name: 'Toyota Land Cruiser',   capacity: 7,  price: 180, occasions: ['safari','airport','funeral'], location: 'Nairobi, Kenya',      icon: 'fa-truck' },
    { id: 3, name: 'Range Rover Sport',     capacity: 5,  price: 220, occasions: ['wedding','vip','events'],     location: 'Lusaka, Zambia',      icon: 'fa-car' },
    { id: 4, name: 'Toyota Hiace Van',      capacity: 14, price: 120, occasions: ['airport','events','corporate'],location: 'Lusaka, Zambia',    icon: 'fa-van-shuttle' },
    { id: 5, name: 'BMW 7 Series',          capacity: 4,  price: 300, occasions: ['wedding','vip','corporate'], location: 'Johannesburg, SA',    icon: 'fa-car-side' },
    { id: 6, name: 'Safari Jeep 4x4',       capacity: 6,  price: 200, occasions: ['safari','selfdrive'],        location: 'Arusha, Tanzania',    icon: 'fa-truck' },
    { id: 7, name: 'Rolls-Royce Phantom',   capacity: 4,  price: 500, occasions: ['wedding','vip'],             location: 'Dubai, UAE',          icon: 'fa-car-side' },
    { id: 8, name: 'Toyota Camry',          capacity: 5,  price: 90,  occasions: ['airport','corporate','selfdrive'],location: 'Mombasa, Kenya', icon: 'fa-car' },
  ];

  /* -------------------------------------------------------
     STATE
     ------------------------------------------------------- */
  const state = {
    search: '',
    category: '',
    location: '',
    sort: 'rating',
    occasion: '',
    userCoords: null,
  };

  /* -------------------------------------------------------
     UTILITIES
     ------------------------------------------------------- */
  function debounce(fn, delay) {
    let t = null;
    return function (...args) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  function escapeHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  function formatDistance(km) {
    if (km == null) return '';
    return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
  }

  function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 +
              Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function setDropdown(el, open) {
    if (el) el.hidden = !open;
  }

  function closeAllDropdowns() {
    setDropdown(addMenu, false);
    setDropdown(filtersMenu, false);
    const locPanel = $('prohireLocationPanel');
    if (locPanel) setDropdown(locPanel, false);
  }

  /* -------------------------------------------------------
     BUILD LOCATION SELECT — populate the hidden <select>
     with every city/town so "All Locations" can filter them
     ------------------------------------------------------- */
  function populateLocationSelect() {
    if (!locationSelect) return;
    locationSelect.innerHTML = '<option value="">All locations</option>' +
      CITIES.map(c => `<option value="${c.key}">${escapeHtml(c.label)}</option>`).join('');
  }

  /* -------------------------------------------------------
     BUILD LOCATION DROPDOWN PANEL
     Creates a scrollable, searchable list of cities grouped
     by country. Inserted right under the "All Locations" row.
     ------------------------------------------------------- */
  function buildLocationPanel() {
    const panel = document.createElement('div');
    panel.className = 'prohire-location-panel';
    panel.id = 'prohireLocationPanel';
    panel.hidden = true;
    panel.innerHTML = `
      <div class="prohire-location-search">
        <i class="fas fa-search"></i>
        <input type="text" id="prohireLocationSearch" placeholder="Search city or country..." />
      </div>
      <div class="prohire-location-list" id="prohireLocationList"></div>
    `;

    // Insert after the All Locations button
    if (filterAllLocations && filterAllLocations.parentNode) {
      filterAllLocations.parentNode.insertBefore(panel, filterAllLocations.nextSibling);
    }

    renderLocationList('');
    return panel;
  }

  function renderLocationList(query) {
    const listEl = $('prohireLocationList');
    if (!listEl) return;
    const q = (query || '').toLowerCase().trim();

    const filtered = CITIES.filter(c =>
      !q || c.label.toLowerCase().includes(q) || c.key.includes(q)
    );

    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="prohire-loc-empty">No matching cities.</div>';
      return;
    }

    listEl.innerHTML = filtered.map(c => `
      <button type="button" class="prohire-loc-item" data-loc="${c.key}">
        <i class="fas fa-map-marker-alt"></i>
        <span>${escapeHtml(c.label)}</span>
      </button>
    `).join('');

    listEl.querySelectorAll('.prohire-loc-item').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const key = btn.dataset.loc;
        applyLocation(key);
      });
    });
  }

  function applyLocation(key) {
    state.location = key;
    state.userCoords = null;
    if (locationSelect) locationSelect.value = key;

    const panel = $('prohireLocationPanel');
    if (panel) setDropdown(panel, false);

    // update All Locations row label
    if (filterAllLocations) {
      const city = CITIES.find(c => c.key === key);
      filterAllLocations.innerHTML = city
        ? `<i class="fas fa-map-marker-alt"></i> ${escapeHtml(city.label)}`
        : `<i class="fas fa-map-marker-alt"></i> All Locations`;
    }

    renderPros();
    setDropdown(filtersMenu, false);
  }

  /* -------------------------------------------------------
     FILTER + SORT LOGIC
     ------------------------------------------------------- */
  function getFilteredPros() {
    let list = PROS.slice();

    if (state.search) {
      const q = state.search.toLowerCase();
      list = list.filter(p =>
        p.name.toLowerCase().includes(q) ||
        p.spec.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    }

    if (state.category) list = list.filter(p => p.category === state.category);
    if (state.location) list = list.filter(p => p.location === state.location);

    // Compute distance from user's location if available
    if (state.userCoords) {
      list = list.map(p => {
        const city = CITIES.find(c => c.key === p.location);
        if (city) {
          return { ...p, distance: haversine(state.userCoords.lat, state.userCoords.lon, city.lat, city.lon) };
        }
        return p;
      });
    }

    switch (state.sort) {
      case 'rating':     list.sort((a, b) => b.rating - a.rating); break;
      case 'price-low':  list.sort((a, b) => a.price - b.price); break;
      case 'price-high': list.sort((a, b) => b.price - a.price); break;
      case 'experience': list.sort((a, b) => b.experience - a.experience); break;
      case 'distance':   list.sort((a, b) => a.distance - b.distance); break;
      default:           list.sort((a, b) => b.rating - a.rating);
    }

    return list;
  }

  /* -------------------------------------------------------
     RENDER PROS
     ------------------------------------------------------- */
  function renderPros() {
    if (!grid) return;
    const list = getFilteredPros();

    if (resultCount) resultCount.textContent = list.length;

    if (list.length === 0) {
      grid.innerHTML = '';
      if (emptyState) emptyState.hidden = false;
      updateFiltersBtnLabel();
      return;
    }
    if (emptyState) emptyState.hidden = true;

    grid.innerHTML = list.map(pro => {
      const qualsHtml = (pro.quals || []).slice(0, 3).map(q =>
        `<span class="prohire-qual"><i class="fas fa-check-circle"></i> ${escapeHtml(q)}</span>`
      ).join('');

      const moreQuals = (pro.quals || []).length > 3
        ? `<span class="prohire-qual prohire-qual-more">+${pro.quals.length - 3}</span>`
        : '';

      const stars = Array.from({ length: 5 }, (_, i) => {
        if (i < Math.floor(pro.rating)) return '<i class="fas fa-star"></i>';
        if (i < pro.rating) return '<i class="fas fa-star-half-alt"></i>';
        return '<i class="far fa-star"></i>';
      }).join('');

      return `
        <div class="prohire-card" data-id="${pro.id}">
          <div class="prohire-card-top">
            <div class="prohire-avatar">${escapeHtml(pro.initials || pro.name.slice(0, 2).toUpperCase())}</div>
            <div style="flex:1;min-width:0;">
              <div class="prohire-card-name">${escapeHtml(pro.name)}</div>
              <div class="prohire-card-spec"><i class="fas fa-briefcase"></i> ${escapeHtml(pro.spec)}</div>
            </div>
          </div>
          <div class="prohire-card-rating">
            ${stars}
            <span>${pro.rating.toFixed(1)}</span>
            <span class="reviews">(${pro.reviews} reviews)</span>
            <span class="prohire-dist"><i class="fas fa-map-marker-alt"></i> ${formatDistance(pro.distance)}</span>
          </div>
          <div class="prohire-quals">
            <div class="prohire-quals-title"><i class="fas fa-certificate"></i> Verified qualifications</div>
            <div class="prohire-qual-list">${qualsHtml}${moreQuals}</div>
          </div>
          <div class="prohire-card-footer">
            <div class="prohire-price">$${pro.price}<small>/hr</small></div>
            <button class="prohire-hire-btn" type="button" data-hire="${pro.id}">
              <i class="fas fa-handshake"></i> Hire
            </button>
          </div>
        </div>`;
    }).join('');

    grid.querySelectorAll('[data-hire]').forEach(btn => {
      btn.addEventListener('click', () => {
        const proId = parseInt(btn.dataset.hire, 10);
        const pro = PROS.find(p => p.id === proId);
        if (pro) alert(`Hire request sent to ${pro.name}. They will contact you shortly.`);
      });
    });

    updateFiltersBtnLabel();
  }

  /* -------------------------------------------------------
     RENDER VEHICLES
     ------------------------------------------------------- */
  function renderVehicles() {
    if (!vehiclesGrid) return;
    let list = VEHICLES.slice();
    if (state.occasion) list = list.filter(v => v.occasions.includes(state.occasion));

    if (list.length === 0) {
      vehiclesGrid.innerHTML = '<p style="text-align:center;color:#7c8ba0;font-size:0.85rem;padding:20px;">No vehicles match this occasion.</p>';
      return;
    }

    vehiclesGrid.innerHTML = list.map(v => {
      const occBadges = v.occasions.map(o =>
        `<span class="prohire-occ-badge">${escapeHtml(o)}</span>`
      ).join('');

      return `
        <div class="prohire-vehicle-card" data-vid="${v.id}">
          <div class="prohire-vehicle-hero">
            <i class="fas ${v.icon || 'fa-car'}"></i>
            <span class="prohire-vehicle-cap"><i class="fas fa-user-friends"></i> ${v.capacity} seats</span>
          </div>
          <div class="prohire-vehicle-body">
            <div class="prohire-vehicle-name">${escapeHtml(v.name)}</div>
            <div class="prohire-vehicle-loc"><i class="fas fa-map-marker-alt"></i> ${escapeHtml(v.location)}</div>
            <div class="prohire-vehicle-occs">${occBadges}</div>
            <div class="prohire-vehicle-footer">
              <div class="prohire-vehicle-price">$${v.price}<small>/day</small></div>
              <button class="prohire-hire-btn" type="button" data-vhire="${v.id}">
                <i class="fas fa-key"></i> Book
              </button>
            </div>
          </div>
        </div>`;
    }).join('');

    vehiclesGrid.querySelectorAll('[data-vhire]').forEach(btn => {
      btn.addEventListener('click', () => {
        const vid = parseInt(btn.dataset.vhire, 10);
        const vehicle = VEHICLES.find(v => v.id === vid);
        if (vehicle) alert(`Booking request sent for ${vehicle.name}. You will receive a confirmation shortly.`);
      });
    });
  }

  /* -------------------------------------------------------
     FILTERS BUTTON LABEL
     ------------------------------------------------------- */
  function updateFiltersBtnLabel() {
    if (!filtersBtn) return;
    let count = 0;
    if (state.location) count++;
    if (state.userCoords) count++;
    if (state.sort !== 'rating') count++;
    if (state.category) count++;

    if (count > 0) {
      filtersBtn.innerHTML = `<i class="fas fa-sliders-h"></i> Filters <span style="background:#1e6bff;color:#fff;border-radius:12px;padding:1px 7px;font-size:0.7rem;margin-left:4px;">${count}</span>`;
      filtersBtn.style.borderColor = '#1e6bff';
      filtersBtn.style.color = '#1e6bff';
    } else {
      filtersBtn.innerHTML = `<i class="fas fa-sliders-h"></i> Filters`;
      filtersBtn.style.borderColor = '';
      filtersBtn.style.color = '';
    }
  }

  /* -------------------------------------------------------
     CATEGORY & OCCASION CHIPS
     ------------------------------------------------------- */
  function initCategoryChips() {
    if (!catBar) return;
    catBar.querySelectorAll('.prohire-cat-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        catBar.querySelectorAll('.prohire-cat-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        state.category = chip.dataset.cat || '';
        if (categorySelect) categorySelect.value = state.category;

        if (state.category === 'vehicles') {
          vehiclesSection.style.display = '';
          if (vehiclesGrid.children.length === 0) renderVehicles();
        } else {
          vehiclesSection.style.display = state.category === '' ? '' : 'none';
        }

        renderPros();
      });
    });
  }

  function initOccasionChips() {
    if (!occasionBar) return;
    occasionBar.querySelectorAll('.prohire-occasion-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        occasionBar.querySelectorAll('.prohire-occasion-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        state.occasion = chip.dataset.occasion || '';
        renderVehicles();
      });
    });
  }

  /* -------------------------------------------------------
     SEARCH
     ------------------------------------------------------- */
  function initSearch() {
    if (!searchInput) return;
    const debouncedSearch = debounce(() => {
      state.search = searchInput.value.trim();
      renderPros();
    }, 250);

    searchInput.addEventListener('input', debouncedSearch);

    if (searchSubmit) {
      searchSubmit.addEventListener('click', () => {
        state.search = searchInput.value.trim();
        renderPros();
      });
    }

    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        state.search = searchInput.value.trim();
        renderPros();
      }
    });
  }

  /* -------------------------------------------------------
     FILTERS — ALL BUTTONS FULLY WIRED
     ------------------------------------------------------- */
  function initFilters() {
    populateLocationSelect();
    const locationPanel = buildLocationPanel();

    /* Toggle filters menu */
    if (filtersBtn) {
      filtersBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = !filtersMenu.hidden;
        closeAllDropdowns();
        setDropdown(filtersMenu, !isOpen);
      });
    }

    /* 1. ALL LOCATIONS — opens the city/town panel */
    if (filterAllLocations) {
      filterAllLocations.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = !locationPanel.hidden;
        // reset label to show current selection
        if (state.location) {
          const city = CITIES.find(c => c.key === state.location);
          if (city) filterAllLocations.innerHTML = `<i class="fas fa-map-marker-alt"></i> ${escapeHtml(city.label)}`;
        }
        // close other dropdowns but keep filters menu open
        setDropdown(addMenu, false);
        setDropdown(locationPanel, !isOpen);

        // focus the search box when opening
        if (!isOpen) {
          const s = $('prohireLocationSearch');
          if (s) setTimeout(() => s.focus(), 50);
        }
      });
    }

    /* Search within location panel */
    const locSearch = $('prohireLocationSearch');
    if (locSearch) {
      locSearch.addEventListener('input', (e) => {
        renderLocationList(e.target.value);
      });
      locSearch.addEventListener('click', (e) => e.stopPropagation());
    }

    /* 2. USE MY LOCATION — Geolocation API + nearest sort */
    if (filterUseMyLocation) {
      filterUseMyLocation.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!navigator.geolocation) {
          alert('Geolocation is not supported by your browser.');
          return;
        }

        const originalHtml = filterUseMyLocation.innerHTML;
        filterUseMyLocation.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Locating...';
        filterUseMyLocation.disabled = true;

        navigator.geolocation.getCurrentPosition(
          (pos) => {
            state.userCoords = { lat: pos.coords.latitude, lon: pos.coords.longitude };
            state.location = '';
            state.sort = 'distance';
            if (locationSelect) locationSelect.value = '';
            if (sortSelect) sortSelect.value = 'distance';
            if (filterAllLocations) {
              filterAllLocations.innerHTML = '<i class="fas fa-map-marker-alt"></i> All Locations';
            }

            filterUseMyLocation.innerHTML = '<i class="fas fa-check-circle"></i> Location found — showing nearest';
            filterUseMyLocation.style.color = '#0e7b3e';

            renderPros();
            setDropdown(filtersMenu, false);
            setDropdown(locationPanel, false);

            setTimeout(() => {
              filterUseMyLocation.innerHTML = originalHtml;
              filterUseMyLocation.style.color = '';
              filterUseMyLocation.disabled = false;
            }, 1800);
          },
          (err) => {
            filterUseMyLocation.innerHTML = originalHtml;
            filterUseMyLocation.disabled = false;
            let msg = 'Unable to retrieve your location.';
            if (err.code === 1) msg = 'Location permission denied. Please allow access or select a location manually.';
            else if (err.code === 2) msg = 'Location information is unavailable.';
            else if (err.code === 3) msg = 'Location request timed out. Please try again.';
            alert(msg);
          },
          { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
        );
      });
    }

    /* 3. TOP RATED — cycles rating → price-low → price-high */
    if (filterTopRated) {
      let ratingCycle = 0;
      const cycle = [
        { sort: 'rating',     label: 'Top Rated',         icon: 'fa-star' },
        { sort: 'price-low',  label: 'Price: Low → High', icon: 'fa-arrow-down-wide-short' },
        { sort: 'price-high', label: 'Price: High → Low', icon: 'fa-arrow-up-wide-short' },
      ];

      filterTopRated.addEventListener('click', (e) => {
        e.stopPropagation();
        ratingCycle = (ratingCycle + 1) % cycle.length;
        const c = cycle[ratingCycle];

        state.sort = c.sort;
        if (sortSelect) sortSelect.value = c.sort;

        filterTopRated.innerHTML = `<i class="fas ${c.icon}"></i> ${c.label}`;
        renderPros();
        setDropdown(filtersMenu, false);
      });
    }

    /* 4. ALL CATEGORIES — reset category + re-activate "All" chip */
    if (filterAllCategories) {
      filterAllCategories.addEventListener('click', (e) => {
        e.stopPropagation();
        state.category = '';
        if (categorySelect) categorySelect.value = '';
        if (catBar) {
          catBar.querySelectorAll('.prohire-cat-chip').forEach(c => c.classList.remove('active'));
          const allChip = catBar.querySelector('.prohire-cat-chip[data-cat=""]');
          if (allChip) allChip.classList.add('active');
        }
        vehiclesSection.style.display = '';
        renderPros();
        setDropdown(filtersMenu, false);
      });
    }

    /* Hidden selects — keep functional */
    if (locationSelect) {
      locationSelect.addEventListener('change', () => {
        applyLocation(locationSelect.value);
      });
    }
    if (sortSelect) {
      sortSelect.addEventListener('change', () => {
        state.sort = sortSelect.value;
        renderPros();
      });
    }
    if (categorySelect) {
      categorySelect.addEventListener('change', () => {
        state.category = categorySelect.value;
        if (catBar) {
          catBar.querySelectorAll('.prohire-cat-chip').forEach(c => c.classList.remove('active'));
          const chip = catBar.querySelector(`.prohire-cat-chip[data-cat="${state.category}"]`);
          if (chip) chip.classList.add('active');
        }
        vehiclesSection.style.display = state.category === 'vehicles' || state.category === '' ? '' : 'none';
        renderPros();
      });
    }

    /* Add menu toggle */
    if (addBtn) {
      addBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = !addMenu.hidden;
        closeAllDropdowns();
        setDropdown(addMenu, !isOpen);
      });
    }

    if (addMenu) {
      addMenu.querySelectorAll('.prohire-dropdown-item').forEach(item => {
        item.addEventListener('click', () => {
          setDropdown(addMenu, false);
          const input = document.createElement('input');
          input.type = 'file';
          input.accept = item.textContent.includes('image') ? 'image/*' : '*/*';
          input.click();
        });
      });
    }
  }

  /* -------------------------------------------------------
     MODAL OPEN/CLOSE
     ------------------------------------------------------- */
  function openModal() {
    if (!modal) return;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    renderPros();
    renderVehicles();
  }

  function closeModal() {
    if (!modal) return;
    modal.hidden = true;
    document.body.style.overflow = '';
    closeAllDropdowns();
  }

  function openApplyModal() {
    if (!applyModal) return;
    applyModal.hidden = false;
    document.body.style.overflow = 'hidden';
    if (applyForm) applyForm.reset();
    if (applyProgress) applyProgress.style.width = '33%';
    if (applyStatusMsg) {
      applyStatusMsg.hidden = true;
      applyStatusMsg.textContent = '';
      applyStatusMsg.classList.remove('error');
    }
  }

  function closeApplyModal() {
    if (!applyModal) return;
    applyModal.hidden = true;
    document.body.style.overflow = '';
  }

  /* -------------------------------------------------------
     APPLICATION FORM
     ------------------------------------------------------- */
  function initApplyForm() {
    if (!applyForm) return;

    const requiredFields = [
      'applyFullName', 'applyPhone', 'applyEmail', 'applyCity',
      'applyCategory', 'applySpecialty', 'applyYears', 'applyRate', 'applyBio',
    ];

    function updateProgress() {
      let filled = 0;
      requiredFields.forEach(id => {
        const el = $(id);
        if (el && el.value && el.value.trim() !== '') filled++;
      });
      const agree = $('applyAgree');
      const total = requiredFields.length + 1;
      const count = filled + (agree && agree.checked ? 1 : 0);
      const pct = Math.round((count / total) * 100);
      if (applyProgress) applyProgress.style.width = Math.min(100, Math.max(10, pct)) + '%';
    }

    requiredFields.forEach(id => {
      const el = $(id);
      if (el) {
        el.addEventListener('input', updateProgress);
        el.addEventListener('change', updateProgress);
      }
    });

    const agreeEl = $('applyAgree');
    if (agreeEl) agreeEl.addEventListener('change', updateProgress);

    applyForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!applyForm.checkValidity()) {
        applyForm.reportValidity();
        return;
      }

      if (applySubmitBtn) {
        applySubmitBtn.disabled = true;
        applySubmitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting...';
      }

      setTimeout(() => {
        if (applyStatusMsg) {
          applyStatusMsg.hidden = false;
          applyStatusMsg.textContent = '✅ Application submitted successfully! We will review your details and get back to you within 48 hours.';
          applyStatusMsg.classList.remove('error');
        }
        if (applyProgress) applyProgress.style.width = '100%';

        const badge = $('applyStatusBadge');
        if (badge) {
          badge.style.display = '';
          badge.textContent = 'Pending Review';
          badge.className = 'prohire-apply-status-badge pending';
        }

        if (applySubmitBtn) {
          applySubmitBtn.disabled = false;
          applySubmitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit Application';
        }
      }, 1200);
    });
  }

  /* -------------------------------------------------------
     GLOBAL EVENTS
     ------------------------------------------------------- */
  function initGlobalEvents() {
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.prohire-toolbar-plus') &&
          !e.target.closest('.prohire-toolbar-filters') &&
          !e.target.closest('.prohire-location-panel')) {
        closeAllDropdowns();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const locPanel = $('prohireLocationPanel');
        if (locPanel && !locPanel.hidden) {
          setDropdown(locPanel, false);
        } else if (applyModal && !applyModal.hidden) {
          closeApplyModal();
        } else if (modal && !modal.hidden) {
          closeModal();
        }
      }
    });

    if (searchInput) {
      const updatePlaceholder = () => {
        searchInput.placeholder = window.innerWidth <= 768
          ? 'Search pros...'
          : 'Type to search by name, service, or specialty...';
      };
      window.addEventListener('resize', debounce(updatePlaceholder, 150));
      updatePlaceholder();
    }
  }

  /* -------------------------------------------------------
     INIT
     ------------------------------------------------------- */
  function init() {
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    if (modal) modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

    if (applyCloseBtn) applyCloseBtn.addEventListener('click', closeApplyModal);
    if (applyCancelBtn) applyCancelBtn.addEventListener('click', closeApplyModal);
    if (applyModal) applyModal.addEventListener('click', (e) => { if (e.target === applyModal) closeApplyModal(); });
    if (becomeProBtn) becomeProBtn.addEventListener('click', openApplyModal);

    initSearch();
    initFilters();
    initCategoryChips();
    initOccasionChips();
    initApplyForm();
    initGlobalEvents();

    renderPros();
    renderVehicles();

    window.openProHireModal = openModal;
    window.closeProHireModal = closeModal;
    window.openProHireApplyModal = openApplyModal;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();