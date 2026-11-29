// Meshing: turn the voxel grid into triangles, one chunk at a time. Only faces that touch air are
// emitted, each corner is darkened by its neighbours (ambient occlusion), and the glowing blocks
// carry their own light into the shader. Two meshes come out of every chunk: the solid one and the
// see-through one that is blended after it.
(function () {
  'use strict';
  const FW = (window.FW = window.FW || {});
  const TILE = 16;
  const COLS = 4;
  const ATLAS = TILE * COLS;
  const EPS = 0.2 / ATLAS;

  // Face frames: d is the axis of the face, s its sign, a/b the two in-plane axes, shade the light
  // that face receives from the sun above.
  const FACES = [
    { d: 0, s: 1, shade: 0.83, a: 2, b: 1 },
    { d: 0, s: -1, shade: 0.83, a: 2, b: 1 },
    { d: 1, s: 1, shade: 1.0, a: 0, b: 2 },
    { d: 1, s: -1, shade: 0.68, a: 0, b: 2 },
    { d: 2, s: 1, shade: 0.92, a: 0, b: 1 },
    { d: 2, s: -1, shade: 0.92, a: 0, b: 1 },
  ];

  const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];

  // Corner offsets and texture coordinates, precomputed once per face.
  const CORNER_TABLE = FACES.map((f) =>
    CORNERS.map(([cu, cv]) => {
      const p = [0, 0, 0];
      p[f.d] = f.s > 0 ? 1 : 0;
      p[f.a] += cu;
      p[f.b] += cv;
      const v = f.b === 1 ? 1 - cv : cv;
      return { p, u: cu, v };
    }),
  );

  // The three neighbours that decide a corner's occlusion, precomputed once per face and corner.
  const AO_TABLE = FACES.map((f) =>
    CORNERS.map(([cu, cv]) => {
      const su = cu ? 1 : -1;
      const sv = cv ? 1 : -1;
      const base = [0, 0, 0];
      base[f.d] = f.s;
      const o1 = base.slice();
      o1[f.a] += su;
      const o2 = base.slice();
      o2[f.b] += sv;
      const o3 = o1.slice();
      o3[f.b] += sv;
      return [o1, o2, o3];
    }),
  );

  const AO_LEVEL = [0.56, 0.72, 0.87, 1.0];
  const STRIDE = 7; // x, y, z, u, v, light, emissive

  function Sink() {
    this.arr = new Float32Array(4096 * STRIDE * 6);
    this.n = 0; // vertices written
  }

  Sink.prototype.room = function (verts) {
    const need = (this.n + verts) * STRIDE;
    if (need <= this.arr.length) return;
    let size = this.arr.length * 2;
    while (size < need) size *= 2;
    const next = new Float32Array(size);
    next.set(this.arr);
    this.arr = next;
  };

  Sink.prototype.quad = function (p0, p1, p2, p3) {
    this.room(6);
    const a = this.arr;
    let o = this.n * STRIDE;
    for (const p of [p0, p1, p2, p0, p2, p3]) {
      a[o++] = p[0];
      a[o++] = p[1];
      a[o++] = p[2];
      a[o++] = p[3];
      a[o++] = p[4];
      a[o++] = p[5];
      a[o++] = p[6];
    }
    this.n += 6;
  };

  Sink.prototype.verts = function () {
    return this.arr.subarray(0, this.n * STRIDE);
  };

  FW.buildChunkMesh = function (world, cx, cz) {
    const DIMS = FW.World.DIMS;
    const W = DIMS.W;
    const D = DIMS.D;
    const H = DIMS.H;
    const data = world.data;
    const blocks = FW.blocks.BLOCKS;
    const x0 = cx * FW.World.CHUNK;
    const z0 = cz * FW.World.CHUNK;
    const x1 = Math.min(W, x0 + FW.World.CHUNK);
    const z1 = Math.min(D, z0 + FW.World.CHUNK);
    const solid = new Sink();
    const glass = new Sink();

    const at = (x, y, z) => {
      if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) return 0;
      return data[x + W * (z + D * y)];
    };
    const blocksLight = (id) => {
      const d = blocks[id];
      return d && !d.alpha ? 1 : 0;
    };

    for (let z = z0; z < z1; z++) {
      for (let x = x0; x < x1; x++) {
        for (let y = 0; y < H; y++) {
          const id = at(x, y, z);
          if (id === 0) continue;
          const def = blocks[id];
          if (!def) continue;
          const transparent = !!def.alpha;
          const sink = transparent ? glass : solid;
          for (let fi = 0; fi < 6; fi++) {
            const f = FACES[fi];
            const nx = x + (f.d === 0 ? f.s : 0);
            const ny = y + (f.d === 1 ? f.s : 0);
            const nz = z + (f.d === 2 ? f.s : 0);
            const nb = at(nx, ny, nz);
            const nbDef = blocks[nb];
            if (transparent) {
              if (nb !== 0) continue;
            } else if (nb !== 0 && !(nbDef && nbDef.alpha)) {
              continue;
            }
            const tile = f.d === 1 ? (f.s > 0 ? def.top : def.bottom) : def.side;
            const tu = (tile % COLS) / COLS;
            const tv = Math.floor(tile / COLS) / COLS;
            const scale = 1 / COLS;
            const glow = def.glow || 0;
            const aoTable = AO_TABLE[fi];
            const cTable = CORNER_TABLE[fi];
            const quad = [];
            for (let ci = 0; ci < 4; ci++) {
              const c = cTable[ci];
              const ao = aoTable[ci];
              const s1 = blocksLight(at(x + ao[0][0], y + ao[0][1], z + ao[0][2]));
              const s2 = blocksLight(at(x + ao[1][0], y + ao[1][1], z + ao[1][2]));
              const sc = blocksLight(at(x + ao[2][0], y + ao[2][1], z + ao[2][2]));
              const level = s1 && s2 ? 0 : 3 - (s1 + s2 + sc);
              let light = f.shade * AO_LEVEL[level];
              // a touch of altitude light: the crown of each island catches more sun
              light *= 0.94 + Math.min(1, Math.max(0, y / H)) * 0.12;
              light += glow * 1.15;
              quad.push([
                x + c.p[0],
                y + c.p[1],
                z + c.p[2],
                tu + (c.u * (scale - 2 * EPS) + EPS),
                tv + ((1 - c.v) * (scale - 2 * EPS) + EPS),
                light,
                glow,
              ]);
            }
            sink.quad(quad[0], quad[1], quad[2], quad[3]);
          }
        }
      }
    }

    return {
      solid: solid.verts(),
      solidVerts: solid.n,
      glass: glass.verts(),
      glassVerts: glass.n,
    };
  };

  FW.MESH_STRIDE = STRIDE;
})();
