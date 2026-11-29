// FALLWARD's ten blocks and the pixel art they are drawn from. Every tile is painted here, pixel
// by pixel, into one small atlas at load: the game loads no image files and makes no requests.
(function () {
  'use strict';
  const FW = (window.FW = window.FW || {});

  const TILE = 16; // texels per tile edge
  const COLS = 4; // tiles across the atlas
  const ROWS = 4;
  const ATLAS = TILE * COLS; // 64 x 64 texels

  // Tile slots in the atlas, in painting order.
  const T = {
    PUFF_TOP: 0,
    PUFF_SIDE: 1,
    SOOT: 2,
    AMBER: 3,
    THATCH_TOP: 4,
    THATCH_SIDE: 5,
    QUARTZ: 6,
    RIME: 7,
    BARK: 8,
    JELLY: 9,
    SHARD: 10,
    CAP: 11,
    MOSS: 12,
    GRAVEL: 13,
  };

  function hex(h) {
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }
  function clamp(v) {
    return v < 0 ? 0 : v > 255 ? 255 : v | 0;
  }
  function tint(c, f) {
    return [clamp(c[0] * f), clamp(c[1] * f), clamp(c[2] * f)];
  }
  function blend(a, b, t) {
    return [clamp(a[0] + (b[0] - a[0]) * t), clamp(a[1] + (b[1] - a[1]) * t), clamp(a[2] + (b[2] - a[2]) * t)];
  }

  const PAL = {
    puff: hex('#e9dfc4'),
    puffDark: hex('#cdbf9c'),
    soot: hex('#4a4553'),
    sootDark: hex('#332f3c'),
    amber: hex('#c67b45'),
    amberDark: hex('#a25c31'),
    thatch: hex('#77b25c'),
    thatchDark: hex('#588f45'),
    soil: hex('#9d7750'),
    soilDark: hex('#7d5c3d'),
    quartz: hex('#18414d'),
    quartzMid: hex('#2f8f96'),
    quartzLit: hex('#79f0e0'),
    quartzWhite: hex('#d9fffa'),
    rime: hex('#f0f8fc'),
    rimeBlue: hex('#c6e2f0'),
    rimeWhite: hex('#ffffff'),
    rimeDeep: hex('#9dc4d6'),
    bark: hex('#6b4a52'),
    barkDark: hex('#4b313a'),
    jelly: hex('#c8569c'),
    jellyLit: hex('#f593c8'),
    shard: hex('#3a3346'),
    shardRock: hex('#524a5f'),
    gold: hex('#ffcb52'),
    goldLit: hex('#fff3bd'),
    cap: hex('#9d74d8'),
    capLit: hex('#e7ccff'),
    moss: hex('#5c8f57'),
    gravel: hex('#a8a091'),
  };

  // Each painter returns [r, g, b, a] for one texel. rand() is per-tile and deterministic.
  const PAINT = {};
  const tileRand = (name) => {
    let s = 17;
    for (let i = 0; i < name.length; i++) s = Math.imul(s, 31) + name.charCodeAt(i);
    return FW.noise.mulberry32(s + 991);
  };

  PAINT[T.PUFF_TOP] = function (x, y, rand) {
    let f = 0.94 + rand() * 0.1;
    if (rand() < 0.08) f *= 0.9;
    if (x === 0 || y === 0) f *= 0.96;
    return tint(PAL.puff, f);
  };

  PAINT[T.PUFF_SIDE] = function (x, y, rand) {
    let f = 0.9 + rand() * 0.12;
    if (y % 5 === 0) f *= 0.93;
    if (rand() < 0.06) f *= 0.86;
    const c = blend(PAL.puff, PAL.puffDark, (y / 16) * 0.55);
    return tint(c, f);
  };

  PAINT[T.SOOT] = function (x, y, rand) {
    let f = 0.8 + rand() * 0.34;
    if (rand() < 0.07) f *= 0.66;
    if ((x * 7 + y * 3) % 17 === 0) f *= 1.16;
    return tint(blend(PAL.soot, PAL.sootDark, ((x * 3 + y) % 11) / 22), f);
  };

  PAINT[T.AMBER] = function (x, y, rand) {
    const band = Math.floor((y + Math.sin(x * 0.8) * 1.4) / 3) % 2 === 0;
    let f = 0.9 + rand() * 0.14;
    if (band) f *= 0.9;
    if (rand() < 0.05) f *= 0.82;
    return tint(PAL.amber, f);
  };

  PAINT[T.THATCH_TOP] = function (x, y, rand) {
    let f = 0.86 + rand() * 0.24;
    if (rand() < 0.14) f *= 0.84;
    if (rand() < 0.08) f *= 1.12;
    return tint(PAL.thatch, f);
  };

  PAINT[T.THATCH_SIDE] = function (x, y, rand) {
    const lip = 5 + (x * 5) % 3 === 0 ? 1 : 0;
    if (y < lip) {
      return tint(PAL.thatch, 0.82 + rand() * 0.26);
    }
    if (y === lip && rand() < 0.5) return tint(PAL.thatchDark, 0.95);
    const pebble = rand() < 0.08;
    const c = pebble ? PAL.soilDark : PAL.soil;
    let f = 0.9 + rand() * 0.16;
    if (y > 12) f *= 0.94;
    return tint(c, f);
  };

  PAINT[T.QUARTZ] = function (x, y, rand) {
    const d = Math.abs(x - 8) + Math.abs(y - 8) * 0.85;
    const streak = (x * 2 + y * 3) % 13;
    let c = PAL.quartz;
    let f = 0.85 + rand() * 0.2;
    if (d < 2.2) c = PAL.quartzWhite;
    else if (d < 4.4) c = PAL.quartzLit;
    else if (streak < 2) c = PAL.quartzMid;
    else if (streak < 3) c = blend(PAL.quartz, PAL.quartzMid, 0.55);
    return tint(c, f);
  };

  // Rimesalt: the sky island's crust, cut into pale blue facets so a ceiling of it still reads as
  // rock rather than as flat grey concrete.
  PAINT[T.RIME] = function (x, y, rand) {
    const facet = (x * 3 + y * 2) % 19;
    let c = PAL.rime;
    let f = 0.97 + rand() * 0.07;
    if (facet < 4) c = PAL.rimeBlue;
    else if (facet === 9) c = PAL.rimeWhite;
    if ((x * 7 + y * 3) % 29 === 0) c = PAL.rimeDeep;
    return tint(c, f);
  };

  PAINT[T.BARK] = function (x, y, rand) {
    let f = 0.8 + rand() * 0.3;
    if (x % 4 === 1) f *= 0.78;
    if ((x * 3 + y * 7) % 29 === 0) return tint(PAL.barkDark, 0.8);
    return tint(blend(PAL.bark, PAL.barkDark, y / 24), f);
  };

  PAINT[T.JELLY] = function (x, y, rand) {
    const cx = (x % 8) - 3.5;
    const cy = (y % 8) - 3.5;
    const d = Math.sqrt(cx * cx + cy * cy);
    let c = PAL.jelly;
    let f = 0.82 + rand() * 0.26;
    if (d < 1.6) c = PAL.jellyLit;
    else if (d < 2.6) c = blend(PAL.jelly, PAL.jellyLit, 0.45);
    if (y === 0 || x === 0 || y === 15 || x === 15) f *= 0.82;
    return [clamp(c[0] * f), clamp(c[1] * f), clamp(c[2] * f), 206];
  };

  PAINT[T.SHARD] = function (x, y, rand) {
    const dx = x - 8;
    const dy = y - 8;
    const d = Math.abs(dx) * 0.9 + Math.abs(dy) * 1.1;
    const inner = Math.abs(dx * 0.55 + dy) + Math.abs(dy) * 0.6;
    if (inner < 1.8) return tint(PAL.goldLit, 1);
    if (d < 4.6) return tint(PAL.gold, 0.9 + rand() * 0.2);
    if (d < 5.6) return tint(PAL.gold, 0.62);
    let f = 0.8 + rand() * 0.3;
    if ((x * 3 + y * 5) % 11 === 0) f *= 1.35;
    return tint(blend(PAL.shard, PAL.shardRock, (x + y) / 40), f);
  };

  PAINT[T.CAP] = function (x, y, rand) {
    let c = PAL.cap;
    let f = 0.88 + rand() * 0.2;
    const d = Math.abs(x - 8) + Math.abs(y - 8);
    if (d < 2.5) c = PAL.capLit;
    else if ((x * 5 + y * 3) % 17 === 0) c = PAL.capLit;
    if (y > 13) f *= 0.8;
    return tint(c, f);
  };

  PAINT[T.MOSS] = function (x, y, rand) {
    let c = PAL.moss;
    let f = 0.82 + rand() * 0.3;
    if (rand() < 0.18) c = blend(PAL.moss, PAL.thatch, 0.6);
    return tint(c, f);
  };

  PAINT[T.GRAVEL] = function (x, y, rand) {
    const pick = rand();
    let c = pick < 0.2 ? PAL.puffDark : pick < 0.4 ? PAL.soot : PAL.gravel;
    return tint(c, 0.86 + rand() * 0.24);
  };

  // ---- the atlas: one 2D canvas, uploaded once by the renderer ----
  function buildAtlas() {
    const canvas = document.createElement('canvas');
    canvas.width = ATLAS;
    canvas.height = ATLAS;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(ATLAS, ATLAS);
    for (const key of Object.keys(PAINT)) {
      const slot = Number(key);
      const tx = (slot % COLS) * TILE;
      const ty = Math.floor(slot / COLS) * TILE;
      const painter = PAINT[slot];
      const rand = tileRand('tile' + slot);
      for (let y = 0; y < TILE; y++) {
        for (let x = 0; x < TILE; x++) {
          const c = painter(x, y, rand);
          const o = ((ty + y) * ATLAS + tx + x) * 4;
          img.data[o] = c[0];
          img.data[o + 1] = c[1];
          img.data[o + 2] = c[2];
          img.data[o + 3] = c.length > 3 ? c[3] : 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  const B = { AIR: 0, PUFF: 1, SOOT: 2, AMBER: 3, THATCH: 4, RIME: 5, QUARTZ: 6, BARK: 7, JELLY: 8, SHARD: 9, CAP: 10 };

  // top/side/bottom are atlas slots; glow lifts the block's own light; alpha marks the see-through
  // blocks that are drawn in a second pass; shard marks the nine blocks the goal counts.
  const BLOCKS = [
    null,
    { id: 1, key: 'puff', name: 'Puffstone', top: T.PUFF_TOP, side: T.PUFF_SIDE, bottom: T.PUFF_SIDE, swatch: '#e9dfc4', place: true },
    { id: 2, key: 'soot', name: 'Sootstone', top: T.SOOT, side: T.SOOT, bottom: T.SOOT, swatch: '#4a4553', place: true },
    { id: 3, key: 'amber', name: 'Amberclay', top: T.AMBER, side: T.AMBER, bottom: T.AMBER, swatch: '#c67b45', place: true },
    { id: 4, key: 'thatch', name: 'Thatchbloom', top: T.THATCH_TOP, side: T.THATCH_SIDE, bottom: T.PUFF_SIDE, swatch: '#77b25c', place: true },
    { id: 5, key: 'rime', name: 'Rimesalt', top: T.RIME, side: T.RIME, bottom: T.RIME, swatch: '#e2eff5', place: true },
    { id: 6, key: 'quartz', name: 'Bloomquartz', top: T.QUARTZ, side: T.QUARTZ, bottom: T.QUARTZ, swatch: '#79f0e0', glow: 0.5, place: true },
    { id: 7, key: 'bark', name: 'Hollowbark', top: T.BARK, side: T.BARK, bottom: T.BARK, swatch: '#6b4a52', place: true },
    { id: 8, key: 'jelly', name: 'Skyjelly', top: T.JELLY, side: T.JELLY, bottom: T.JELLY, swatch: '#f593c8', alpha: true, place: true },
    { id: 9, key: 'shard', name: 'Sunshard', top: T.SHARD, side: T.SHARD, bottom: T.SHARD, swatch: '#ffcb52', glow: 1, shard: true },
    { id: 10, key: 'cap', name: 'Glowcap', top: T.CAP, side: T.CAP, bottom: T.CAP, swatch: '#c9a6f2', glow: 0.65 },
  ];

  const atlasCanvas = buildAtlas();
  const atlasCtx = atlasCanvas.getContext('2d');

  // A block's face swatch, for the hotbar and for the little block chips in the HUD.
  function makeSwatch(blockId, size) {
    const def = BLOCKS[blockId];
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const slot = def ? def.side : 0;
    const sx = (slot % COLS) * TILE;
    const sy = Math.floor(slot / COLS) * TILE;
    ctx.drawImage(atlasCanvas, sx, sy, TILE, TILE, 0, 0, size, size);
    if (def && def.alpha) {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#1a1424';
      ctx.fillRect(0, 0, size, size);
    }
    return canvas;
  }

  FW.blocks = {
    BLOCKS,
    B,
    TILE,
    COLS,
    ATLAS,
    atlasCanvas,
    atlasCtx,
    makeSwatch,
    // The eight blocks the player can carry, in hotbar order.
    PALETTE: [B.PUFF, B.SOOT, B.AMBER, B.THATCH, B.RIME, B.QUARTZ, B.BARK, B.JELLY],
    shardTotal: 9,
  };
})();
