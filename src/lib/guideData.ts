// Mardi Himal & Nepal trip guide content. Bundled with the app so it works
// with no signal. Altitudes/times are approximate — sources differ by 100-200 m.

export type Stage = { day: string; from: string; to: string; alt: number; hours: string; notes: string };

export const STAGES: Stage[] = [
    { day: 'Day 1', from: 'Pokhara → Kande (jeep ~1 h)', to: 'Forest Camp', alt: 2550, hours: '5–6 h walk',
      notes: 'Kande 1,770 m → Australian Camp 2,060 m → Pitam Deurali 2,100 m (ACAP checkpoint — show permits) → into rhododendron forest. Small teahouses.' },
    { day: 'Day 2', from: 'Forest Camp', to: 'Low Camp', alt: 3050, hours: '4–5 h',
      notes: 'Steady climb through forest. First big Machhapuchhre (Fishtail) views. Optional sunset walk up to Badal Danda (~3,200 m).' },
    { day: 'Day 3', from: 'Low Camp', to: 'High Camp', alt: 3580, hours: '4–5 h',
      notes: 'Above the tree line on a narrow ridge. Short day — rest, hydrate, watch for headache. Highest night of the trek: very cold.' },
    { day: 'Day 4', from: 'High Camp', to: 'Viewpoint 4,200 m / Base Camp ~4,500 m', alt: 4500, hours: '6–8 h return',
      notes: 'Leave ~4:30–5 am with headlamp for clear morning views; clouds usually roll in by late morning. No lodges at Base Camp. Turn back at the Viewpoint if anyone feels unwell or there is snow/ice without microspikes. Sleep at High Camp or descend to Low Camp.' },
    { day: 'Day 5', from: 'High/Low Camp', to: 'Siding village → jeep to Pokhara', alt: 1750, hours: '5–6 h + jeep',
      notes: 'Long, steep knee-heavy descent — use poles. Book the Siding jeep through your teahouse the night before.' },
];

export const PROFILE = [
    { name: 'Pokhara', alt: 820 }, { name: 'Kande', alt: 1770 }, { name: 'Forest Camp', alt: 2550 },
    { name: 'Low Camp', alt: 3050 }, { name: 'High Camp', alt: 3580 }, { name: 'Viewpoint', alt: 4200 },
    { name: 'Base Camp', alt: 4500 }, { name: 'Siding', alt: 1750 },
];

export const CHECKLIST: { group: string; items: string[] }[] = [
    { group: 'Documents & money', items: [
        'Passport or Voter ID (+ photocopies)', '4 passport photos (permits, SIM)', 'ACAP permit', 'TIMS card (if required)',
        'Nepali cash for the whole trek (no ATMs after Pokhara)', 'Travel insurance covering helicopter rescue to 5,000 m',
    ] },
    { group: 'Warm layers (December!)', items: [
        'Down jacket', 'Fleece mid-layer', 'Thermal top + bottom', 'Wind/rain shell', 'Warm gloves + liner gloves',
        'Beanie + buff', 'Sleeping bag rated ~ −10 °C (or liner + teahouse blankets)', 'Wool socks ×3',
    ] },
    { group: 'Gear', items: [
        'Broken-in trekking shoes', 'Microspikes (snow/ice above High Camp)', 'Trekking poles', 'Headlamp + spare batteries',
        'Power bank (charging costs extra up high)', 'Sunglasses (UV)', 'Water bottles 2 L', 'Water purification tablets / filter',
        'Daypack rain cover', 'Trash bag — carry out your waste',
    ] },
    { group: 'Health', items: [
        'Paracetamol / ibuprofen', 'ORS sachets', 'Diamox (only if prescribed — ask a doctor before the trip)', 'Blister kit',
        'Sunscreen SPF 50 + lip balm', 'Personal meds', 'Hand sanitiser + toilet paper',
    ] },
    { group: 'Phone (do this in Pokhara)', items: [
        'Organic Maps: download the Nepal map', 'Save this page — open it once while online', 'Download offline Google Translate (Nepali) if available',
        'Screenshot permits, insurance & emergency numbers', 'Local SIM with data', 'FairShare notifications on',
    ] },
];

export const AMS = {
    rules: [
        'Go slow ("bistarai") and drink 3–4 L of water a day. Avoid alcohol until you are back down.',
        'Above 3,000 m, try not to raise your sleeping altitude by more than ~500 m a day. Low Camp → High Camp is about that.',
        'Never go higher with symptoms. Rest a day where you are; if it does not improve, go down.',
        'Watch each other — people often deny symptoms. Agree a "no questions asked" turn-around rule before Day 4.',
    ],
    mild: ['Headache', 'Nausea or loss of appetite', 'Dizziness or tiredness', 'Poor sleep'],
    severe: [
        'Confusion, odd behaviour, drowsiness',
        'Stumbling — cannot walk heel-to-toe in a straight line',
        'Breathless while resting',
        'Wet/gurgling cough, frothy or pink spit',
        'Severe headache that painkillers do not fix, vomiting',
    ],
    severeAction: 'Any severe sign = descend immediately (even at night, with help) and call for rescue. Descending 300–500 m usually helps quickly.',
};

export const EMERGENCY: { label: string; number: string; note?: string }[] = [
    { label: 'Tourist Police (24h hotline)', number: '1144', note: 'Toll free. First call for trekkers.' },
    { label: 'Police', number: '100' },
    { label: 'Ambulance', number: '102' },
    { label: 'Tourist Police Kathmandu', number: '+977 9851289445' },
    { label: 'Embassy of India, Kathmandu', number: '+977 1 4410900', note: 'Verify before you go.' },
];

export const MONEY = [
    'Rate is fixed: ₹1 = रू1.60. FairShare converts NPR to ₹ automatically.',
    'Indian ₹200 and ₹500 notes printed after Nov 2016 are allowed again, up to ₹25,000 per person (Nepal Rastra Bank, July 2026). ₹2,000 notes are not.',
    'UPI now works in Nepal only at merchants on the Fonepay network — fine in Pokhara shops, do not count on it on the trail.',
    'Withdraw Nepali cash in Pokhara. Teahouses on the trek take cash only.',
    'Prices rise with altitude: a meal at High Camp can cost 2× Pokhara. Charging, hot showers and Wi-Fi are extra.',
];

export const CONNECT = [
    'Buy an NTC or Ncell SIM in Pokhara/Kathmandu (passport or Voter ID + photo). Data packs are cheap.',
    'Signal on Mardi Himal is patchy — better on ridges and at High Camp. Some teahouses sell Wi-Fi.',
    'FairShare works offline: add expenses with no signal and they sync later.',
];

export const PERMITS = [
    'ACAP (Annapurna Conservation Area) permit — about NPR 1,000 for Indian/SAARC citizens (NPR 3,000 for other foreigners).',
    'TIMS card — reports say about NPR 600–1,000 for Indians; rules have changed recently, confirm at the counter.',
    'Get both at the Nepal Tourism Board office, Damside, Pokhara (closed Saturdays). Bring ID + photos. Registered trekking agencies can do it for you.',
    'Since April 2023 many conservation-area treks require a licensed guide for foreign trekkers. Reports differ on whether this applies to Indians on Mardi Himal — ask the permit office.',
    'Show permits at the Pitam Deurali checkpoint. Keep them dry (zip bag).',
];

export const WEATHER = [
    'December: usually clear, dry mornings and clouds by afternoon — start walking early.',
    'High Camp nights are far below freezing (often around −10 °C). Water bottles freeze — keep one in your sleeping bag.',
    'Snow is possible above High Camp; the ridge to Base Camp can be icy. Microspikes make a big difference.',
    'Check Windy or mountain-forecast.com ("Mardi Himal") the night before Day 4 while you have signal.',
];

export const APPS: { name: string; why: string; url: string }[] = [
    { name: 'Organic Maps', why: 'Free offline map with the Mardi Himal trail, teahouses and junctions (OpenStreetMap). Download "Nepal" in Pokhara. No ads.', url: 'https://organicmaps.app/' },
    { name: 'Maps.me', why: 'Alternative offline map with the same trails; has ads.', url: 'https://maps.me/' },
    { name: 'Windy', why: 'Wind, snow and cloud forecast for the ridge.', url: 'https://www.windy.com/' },
    { name: 'Mountain Forecast', why: 'Summit-level forecast — search "Mardi Himal".', url: 'https://www.mountain-forecast.com/' },
    { name: 'Gaia GPS', why: 'Detailed topo maps + elevation (offline needs paid plan).', url: 'https://www.gaiagps.com/' },
    { name: 'PeakFinder', why: 'Point the camera, see the names of peaks (works offline).', url: 'https://www.peakfinder.com/' },
];

export const PHRASES: [string, string][] = [
    ['Namaste', 'Hello / goodbye'],
    ['Dhanyabad', 'Thank you'],
    ['Kati ho?', 'How much is it?'],
    ['Ali kam garnus', 'A little cheaper, please'],
    ['Tato pani', 'Hot water'],
    ['Umaleko pani', 'Boiled water'],
    ['Bistarai', 'Slowly'],
    ['… kaha cha?', 'Where is …?'],
    ['Charpi kaha cha?', 'Where is the toilet?'],
    ['Mitho cha!', "It's tasty!"],
    ['Malai sanchai chhaina', "I'm not feeling well"],
    ['Sahayog garnus!', 'Please help!'],
];
