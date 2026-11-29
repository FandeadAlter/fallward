// The player: a body that walks, jumps, mines and places, and the one body in FALLWARD that can turn
// gravity around. The twist is all here: gravity is a sign, the camera rolls a half turn when it
// flips, and the eye slides through the body so the inversion reads as a fall, not a cut.
(function () {
  'use strict';
  const FW = (window.FW = window.FW || {});

  const WIDTH = 0.62;
  const HEIGHT = 1.72;
  const EYE = 1.62;
  const SPEED = 5.6;
  const GRAVITY = 30;
  const JUMP = 9.6;
  const TERMINAL = 34;

  const norm = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

  function Player(world) {
    this.world = world;
    this.pos = { x: world.spawn.x, y: world.spawn.y, z: world.spawn.z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = Math.PI * 0.15;
    this.pitch = -0.04;
    this.roll = 0;
    this.rollTarget = 0;
    this.gravity = -1; // -1 pulls down, +1 pulls up
    this.onGround = true;
    this.coyote = 0;
    this.walkPhase = 0;
    this.inv = {};
    for (const id of FW.blocks.PALETTE) this.inv[id] = 0;
    this.inv[1] = 18;
    this.inv[3] = 10;
    this.inv[4] = 8;
    this.inv[5] = 8;
    this.inv[6] = 6;
    this.inv[7] = 4;
    this.inv[8] = 3;
    this.inv[2] = 6;
    this.slot = 0;
  }

  Player.prototype.heldBlock = function () {
    return FW.blocks.PALETTE[this.slot];
  };

  // ---- camera basis: forward, screen-right and up, with the roll that inverts the view ----
  Player.prototype.basis = function () {
    const upSign = -this.gravity;
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const f = [-Math.sin(this.yaw) * cp, sp * upSign, -Math.cos(this.yaw) * cp];
    const right0 = norm(cross(f, [0, 1, 0]));
    const cr = Math.cos(this.roll);
    const sr = Math.sin(this.roll);
    const up = norm([right0[0] * sr, cr, right0[2] * sr]);
    return { forward: f, up, right: norm(cross(f, up)), right0 };
  };

  // The eye slides from the head to the far end of the body as the camera rolls over, which is what
  // makes a flip read as a fall rather than a teleport.
  Player.prototype.eyePosition = function () {
    const t = Math.min(1, Math.max(0, this.roll / Math.PI));
    const offset = EYE * (1 - t) + (HEIGHT - EYE) * t;
    return [this.pos.x, this.pos.y + offset, this.pos.z];
  };

  Player.prototype.box = function (p) {
    return {
      x0: p.x - WIDTH / 2,
      x1: p.x + WIDTH / 2,
      y0: p.y,
      y1: p.y + HEIGHT,
      z0: p.z - WIDTH / 2,
      z1: p.z + WIDTH / 2,
    };
  };

  Player.prototype.solidIn = function (b) {
    const x0 = Math.floor(b.x0);
    const x1 = Math.floor(b.x1 - 1e-6);
    const y0 = Math.floor(b.y0);
    const y1 = Math.floor(b.y1 - 1e-6);
    const z0 = Math.floor(b.z0);
    const z1 = Math.floor(b.z1 - 1e-6);
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          if (this.world.get(x, y, z) !== 0) return true;
        }
      }
    }
    return false;
  };

  Player.prototype.hits = function (p) {
    return this.solidIn(this.box(p));
  };

  // Is there solid ground on the side the player's weight rests on?
  Player.prototype.grounded = function () {
    const b = this.box(this.pos);
    const foot = this.gravity < 0 ? b.y0 : b.y1;
    const probe = this.box(this.pos);
    if (this.gravity < 0) {
      probe.y1 = foot - 0.004;
      probe.y0 = foot - 0.1;
    } else {
      probe.y0 = foot + 0.004;
      probe.y1 = foot + 0.1;
    }
    return this.solidIn(probe);
  };

  // How far the drop is along gravity: 0 when the player is standing on something, 9+ when the
  // ground under them is a long way off. The hollow drinks the tether of anyone hanging that far out.
  Player.prototype.dropBelow = function (maxCheck) {
    const b = this.box(this.pos);
    const x0 = Math.floor(b.x0);
    const x1 = Math.floor(b.x1 - 1e-6);
    const z0 = Math.floor(b.z0);
    const z1 = Math.floor(b.z1 - 1e-6);
    const limit = maxCheck || 7;
    let y = this.gravity < 0 ? Math.floor(b.y0) - 1 : Math.floor(b.y1) + 1;
    const step = this.gravity < 0 ? -1 : 1;
    for (let i = 0; i < limit; i++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          if (this.world.get(x, y, z) !== 0) return i;
        }
      }
      y += step;
    }
    return 99;
  };

  Player.prototype.moveAxis = function (axis, amount) {
    if (amount === 0) return false;
    const steps = Math.max(1, Math.ceil(Math.abs(amount) / 0.22));
    const step = amount / steps;
    let blocked = false;
    for (let i = 0; i < steps; i++) {
      const p = { x: this.pos.x, y: this.pos.y, z: this.pos.z };
      p[axis] += step;
      if (this.hits(p)) {
        blocked = true;
        break;
      }
      this.pos = p;
    }
    return blocked;
  };

  Player.prototype.flip = function () {
    this.gravity = -this.gravity;
    this.rollTarget = this.gravity > 0 ? Math.PI : 0;
    // a flip is a push, not just a change of mind
    this.vel.y += this.gravity * 2.4;
    this.onGround = false;
    this.coyote = 0;
  };

  Player.prototype.update = function (dt, input, locked) {
    // roll toward the flip's resting angle
    const target = this.rollTarget;
    if (Math.abs(this.roll - target) > 0.0005) {
      const speed = 7.5;
      this.roll += (target - this.roll) * Math.min(1, speed * dt);
      if (Math.abs(this.roll - target) < 0.002) this.roll = target;
    }

    const b = this.basis();
    const fh = norm([b.forward[0], 0, b.forward[2]]);
    const rh = norm([b.right[0], 0, b.right[2]]);
    let mx = 0;
    let mz = 0;
    if (locked) {
      if (input.held.KeyW) {
        mx += fh[0];
        mz += fh[2];
      }
      if (input.held.KeyS) {
        mx -= fh[0];
        mz -= fh[2];
      }
      if (input.held.KeyD) {
        mx += rh[0];
        mz += rh[2];
      }
      if (input.held.KeyA) {
        mx -= rh[0];
        mz -= rh[2];
      }
    }
    const wish = norm([mx, 0, mz]);
    const wishLen = Math.hypot(mx, mz);
    const accel = this.onGround ? 16 : 4.5;
    const k = Math.min(1, accel * dt);
    this.vel.x += (wish[0] * SPEED * wishLen - this.vel.x) * k;
    this.vel.z += (wish[2] * SPEED * wishLen - this.vel.z) * k;

    let event = null;
    if (locked && input.held.Space && (this.onGround || this.coyote > 0)) {
      this.vel.y = -this.gravity * JUMP;
      this.onGround = false;
      this.coyote = 0;
      event = 'jump';
    }

    this.vel.y += this.gravity * GRAVITY * dt;
    this.vel.y = Math.max(-TERMINAL, Math.min(TERMINAL, this.vel.y));

    const wasGround = this.onGround;
    this.onGround = false;
    const blockY = this.moveAxis('y', this.vel.y * dt);
    if (blockY) {
      if (Math.sign(this.vel.y) === this.gravity) this.onGround = true;
      this.vel.y = 0;
    }
    this.moveAxis('x', this.vel.x * dt);
    this.moveAxis('z', this.vel.z * dt);
    if (!this.onGround && this.grounded()) this.onGround = true;
    this.coyote = this.onGround ? 0.12 : Math.max(0, this.coyote - dt);

    if (Math.abs(this.vel.x) + Math.abs(this.vel.z) > 0.4 && this.onGround) {
      this.walkPhase += dt * 9;
    }
    if (!event && wasGround !== this.onGround) event = this.onGround ? 'land' : 'leave';
    return event;
  };

  // ---- looking at blocks: a voxel DDA from the eye, six blocks long ----
  Player.prototype.ray = function (maxDist) {
    const b = this.basis();
    const eye = this.eyePosition();
    let x = Math.floor(eye[0]);
    let y = Math.floor(eye[1]);
    let z = Math.floor(eye[2]);
    const dir = b.forward;
    const stepX = dir[0] > 0 ? 1 : -1;
    const stepY = dir[1] > 0 ? 1 : -1;
    const stepZ = dir[2] > 0 ? 1 : -1;
    const tdx = Math.abs(1 / (dir[0] || 1e-9));
    const tdy = Math.abs(1 / (dir[1] || 1e-9));
    const tdz = Math.abs(1 / (dir[2] || 1e-9));
    let tmx = ((stepX > 0 ? x + 1 - eye[0] : eye[0] - x) || 1e-9) * tdx;
    let tmy = ((stepY > 0 ? y + 1 - eye[1] : eye[1] - y) || 1e-9) * tdy;
    let tmz = ((stepZ > 0 ? z + 1 - eye[2] : eye[2] - z) || 1e-9) * tdz;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let t = 0;
    const limit = maxDist || 6;
    while (t <= limit) {
      if (this.world.get(x, y, z) !== 0) {
        return { hit: true, x, y, z, nx, ny, nz, dist: t };
      }
      if (tmx < tmy && tmx < tmz) {
        x += stepX;
        t = tmx;
        tmx += tdx;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (tmy < tmz) {
        y += stepY;
        t = tmy;
        tmy += tdy;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        z += stepZ;
        t = tmz;
        tmz += tdz;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
    }
    return { hit: false };
  };

  // Never place a block in the space the player's own body holds.
  Player.prototype.blockWouldHitMe = function (x, y, z) {
    const b = this.box(this.pos);
    return b.x1 > x && b.x0 < x + 1 && b.y1 > y && b.y0 < y + 1 && b.z1 > z && b.z0 < z + 1;
  };

  FW.Player = Player;
  FW.Player.HEIGHT = HEIGHT;
})();
