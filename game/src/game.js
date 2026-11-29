// The game itself: the loop, the states (title, play, paused, won, lost), the scoring, the tether
// and the gravity flip. Everything the player does goes through here, and every screen is reachable
// from here: DESCEND, pause, win, lose, and descend again.
(function () {
  'use strict';
  const FW = window.FW;
  const B = FW.blocks.B;
  const SHARDS = FW.blocks.shardTotal;
  const MAX_CHARGES = 3;
  const CHARGE_TIME = 16; // seconds to earn back one inversion
  const TETHER_MAX = 100;
  const TETHER_DRAIN = 22; // per second while hanging in the hollow
  const TETHER_REGEN = 58; // per second with ground under you
  const MINE_CD = 0.22;

  const norm3 = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };

  function Game() {
    this.canvas = document.getElementById('view');
    this.renderer = new FW.Renderer(this.canvas, FW.blocks.atlasCanvas);
    this.audio = new FW.Audio();
    this.input = new FW.Input(this.canvas);
    this.hud = new FW.Hud(this);

    const params = new URLSearchParams(window.location.search);
    this.shot = params.get('shot');
    this.seed = Number(params.get('seed')) || 20261129;

    this.world = new FW.World(this.seed);
    this.renderer.setWorld(this.world);
    this.player = new FW.Player(this.world);

    this.state = 'title';
    this.score = 0;
    this.shards = 0;
    this.charges = 2;
    this.chargeTime = 0;
    this.tether = TETHER_MAX;
    this.time = 0;
    this.clock = 0;
    this.mineCd = 0;
    this.placeCd = 0;
    this.shake = 0;
    this.titleAngle = 0.7;
    this.highlight = null;
    this.pending = [];
    this.ready = false;
    this.last = performance.now();

    this.bind();
    this.hud.setScreen('title');

    if (this.shot) FW.shots.apply(this, this.shot);
    window.FW_GAME = this;
    this.tick = this.tick.bind(this);
    requestAnimationFrame(this.tick);
  }

  Game.prototype.bind = function () {
    const canvas = this.canvas;
    document.getElementById('startBtn').addEventListener('click', () => this.start(true));
    document.getElementById('retryBtn').addEventListener('click', () => this.restart());
    document.getElementById('resumeBtn').addEventListener('click', () => this.resume());
    document.getElementById('pause').addEventListener('click', () => this.resume());
    canvas.addEventListener('click', () => {
      if (this.shot) return;
      if (this.state === 'play' && document.pointerLockElement !== canvas) this.lockMouse();
    });
    window.addEventListener('resize', () => this.renderer.resize());
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== canvas && this.state === 'play' && !this.shot) this.pause();
    });
  };

  Game.prototype.lockMouse = function () {
    const req = this.canvas.requestPointerLock && this.canvas.requestPointerLock();
    if (req && req.catch) req.catch(() => {});
  };

  Game.prototype.start = function (lock) {
    this.audio.ensure();
    this.state = 'play';
    this.hud.setScreen('game');
    if (lock) this.lockMouse();
    this.hud.toast('Nine sunshards: four below, five hanging above');
  };

  Game.prototype.pause = function () {
    if (this.state !== 'play') return;
    this.state = 'paused';
    this.hud.setScreen('paused');
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  };

  Game.prototype.resume = function () {
    if (this.state !== 'paused') return;
    this.state = 'play';
    this.hud.setScreen('game');
    this.lockMouse();
  };

  Game.prototype.restart = function () {
    this.audio.ensure();
    this.world = new FW.World(this.seed);
    this.renderer.setWorld(this.world);
    this.player = new FW.Player(this.world);
    this.score = 0;
    this.shards = 0;
    this.charges = 2;
    this.chargeTime = 0;
    this.tether = TETHER_MAX;
    this.time = 0;
    this.shake = 0;
    this.highlight = null;
    this.state = 'play';
    this.hud.setScreen('game');
    this.hud.last = {};
    this.lockMouse();
  };

  Game.prototype.tick = function (now) {
    const dt = Math.min(0.05, Math.max(0.0005, (now - this.last) / 1000));
    this.last = now;
    this.clock += dt;
    this.handleKeys();
    this.renderer.syncDirty(2);
    if (this.state === 'play') this.updatePlay(dt);
    else if (this.state === 'title' && !this.frozen) this.titleAngle += dt * 0.07;
    this.draw();
    this.hud.update(this.hudState());
    if (!this.ready) {
      this.ready = true;
      document.body.classList.add('ready');
    }
    requestAnimationFrame(this.tick);
  };

  Game.prototype.hudState = function () {
    let objective = 'Mine the four sunshards on the lower island.';
    if (this.shards >= SHARDS) objective = 'All nine are yours.';
    else if (this.shards >= 4) objective = 'Mine the rest: G inverts gravity, and they hang above.';
    return {
      score: this.score,
      shards: this.shards,
      charges: this.charges,
      chargeFill: this.charges >= MAX_CHARGES ? 0 : this.chargeTime / CHARGE_TIME,
      tether: this.tether,
      gravity: this.player.gravity,
      slot: this.player.slot,
      inv: this.player.inv,
      objective: objective,
    };
  };

  Game.prototype.handleKeys = function () {
    // Mouse look. The yaw sign follows the player's own up, so turning right turns the view right
    // whichever way gravity is pulling.
    const look = this.input.takeLook();
    if (this.state === 'play' && (look.dx !== 0 || look.dy !== 0)) {
      const sens = 0.0026;
      const upDir = -this.player.gravity;
      this.player.yaw -= upDir * look.dx * sens;
      this.player.pitch -= look.dy * sens;
      this.player.pitch = Math.max(-1.48, Math.min(1.48, this.player.pitch));
    }

    const presses = this.input.takePresses();
    this.pending = this.input.takeButtons();
    for (const code of presses) {
      if (code === 'Escape') {
        if (this.state === 'play') this.pause();
        continue;
      }
      if (code === 'KeyG' && this.state === 'play') {
        this.tryFlip();
        continue;
      }
      if (code === 'KeyM') {
        this.audio.muted = !this.audio.muted;
        this.hud.toast(this.audio.muted ? 'Sound off' : 'Sound on');
        continue;
      }
      if (code === 'KeyR' && (this.state === 'won' || this.state === 'lost')) {
        this.restart();
        continue;
      }
      if (code === 'Enter' || code === 'Space') {
        if (this.state === 'title') {
          this.start(true);
          continue;
        }
        if (this.state === 'won' || this.state === 'lost') {
          this.restart();
          continue;
        }
        if (this.state === 'paused') {
          this.resume();
          continue;
        }
      }
      if (code.indexOf('Digit') === 0) {
        const n = Number(code.slice(5)) - 1;
        if (n >= 0 && n < FW.blocks.PALETTE.length) this.player.slot = n;
      }
    }
    const wheel = this.input.takeWheel();
    if (wheel && this.state === 'play') {
      const len = FW.blocks.PALETTE.length;
      this.player.slot = (this.player.slot + (wheel > 0 ? 1 : len - 1)) % len;
    }
  };

  Game.prototype.tryFlip = function () {
    if (this.charges <= 0) {
      this.audio.deny();
      this.hud.flash('deny');
      this.hud.toast('No inversion left — mine a sunshard, or wait for one');
      return;
    }
    this.charges--;
    this.player.flip();
    this.audio.flip();
    this.hud.flash('flip');
    this.hud.toast(this.player.gravity > 0 ? 'GRAVITY INVERTED — you fall up' : 'GRAVITY RESTORED — you fall down');
  };

  Game.prototype.updatePlay = function (dt) {
    // Staged screenshots hold the world still, like a photo mode: the scene is posed, not played.
    if (this.frozen) return;
    this.time += dt;
    this.mineCd = Math.max(0, this.mineCd - dt);
    this.placeCd = Math.max(0, this.placeCd - dt);
    this.shake *= Math.pow(0.02, dt);

    if (this.charges < MAX_CHARGES) {
      this.chargeTime += dt;
      if (this.chargeTime >= CHARGE_TIME) {
        this.chargeTime = 0;
        this.charges = Math.min(MAX_CHARGES, this.charges + 1);
        this.hud.toast('A fresh inversion is ready');
        this.audio.tone(660, 0.18, 'sine', 0.06, 880);
      }
    }

    const locked = !this.shot && document.pointerLockElement === this.canvas;
    const event = this.player.update(dt, this.input, locked);
    if (event === 'jump') this.audio.jump();
    if (event === 'land') this.shake = Math.min(0.45, this.shake + 0.14);

    // The hollow drinks the tether of anyone hanging with nothing under them.
    const hanging = !this.player.onGround && this.player.dropBelow(6) >= 3;
    if (hanging) this.tether -= TETHER_DRAIN * dt;
    else this.tether += TETHER_REGEN * dt;
    this.tether = Math.max(0, Math.min(TETHER_MAX, this.tether));

    if (this.tether <= 0) return this.lose('tether');
    if (this.player.pos.y < -2) return this.lose('void');
    if (this.player.pos.y > FW.World.DIMS.H + 3) return this.lose('above');

    if (this.pending.indexOf('right') >= 0 && this.placeCd <= 0) this.place();
    if (this.input.buttons.left && this.mineCd <= 0) this.mine();
    this.pending = [];
  };

  Game.prototype.mine = function () {
    const hit = this.player.ray(6);
    if (!hit.hit) return;
    const id = this.world.get(hit.x, hit.y, hit.z);
    if (id === 0) return;
    this.world.set(hit.x, hit.y, hit.z, 0);
    this.mineCd = MINE_CD;
    this.shake = Math.min(0.55, this.shake + 0.3);
    if (id === B.SHARD) {
      this.shards++;
      this.score += 250;
      this.charges = Math.min(MAX_CHARGES, this.charges + 1);
      this.audio.shard();
      this.hud.flash('shard');
      if (this.shards >= SHARDS) {
        this.hud.toast('The ninth sunshard breaks free');
        this.win();
      } else {
        this.hud.toast('SUNSHARD ' + this.shards + ' / ' + SHARDS + ' — inversion charge +1');
      }
      return;
    }
    const def = FW.blocks.BLOCKS[id];
    if (def && def.place) this.player.inv[id] = Math.min(999, (this.player.inv[id] || 0) + 1);
    this.score += 4;
    this.audio.mine(id);
  };

  Game.prototype.place = function () {
    const id = this.player.heldBlock();
    const def = FW.blocks.BLOCKS[id];
    if (!(this.player.inv[id] > 0)) {
      this.audio.deny();
      this.hud.toast('No ' + def.name + ' left — mine some first');
      return;
    }
    const hit = this.player.ray(6);
    if (!hit.hit) return;
    const x = hit.x + hit.nx;
    const y = hit.y + hit.ny;
    const z = hit.z + hit.nz;
    const D = FW.World.DIMS;
    if (x < 0 || x >= D.W || y < 0 || y >= D.H || z < 0 || z >= D.D) return;
    if (this.world.get(x, y, z) !== 0) return;
    if (this.player.blockWouldHitMe(x, y, z)) return;
    this.world.set(x, y, z, id);
    this.player.inv[id]--;
    this.score += 2;
    this.placeCd = 0.16;
    this.audio.place();
  };

  Game.prototype.win = function () {
    if (this.state !== 'play') return;
    this.state = 'won';
    this.score += 600 + Math.max(0, 1200 - Math.floor(this.time) * 4);
    this.hud.showOver(true, {
      line: 'Nine sunshards, one inverted sky, and the hollow shut again. The islands will keep their light a while longer.',
      score: this.score,
      shards: this.shards,
      time: formatTime(this.time),
    });
    this.audio.win();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  };

  Game.prototype.lose = function (reason) {
    if (this.state !== 'play') return;
    this.state = 'lost';
    let line = 'You stepped off the island and the hollow took the rest of you.';
    let title = 'LOST TO THE HOLLOW';
    let kicker = 'THE HOLLOW KEEPS YOU';
    if (reason === 'tether') {
      title = 'OUT OF TETHER';
      kicker = 'NOTHING UNDER YOU';
      line = 'You hung between the islands until the tether ran dry. Land sooner, or carry more sunshards.';
    } else if (reason === 'above') {
      title = 'THROUGH THE SKY';
      kicker = 'YOU BROKE THE CEILING';
      line = 'You cut through the roof of the world and kept falling up, out of anywhere.';
    }
    this.hud.showOver(false, {
      kicker: kicker,
      title: title,
      line: line,
      score: this.score,
      shards: this.shards,
      time: formatTime(this.time),
    });
    this.audio.lose();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  };

  Game.prototype.draw = function () {
    const r = this.renderer;
    r.resize();
    let eye;
    let forward;
    let up;
    let fov;
    let highlight = null;
    let flip = this.player.gravity > 0;

    if (this.state === 'title') {
      const a = this.titleAngle;
      eye = [32 + Math.cos(a) * 80, 33, 32 + Math.sin(a) * 80];
      forward = norm3([32 - eye[0], 38 - eye[1], 31 - eye[2]]);
      up = [0, 1, 0];
      fov = 58;
      flip = false;
    } else {
      const basis = this.player.basis();
      eye = this.player.eyePosition();
      forward = basis.forward;
      up = basis.up;
      fov = 74;
      if (this.state === 'play') {
        const hit = this.player.ray(6);
        if (hit.hit) highlight = { x: hit.x, y: hit.y, z: hit.z };
      }
      if (this.shake > 0.003) {
        const s = this.shake * 0.16;
        eye = [eye[0] + (Math.random() - 0.5) * s, eye[1] + (Math.random() - 0.5) * s, eye[2] + (Math.random() - 0.5) * s];
      }
    }

    let tint = [1, 1, 1];
    let fog = [0.33, 0.42, 0.56];
    const sky = {
      low: [0.4, 0.5, 0.66],
      high: [0.07, 0.09, 0.22],
      sun: [1.0, 0.8, 0.48],
      voidColor: [0.05, 0.02, 0.1],
      void: 0.92,
      flip: flip,
      dim: 0,
    };
    if (this.state === 'lost') {
      tint = [0.96, 0.8, 1.0];
      fog = [0.31, 0.2, 0.4];
      sky.low = [0.36, 0.22, 0.45];
      sky.high = [0.1, 0.05, 0.18];
      sky.dim = 0.45;
      sky.void = 1;
    } else if (this.state === 'won') {
      tint = [1.1, 1.05, 0.92];
      fog = [0.46, 0.5, 0.62];
      sky.low = [0.62, 0.62, 0.66];
      sky.high = [0.14, 0.14, 0.3];
    }

    // The title is a portrait of the whole world from far outside it: no near fog, or the islands
    // would wash out into the sky before the player ever reached them.
    const fogNear = this.state === 'title' ? 130 : 38;
    const fogFar = this.state === 'title' ? 260 : 100;
    r.draw({
      eye: eye,
      forward: forward,
      up: up,
      fov: fov,
      tint: tint,
      fog: fog,
      fogNear: fogNear,
      fogFar: fogFar,
      sky: sky,
      highlight: highlight,
      time: this.clock,
    });
  };

  function formatTime(t) {
    const s = Math.max(0, Math.floor(t));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  FW.Game = Game;
  window.addEventListener('DOMContentLoaded', () => {
    try {
      new Game();
    } catch (err) {
      const boot = document.getElementById('boot');
      if (boot) {
        boot.innerHTML =
          '<div class="boot-inner"><div class="boot-name">FALLWARD</div><div class="boot-line">' +
          String(err && err.message ? err.message : err) +
          '</div></div>';
      }
      throw err;
    }
  });
})();
