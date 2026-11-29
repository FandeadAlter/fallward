// The world: two islands that grow from one seed, and the voxels between them. The lower island
// sits over a void; the upper one hangs from the sky and is upside-down, its crust facing down.
// FALLWARD's twist is that the whole upper world is walked on its underside.
(function () {
  'use strict';
  const FW = (window.FW = window.FW || {});
  const B = FW.blocks.B;

  const W = 64;
  const H = 80;
  const D = 64;
  const CHUNK = 16;
  const IX = (x, y, z) => x + W * (z + D * y);

  function World(seed) {
    this.seed = seed | 0;
    this.data = new Uint8Array(W * H * D);
    this.ground = new Int16Array(W * D).fill(-1); // lower island's surface, per column
    this.ceil = new Int16Array(W * D).fill(-1); // upper island's underside, per column
    this.dirty = new Set(); // "cx,cz" of chunks to rebuild
    this.nodes = []; // where the nine sunshards stand
    this.spawn = { x: 32.5, y: 30, z: 32.5 };
    this.gen();
  }

  World.prototype.get = function (x, y, z) {
    if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) return 0;
    return this.data[IX(x, y, z)];
  };

  World.prototype.setRaw = function (x, y, z, id) {
    if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) return;
    this.data[IX(x, y, z)] = id;
  };

  // Mark every chunk whose mesh touches this column of blocks, plus its neighbours: ambient
  // occlusion and the faces at a chunk's rim are built from the blocks across the seam.
  World.prototype.touch = function (x, y, z) {
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const nx = cx + i;
        const nz = cz + j;
        if (nx < 0 || nz < 0 || nx * CHUNK >= W || nz * CHUNK >= D) continue;
        if ((i !== 0 || j !== 0) && !this.onRim(x, z, i, j)) continue;
        this.dirty.add(nx + ',' + nz);
      }
    }
  };

  // A neighbour chunk only needs rebuilding when the edit is on the shared rim.
  World.prototype.onRim = function (x, z, i, j) {
    if (i !== 0) return (x % CHUNK === (i < 0 ? 0 : CHUNK - 1));
    return (z % CHUNK === (j < 0 ? 0 : CHUNK - 1));
  };

  World.prototype.set = function (x, y, z, id) {
    this.setRaw(x, y, z, id);
    this.touch(x, y, z);
  };

  World.prototype.markAll = function () {
    for (let cz = 0; cz < D; cz += CHUNK) {
      for (let cx = 0; cx < W; cx += CHUNK) this.dirty.add(cx / CHUNK + ',' + cz / CHUNK);
    }
  };

  World.prototype.surface = function (x, z, dir) {
    const col = dir > 0 ? this.ground : this.ceil;
    if (x < 0 || x >= W || z < 0 || z >= D) return -1;
    return col[x + z * W];
  };

  // ---- generation ----
  World.prototype.gen = function () {
    this.data.fill(0);
    this.ground.fill(-1);
    this.ceil.fill(-1);
    this.nodes.length = 0;
    const nz = FW.noise;
    const S = this.seed;

    // The lower island: a domed plate with a tapering root, ringed by cliffs that fall into nothing.
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const dx = x - 31.5;
        const dz = z - 31.5;
        const dist = Math.sqrt(dx * dx + dz * dz);
        const wob = nz.fbm2(x * 0.052, z * 0.052, S + 101, 3);
        const edge = 21 + wob * 14;
        if (dist > edge) continue;
        const fall = 1 - (dist / edge) * (dist / edge);
        const h = 20.5 + fall * 7 + (nz.fbm2(x * 0.14, z * 0.14, S + 7, 3) - 0.5) * 5;
        const surf = Math.max(13, Math.min(34, Math.round(h)));
        const deep = 8 + fall * 10 + (nz.value2(x * 0.21, z * 0.21, S + 19) - 0.5) * 4;
        const bottom = Math.max(3, Math.round(surf - deep));
        this.ground[x + z * W] = surf;
        for (let y = bottom; y <= surf; y++) {
          const depth = surf - y;
          if (depth > 3 && nz.value3(x * 0.1, y * 0.14, z * 0.1, S + 61) > 0.74) continue; // caves
          let id;
          if (depth === 0) id = fall > 0.14 ? B.THATCH : B.AMBER;
          else if (depth <= 2) id = B.AMBER;
          else if (depth <= 5) id = B.PUFF;
          else if (depth > 9 && nz.value3(x * 0.12, y * 0.12, z * 0.12, S + 71) > 0.8) id = B.QUARTZ;
          else id = nz.value3(x * 0.1, y * 0.1, z * 0.1, S + 81) > 0.56 ? B.RIME : B.SOOT;
          this.data[IX(x, y, z)] = id;
        }
        // patches of bare amber clay on the crown, so it is not one flat green
        if (nz.value2(x * 0.3, z * 0.3, S + 91) > 0.86 && this.data[IX(x, surf, z)] === B.THATCH) {
          this.data[IX(x, surf, z)] = B.AMBER;
        }
      }
    }

    // The upper island: the same seed, mirrored, filling the sky to the ceiling of the world.
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const dx = x - 31.5;
        const dz = z - 29.5;
        const dist = Math.sqrt(dx * dx + dz * dz);
        const wob = nz.fbm2(x * 0.049 + 7.7, z * 0.049 + 3.1, S + 301, 3);
        const edge = 23 + wob * 13;
        if (dist > edge) continue;
        const fall = 1 - (dist / edge) * (dist / edge);
        const u = 49 - fall * 8 + (nz.fbm2(x * 0.12, z * 0.12, S + 307, 3) - 0.5) * 6;
        const under = Math.max(36, Math.min(60, Math.round(u)));
        this.ceil[x + z * W] = under;
        for (let y = under; y < H; y++) {
          const depth = y - under;
          let id;
          // the sky island's crust: pale rimesalt with soot islands and glowing quartz patches
          if (depth === 0) {
            const patch = nz.value2(x * 0.24, z * 0.24, S + 333);
            id = patch > 0.86 ? B.QUARTZ : patch < 0.24 ? B.SOOT : B.RIME;
          } else if (depth <= 9) id = B.PUFF;
          else if (depth > 9 && nz.value3(x * 0.13, y * 0.13, z * 0.13, S + 317) > 0.82) id = B.QUARTZ;
          else id = nz.value3(x * 0.11, y * 0.11, z * 0.11, S + 331) > 0.57 ? B.AMBER : B.SOOT;
          this.data[IX(x, y, z)] = id;
        }
      }
    }

    // Hanging spires: the upper island's teeth, spaced out so the underside stays walkable and the
    // space between the islands stays readable. A few carry a glowing cap at the tip.
    const rnd = nz.mulberry32(S + 555);
    const spireAt = new Set();
    for (let i = 0; i < 220 && spireAt.size < 46; i++) {
      const x = 4 + Math.floor(rnd() * (W - 8));
      const z = 4 + Math.floor(rnd() * (D - 8));
      const under = this.ceil[x + z * W];
      if (under < 0) continue;
      let crowded = false;
      for (let dx = -4; dx <= 4 && !crowded; dx++) {
        for (let dz = -4; dz <= 4; dz++) {
          if (spireAt.has(x + dx + ',' + (z + dz))) {
            crowded = true;
            break;
          }
        }
      }
      if (crowded) continue;
      spireAt.add(x + ',' + z);
      const len = 2 + Math.floor(rnd() * 6);
      const wide = rnd() < 0.25 ? 1 : 0;
      for (let k = 1; k <= len; k++) {
        const y = under - k;
        if (y < 4) break;
        this.setRaw(x, y, z, k > len * 0.7 ? B.SOOT : B.RIME);
        if (wide && k < len * 0.6) this.setRaw(x + 1, y, z, B.RIME);
      }
      if (rnd() < 0.34) this.setRaw(x, under - len - 1, z, B.CAP);
    }

    // Spirecap trees on the lower island: a dark trunk and a glowing 2x2 crown.
    for (let i = 0; i < 26; i++) {
      const x = 6 + Math.floor(rnd() * (W - 12));
      const z = 6 + Math.floor(rnd() * (D - 12));
      const surf = this.ground[x + z * W];
      if (surf < 0) continue;
      if (Math.abs(x - 32) < 4 && Math.abs(z - 32) < 4) continue;
      const trunk = 3 + Math.floor(rnd() * 3);
      for (let k = 1; k <= trunk; k++) this.setRaw(x, surf + k, z, B.BARK);
      const top = surf + trunk + 1;
      for (let dx = 0; dx <= 1; dx++) {
        for (let dz = 0; dz <= 1; dz++) this.setRaw(x + dx, top, z + dz, B.CAP);
      }
      if (rnd() < 0.4) this.setRaw(x, top - 1, z + 1, B.JELLY);
    }

    // Boulders and jelly blooms scattered over both crusts, kept out of the spawn clearing.
    for (let i = 0; i < 30; i++) {
      const x = 4 + Math.floor(rnd() * (W - 8));
      const z = 4 + Math.floor(rnd() * (D - 8));
      if (Math.abs(x - 32) < 9 && Math.abs(z - 32) < 9) continue;
      const up = rnd() < 0.55;
      const base = up ? this.ground[x + z * W] : this.ceil[x + z * W];
      if (base < 0) continue;
      const y = up ? base + 1 : base - 1;
      this.setRaw(x, y, z, rnd() < 0.5 ? B.SOOT : B.RIME);
      if (rnd() < 0.5) this.setRaw(x + 1, y, z, B.PUFF);
      if (rnd() < 0.18) this.setRaw(x, y, z + 1, B.JELLY);
    }

    // The nine sunshard formations. Four stand on the lower crown; five hang from the sky island.
    const lowerNodes = [[17, 23], [46, 17], [22, 46], [47, 44]];
    const upperNodes = [[15, 17], [47, 15], [32, 49], [19, 44], [48, 41]];
    for (const p of lowerNodes) this.placeNode(p[0], p[1], 1);
    for (const p of upperNodes) this.placeNode(p[0], p[1], -1);

    // Islets drifting in the hollow between the two worlds.
    const islets = [[12, 33, 36], [52, 34, 33], [40, 8, 38]];
    for (const [x, z, y] of islets) {
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          if (Math.abs(dx) + Math.abs(dz) > 3) continue;
          this.setRaw(x + dx, y, z + dz, (dx + dz) % 2 === 0 ? B.PUFF : B.RIME);
          if (Math.abs(dx) + Math.abs(dz) < 2) this.setRaw(x + dx, y + 1, z + dz, B.THATCH);
        }
      }
      this.setRaw(x, y + 2, z, B.QUARTZ);
      this.setRaw(x + 1, y + 2, z, B.CAP);
    }

    // The spawn cairn: a cleared ring at the middle of the lower island, with four quartz lamps.
    const sx = 32;
    const sz = 32;
    const surf = this.ground[sx + sz * W];
    if (surf > 0) {
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          for (let k = 1; k <= 4; k++) this.setRaw(sx + dx, surf + k, sz + dz, 0);
        }
      }
      for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
        this.setRaw(sx + dx, surf + 1, sz + dz, B.QUARTZ);
      }
      this.spawn = { x: sx + 0.5, y: surf + 1, z: sz + 0.5 };
    }
    this.markAll();
  };

  // One sunshard formation: a bloomquartz plate, four corner spires and a gold core, standing on the
  // lower crown (dir 1) or hanging from the sky island's underside (dir -1).
  World.prototype.placeNode = function (cx, cz, dir) {
    const base = this.surface(cx, cz, dir);
    if (base < 0) return false;
    const y = (k) => base + dir * k;
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let k = 1; k <= 5; k++) {
          if (dx === 0 && dz === 0) continue;
          this.setRaw(cx + dx, y(k), cz + dz, 0);
        }
      }
    }
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) this.setRaw(cx + dx, y(1), cz + dz, B.QUARTZ);
    }
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      this.setRaw(cx + dx, y(2), cz + dz, B.QUARTZ);
    }
    this.setRaw(cx, y(2), cz, B.QUARTZ);
    this.setRaw(cx, y(3), cz, B.SHARD);
    this.nodes.push({ x: cx, y: y(3), z: cz, dir });
    return true;
  };

  // How many sunshards are still standing in the world (used by the staged screenshots).
  World.prototype.countShards = function () {
    let n = 0;
    for (let i = 0; i < this.data.length; i++) if (this.data[i] === B.SHARD) n++;
    return n;
  };

  FW.World = World;
  FW.World.DIMS = { W, H, D, CHUNK };
  FW.World.CHUNK = CHUNK;
})();
