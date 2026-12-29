// lib/clean-defaults.js
// Holds the default settings of the export cleanup, and completes stored settings with them.
// Loaded by the service worker (CF_BACKGROUND_FILES in background.js) and the settings page.
// Globals: EXPORT_CLEAN_DEFAULT, cfCleanSettings
// Notes: docs/notes/lib/clean-defaults.js.md

// words: an entry removed from the text. replace: "entry = replacement". keep: words written as given here.
// A * at the start or end of an entry stands for any letters and digits (lib/clean-words.js).
const EXPORT_CLEAN_DEFAULT = {
  on: false,
  punctuation: true,
  caps: true,
  repeats: true,
  tools: false,
  words: [
    'ai-shit*', 'apeshit', 'arse', 'arsehole*', 'ass hole*', 'assclown*', 'asshat*', 'asshole*', 'asskiss*', 'asswipe*', 'ballsack*',
    'bastard*', 'batshit', 'beaner', 'beaners', 'beyotch*', 'biatch*', '*bitch', 'bitch*', 'bloody hell', 'blow job*', 'blowjob*',
    'bollock*', 'bugger off', 'buggered', 'bull shit*', 'bullcrap', '*bullshit*', 'bulshit', 'butthead*', 'butthole*', 'cabron*',
    'chickenshit*', 'chinga*', 'clit', 'clits', 'cock suck*', 'cocksuck*', 'crap', 'crapped', 'crappier', 'crappiest', 'crapping', 'crappy',
    'cretin', 'cretins', 'cumshot*', 'cunt*', 'dammit', 'damn', 'damn it', 'damn you', 'damnit', 'dickface*', 'dickhead*', 'dickless',
    'dickwad*', 'dildo*', 'dimwit*', 'dipshit*', 'dogshit', 'douche', 'douchebag*', 'douches', 'douchey', 'dumb ass', 'dumb asses',
    'dumbass*', 'dumbshit*', 'effing', 'f-ing', 'faggot*', 'fatass*', 'fck', 'fcked', 'fcker*', 'fcking', 'fcuk*', 'fking', 'frickin',
    'fricking', 'friggin', 'frigging', 'fuc', 'fucekr', 'fucer', 'fuci*', 'fucin', 'fucing', 'fucj*', 'fuck off', 'fuck you', '*fuck*',
    'fugly', 'fuk', 'fukc*', 'fuki*', 'fuvk*', 'fuxk*', 'god damn*', 'goddam*', 'gook', 'gooks', 'gtfo', 'half-ass', 'half-assed',
    'half-assing', 'halfwit*', 'handjob*', 'holy crap', 'holy fuck*', 'holy shit', 'horse shit', 'horseshit', 'idiocy', 'idiot', 'idiotic',
    'idiotically', 'idiots', 'imbecil*', 'jack shit', 'jackass*', 'jackoff*', 'jerkoff*', 'jigaboo*', 'jizz*', 'kike', 'kikes',
    'kiss my ass', 'lardass*', 'libtard*', 'lmfao', 'mierda', 'mofo', 'mofos', 'moron', 'moronic', 'morons', 'mother fuck*', 'motherf*',
    'nigga', 'niggas', 'niggaz', 'nigger*', 'nitwit*', 'numbnuts', 'nutsack*', 'omfg', 'pain in the ass', 'paki', 'pakis', 'pendejo*',
    'phuck*', 'phuk*', 'piece of fuck* shit', 'piece of shit', 'piss', 'piss off', 'pissant*', 'pissed', 'pissed off', 'pisser*', 'pisses',
    'pissing', 'pissy', 'pussies', 'pussy', 'puto', 'raghead*', 'retard', 'retarde*', 'retards', 'scumbag*', 'sh!t*', 'sh1t*', 'shemale*',
    'shit for brains', 'shit-*', 'shitbag*', 'shitface*', 'shithead*', 'shithole*', 'shithouse*', 'shitless', 'shitlist*', 'shitload*',
    'shitpost*', 'shits', 'shitshow', 'shitstain*', 'shitstorm*', 'shitted', 'shitter*', 'shittier', 'shittiest', 'shitting', 'shitty',
    'shut the fuck up', 'skank*', 'slut', 'sluts', 'slutty', 'smartass', 'smartasses', 'son of a bitch', 'stfu', 'the fuck', 'tosser*',
    'towelhead*', 'turd', 'turds', 'twat', 'twats', 'ullshit', 'up your ass', 'wank', 'wanked', 'wanker*', 'wanking', 'wetback*', 'wtf'
  ],
  replace: [
    'shit = stuff', 'what the hell = what', 'why the hell = why', 'who the hell = who', 'how the hell = how', 'where the hell = where'
  ],
  keep: [
    'AI', 'AJAX', 'API', 'APK', 'CLI', 'CMS', 'CPU', 'CSS', 'CSV', 'CTA', 'DNS', 'DOM', 'FAQ', 'FTP', 'GPU', 'HTML', 'HTTP', 'HTTPS',
    'ID', 'IDE', 'IDs', 'IP', 'JPG', 'JS', 'JSON', 'MCP', 'MD', 'OK', 'PC', 'PDF', 'PHP', 'PNG', 'PR', 'RAM', 'SDK', 'SEO', 'SQL', 'SSH',
    'SSL', 'SVG', 'TV', 'UI', 'URL', 'URLs', 'USA', 'USB', 'UX', 'VM', 'XML', 'ZIP',
    'Android', 'BitChute', 'Chrome', 'Claude', 'Cowork', 'Fable', 'Flutter', 'GitHub', 'Google', 'Haiku', 'iOS', 'iPhone',
    'JavaScript', 'MacBook', 'Microsoft', 'MySQL', 'Opus', 'Python', 'Sonnet', 'WordPress'
  ]
};

// The stored settings, with the default for each field that is missing or of another type
function cfCleanSettings(stored) {
  const from = stored && typeof stored === 'object' ? stored : {};
  const settings = {};
  Object.entries(EXPORT_CLEAN_DEFAULT).forEach(([field, value]) => {
    const own = from[field];
    if (Array.isArray(value)) settings[field] = (Array.isArray(own) ? own : value).map(line => String(line).trim()).filter(Boolean);
    else settings[field] = typeof own === 'boolean' ? own : value;
  });
  return settings;
}
