// Sound, all of it synthesised on the spot with the Web Audio API: no audio files, no requests.
// Each action of the game has its own small voice, and the flip has the biggest one.
(function () {
  'use strict';
  const FW = (window.FW = window.FW || {});

  function Audio() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
  }

  // Must be called from a user gesture the first time, or the browser keeps the context asleep.
  Audio.prototype.ensure = function () {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.42;
    this.master.connect(this.ctx.destination);
    const len = Math.floor(this.ctx.sampleRate * 0.8);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.4 + white * 0.6;
      data[i] = last;
    }
    this.noiseBuf = buf;
    return true;
  };

  Audio.prototype.tone = function (freq, dur, type, vol, glideTo, delay) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + (delay || 0);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, glideTo), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, vol || 0.2), t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  };

  Audio.prototype.noise = function (dur, freq, q, vol, sweepTo, delay) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + (delay || 0);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 1;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, t0);
    filter.Q.value = q || 1;
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  };

  Audio.prototype.mine = function (blockId) {
    const pitch = 420 + ((blockId || 1) % 5) * 110;
    this.noise(0.13, pitch, 0.9, 0.22, pitch * 0.55);
    this.tone(120 + (blockId || 1) * 6, 0.09, 'triangle', 0.1, 70);
  };

  Audio.prototype.place = function () {
    this.tone(240, 0.075, 'square', 0.09, 330);
    this.noise(0.06, 900, 1.4, 0.06);
  };

  Audio.prototype.jump = function () {
    this.tone(300, 0.14, 'triangle', 0.09, 520);
  };

  Audio.prototype.flip = function () {
    this.noise(0.7, 260, 0.6, 0.3, 2600);
    this.tone(180, 0.6, 'sine', 0.22, 70);
    this.tone(90, 0.5, 'triangle', 0.16, 240, 0.06);
  };

  Audio.prototype.shard = function () {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => this.tone(n, 0.28, 'triangle', 0.13, n * 1.01, i * 0.07));
    this.noise(0.4, 2400, 1.2, 0.08, 4200);
  };

  Audio.prototype.deny = function () {
    this.tone(150, 0.12, 'square', 0.1, 110);
  };

  Audio.prototype.win = function () {
    const chord = [392, 493.88, 587.33, 783.99];
    chord.forEach((n, i) => this.tone(n, 1.6, 'triangle', 0.11, n, i * 0.08));
    this.tone(1046.5, 1.4, 'sine', 0.08, 1046.5, 0.5);
  };

  Audio.prototype.lose = function () {
    this.tone(220, 1.5, 'sawtooth', 0.1, 55);
    this.noise(1.4, 400, 0.8, 0.16, 90);
  };

  FW.Audio = Audio;
})();
