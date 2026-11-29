// Staged scenes for the four screenshots. `?shot=title|play|twist|fall&seed=N` poses the game in a
// scene worth photographing and sets window.__shotReady once it has drawn a few frames. Every scene
// is built from the game's own blocks and its own camera: nothing here paints a pixel by hand, and
// the photo-freeze only stops the clock while the shutter is open.
(function () {
  'use strict';
  const FW = (window.FW = window.FW || {});
  const B = FW.blocks.B;

  function put(game, x, y, z, id) {
    game.world.setRaw(Math.round(x), Math.round(y), Math.round(z), id);
  }
  function air(game, x, y, z) {
    game.world.setRaw(Math.round(x), Math.round(y), Math.round(z), 0);
  }

  // Point the camera's forward vector at a world point, in whichever gravity is in force.
  function aim(game, tx, ty, tz) {
    const p = game.player;
    const eye = p.eyePosition();
    const dx = tx - eye[0];
    const dy = ty - eye[1];
    const dz = tz - eye[2];
    const flat = Math.hypot(dx, dz) || 0.0001;
    p.yaw = Math.atan2(-dx, -dz);
    p.pitch = Math.max(-1.45, Math.min(1.45, Math.atan2(dy, flat) * -p.gravity));
  }

  function place(game, x, y, z, gravity) {
    const p = game.player;
    p.gravity = gravity;
    p.roll = gravity > 0 ? Math.PI : 0;
    p.rollTarget = p.roll;
    p.pos = { x: x, y: y, z: z };
    p.vel = { x: 0, y: 0, z: 0 };
    p.onGround = true;
  }

  // Stand on a column of the lower island (dir 1) or hang under a column of the upper one (dir -1).
  function stand(game, x, z, dir, dx, dz) {
    const surface = game.world.surface(Math.round(x), Math.round(z), dir);
    if (surface < 0) return false;
    const p = game.player;
    p.pos = {
      x: Math.round(x) + 0.5 + (dx || 0),
      y: dir > 0 ? surface + 1 : surface - 1.72,
      z: Math.round(z) + 0.5 + (dz || 0),
    };
    p.vel = { x: 0, y: 0, z: 0 };
    p.onGround = true;
    return true;
  }

  function node(game, dir, x) {
    return game.world.nodes.find((n) => n.dir === dir && Math.round(n.x) === x) || game.world.nodes[0];
  }

  // Rebuild every chunk once and settle the camera's roll, so the scene is final before the shot.
  function settle(game) {
    game.player.roll = game.player.gravity > 0 ? Math.PI : 0;
    game.player.rollTarget = game.player.roll;
    game.world.markAll();
    game.renderer.syncDirty(999);
    game.shake = 0;
  }

  function beginPlay(game) {
    game.frozen = true;
    game.state = 'play';
    game.hud.setScreen('game');
    game.hud.last = {};
    game.time = 0;
  }

  function apply(game, name) {
    game.frozen = true;
    if (name === 'title') {
      game.state = 'title';
      game.hud.setScreen('title');
      game.titleAngle = 2.15;
    } else if (name === 'play') {
      // A camp on the lower island: a pit dug in the foreground, a raised rime walkway, a quartz
      // lamp, and a sunshard still standing in its bloomquartz formation across the clearing.
      beginPlay(game);
      game.charges = 2;
      game.chargeTime = 5.5;
      game.tether = 74;
      game.shards = 2;
      game.score = 1180;
      game.time = 104;
      game.player.inv[1] = 11;
      game.player.inv[5] = 4;
      game.player.inv[6] = 3;
      game.player.slot = 4;

      // a shaft dug in the foreground, a rime walkway laid beside the shard formation, and a quartz
      // lantern: the marks of a player who has been mining and building here
      const n = node(game, 1, 47);
      const s = game.world.surface(41, 38, 1);
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) {
          for (let k = 0; k < 3; k++) air(game, 41 + i, s - k, 38 + j);
        }
      }
      put(game, 42, s - 3, 39, B.QUARTZ);
      put(game, 43, s - 2, 40, B.SOOT);
      put(game, 41, s - 1, 38, B.SOOT);
      for (let i = 0; i < 3; i++) {
        const g = game.world.surface(45 + i, 36, 1);
        put(game, 45 + i, g + 1, 36, i % 2 ? B.RIME : B.PUFF);
        if (i === 2) put(game, 47, g + 2, 36, B.RIME);
      }
      const l = game.world.surface(39, 40, 1);
      put(game, 39, l + 1, 40, B.QUARTZ);
      put(game, 39, l + 2, 40, B.QUARTZ);
      put(game, 40, l + 1, 41, B.RIME);

      stand(game, 36, 30, 1);
      aim(game, 44, 30.5, 41);
    } else if (name === 'twist') {
      // Hanging under the inverted island with a walkway the player has built along its crust, the
      // low island lying far off below and gravity pulling the other way.
      beginPlay(game);
      game.charges = 1;
      game.chargeTime = 9;
      game.tether = 58;
      game.shards = 5;
      game.score = 2380;
      game.time = 241;
      game.player.inv[5] = 9;
      game.player.inv[6] = 3;
      game.player.slot = 5;

      game.player.gravity = 1;
      const n = node(game, -1, 48);
      // a platform the player has hung against the ceiling: the floor of the inverted world
      for (let x = 39; x <= 43; x++) {
        for (let z = 34; z <= 35; z++) {
          const c = game.world.surface(x, z, -1);
          if (c > 0) put(game, x, c - 1, z, (x + z) % 2 ? B.RIME : B.PUFF);
        }
      }
      const pc = game.world.surface(43, 35, -1);
      put(game, 43, pc - 2, 35, B.QUARTZ);
      put(game, 43, pc - 3, 35, B.QUARTZ);
      put(game, 41, pc - 2, 34, B.CAP);

      stand(game, 36, 33, -1);
      aim(game, n.x, n.y + 0.6, n.z);
    } else if (name === 'fall') {
      // Out of tether in the hollow, between the two worlds, with the fall already under way.
      beginPlay(game);
      game.shards = 7;
      game.score = 3410;
      game.tether = 0;
      game.charges = 0;
      game.time = 312;
      place(game, 32.5, 40.0, 38.5, -1);
      aim(game, 30, 29, 41);
      settle(game);
      game.lose('void');
      return readyUp(game);
    }
    settle(game);
    readyUp(game);
  }

  function readyUp(game) {
    let frames = 0;
    const wait = () => {
      if (++frames >= 5) {
        window.__shotReady = true;
        return;
      }
      requestAnimationFrame(wait);
    };
    requestAnimationFrame(wait);
  }

  FW.shots = { apply: apply };
})();
