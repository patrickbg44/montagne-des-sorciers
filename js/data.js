/* Les baguettes, les dons, les créatures et les étages de la montagne */
(function (root) {
  'use strict';
  const E = root.E;

  /* attack : sort du clic gauche — power : pouvoir du clic droit */
  const WANDS = [
    { id: 'noisetier', name: 'Baguette de noisetier', price: 0, color: [0.35, 0.65, 1], wood: [0.16, 0.085, 0.035], gem: 'saphir',
      desc: 'La première baguette de tout apprenti. Fidèle et précise.',
      attack: { kind: 'bolt', name: 'Trait arcanique', dmg: 15, rate: 0.26, mana: 3.5, speed: 55 },
      power: { id: 'nova', name: 'Onde arcanique', cd: 7, mana: 18, desc: 'Repousse et blesse tout ce qui t’entoure.' } },
    { id: 'braise', name: 'Baguette de braise', price: 300, color: [1, 0.38, 0.06], wood: [0.09, 0.03, 0.018], gem: 'rubis',
      desc: 'Bois calciné au cœur encore rouge. Ses boules de feu explosent et brûlent.',
      attack: { kind: 'fireball', name: 'Boule de feu', dmg: 26, rate: 0.55, mana: 8, speed: 32, splash: 2.6, burn: 6 },
      power: { id: 'meteor', name: 'Météore', cd: 10, mana: 28, desc: 'Une pierre en feu s’écrase là où tu vises.' } },
    { id: 'givre', name: 'Baguette de givre', price: 400, color: [0.55, 0.92, 1], wood: [0.38, 0.46, 0.55], gem: 'diamant',
      desc: 'Taillée dans un bois blanc gelé. Ralentit puis fige les ennemis.',
      attack: { kind: 'shards', name: 'Éclats de glace', dmg: 9, count: 3, spread: 0.035, rate: 0.4, mana: 5.5, speed: 48, slow: 1.6 },
      power: { id: 'freeze', name: 'Prison de givre', cd: 10, mana: 24, desc: 'Fige sur place tous les ennemis proches.' } },
    { id: 'foudre', name: 'Baguette d’orage', price: 650, color: [0.72, 0.6, 1], wood: [0.05, 0.05, 0.07], gem: 'améthyste',
      desc: 'Frappée trois fois par la foudre. L’éclair saute d’un ennemi à l’autre.',
      attack: { kind: 'lightning', name: 'Arc électrique', dmg: 9, rate: 0.16, mana: 2.6, range: 34, chain: 2 },
      power: { id: 'storm', name: 'Orage', cd: 12, mana: 32, desc: 'La foudre tombe sur chaque ennemi autour de toi.' } },
    { id: 'ronce', name: 'Baguette de ronce', price: 800, color: [0.4, 1, 0.3], wood: [0.07, 0.1, 0.03], gem: 'émeraude',
      desc: 'Une branche vivante. Ses spores empoisonnent ; son pouvoir te soigne.',
      attack: { kind: 'spore', name: 'Spore venimeuse', dmg: 12, rate: 0.34, mana: 4.5, speed: 30, splash: 1.6, poison: 9 },
      power: { id: 'bloom', name: 'Sève de vie', cd: 14, mana: 26, desc: 'Rend 35 points de vie et entrave les ennemis.' } },
    { id: 'tempete', name: 'Baguette des vents', price: 1000, color: [0.75, 1, 0.92], wood: [0.45, 0.36, 0.22], gem: 'opale',
      desc: 'Plume de griffon dans du frêne. Une rafale qui balaie tout à courte portée.',
      attack: { kind: 'gust', name: 'Rafale', dmg: 8, count: 7, spread: 0.1, rate: 0.62, mana: 7.5, speed: 44, push: 5 },
      power: { id: 'tornado', name: 'Tornade', cd: 11, mana: 26, desc: 'Un tourbillon qui aspire et broie les ennemis.' } },
    { id: 'ombre', name: 'Baguette d’ombre', price: 1400, color: [0.7, 0.18, 1], wood: [0.018, 0.012, 0.025], gem: 'obsidienne',
      desc: 'Os noir et crin de cauchemar. Transperce et vole la vie.',
      attack: { kind: 'lance', name: 'Lance d’ombre', dmg: 38, rate: 0.62, mana: 9, speed: 75, pierce: true, steal: 0.08 },
      power: { id: 'blink', name: 'Pas de l’ombre', cd: 4.5, mana: 14, desc: 'Téléportation en avant qui lacère tout sur son passage.' } },
    { id: 'phenix', name: 'Baguette du phénix', price: 2000, color: [1, 0.78, 0.22], wood: [0.35, 0.13, 0.04], gem: 'topaze',
      desc: 'Une vraie plume de phénix. Ses oiseaux de feu poursuivent leur proie.',
      attack: { kind: 'bird', name: 'Oiseaux de feu', dmg: 17, rate: 0.22, mana: 4, speed: 30, homing: 5, burn: 4 },
      power: { id: 'aegis', name: 'Égide du phénix', cd: 16, mana: 30, desc: 'Un bouclier ardent qui absorbe les coups et brûle les proches.' } },
  ];

  /* Dons trouvés pendant une ascension (perdus à la mort) */
  const BOONS = [
    { id: 'force', name: 'Sang de dragon', icon: '✦', desc: '+20 % de dégâts.', max: 5 },
    { id: 'vigueur', name: 'Cœur de chêne', icon: '♥', desc: '+30 vie maximale, et soigne 30.', max: 5 },
    { id: 'source', name: 'Source vive', icon: '◈', desc: 'Le mana revient 40 % plus vite.', max: 4 },
    { id: 'sobriete', name: 'Mot juste', icon: '✎', desc: 'Les sorts coûtent 18 % de mana en moins.', max: 3 },
    { id: 'sablier', name: 'Sablier fendu', icon: '⧗', desc: 'Les pouvoirs reviennent 18 % plus vite.', max: 4 },
    { id: 'maitrise', name: 'Grimoire interdit', icon: '☄', desc: 'Les pouvoirs frappent 35 % plus fort.', max: 4 },
    { id: 'siphon', name: 'Siphon d’âmes', icon: '☽', desc: 'Chaque ennemi vaincu rend 6 points de vie.', max: 3 },
    { id: 'critique', name: 'Œil du corbeau', icon: '◉', desc: '18 % de chances de coup critique (dégâts doublés).', max: 4 },
    { id: 'brasier', name: 'Marque de braise', icon: '♨', desc: 'Tes sorts enflamment les ennemis.', max: 3 },
    { id: 'gel', name: 'Souffle d’hiver', icon: '❄', desc: '12 % de chances de figer l’ennemi touché.', max: 3 },
    { id: 'chaine', name: 'Fil d’orage', icon: 'ϟ', desc: 'Chaque coup lance un arc vers un second ennemi.', max: 3 },
    { id: 'jumeau', name: 'Sort jumeau', icon: '⋔', desc: '+1 projectile, chacun un peu plus faible.', max: 2 },
    { id: 'bottes', name: 'Bottes du messager', icon: '➶', desc: 'Cours 12 % plus vite, une esquive de plus.', max: 2 },
    { id: 'egide', name: 'Rune de garde', icon: '⬡', desc: '35 points de bouclier au début de chaque combat.', max: 3 },
    { id: 'cendres', name: 'Plume de cendres', icon: '✷', desc: 'Reviens une fois à la vie avec la moitié de ta santé.', max: 1, rare: true },
    { id: 'avarice', name: 'Bourse sans fond', icon: '⛁', desc: '+50 % d’or et de cristaux.', max: 2 },
  ];

  BOONS.push(
    { id: 'sangsue', name: 'Calice pourpre', icon: '❦', desc: 'Tes sorts te rendent un peu de vie à chaque coup.', max: 3 },
    { id: 'epines', name: 'Manteau d’épines', icon: '✵', desc: 'Les créatures qui te frappent au corps à corps se blessent.', max: 3 },
    { id: 'celerite', name: 'Main vive', icon: '»', desc: 'Tu lances tes sorts 12 % plus vite.', max: 3 },
    { id: 'fureur', name: 'Fureur du blessé', icon: '✹', desc: '+30 % de dégâts quand ta vie est sous 40 %.', max: 3 },
    { id: 'eclatement', name: 'Âmes instables', icon: '✺', desc: 'Les ennemis vaincus explosent et blessent leurs voisins.', max: 3 },
    { id: 'regain', name: 'Racine de vie', icon: '☘', desc: 'Ta vie remonte lentement pendant les combats.', max: 3 },
  );

  /* Pouvoirs de grimoire : remplacent le clic droit de la baguette en main, pour l'ascension en cours.
     sound : effets visuels et sonores repris d'un pouvoir de baguette */
  const GRIMOIRES = [
    { id: 'pluie', sound: 'meteor', name: 'Pluie de météores', cd: 16, mana: 40, desc: 'Huit pierres en feu s’écrasent autour de la cible.' },
    { id: 'trou', sound: 'tornado', name: 'Trou noir', cd: 15, mana: 35, desc: 'Un gouffre qui aspire et broie tout ce qui l’approche.' },
    { id: 'temps', sound: 'freeze', name: 'Arrêt du temps', cd: 20, mana: 40, desc: 'Toutes les créatures s’immobilisent.' },
    { id: 'essaim', sound: 'aegis', name: 'Essaim de phénix', cd: 11, mana: 30, desc: 'Quatorze oiseaux de feu fondent sur leurs proies.' },
    { id: 'lances', sound: 'blink', name: 'Couronne de lances', cd: 10, mana: 28, desc: 'Des lances d’ombre jaillissent dans toutes les directions.' },
    { id: 'drain', sound: 'bloom', name: 'Moisson d’âmes', cd: 14, mana: 30, desc: 'Arrache la vie des ennemis proches et te la rend.' },
    { id: 'soleil', sound: 'nova', name: 'Soleil captif', cd: 17, mana: 45, desc: 'Une explosion immense qui enflamme tout autour de toi.' },
    { id: 'cyclones', sound: 'tornado', name: 'Trois cyclones', cd: 15, mana: 34, desc: 'Trois tourbillons partent en éventail devant toi.' },
  ];
  const POWERS = {};
  for (const p of [...WANDS.map((w) => w.power), ...GRIMOIRES]) POWERS[p.id] = p;
  const bolt = (name, dmg, rate, mana, more) => ({ kind: 'bolt', name, dmg, rate, mana, speed: 55, ...more });
  const fire = (name, dmg, rate, mana, splash, more) => ({ kind: 'fireball', name, dmg, rate, mana, speed: 32, splash, ...more });
  const ice = (name, dmg, count, rate, mana, more) => ({ kind: 'shards', name, dmg, count, spread: 0.04, rate, mana, speed: 48, ...more });
  const arc = (name, dmg, rate, mana, chain) => ({ kind: 'lightning', name, dmg, rate, mana, range: 36, chain });
  const spore = (name, dmg, rate, mana, splash, poison) => ({ kind: 'spore', name, dmg, rate, mana, speed: 32, splash, poison });
  const gust = (name, dmg, count, rate, mana, push) => ({ kind: 'gust', name, dmg, count, spread: 0.11, rate, mana, speed: 44, push });
  const lance = (name, dmg, rate, mana, steal) => ({ kind: 'lance', name, dmg, rate, mana, speed: 75, pierce: true, steal });
  const bird = (name, dmg, rate, mana, burn) => ({ kind: 'bird', name, dmg, rate, mana, speed: 30, homing: 5, burn });
  // identifiant, nom, prix, couleur, bois, attaque, pouvoir, description
  for (const [id, name, price, color, wood, attack, power, desc] of [
    ['sureau', 'Baguette de sureau', 500, [0.9, 0.9, 1], [0.3, 0.26, 0.2], bolt('Trait lunaire', 19, 0.22, 3.6), 'lances', 'Vive et pâle comme la lune.'],
    ['corail', 'Baguette de corail', 700, [1, 0.45, 0.55], [0.4, 0.12, 0.12], spore('Bulle corrosive', 16, 0.3, 4.6, 2.2, 10), 'drain', 'Tirée des abysses, elle ronge ce qu’elle touche.'],
    ['ambre', 'Baguette d’ambre', 900, [1, 0.65, 0.1], [0.28, 0.14, 0.03], fire('Résine ardente', 32, 0.55, 8.5, 3, { burn: 7 }), 'soleil', 'Un soleil ancien dort dans sa résine.'],
    ['cristal', 'Baguette de cristal', 1200, [0.6, 1, 1], [0.5, 0.6, 0.65], ice('Prismes', 10, 5, 0.42, 6, { slow: 1.2 }), 'temps', 'Elle découpe la lumière, et parfois le temps.'],
    ['fer', 'Baguette de fer froid', 1500, [0.55, 0.65, 0.8], [0.12, 0.13, 0.15], lance('Carreau de fer', 48, 0.6, 9.5, 0), 'nova', 'Lourde, brutale, sans fioritures.'],
    ['nuage', 'Baguette des nuées', 1800, [0.75, 0.8, 1], [0.35, 0.36, 0.42], arc('Éclair d’altitude', 11, 0.15, 2.7, 3), 'cyclones', 'Elle sent l’orage avant le ciel.'],
    ['venin', 'Baguette de vipère', 2200, [0.6, 1, 0.1], [0.05, 0.08, 0.02], spore('Crachat de vipère', 18, 0.28, 4.8, 2, 16), 'trou', 'Son venin ne pardonne pas.'],
    ['lave', 'Baguette de lave', 2600, [1, 0.25, 0.03], [0.05, 0.015, 0.01], fire('Bombe de lave', 46, 0.7, 11, 3.6, { burn: 10 }), 'pluie', 'Encore liquide par endroits.'],
    ['aurore', 'Baguette d’aurore', 3000, [0.5, 1, 0.75], [0.3, 0.4, 0.38], bolt('Ruban d’aurore', 17, 0.14, 2.8), 'aegis', 'Cueillie dans le ciel du nord.'],
    ['blizzard', 'Baguette du blizzard', 3400, [0.7, 0.95, 1], [0.55, 0.62, 0.72], ice('Grêle', 11, 7, 0.5, 8, { slow: 2 }), 'cyclones', 'Une tempête blanche à portée de main.'],
    ['corbeau', 'Baguette du corbeau', 3800, [0.45, 0.3, 0.9], [0.02, 0.02, 0.03], bird('Corbeaux spectraux', 24, 0.22, 4.4, 0), 'drain', 'Ses oiseaux noirs n’oublient aucun visage.'],
    ['titan', 'Baguette du titan', 4300, [1, 0.8, 0.45], [0.22, 0.17, 0.12], gust('Poing de pierre', 13, 9, 0.6, 9, 8), 'soleil', 'Taillée pour une main de géant.'],
    ['sang', 'Baguette écarlate', 4800, [1, 0.08, 0.15], [0.12, 0.01, 0.015], lance('Lance de sang', 52, 0.55, 10, 0.14), 'drain', 'Elle boit autant que tu frappes.'],
    ['foudre2', 'Baguette du tonnerre', 5500, [0.85, 0.75, 1], [0.04, 0.035, 0.07], arc('Foudre divine', 15, 0.14, 3, 5), 'storm', 'La colère du sommet.'],
    ['astre', 'Baguette des astres', 6500, [1, 0.95, 0.7], [0.1, 0.09, 0.2], bird('Étoiles filantes', 30, 0.18, 4.6, 5), 'pluie', 'Le ciel tout entier obéit.'],
    ['dragon', 'Baguette d’Ignarok', 9000, [1, 0.35, 0.02], [0.08, 0.02, 0.015], fire('Souffle du dragon', 58, 0.45, 10, 4, { burn: 14 }), 'soleil', 'Un croc de dragon. La plus puissante de la montagne.'],
  ]) WANDS.push({ id, name, price, color, wood, desc, attack, power: POWERS[power] });
  WANDS.sort((a, b) => a.price - b.price);

  const boonById = (id) => (id.startsWith('g:')
    ? { id, name: 'Grimoire : ' + POWERS[id.slice(2)].name, icon: '✠', desc: POWERS[id.slice(2)].desc + ' Remplace le pouvoir de la baguette en main.', grimoire: id.slice(2) }
    : BOONS.find((b) => b.id === id));

  /* Créatures. hit : sphères de collision [hauteur, rayon, avant] */
  const FOES = {
    loup: { name: 'Loup des cimes', hp: 55, speed: 7.4, dmg: 14, radius: 0.6, gold: 7, soul: 1, hit: [[0.75, 0.55, 0], [0.95, 0.35, 0.85]] },
    sorcier: { name: 'Sorcier renégat', hp: 70, speed: 3.4, dmg: 14, radius: 0.5, gold: 10, soul: 1, hit: [[0.85, 0.5, 0], [1.65, 0.32, 0]] },
    gargouille: { name: 'Gargouille', hp: 62, speed: 5.4, dmg: 13, radius: 0.7, gold: 10, soul: 1, fly: 3.4, hit: [[0.1, 0.62, 0], [0.45, 0.32, 0.5]] },
    golem: { name: 'Golem de pierre', hp: 240, speed: 2.6, dmg: 28, radius: 1.1, gold: 22, soul: 3, hit: [[1.3, 1.05, 0], [2.55, 0.45, 0.2]] },
    gardien: { name: 'Ygdar, l’Ancien de la forêt', hp: 4500, speed: 3, dmg: 28, radius: 1.8, gold: 70, soul: 22, boss: true, size: 1.75, hit: [[2.3, 1.7, 0], [4.45, 0.75, 0.3]] },
    givreuse: { name: 'Morwen, la Sorcière du givre', hp: 6000, speed: 4.2, dmg: 17, radius: 0.8, gold: 90, soul: 30, boss: true, size: 1.45, hit: [[1.25, 0.72, 0], [2.4, 0.46, 0]] },
    archimage: { name: 'Sael, l’Archimage déchu', hp: 8500, speed: 4.6, dmg: 19, radius: 0.8, gold: 110, soul: 40, boss: true, size: 1.55, hit: [[1.35, 0.78, 0], [2.55, 0.5, 0]] },
    dragon: { name: 'IGNAROK, le Dragon du sommet', hp: 18000, speed: 5, dmg: 24, radius: 3.4, gold: 0, soul: 200, boss: true, hit: [] },
  };

  /* Étages : atmosphère du ciel, matières du sol et vagues d'ennemis */
  const ZONES = [
    { id: 'foret', name: 'La Forêt des Murmures', sub: 'Au pied de la montagne',
      atmo: { sunDir: [0.45, 0.5, 0.35], sunColor: [3.6, 2.75, 1.85], zenith: [0.12, 0.24, 0.45], horizon: [0.55, 0.56, 0.52], ground: [0.07, 0.08, 0.05], stars: 0, city: 0, clouds: 0.55, aurora: 0, mountain: 1.1, fog: [0.11, 0.15, 0.14], fogDensity: 0.016, scatter: 1.15, ambient: 1.15, exposure: 1.05, wet: 0.18, weather: 'none', grade: { sat: 1.04, lift: [0.004, 0.006, 0.008], gain: [1.02, 1, 0.96] }, layers: [13, 12, 3] },
      rooms: [['loup', 'loup', 'loup', 'sorcier', 'loup', 'loup'],
        ['loup', 'sorcier', 'loup', 'loup', 'sorcier', 'loup', 'loup'],
        ['sorcier', 'sorcier', 'loup', 'loup', 'golem', 'loup', 'sorcier'],
        ['loup', 'loup', 'loup', 'loup', 'sorcier', 'loup', 'loup', 'sorcier'],
        ['golem', 'loup', 'sorcier', 'loup', 'sorcier', 'loup', 'loup', 'golem'],
        ['sorcier', 'loup', 'golem', 'loup', 'sorcier', 'loup', 'golem', 'sorcier', 'loup', 'loup']], boss: 'gardien', hpMul: 1, dmgMul: 1 },
    { id: 'col', name: 'Le Col de Givre', sub: 'Là où l’air se fait rare',
      atmo: { sunDir: [-0.45, 0.62, 0.4], sunColor: [2.5, 2.45, 2.8], zenith: [0.06, 0.13, 0.3], horizon: [0.46, 0.54, 0.68], ground: [0.22, 0.26, 0.34], stars: 0, city: 0, clouds: 0.68, aurora: 0.25, mountain: 1.35, fog: [0.17, 0.21, 0.3], fogDensity: 0.02, scatter: 0.6, ambient: 1.05, exposure: 1.0, wet: 0, weather: 'snow', grade: { sat: 0.95, lift: [0.002, 0.008, 0.02], gain: [0.96, 1, 1.05] }, layers: [7, 12, 8] },
      rooms: [['loup', 'loup', 'gargouille', 'gargouille', 'sorcier', 'loup', 'gargouille'],
        ['gargouille', 'gargouille', 'sorcier', 'loup', 'loup', 'gargouille', 'sorcier', 'loup'],
        ['golem', 'sorcier', 'gargouille', 'loup', 'loup', 'sorcier', 'gargouille', 'golem'],
        ['loup', 'loup', 'loup', 'gargouille', 'gargouille', 'gargouille', 'sorcier', 'sorcier', 'loup'],
        ['golem', 'golem', 'sorcier', 'gargouille', 'sorcier', 'loup', 'gargouille', 'loup', 'sorcier'],
        ['gargouille', 'sorcier', 'golem', 'loup', 'gargouille', 'sorcier', 'golem', 'loup', 'gargouille', 'sorcier', 'loup']], boss: 'givreuse', hpMul: 1.35, dmgMul: 1.1 },
    { id: 'ruines', name: 'Les Ruines des Sorciers', sub: 'La vieille académie brisée',
      atmo: { sunDir: [0.55, 0.19, -0.45], sunColor: [3.4, 1.55, 0.75], zenith: [0.035, 0.035, 0.11], horizon: [0.55, 0.22, 0.14], ground: [0.06, 0.04, 0.05], stars: 0.7, city: 0, clouds: 0.5, aurora: 0, mountain: 1.2, fog: [0.14, 0.08, 0.1], fogDensity: 0.019, scatter: 0.9, ambient: 1.3, exposure: 1.15, wet: 0.45, weather: 'none', grade: { sat: 1.02, lift: [0.01, 0.004, 0.016], gain: [1.04, 0.97, 0.98] }, layers: [11, 12, 3] },
      rooms: [['sorcier', 'sorcier', 'sorcier', 'gargouille', 'gargouille', 'loup', 'loup', 'sorcier'],
        ['gargouille', 'gargouille', 'gargouille', 'sorcier', 'loup', 'loup', 'sorcier', 'gargouille', 'loup'],
        ['golem', 'golem', 'sorcier', 'sorcier', 'gargouille', 'loup', 'gargouille', 'sorcier', 'loup'],
        ['sorcier', 'sorcier', 'sorcier', 'sorcier', 'golem', 'gargouille', 'gargouille', 'loup', 'loup'],
        ['golem', 'gargouille', 'sorcier', 'golem', 'gargouille', 'sorcier', 'loup', 'loup', 'gargouille', 'sorcier'],
        ['golem', 'sorcier', 'gargouille', 'golem', 'sorcier', 'gargouille', 'loup', 'golem', 'sorcier', 'loup', 'gargouille', 'sorcier']], boss: 'archimage', hpMul: 1.75, dmgMul: 1.2 },
    { id: 'sommet', name: 'Le Sommet', sub: 'L’antre du dragon',
      atmo: { sunDir: [-0.35, 0.16, -0.6], sunColor: [3.2, 1.15, 0.5], zenith: [0.025, 0.012, 0.03], horizon: [0.42, 0.11, 0.05], ground: [0.05, 0.02, 0.015], stars: 0.5, city: 0, clouds: 0.75, aurora: 0, mountain: 0.55, fog: [0.11, 0.045, 0.032], fogDensity: 0.016, scatter: 0.9, ambient: 1.35, exposure: 1.2, wet: 0, weather: 'ash', cracks: 1, grade: { sat: 1.05, lift: [0.014, 0.002, 0.004], gain: [1.06, 0.98, 0.93] }, layers: [12, 12, 15] },
      rooms: [['golem', 'sorcier', 'sorcier', 'gargouille', 'gargouille', 'loup', 'loup', 'sorcier', 'gargouille'],
        ['golem', 'golem', 'gargouille', 'gargouille', 'sorcier', 'sorcier', 'loup', 'loup', 'sorcier', 'gargouille'],
        ['golem', 'sorcier', 'golem', 'gargouille', 'sorcier', 'gargouille', 'golem', 'sorcier', 'loup', 'gargouille', 'sorcier', 'loup']], boss: 'dragon', hpMul: 2.1, dmgMul: 1.1 },
  ];

  const CAMP = { id: 'camp', name: 'Le Camp de base', sub: '',
    atmo: { sunDir: [-0.55, 0.22, 0.25], sunColor: [3.2, 1.8, 0.95], zenith: [0.04, 0.08, 0.22], horizon: [0.6, 0.34, 0.24], ground: [0.05, 0.05, 0.045], stars: 0.55, city: 0, clouds: 0.4, aurora: 0.12, mountain: 0.7, fog: [0.09, 0.075, 0.11], fogDensity: 0.011, scatter: 0.8, ambient: 1.25, exposure: 1.15, wet: 0.1, weather: 'none', grade: { sat: 1.04, lift: [0.006, 0.006, 0.016], gain: [1.03, 0.99, 0.97] }, layers: [13, 12, 3] } };

  Object.assign(E, { POWERS, boonById, WANDS, BOONS, FOES, ZONES, CAMP, wand: (id) => WANDS.find((w) => w.id === id) || WANDS[0] });
})(typeof window !== 'undefined' ? window : globalThis);
