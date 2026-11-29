// The renderer: one WebGL2 pass over the chunk meshes, a painted sky behind them, and a wireframe
// box on whatever block the player is looking at. Everything the shaders need is generated here or
// in blocks.js; the game never loads an external image.
(function () {
  'use strict';
  const FW = (window.FW = window.FW || {});
  const STRIDE = FW.MESH_STRIDE || 7;

  const WORLD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUv;
layout(location=2) in float aLight;
uniform mat4 uVp;
uniform vec3 uEye;
uniform float uFogNear;
uniform float uFogFar;
out vec2 vUv;
out float vLight;
out float vFog;
void main() {
  gl_Position = uVp * vec4(aPos, 1.0);
  vUv = aUv;
  vLight = aLight;
  float d = length(aPos - uEye);
  vFog = clamp((d - uFogNear) / max(1.0, uFogFar - uFogNear), 0.0, 1.0);
}`;

  const WORLD_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in float vLight;
in float vFog;
uniform sampler2D uTex;
uniform vec3 uFog;
uniform vec3 uTint;
uniform float uAlpha;
out vec4 outColor;
void main() {
  vec4 t = texture(uTex, vUv);
  if (t.a < 0.06) discard;
  vec3 c = t.rgb * vLight * uTint;
  c = mix(c, uFog, vFog);
  outColor = vec4(c, t.a * uAlpha);
}`;

  const SKY_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

  // The sky is built from a world-space ray, not from screen coordinates, so the sun and the stars
  // stay where they are while the player looks around, and stay where they are when gravity turns
  // the camera over.
  const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 uFwd;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uLow;
uniform vec3 uHigh;
uniform vec3 uSun;
uniform vec3 uSunDir;
uniform vec3 uVoidColor;
uniform float uTan;
uniform float uAspect;
uniform float uVoid;
uniform float uDim;
out vec4 outColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 ray = normalize(uFwd + uRight * (ndc.x * uTan * uAspect) + uUp * (ndc.y * uTan));
  float h = ray.y;
  vec3 c = mix(uLow, uHigh, pow(clamp(h, 0.0, 1.0), 0.6));

  // the hollow: everything below the horizon is the nothing the islands float over
  c = mix(c, uVoidColor, smoothstep(0.04, -0.45, h) * uVoid);
  c += uLow * 0.16 * exp(-abs(h) * 12.0);

  // one pale sun, small and high, with a wide halo
  float d = dot(ray, uSunDir);
  c += uSun * smoothstep(0.9987, 0.9995, d) * 1.3;
  c += uSun * pow(max(d, 0.0), 140.0) * 0.55;
  c += uSun * pow(max(d, 0.0), 9.0) * 0.05;

  // aurora ribbons drifting high above the hollow
  float ang = atan(ray.z, ray.x);
  c += uSun * (0.5 + 0.5 * sin(ang * 5.0 + 1.7)) * smoothstep(0.22, 0.9, h) * 0.06;

  // stars: soft round pinpricks on a sphere, not squares on the screen
  vec2 sky = vec2(ang * 6.0, asin(clamp(h, -1.0, 1.0)) * 6.0);
  vec2 cell = floor(sky);
  float s = hash(cell);
  float sd = length(fract(sky) - 0.5);
  float star = step(0.9955, s) * smoothstep(0.4, 0.04, sd) * smoothstep(0.02, 0.45, h);
  c += vec3(star) * (0.4 + 0.6 * hash(cell + 3.1));

  c *= (1.0 - uDim * 0.45);
  c += (hash(gl_FragCoord.xy) - 0.5) * 0.012;
  outColor = vec4(c, 1.0);
}`;

  const LINE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uVp;
void main() { gl_Position = uVp * vec4(aPos, 1.0); }`;

  const LINE_FS = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 outColor;
void main() { outColor = uColor; }`;

  function compile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error('shader: ' + gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  function program(gl, vsSrc, fsSrc) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('program: ' + gl.getProgramInfoLog(p));
    return p;
  }

  // ---- small column-major matrix helpers ----
  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) / (near - far), -1,
      0, 0, (2 * far * near) / (near - far), 0,
    ]);
  }

  function lookAt(eye, forward, up) {
    const z = [-forward[0], -forward[1], -forward[2]];
    const x = [up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]];
    const xl = Math.hypot(x[0], x[1], x[2]) || 1;
    x[0] /= xl;
    x[1] /= xl;
    x[2] /= xl;
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return new Float32Array([
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]),
      -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]),
      -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]),
      1,
    ]);
  }

  function multiply(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] =
          a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }

  // The sun hangs in one fixed corner of the world's sky.
  const SUN_DIR = (function () {
    const v = [0.34, 0.66, -0.67];
    const l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l, v[1] / l, v[2] / l];
  })();

  const CUBE = (function () {
    const c = [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]];
    const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    const out = new Float32Array(edges.length * 6);
    let o = 0;
    for (const [i, j] of edges) {
      out[o++] = (c[i][0] - 0.5) * 1.008 + 0.5;
      out[o++] = (c[i][1] - 0.5) * 1.008 + 0.5;
      out[o++] = (c[i][2] - 0.5) * 1.008 + 0.5;
      out[o++] = (c[j][0] - 0.5) * 1.008 + 0.5;
      out[o++] = (c[j][1] - 0.5) * 1.008 + 0.5;
      out[o++] = (c[j][2] - 0.5) * 1.008 + 0.5;
    }
    return out;
  })();

  function Renderer(canvas, atlasCanvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('FALLWARD needs WebGL2, and this browser did not give it one.');
    this.gl = gl;
    this.world = null;
    this.chunks = new Map();
    this.verts = 0;
    this.dpr = 1;

    const progWorld = program(gl, WORLD_VS, WORLD_FS);
    const progSky = program(gl, SKY_VS, SKY_FS);
    const progLine = program(gl, LINE_VS, LINE_FS);
    this.progWorld = progWorld;
    this.progSky = progSky;
    this.progLine = progLine;
    this.u = {
      vp: gl.getUniformLocation(progWorld, 'uVp'),
      eye: gl.getUniformLocation(progWorld, 'uEye'),
      fogNear: gl.getUniformLocation(progWorld, 'uFogNear'),
      fogFar: gl.getUniformLocation(progWorld, 'uFogFar'),
      tex: gl.getUniformLocation(progWorld, 'uTex'),
      fog: gl.getUniformLocation(progWorld, 'uFog'),
      tint: gl.getUniformLocation(progWorld, 'uTint'),
      alpha: gl.getUniformLocation(progWorld, 'uAlpha'),
      skyFwd: gl.getUniformLocation(progSky, 'uFwd'),
      skyRight: gl.getUniformLocation(progSky, 'uRight'),
      skyUp: gl.getUniformLocation(progSky, 'uUp'),
      skyLow: gl.getUniformLocation(progSky, 'uLow'),
      skyHigh: gl.getUniformLocation(progSky, 'uHigh'),
      skySun: gl.getUniformLocation(progSky, 'uSun'),
      skySunDir: gl.getUniformLocation(progSky, 'uSunDir'),
      skyVoidColor: gl.getUniformLocation(progSky, 'uVoidColor'),
      skyTan: gl.getUniformLocation(progSky, 'uTan'),
      skyAspect: gl.getUniformLocation(progSky, 'uAspect'),
      skyVoid: gl.getUniformLocation(progSky, 'uVoid'),
      skyDim: gl.getUniformLocation(progSky, 'uDim'),
      lineVp: gl.getUniformLocation(progLine, 'uVp'),
      lineColor: gl.getUniformLocation(progLine, 'uColor'),
    };

    this.skyBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

    this.lineBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, CUBE, gl.STATIC_DRAW);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tex = tex;

    this.resize();
  }

  Renderer.prototype.resize = function () {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(320, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(240, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.dpr = dpr;
  };

  Renderer.prototype.setWorld = function (world) {
    const gl = this.gl;
    this.world = world;
    for (const c of this.chunks.values()) {
      gl.deleteBuffer(c.bo);
      gl.deleteBuffer(c.bg);
    }
    this.chunks.clear();
    const CH = FW.World.CHUNK;
    const DIMS = FW.World.DIMS;
    for (let cz = 0; cz < DIMS.D; cz += CH) {
      for (let cx = 0; cx < DIMS.W; cx += CH) this.rebuild(cx / CH, cz / CH);
    }
  };

  Renderer.prototype.rebuild = function (cx, cz) {
    const gl = this.gl;
    const key = cx + ',' + cz;
    const mesh = FW.buildChunkMesh(this.world, cx, cz);
    let c = this.chunks.get(key);
    if (!c) {
      c = { bo: gl.createBuffer(), bg: gl.createBuffer(), no: 0, ng: 0 };
      this.chunks.set(key, c);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, c.bo);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.solid, gl.STATIC_DRAW);
    c.no = mesh.solidVerts;
    gl.bindBuffer(gl.ARRAY_BUFFER, c.bg);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.glass, gl.STATIC_DRAW);
    c.ng = mesh.glassVerts;
  };

  // Rebuild what the last edits touched, a few chunks per frame so mining never stutters.
  Renderer.prototype.syncDirty = function (budget) {
    if (!this.world) return;
    let n = 0;
    for (const key of this.world.dirty) {
      const parts = key.split(',');
      this.rebuild(Number(parts[0]), Number(parts[1]));
      this.world.dirty.delete(key);
      if (++n >= budget) break;
    }
  };

  Renderer.prototype.bindChunk = function (buf) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE * 4, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, STRIDE * 4, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, STRIDE * 4, 20);
  };

  // scene: { eye, forward, up, fov, tint, fog, sky: {low, high, sun, voidColor, void, flip, dim},
  //          highlight: {x,y,z} | null }
  Renderer.prototype.draw = function (scene) {
    const gl = this.gl;
    const w = this.canvas.width;
    const h = this.canvas.height;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0.03, 0.02, 0.06, 1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    const proj = perspective((scene.fov * Math.PI) / 180, w / h, 0.08, 220);
    const view = lookAt(scene.eye, scene.forward, scene.up);
    const vp = multiply(proj, view);

    // ---- sky: a single fullscreen triangle behind everything ----
    const sky = scene.sky;
    const right = [
      scene.up[1] * scene.forward[2] - scene.up[2] * scene.forward[1],
      scene.up[2] * scene.forward[0] - scene.up[0] * scene.forward[2],
      scene.up[0] * scene.forward[1] - scene.up[1] * scene.forward[0],
    ];
    gl.useProgram(this.progSky);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.uniform3fv(this.u.skyFwd, scene.forward);
    gl.uniform3fv(this.u.skyRight, right);
    gl.uniform3fv(this.u.skyUp, scene.up);
    gl.uniform3fv(this.u.skySunDir, SUN_DIR);
    gl.uniform1f(this.u.skyTan, Math.tan((scene.fov * Math.PI) / 360));
    gl.uniform1f(this.u.skyAspect, w / h);
    gl.uniform3fv(this.u.skyLow, sky.low);
    gl.uniform3fv(this.u.skyHigh, sky.high);
    gl.uniform3fv(this.u.skySun, sky.sun);
    gl.uniform3fv(this.u.skyVoidColor, sky.voidColor);
    gl.uniform1f(this.u.skyVoid, sky.void);
    gl.uniform1f(this.u.skyDim, sky.dim || 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ---- the world ----
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.useProgram(this.progWorld);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(this.u.tex, 0);
    gl.uniformMatrix4fv(this.u.vp, false, vp);
    gl.uniform3fv(this.u.eye, scene.eye);
    gl.uniform1f(this.u.fogNear, scene.fogNear || 38);
    gl.uniform1f(this.u.fogFar, scene.fogFar || 100);
    gl.uniform3fv(this.u.fog, scene.fog);
    gl.uniform3fv(this.u.tint, scene.tint);
    gl.uniform1f(this.u.alpha, 1);

    let verts = 0;
    for (const c of this.chunks.values()) {
      if (c.no === 0) continue;
      this.bindChunk(c.bo);
      gl.drawArrays(gl.TRIANGLES, 0, c.no);
      verts += c.no;
    }

    // ---- the block under the crosshair ----
    if (scene.highlight) {
      gl.useProgram(this.progLine);
      gl.uniformMatrix4fv(this.u.lineVp, false, vp);
      const pulse = 0.55 + 0.25 * Math.sin((scene.time || 0) * 7);
      gl.uniform4f(this.u.lineColor, 0.92, 0.99, 0.96, pulse);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.enableVertexAttribArray(1);
      gl.disableVertexAttribArray(1);
      gl.enableVertexAttribArray(2);
      gl.disableVertexAttribArray(2);
      const hx = scene.highlight;
      gl.uniformMatrix4fv(this.u.lineVp, false, multiply(vp, translation(hx.x, hx.y, hx.z)));
      gl.drawArrays(gl.LINES, 0, 24);
    }

    // ---- see-through blocks, blended last ----
    gl.useProgram(this.progWorld);
    gl.uniformMatrix4fv(this.u.vp, false, vp);
    gl.uniform1f(this.u.alpha, 0.92);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const c of this.chunks.values()) {
      if (c.ng === 0) continue;
      this.bindChunk(c.bg);
      gl.drawArrays(gl.TRIANGLES, 0, c.ng);
      verts += c.ng;
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    this.verts = verts;
  };

  function translation(x, y, z) {
    return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  }

  FW.Renderer = Renderer;
})();
