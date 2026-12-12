/* Menus, sauvegarde, commandes et boucle d'affichage */
(function (root) {
  'use strict';
  const E = root.E;
  const { clamp, damp } = E;
  const $ = (id) => document.getElementById(id);
  const SAVE = 'montagne-des-sorciers';

  const meta = {
    crystals: 100, owned: ['noisetier'], equipped: ['noisetier'], best: 0, wins: 0,
    sens: 1, volume: 0.7, music: 0.5, quality: 'haute',
  };
  // Deux exemplaires : si le premier est illisible, on reprend le second
  const BACKUP = SAVE + '-secours';
  for (const key of [SAVE, BACKUP]) {
    try {
      const data = JSON.parse(localStorage.getItem(key));
      if (data) { Object.assign(meta, data); break; }
    } catch (e) { /* sauvegarde illisible */ }
  }
  const save = () => {
    try {
      const text = JSON.stringify(meta);
      localStorage.setItem(SAVE, text);
      localStorage.setItem(BACKUP, text);
    } catch (e) { /* stockage refusé */ }
  };
  // Demande au navigateur de ne pas effacer la progression pour faire de la place
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  /* Code de sauvegarde : pour passer sa progression d'un appareil à l'autre */
  const makeCode = () => 'MDS1:' + btoa(unescape(encodeURIComponent(JSON.stringify({ meta, adventure }))));
  function loadCode(code) {
    try {
      const data = JSON.parse(decodeURIComponent(escape(atob(code.trim().replace(/^MDS1:/, '')))));
      const m = data.meta, known = (id) => E.WANDS.some((w) => w.id === id);
      if (!m || !Number.isFinite(m.crystals) || !Array.isArray(m.owned) || !Array.isArray(m.equipped)) return false;
      m.owned = m.owned.filter(known);
      m.equipped = m.equipped.filter(known).slice(0, 3);
      if (!m.equipped.length) return false;
      Object.assign(meta, m);
      save();
      if (data.adventure) { adventure = data.adventure; writeAdventure(); }
      else localStorage.removeItem(RUN);
      return true;
    } catch (e) { return false; }
  }

  // L'aventure en cours, gardée à part pour pouvoir la reprendre
  const RUN = SAVE + '-aventure';
  let adventure = null;
  try { adventure = JSON.parse(localStorage.getItem(RUN)); } catch (e) { /* sauvegarde illisible */ }
  const writeAdventure = () => { try { localStorage.setItem(RUN, JSON.stringify(adventure)); } catch (e) { /* stockage refusé */ } };

  const canvas = $('game'), overlay = $('overlay'), ctx = overlay.getContext('2d');
  const audio = new E.Audio();
  const fx = new E.Fx();
  let software = false, renderer, textures, camp, run = null, mode = 'loading', arena = null, selected = meta.equipped[0], back = 'menu';
  let parked = null, hudCache = '';
  let time = 0, last = 0, fpsFrames = 0, fpsTime = 0, announceT = 0, banked = 0, endT = 0;
  const cam = { x: 0, y: 4, z: 10, yaw: 0, pitch: 0, roll: 0, fov: 68 };
  const look = { yaw: 0, pitch: 0 };
  const keys = new Set();
  const pressed = { jump: false, dash: false, power: false, slot: null };
  let mouseFire = false, mousePower = false, locked = false, mouseX = -1, hitMark = 0;

  const SCREENS = ['menu', 'shop', 'help', 'options', 'pause', 'boon', 'merchant', 'end'];
  function show(name) {
    for (const b of document.querySelectorAll('button[data-armed]')) { b.textContent = b.dataset.armed; delete b.dataset.armed; }
    for (const s of SCREENS) $(s).hidden = s !== name;
    $('hud').hidden = !run || name === 'menu' || name === 'shop';
  }

  /* ---------- Camp de base ---------- */
  function toCamp() {
    // Une ascension encore vivante reste en mémoire, exactement où elle en est
    if (run && run.state !== 'dead' && run.state !== 'won') parked = run;
    run = null;
    mouseFire = mousePower = false;
    endT = 0;
    $('announce').classList.remove('show');
    fx.clear();
    mode = 'menu';
    back = 'menu';
    setArena(camp);
    audio.mood = 'camp';
    if (document.pointerLockElement) document.exitPointerLock();
    $('menu-souls').textContent = meta.crystals;
    $('menu-best').textContent = meta.wins ? `Dragon vaincu ${meta.wins} fois` : meta.far || meta.best ? `Record : ${E.ZONES[Math.min(3, meta.far ?? Math.floor(meta.best / 3))].name}` : '';
    $('menu-tier').textContent = meta.tries ? `Prochaine ascension : difficulté ${Math.min(12, meta.tries) + 1} sur 13` : '';
    $('menu-wands').textContent = 'Baguettes emportées : ' + meta.equipped.map((id) => E.wand(id).name.replace('Baguette ', '')).join(' · ');
    $('menu-note').hidden = !software;
    $('menu-continue').hidden = $('menu-resume').hidden = !adventure;
    $('menu-run').textContent = adventure ? 'Nouvelle ascension' : 'Gravir la montagne';
    $('menu-run').classList.toggle('big', !adventure);
    if (adventure) {
      const g = adventure.game, z = E.ZONES[g.zone];
      $('menu-resume').textContent = z ? `Aventure en cours : ${z.name}, ${g.room >= z.rooms.length ? 'gardien' : 'combat ' + (g.room + 1) + ' sur ' + z.rooms.length}` : '';
    }
    show('menu');
  }
  let controls = null;
  function setArena(a) {
    if (arena === a) return;
    arena = a;
    renderer.setMap(a);
  }

  /* ---------- Boutique ---------- */
  function openShop() {
    if (run) toCamp();
    mode = 'shop';
    show('shop');
    renderShop();
  }
  function renderShop() {
    $('shop-souls').textContent = meta.crystals;
    const list = $('wand-list');
    list.innerHTML = '';
    for (const w of E.WANDS) {
      const owned = meta.owned.includes(w.id), slot = meta.equipped.indexOf(w.id);
      const b = document.createElement('button');
      b.className = w.id === selected ? 'sel' : '';
      b.dataset.wand = w.id;
      const color = `rgb(${w.color.map((c) => Math.round(Math.pow(c, 0.6) * 255)).join(',')})`;
      b.innerHTML = `<i class="dot" style="color:${color}"></i><span>${w.name}</span><small>${slot >= 0 ? 'Emportée ' + (slot + 1) : owned ? 'Possédée' : '◆ ' + w.price}</small>`;
      list.appendChild(b);
    }
    const w = E.wand(selected), owned = meta.owned.includes(w.id), slot = meta.equipped.indexOf(w.id);
    let label, act, off = false;
    if (!owned) {
      act = 'buy';
      off = meta.crystals < w.price;
      label = off ? `Il manque ${w.price - meta.crystals} cristaux` : `Acheter — ◆ ${w.price}`;
    } else if (slot >= 0) {
      act = 'unequip';
      off = meta.equipped.length === 1;
      label = off ? 'Il faut au moins une baguette' : 'Ranger';
    } else {
      act = 'equip';
      label = meta.equipped.length < 3 ? 'Emporter' : `Emporter à la place de la 3ᵉ`;
    }
    $('wand-card').innerHTML = `<h3>${w.name}</h3><p>${w.desc}</p><p><b>${w.attack.name}</b> — clic gauche</p><p><b>${w.power.name}</b> — clic droit. ${w.power.desc}</p><button class="big" data-act="${act}" ${off ? 'disabled' : ''}>${label}</button>`;
  }

  /* ---------- Ascension ---------- */
  function checkpoint() {
    if (!run || run.state === 'dead' || run.state === 'won') return;
    adventure = { banked, game: run.snapshot() };
    writeAdventure();
  }
  function forget() {
    adventure = parked = null;
    try { localStorage.removeItem(RUN); } catch (e) { /* stockage refusé */ }
  }
  function continueRun() {
    if (!adventure) return;
    audio.unlock();
    fx.clear();
    keys.clear();
    if (parked) run = parked;
    else {
      try {
        run = new E.Game({ wands: adventure.game.wands, seed: adventure.game.seed, save: adventure.game });
      } catch (e) {
        console.error(e);
        forget();
        toCamp();
        return;
      }
      banked = adventure.banked;
    }
    parked = null;
    back = 'pause';
    hudCache = '';
    look.yaw = cam.yaw = run.player.yaw;
    look.pitch = cam.pitch = run.player.pitch;
    setArena(run.arena);
    buildBelt();
    audio.mood = run.isBossRoom ? 'boss' : 'fight';
    if (run.state === 'cleared') openBoons();
    else if (run.state === 'shop') { mode = 'overlay'; openMerchant(); }
    else {
      mode = 'play';
      show(null);
      lockMouse();
    }
  }
  function startRun(zone = 0) {
    audio.unlock();
    // Sur téléphone, le plein écran évite les barres du navigateur
    if (controls && controls.touch && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    forget();
    banked = 0;
    fx.clear();
    keys.clear();
    look.yaw = look.pitch = 0;
    run = new E.Game({ wands: meta.equipped, seed: (Math.random() * 1e9) | 0, zone, tier: meta.tries || 0 });
    meta.tries = (meta.tries || 0) + 1;
    save();
    mode = 'play';
    back = 'pause';
    show(null);
    buildBelt();
    enterRoom();
    lockMouse();
  }
  function enterRoom() {
    fx.clear();
    look.yaw = run.player.yaw;
    look.pitch = run.player.pitch;
    setArena(run.arena);
    buildBelt();
    const z = run.zoneDef;
    const boss = run.isBossRoom;
    announce(boss ? E.FOES[z.boss].name : z.name, boss ? z.name : `${z.sub} — combat ${run.room + 1} sur ${z.rooms.length}${run.weather ? ' · ' + run.weather : ''}`, boss ? 3.6 : 2.6);
    audio.mood = boss ? 'boss' : 'fight';
    meta.far = Math.max(meta.far ?? Math.floor(meta.best / 3), run.zone);
    save();
    checkpoint();
  }
  function announce(title, sub, sec) {
    $('announce').innerHTML = `<strong>${title}</strong><span>${sub}</span>`;
    $('announce').classList.add('show');
    announceT = sec;
  }
  function bank() {
    if (!run || run.souls <= banked) return;
    meta.crystals += run.souls - banked;
    banked = run.souls;
    save();
    // Les cristaux déjà versés ne sont pas repayés après un rechargement
    if (adventure) { adventure.banked = banked; writeAdventure(); }
  }
  function openBoons() {
    mode = 'overlay';
    if (document.pointerLockElement) document.exitPointerLock();
    const box = $('boon-cards');
    box.innerHTML = '';
    for (const b of run.choices) {
      const el = document.createElement('button');
      el.className = 'card';
      el.dataset.boon = b.id;
      const n = run.boon(b.id);
      el.innerHTML = `<i>${b.icon}</i><strong>${b.name}</strong><span>${b.desc}</span><em>${b.grimoire ? 'Nouveau pouvoir' : b.rare ? 'Rare' : n ? `Niveau ${n} → ${n + 1}` : 'Nouveau'}</em>`;
      box.appendChild(el);
    }
    show('boon');
    checkpoint();
  }
  function openMerchant() {
    show('merchant');
    checkpoint();
    $('merchant-gold').textContent = run.gold;
    const box = $('merchant-cards');
    box.innerHTML = '';
    for (const item of run.stock) {
      const el = document.createElement('button');
      el.className = 'card';
      el.dataset.item = item.id;
      el.disabled = item.sold || run.gold < item.price;
      el.innerHTML = `<strong>${item.name}</strong><span>${item.got ? 'Reçu : ' + item.got : item.desc}</span><em>${item.sold ? 'Acheté' : '⛁ ' + item.price}</em>`;
      box.appendChild(el);
    }
  }
  function afterChoice() {
    if (run.state === 'shop') openMerchant();
    else resumeRoom();
  }
  function resumeRoom() {
    mode = 'play';
    show(null);
    enterRoom();
    lockMouse();
  }
  function endScreen(won) {
    mode = 'overlay';
    if (document.pointerLockElement) document.exitPointerLock();
    if (won) {
      meta.wins++;
      meta.crystals += 150;
    }
    bank();
    save();
    $('end-title').textContent = won ? 'Ignarok est tombé' : 'La montagne t’a repris';
    $('end-text').textContent = won ? 'Le trésor du sommet est à toi : 150 cristaux de plus.' : 'Ton or et tes dons sont perdus. Tes cristaux et tes baguettes restent.';
    $('end-stats').innerHTML = `<li>Étage atteint : ${run.zoneDef.name}</li><li>Ennemis vaincus : ${run.kills}</li><li>Cristaux gagnés : ${run.souls + (won ? 150 : 0)}</li><li>Temps : ${Math.floor(run.time / 60)} min ${Math.floor(run.time % 60)} s</li>`;
    show('end');
  }

  /* ---------- Pause et souris ---------- */
  function pause() {
    if (mode !== 'play' || run.state === 'dead' || run.state === 'won') return;
    mode = 'paused';
    mouseFire = mousePower = false;
    keys.clear();
    show('pause');
    if (document.pointerLockElement) document.exitPointerLock();
  }
  function resume() {
    mode = 'play';
    show(null);
    lockMouse();
  }
  function lockMouse() {
    if (controls && controls.active()) return;
    if (!canvas.requestPointerLock || document.pointerLockElement === canvas) return;
    try {
      const r = canvas.requestPointerLock();
      if (r && r.catch) r.catch(() => {});
    } catch (e) { /* le jeu reste jouable sans capture de la souris */ }
  }
  document.addEventListener('pointerlockchange', () => {
    const now = document.pointerLockElement === canvas;
    if (locked && !now && mode === 'play') { locked = false; pause(); }
    locked = now;
  });

  /* ---------- Commandes ---------- */
  document.addEventListener('mousedown', (ev) => {
    if (mode !== 'play' || controls.recentTouch() || (ev.target.closest && ev.target.closest('button'))) return;
    audio.unlock();
    if (!locked) lockMouse();
    if (ev.button === 0) mouseFire = true;
    if (ev.button === 2) { mousePower = true; pressed.power = true; }
    ev.preventDefault();
  });
  document.addEventListener('mouseup', (ev) => {
    if (ev.button === 0) mouseFire = false;
    if (ev.button === 2) mousePower = false;
  });
  document.addEventListener('contextmenu', (ev) => ev.preventDefault());
  // Avec ou sans capture : le mouvement de la souris fait tourner la vue
  document.addEventListener('mousemove', (ev) => {
    if (controls && controls.recentTouch()) { mouseX = -1; return; }
    mouseX = locked ? -1 : ev.clientX / root.innerWidth;
    if (mode !== 'play') return;
    const k = 0.0022 * meta.sens;
    look.yaw -= clamp(ev.movementX || 0, -200, 200) * k;
    look.pitch = clamp(look.pitch - clamp(ev.movementY || 0, -200, 200) * k, -1.45, 1.45);
  });
  document.addEventListener('mouseleave', () => { mouseX = -1; });
  document.addEventListener('wheel', (ev) => {
    if (mode === 'play' && run) pressed.slot = run.player.cur + (ev.deltaY > 0 ? 1 : -1);
  }, { passive: true });
  document.addEventListener('keydown', (ev) => {
    if (mode === 'play') {
      if (ev.code === 'Space' || ev.code.startsWith('Arrow') || ev.code === 'Tab') ev.preventDefault();
      if (ev.code === 'Escape' || ev.code === 'KeyP') { pause(); return; }
      if (!ev.repeat) {
        if (ev.code === 'Space') pressed.jump = true;
        if (ev.code === 'ShiftLeft' || ev.code === 'ShiftRight') pressed.dash = true;
        if (ev.code === 'KeyE') pressed.power = true;
        const d = /^(Digit|Numpad)([123])$/.exec(ev.code);
        if (d && +d[2] <= run.wands.length) pressed.slot = +d[2] - 1;
      }
      keys.add(ev.code);
    } else if (mode === 'paused' && (ev.code === 'KeyP' || ev.code === 'Escape') && !$('pause').hidden) resume();
    else if (mode === 'overlay' && !$('boon').hidden && /^Digit[123]$/.test(ev.code)) {
      const b = run.choices[+ev.code.slice(5) - 1];
      if (b) { run.chooseBoon(b.id); afterChoice(); }
    }
  });
  document.addEventListener('keyup', (ev) => keys.delete(ev.code));
  root.addEventListener('blur', () => { keys.clear(); mouseFire = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b || b.disabled) return;
    audio.unlock();
    b.blur();
    const act = b.dataset.act;
    if (b.dataset.wand) { selected = b.dataset.wand; audio.play('swap'); renderShop(); return; }
    if (b.dataset.boon) { run.chooseBoon(b.dataset.boon); audio.play('buy'); afterChoice(); return; }
    if (b.dataset.item) { if (run.buy(b.dataset.item)) audio.play('buy'); run.events.length = 0; openMerchant(); return; }
    audio.play('click');
    // Perdre une aventure en cours demande un second clic
    if ((act === 'abandon' || (act === 'run' && adventure)) && !b.dataset.armed) {
      b.dataset.armed = b.textContent;
      b.textContent = 'Confirmer : l’aventure sera perdue';
      return;
    }
    if (act === 'copy-code') {
      const box = $('save-code');
      box.value = makeCode();
      box.select();
      const done = () => { $('save-note').textContent = 'Code copié. Garde-le ou colle-le sur ton autre appareil.'; };
      const manual = () => { $('save-note').textContent = 'Copie le code affiché ci-dessus.'; };
      if (navigator.clipboard) navigator.clipboard.writeText(box.value).then(done, manual);
      else manual();
      return;
    }
    if (act === 'load-code') {
      if (!b.dataset.armed) {
        b.dataset.armed = b.textContent;
        b.textContent = 'Confirmer : la progression ici sera remplacée';
        return;
      }
      if (loadCode($('save-code').value)) location.reload();
      else $('save-note').textContent = 'Ce code n’est pas valide.';
      return;
    }
    if (act === 'run') startRun();
    else if (act === 'continue') continueRun();
    else if (act === 'shop') openShop();
    else if (act === 'camp') toCamp();
    else if (act === 'abandon') { bank(); run = null; forget(); toCamp(); }
    else if (act === 'resume') resume();
    else if (act === 'skip') { run.chooseBoon(null); afterChoice(); }
    else if (act === 'climb') { run.next(); resumeRoom(); }
    else if (act === 'help' || act === 'options') show(act);
    else if (act === 'back') {
      save();
      if (mode === 'shop') toCamp();
      else show(back);
    } else if (act === 'buy') {
      const w = E.wand(selected);
      if (meta.crystals >= w.price && !meta.owned.includes(w.id)) {
        meta.crystals -= w.price;
        meta.owned.push(w.id);
        if (meta.equipped.length < 3) meta.equipped.push(w.id);
        audio.play('buy');
        save();
      }
      renderShop();
    } else if (act === 'equip' || act === 'unequip') {
      if (act === 'unequip') meta.equipped = meta.equipped.filter((id) => id !== selected);
      else {
        if (meta.equipped.length >= 3) meta.equipped.pop();
        meta.equipped.push(selected);
      }
      audio.play('swap');
      save();
      renderShop();
    }
  });

  for (const [id, key] of [['opt-sens', 'sens'], ['opt-volume', 'volume'], ['opt-music', 'music']]) {
    $(id).value = meta[key];
    $(id).addEventListener('input', (ev) => {
      meta[key] = +ev.target.value;
      audio.volume = meta.volume;
      audio.music = meta.music;
      audio.apply();
      save();
    });
  }
  $('opt-quality').value = meta.quality;
  $('opt-quality').addEventListener('change', (ev) => {
    meta.quality = ev.target.value;
    if (!software) renderer.setQuality(meta.quality);
    save();
  });

  /* ---------- Affichage en jeu ---------- */
  function buildBelt() {
    $('belt').innerHTML = run.wands.map((w, i) => {
      const color = `rgb(${w.color.map((c) => Math.round(Math.pow(c, 0.6) * 255)).join(',')})`;
      return `<div class="slot"><kbd>${i + 1}</kbd><i class="dot" style="color:${color}"></i><span>${run.powerOf(w).name}</span><u></u></div>`;
    }).join('');
  }
  function updateHud() {
    const p = run.player;
    $('hp-fill').style.width = clamp((p.hp / p.maxHp) * 100, 0, 100) + '%';
    $('shield-fill').style.width = clamp(((p.shield + p.aegis) / p.maxHp) * 100, 0, 100) + '%';
    $('hp-num').textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    $('mana-fill').style.width = (p.mana / p.maxMana) * 100 + '%';
    $('mana-num').textContent = Math.floor(p.mana);
    $('gold').textContent = run.gold;
    $('souls').textContent = meta.crystals;
    const slots = $('belt').children;
    run.wands.forEach((w, i) => {
      slots[i].classList.toggle('on', i === p.cur);
      const cd = p.powerCd[w.id] || 0;
      slots[i].lastElementChild.style.height = clamp((cd / run.powerOf(w).cd) * 100, 0, 100) + '%';
    });
    const state = `${p.dashes}/${run.maxDashes()}|${JSON.stringify(run.boons)}|${run.zone}.${run.room}`;
    if (state !== hudCache) {
      hudCache = state;
      $('dashes').innerHTML = Array.from({ length: run.maxDashes() }, (_, i) => `<i class="${i < p.dashes ? '' : 'off'}"></i>`).join('');
      $('boon-list').innerHTML = E.BOONS.filter((b) => run.boon(b.id)).map((b) => `<span title="${b.name}">${b.icon}${run.boon(b.id) > 1 ? run.boon(b.id) : ''}</span>`).join('');
      $('place').textContent = run.zoneDef.name;
    }
    const boss = run.foes.find((f) => f.def.boss && !f.dead);
    $('boss').hidden = !boss;
    if (boss) {
      $('boss-name').textContent = boss.def.name;
      $('boss-fill').style.width = (boss.hp / boss.maxHp) * 100 + '%';
    }
    $('hint').textContent = controls.active()
      ? (root.innerHeight > root.innerWidth && run.time < 14 ? 'Tourne ton téléphone pour mieux voir' : '')
      : !locked && mode === 'play' && run.time < 14 ? 'Déplace la souris pour viser (bords de l’écran ou flèches pour tourner)' : '';
  }

  function drawOverlay(dt) {
    const dpr = Math.min(2, root.devicePixelRatio || 1), w = root.innerWidth, h = root.innerHeight;
    if (overlay.width !== Math.round(w * dpr) || overlay.height !== Math.round(h * dpr)) {
      overlay.width = Math.round(w * dpr);
      overlay.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!run || mode === 'menu') return;
    hitMark -= dt;
    ctx.textAlign = 'center';
    for (const n of fx.numbers) {
      const s = renderer.project(n.x, n.y + n.t * 1.1, n.z);
      if (s.behind) continue;
      ctx.globalAlpha = clamp((0.8 - n.t) * 3, 0, 1);
      ctx.font = `bold ${n.crit ? 22 : 16}px Georgia`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#1a0d08';
      ctx.fillStyle = n.crit ? '#ffbf3c' : '#fff';
      if (n.v > 0) { ctx.strokeText(n.v, s.x, s.y); ctx.fillText(n.v, s.x, s.y); }
    }
    ctx.globalAlpha = 1;
    if (mode !== 'play') return;
    const cx = w / 2, cy = h / 2;
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    if (hitMark > 0) {
      ctx.strokeStyle = `rgba(255,230,190,${hitMark * 6})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { ctx.moveTo(cx + x * 6, cy + y * 6); ctx.lineTo(cx + x * 13, cy + y * 13); }
      ctx.stroke();
    }
  }

  /* ---------- Boucle ---------- */
  let damageFlash = 0, pads = { fwd: 0, strafe: 0, fire: false, power: false };
  function tick(dt) {
    if (mode === 'play') {
      // Sans capture de la souris : flèches et bords de l'écran
      let turn = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0);
      if (!locked && mouseX >= 0) {
        if (mouseX < 0.08) turn += 1 - mouseX / 0.08;
        else if (mouseX > 0.92) turn -= (mouseX - 0.92) / 0.08;
      }
      look.yaw += turn * 2.6 * dt;
      look.pitch = clamp(look.pitch + ((keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0)) * 1.8 * dt, -1.45, 1.45);
      const held = (...c) => c.some((k) => keys.has(k));
      const fwd = (held('KeyW') ? 1 : 0) - (held('KeyS') ? 1 : 0), strafe = (held('KeyD') ? 1 : 0) - (held('KeyA') ? 1 : 0);
      const input = {
        fwd: fwd || pads.fwd, strafe: strafe || pads.strafe,
        yaw: look.yaw, pitch: look.pitch, fire: mouseFire || pads.fire, power: pressed.power || pads.power || mousePower || keys.has('KeyE'),
        jump: pressed.jump, dash: pressed.dash, slot: pressed.slot,
      };
      run.update(dt, input);
      pressed.jump = pressed.dash = pressed.power = false;
      pressed.slot = null;
    } else if (run && (run.state === 'dead' || run.state === 'won')) run.update(dt, {});

    if (run) {
      for (const ev of run.events) {
        fx.handle(ev, run);
        audio.event(ev);
        if (ev.type === 'hit') hitMark = 0.16;
        if (ev.type === 'hurt') { damageFlash = Math.min(1, 0.45 + ev.dmg / 40); fx.shake = Math.max(fx.shake, 0.35); }
        if (ev.type === 'death' || ev.type === 'won') { forget(); endT = 2.4; announce(ev.type === 'won' ? 'Le dragon est tombé' : 'Tu es tombé', '', 2.4); }
      }
      run.events.length = 0;
      bank();
      if (mode === 'play') {
        if (run.state === 'cleared') openBoons();
        else if (endT > 0) {
          endT -= dt;
          if (endT <= 0) endScreen(run.state === 'won');
        }
      }
    }
    if (announceT > 0) {
      announceT -= dt;
      if (announceT <= 0) $('announce').classList.remove('show');
    }
    damageFlash = Math.max(0, damageFlash - dt * 1.8);
  }

  function frame(dt) {
    time += dt;
    pads = controls.update(dt);
    const frozen = mode === 'paused';
    if (!frozen) {
      tick(dt);
      fx.update(dt, arena, cam);
    }

    if (run) {
      const p = run.player;
      const sh = fx.shake * fx.shake * 0.22;
      const speed = p.ground ? clamp(Math.hypot(p.vx, p.vz) / 7, 0, 1) : 0;
      cam.x = p.x + (Math.random() - 0.5) * sh;
      cam.y = p.y + E.EYE + Math.abs(Math.sin(p.walk * 1.5)) * 0.045 * speed + (Math.random() - 0.5) * sh;
      cam.z = p.z + (Math.random() - 0.5) * sh;
      cam.yaw = mode === 'play' ? look.yaw : cam.yaw;
      cam.pitch = mode === 'play' ? look.pitch : cam.pitch;
      const side = p.vx * Math.cos(cam.yaw) - p.vz * Math.sin(cam.yaw);
      cam.roll = damp(cam.roll, -side * 0.0035, 8, dt);
      cam.fov = damp(cam.fov, p.dashT > 0 ? 82 : 70, 10, dt);
      if (run.state === 'dead') {
        cam.y = damp(cam.y, p.y + 0.35, 2, dt);
        cam.roll = damp(cam.roll, 0.7, 2, dt);
      }
    } else {
      cam.x = Math.sin(time * 0.07) * 1.6;
      cam.z = 11.5;
      cam.y = camp.height(cam.x, cam.z) + 2.3;
      cam.yaw = Math.sin(time * 0.07) * 0.12 + (mode === 'shop' ? 0 : 0.1);
      cam.pitch = 0.09;
      cam.roll = 0;
      cam.fov = 66;
    }

    renderer.begin();
    const skin = renderer.skin;
    fx.draw(renderer, run, arena, time, skin);
    if (run) {
      for (const f of run.foes) E.View.drawFoe(skin, f, arena.height(f.x, f.z));
      if (run.state !== 'dead') {
        const p = run.player, hand = renderer.hand;
        hand.push().translate(cam.x, cam.y, cam.z).rotY(cam.yaw).rotX(cam.pitch).rotZ(cam.roll);
        E.View.hand(hand, run.wand, p, time);
        const tip = hand.world([0.1, -0.08, -0.75]);
        const k = 0.5 + Math.max(0, 1 - p.castT / 0.25) * 2.2;
        renderer.light(tip[0], tip[1], tip[2], run.wand.color[0] * k, run.wand.color[1] * k, run.wand.color[2] * k, 4.5);
        hand.pop();
      }
    } else {
      // Le dragon tourne autour de la cime
      const a = time * 0.11;
      E.View.drawFoe(skin, {
        type: 'dragon', def: E.FOES.dragon, born: 9, t: time, fly: 1, phase: 0, frozen: 0, flash: 0, dead: false,
        x: Math.cos(a) * 52, y: 46 + Math.sin(time * 0.5) * 3, z: -122 + Math.sin(a) * 34, yaw: Math.atan2(Math.sin(a) * 52, -Math.cos(a) * 34),
      }, 0);
      if (mode === 'shop') {
        const hand = renderer.hand, w = E.wand(selected);
        const narrow = root.innerWidth < 640;
        const aspect = root.innerWidth / root.innerHeight;
        hand.push().translate(cam.x, cam.y, cam.z).rotY(cam.yaw).rotX(cam.pitch);
        hand.translate(narrow ? 0 : 0.14 * clamp(aspect, 0.8, 1.9), narrow ? -0.08 : 0.07, -0.5).rotZ(-0.6).rotY(time * 0.9).rotX(Math.PI / 2).translate(0, 0, 0.145);
        hand.scale(narrow ? 0.6 : 0.82);
        E.View.wandModel(hand, w, 0.15 + 0.15 * Math.sin(time * 3));
        const tip = hand.world([0, 0, -0.42]);
        renderer.light(tip[0], tip[1], tip[2], w.color[0] * 0.8, w.color[1] * 0.8, w.color[2] * 0.8, 3);
        hand.pop();
        for (let i = 0; i < 3; i++) {
          const b = time * 1.7 + i * 2.1;
          fx.add({ x: tip[0] + Math.cos(b) * 0.02, y: tip[1] + Math.sin(b) * 0.02, z: tip[2], color: [w.color[0] * 3, w.color[1] * 3, w.color[2] * 3], size: 0.004, life: 0.5, vy: 0.03 });
        }
      }
    }

    const p = run && run.player;
    renderer.render(cam, {
      time, damage: damageFlash * 0.8, low: p && run.state === 'fight' && p.hp < p.maxHp * 0.28 ? 0.5 : 0,
      speed: p && p.dashT > 0 ? 0.8 : 0, death: run && run.state === 'dead' ? 1 : 0, bloom: 0.085,
    });
    drawOverlay(dt);
    if (run) updateHud();
  }

  function loop(now) {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    try {
      frame(dt);
    } catch (e) {
      console.error(e);
      mode = 'error';
      $('loading').hidden = false;
      $('load-text').textContent = 'Erreur : ' + e.message;
      return;
    }
    fpsFrames++;
    fpsTime += dt;
    if (fpsTime > 1.5) {
      if (!software) renderer.adapt(fpsFrames / fpsTime);
      fpsFrames = fpsTime = 0;
    }
    root.requestAnimationFrame(loop);
  }

  function boot() {
    controls = E.Controls({
      look, pressed, pause,
      get mode() { return mode; },
      get run() { return run; },
      get sens() { return meta.sens; },
      unlockAudio: () => audio.unlock(),
    });
    // Première visite sur téléphone : image plus légère (réglable dans les options)
    if (controls.touch && !meta.tunedForTouch) { meta.quality = 'basse'; meta.tunedForTouch = true; save(); $('opt-quality').value = meta.quality; }
    try {
      // Sans carte graphique (certains aperçus intégrés), on allège l'image et le décor
      const probe = document.createElement('canvas').getContext('webgl2');
      const info = probe && probe.getExtension('WEBGL_debug_renderer_info');
      software = !!info && /basic render|swiftshader|llvmpipe|software/i.test(probe.getParameter(info.UNMASKED_RENDERER_WEBGL));
      E.World.lite = software || controls.touch;
      renderer = new E.Renderer(canvas, software ? 'apercu' : meta.quality);
      textures = E.makeTextures(renderer, renderer.q.tex);
    } catch (e) {
      $('load-text').textContent = 'Impossible de démarrer : ' + e.message;
      throw e;
    }
    audio.volume = meta.volume;
    audio.music = meta.music;
    const step = () => {
      const more = textures.step();
      $('load-fill').style.width = textures.progress * 90 + '%';
      if (more) { setTimeout(step, 0); return; }
      renderer.setTextures(textures);
      camp = E.World.build(E.CAMP, 11);
      toCamp();
      $('loading').hidden = true;
      last = performance.now();
      root.requestAnimationFrame(loop);
    };
    setTimeout(step, 30);
  }

  // Accès pour les essais
  root.MDS = {
    meta,
    get run() { return run; },
    get mode() { return mode; },
    get renderer() { return renderer; },
    startRun, continueRun, toCamp, openShop, pause, resume, look, frame,
  };
  boot();
})(window);
