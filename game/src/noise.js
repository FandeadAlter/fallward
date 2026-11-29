// Deterministic noise and random helpers. Every island of FALLWARD is grown from one integer
// seed, so the same seed always raises the same world.
(function () {
  'use strict';
  const FW = (window.FW = window.FW || {});

  // Small, fast 32-bit PRNG (mulberry32): returns a function yielding floats in [0, 1).
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Integer hash: the lattice values value-noise is built from.
  function hash3(x, y, z, seed) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2246822519) ^ Math.imul(seed | 0, 3266489917);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function hash2(x, y, seed) {
    return hash3(x, y, 0, seed);
  }

  function smooth(t) {
    return t * t * (3 - 2 * t);
  }

  // Bilinear value noise in [0, 1).
  function value2(x, y, seed) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const u = smooth(x - xi);
    const v = smooth(y - yi);
    const a = hash2(xi, yi, seed);
    const b = hash2(xi + 1, yi, seed);
    const c = hash2(xi, yi + 1, seed);
    const d = hash2(xi + 1, yi + 1, seed);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }

  // Trilinear value noise in [0, 1): the caves and the ore veins are carved with it.
  function value3(x, y, z, seed) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const u = smooth(x - xi);
    const v = smooth(y - yi);
    const w = smooth(z - zi);
    const lerp = (a, b, t) => a + (b - a) * t;
    const plane = (yy) =>
      lerp(
        lerp(hash3(xi, yy, zi, seed), hash3(xi + 1, yy, zi, seed), u),
        lerp(hash3(xi, yy, zi + 1, seed), hash3(xi + 1, yy, zi + 1, seed), u),
        w,
      );
    return lerp(plane(yi), plane(yi + 1), v);
  }

  // Fractal sum of value2: the soft, lumpy shapes the islands' coastlines and hills use.
  function fbm2(x, y, seed, octaves) {
    const n = octaves || 4;
    let sum = 0;
    let amp = 1;
    let norm = 0;
    let fx = x;
    let fy = y;
    for (let i = 0; i < n; i++) {
      sum += value2(fx, fy, seed + i * 977) * amp;
      norm += amp;
      amp *= 0.5;
      fx *= 2.03;
      fy *= 1.97;
    }
    return sum / norm;
  }

  FW.noise = { mulberry32, hash2, hash3, value2, value3, fbm2 };
})();
