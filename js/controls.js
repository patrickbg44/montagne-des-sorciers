/* Écran tactile et manette : ils complètent le clavier et la souris */
(function (root) {
  'use strict';
  const E = root.E;
  const { clamp, wrapAngle, anglesTo } = E;
  const $ = (id) => document.getElementById(id);

  E.Controls = function (game) {
    const touch = !!(root.matchMedia && root.matchMedia('(pointer: coarse)').matches);
    if (touch) document.body.classList.add('touch');
    const stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 };
    const drags = new Map(); // doigts qui tournent la vue
    const held = new Map(); // doigts posés sur un bouton
    const state = { fwd: 0, strafe: 0, fire: false, power: false };
    let lastTouch = -1e9, padUsed = false, before = [], focus = 0, repeat = 0;

    const turn = (dx, dy, k) => {
      game.look.yaw -= dx * k;
      game.look.pitch = clamp(game.look.pitch - dy * k, -1.45, 1.45);
    };
    const nextWand = (step) => { if (game.run) game.pressed.slot = game.run.player.cur + step; };

    /* ---------- Tactile ---------- */
    const layer = $('touch');
    const drawStick = () => {
      const base = $('stick');
      base.hidden = stick.id === null;
      base.style.left = stick.x0 + 'px';
      base.style.top = stick.y0 + 'px';
      base.firstElementChild.style.transform = `translate(${stick.x * 40}px, ${stick.y * 40}px)`;
    };
    function release() {
      stick.id = null;
      stick.x = stick.y = 0;
      drags.clear();
      held.clear();
      for (const b of layer.querySelectorAll('.on')) b.classList.remove('on');
      drawStick();
    }
    document.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType !== 'touch') return;
      lastTouch = performance.now();
      padUsed = false;
      document.body.classList.add('touch');
    }, true);
    layer.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      if (game.mode !== 'play') return;
      const b = ev.target.closest('[data-touch]');
      if (b) {
        const act = b.dataset.touch;
        held.set(ev.pointerId, b);
        b.classList.add('on');
        if (act === 'jump') game.pressed.jump = true;
        else if (act === 'dash') game.pressed.dash = true;
        else if (act === 'power') game.pressed.power = true;
        else if (act === 'swap') nextWand(1);
        else if (act === 'pause') { release(); game.pause(); return; }
        // En gardant le doigt sur le tir, on peut aussi viser
        if (act === 'fire') drags.set(ev.pointerId, [ev.clientX, ev.clientY]);
      } else if (ev.clientX < root.innerWidth * 0.45 && stick.id === null) {
        Object.assign(stick, { id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, x: 0, y: 0 });
        drawStick();
      } else drags.set(ev.pointerId, [ev.clientX, ev.clientY]);
      try { layer.setPointerCapture(ev.pointerId); } catch (e) { /* doigt déjà relevé */ }
    });
    layer.addEventListener('pointermove', (ev) => {
      if (ev.pointerId === stick.id) {
        const dx = (ev.clientX - stick.x0) / 55, dy = (ev.clientY - stick.y0) / 55, l = Math.max(1, Math.hypot(dx, dy));
        stick.x = dx / l;
        stick.y = dy / l;
        drawStick();
      }
      const last = drags.get(ev.pointerId);
      if (last) {
        if (game.mode === 'play') turn(ev.clientX - last[0], ev.clientY - last[1], 0.0055 * game.sens);
        drags.set(ev.pointerId, [ev.clientX, ev.clientY]);
      }
    });
    const up = (ev) => {
      if (ev.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; drawStick(); }
      drags.delete(ev.pointerId);
      const b = held.get(ev.pointerId);
      if (b) b.classList.remove('on');
      held.delete(ev.pointerId);
    };
    layer.addEventListener('pointerup', up);
    layer.addEventListener('pointercancel', up);

    /* ---------- Manette ---------- */
    // Boutons visibles de l'écran affiché, dans l'ordre de lecture
    const items = () => [...document.querySelectorAll('.screen:not([hidden]) button, .screen:not([hidden]) input, .screen:not([hidden]) select')]
      .filter((el) => !el.disabled && el.offsetParent !== null || el.closest('#wand-card') && !el.disabled);
    function mark(list) {
      for (const el of document.querySelectorAll('.pad-focus')) el.classList.remove('pad-focus');
      if (!padUsed || !list.length) return;
      focus = ((focus % list.length) + list.length) % list.length;
      list[focus].classList.add('pad-focus');
      list[focus].scrollIntoView({ block: 'nearest' });
    }
    let shown = '';
    function menus(hit, lx, ly, dt) {
      const list = items();
      // Nouvel écran : on repart de son premier bouton
      const screen = document.querySelector('.screen:not([hidden])');
      if (screen && screen.id !== shown) { shown = screen.id; focus = 0; }
      const dx = hit(15) ? 1 : hit(14) ? -1 : 0;
      let dy = hit(13) ? 1 : hit(12) ? -1 : 0, sx = dx;
      repeat -= dt;
      if (Math.abs(lx) < 0.5 && Math.abs(ly) < 0.5) repeat = 0;
      else if (repeat <= 0) {
        repeat = 0.24;
        if (Math.abs(ly) >= Math.abs(lx)) dy = Math.sign(ly);
        else sx = Math.sign(lx);
      }
      const el = list[focus];
      if (sx && el && el.tagName === 'INPUT') {
        el.value = +el.value + sx * +el.step * 2;
        el.dispatchEvent(new Event('input'));
      } else if (sx && el && el.tagName === 'SELECT') {
        el.selectedIndex = clamp(el.selectedIndex + sx, 0, el.options.length - 1);
        el.dispatchEvent(new Event('change'));
      } else if (dy || sx) focus += dy || sx;
      if (hit(0) && list[focus] && list[focus].tagName === 'BUTTON') list[focus].click();
      if (hit(1) || hit(9)) {
        const back = list.find((b) => b.dataset.act === 'back' || b.dataset.act === 'resume');
        if (back) back.click();
      }
      mark(items());
    }

    function pad(dt) {
      const gp = [...((navigator.getGamepads && navigator.getGamepads()) || [])].find((g) => g && g.connected);
      if (!gp) { before = []; return null; }
      const down = gp.buttons.map((b) => b.pressed || b.value > 0.35);
      const hit = (i) => down[i] && !before[i];
      const axis = (i) => { const v = gp.axes[i] || 0; return Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84; };
      const lx = axis(0), ly = axis(1), rx = axis(2), ry = axis(3);
      if (down.some(Boolean) || lx || ly || rx || ry) {
        padUsed = true;
        document.body.classList.remove('touch');
      }
      let out = null;
      if (game.mode === 'play') {
        mark([]);
        if (hit(9)) game.pause();
        else {
          if (hit(0)) game.pressed.jump = true;
          if (hit(1)) game.pressed.dash = true;
          if (hit(2) || hit(6)) game.pressed.power = true;
          if (hit(3) || hit(5)) nextWand(1);
          if (hit(4)) nextWand(-1);
          // Réponse progressive : précis au centre, rapide en butée
          turn(rx * Math.abs(rx) * 3.4 * dt, ry * Math.abs(ry) * 2.4 * dt, game.sens);
          out = { fwd: -ly, strafe: lx, fire: !!down[7], power: !!(down[6] || down[2]) };
        }
      } else if (padUsed) {
        if (hit(0) || hit(9)) game.unlockAudio();
        menus(hit, lx, ly, dt);
      }
      before = down;
      return out;
    }

    // Aide à la visée : la vue glisse vers la créature proche du réticule pendant le tir
    function assist(dt) {
      const run = game.run, p = run.player;
      let best = 0.16, goal = null;
      for (const f of run.foes) {
        if (f.dead || f.born < 0 || f.act === 'intro') continue;
        for (const s of E.foeSpheres(f)) {
          const a = anglesTo(s.x - p.x, s.y - (p.y + E.EYE), s.z - p.z);
          const d = Math.hypot(wrapAngle(a.yaw - game.look.yaw), a.pitch - game.look.pitch);
          if (d < best) { best = d; goal = a; }
        }
      }
      if (!goal) return;
      const k = 1 - Math.exp(-5 * dt);
      game.look.yaw += wrapAngle(goal.yaw - game.look.yaw) * k;
      game.look.pitch += (goal.pitch - game.look.pitch) * k;
    }

    return {
      touch,
      // Vrai juste après un toucher : ignore la fausse souris que le navigateur en déduit
      recentTouch: () => performance.now() - lastTouch < 900,
      active: () => padUsed || document.body.classList.contains('touch'),
      release,
      update(dt) {
        const playing = game.mode === 'play';
        layer.hidden = !(playing && document.body.classList.contains('touch') && !padUsed);
        if (!playing && (stick.id !== null || held.size || drags.size)) release();
        const g = pad(dt);
        const fire = [...held.values()].some((b) => b.dataset.touch === 'fire');
        state.fwd = g ? g.fwd : -stick.y;
        state.strafe = g ? g.strafe : stick.x;
        state.fire = fire || !!(g && g.fire);
        state.power = !!(g && g.power);
        if (playing && state.fire && (padUsed || document.body.classList.contains('touch'))) assist(dt);
        return state;
      },
    };
  };
})(window);
