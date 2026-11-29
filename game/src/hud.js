// The HUD and the screens. Everything here is plain DOM over the canvas: score, the sunshard count,
// the tether meter, the inversion charges, the hotbar, and the title, pause, win and loss screens.
(function () {
  'use strict';
  const FW = (window.FW = window.FW || {});
  const MAX_PIPS = 3;

  function Hud(game) {
    this.game = game;
    const $ = (id) => document.getElementById(id);
    this.el = {
      hud: $('hud'),
      title: $('title'),
      pause: $('pause'),
      over: $('over'),
      flash: $('flash'),
      score: $('score'),
      shards: $('shards'),
      gravGlyph: $('gravGlyph'),
      gravLabel: $('gravLabel'),
      gravBadge: $('gravityBadge'),
      pips: $('pips'),
      tetherFill: $('tetherFill'),
      tetherWarn: $('tetherWarn'),
      tetherValue: $('tetherValue'),
      objective: $('objective'),
      hotbar: $('hotbar'),
      blockName: $('blockName'),
      toast: $('toast'),
      crosshair: $('crosshair'),
      overKicker: $('overKicker'),
      overTitle: $('overTitle'),
      overLine: $('overLine'),
      overScore: $('overScore'),
      overShards: $('overShards'),
      overTime: $('overTime'),
      retryBtn: $('retryBtn'),
    };
    this.slots = [];
    this.pips = [];
    this.last = {};
    this.toastTimer = null;
    this.buildHotbar();
    this.buildPips();
  }

  Hud.prototype.buildPips = function () {
    for (let i = 0; i < MAX_PIPS; i++) {
      const pip = document.createElement('span');
      pip.className = 'pip';
      this.el.pips.appendChild(pip);
      this.pips.push(pip);
    }
  };

  Hud.prototype.buildHotbar = function () {
    const palette = FW.blocks.PALETTE;
    for (let i = 0; i < palette.length; i++) {
      const id = palette[i];
      const def = FW.blocks.BLOCKS[id];
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.dataset.index = String(i);
      const chip = FW.blocks.makeSwatch(id, 34);
      chip.className = 'chip';
      const count = document.createElement('span');
      count.className = 'count';
      count.textContent = '0';
      const key = document.createElement('span');
      key.className = 'key';
      key.textContent = String(i + 1);
      slot.appendChild(chip);
      slot.appendChild(count);
      slot.appendChild(key);
      slot.title = def.name;
      this.el.hotbar.appendChild(slot);
      this.slots.push({ el: slot, count, id });
    }
  };

  Hud.prototype.setScreen = function (name) {
    const el = this.el;
    el.title.classList.toggle('hidden', name !== 'title');
    el.hud.classList.toggle('hidden', name === 'title');
    el.pause.classList.toggle('hidden', name !== 'paused');
    el.over.classList.toggle('hidden', name !== 'won' && name !== 'lost');
    document.body.dataset.screen = name;
  };

  // state: score, shards, charges, chargeFill, tether, gravity, slot, inv
  Hud.prototype.update = function (s) {
    const el = this.el;
    const last = this.last;
    if (last.score !== s.score) {
      el.score.textContent = String(s.score);
      last.score = s.score;
    }
    if (last.shards !== s.shards) {
      el.shards.textContent = s.shards + ' / ' + FW.blocks.shardTotal;
      el.shards.classList.toggle('done', s.shards >= FW.blocks.shardTotal);
      last.shards = s.shards;
    }
    if (last.gravity !== s.gravity) {
      const up = s.gravity > 0;
      el.gravGlyph.textContent = up ? '↑' : '↓';
      el.gravLabel.textContent = up ? 'GRAVITY UP' : 'GRAVITY DOWN';
      el.gravBadge.classList.toggle('up', up);
      last.gravity = s.gravity;
    }
    if (last.charges !== s.charges || last.chargeFill !== s.chargeFill) {
      for (let i = 0; i < this.pips.length; i++) this.pips[i].classList.toggle('on', i < s.charges);
      this.pips[this.pips.length - 1].style.setProperty('--fill', (s.chargeFill * 100).toFixed(0) + '%');
      last.charges = s.charges;
      last.chargeFill = s.chargeFill;
    }
    const tether = Math.max(0, Math.round(s.tether));
    if (last.tether !== tether) {
      el.tetherFill.style.width = tether + '%';
      el.tetherFill.classList.toggle('low', tether < 36);
      el.tetherWarn.classList.toggle('on', tether < 46);
      el.tetherValue.textContent = tether;
      last.tether = tether;
    }
    if (last.slot !== s.slot) {
      for (let i = 0; i < this.slots.length; i++) this.slots[i].el.classList.toggle('on', i === s.slot);
      const id = FW.blocks.PALETTE[s.slot];
      el.blockName.textContent = FW.blocks.BLOCKS[id].name;
      last.slot = s.slot;
    }
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const n = s.inv[slot.id] || 0;
      if (slot.n !== n) {
        slot.count.textContent = String(n);
        slot.el.classList.toggle('empty', n === 0);
        slot.n = n;
      }
    }
    if (last.objective !== s.objective) {
      el.objective.textContent = s.objective;
      last.objective = s.objective;
    }
  };

  Hud.prototype.toast = function (text) {
    const el = this.el.toast;
    el.textContent = text;
    el.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('on'), 2600);
  };

  Hud.prototype.flash = function (kind) {
    const el = this.el.flash;
    el.className = 'flash';
    void el.offsetWidth;
    el.classList.add('flash-' + kind);
    el.classList.add('go');
  };

  Hud.prototype.showOver = function (won, data) {
    const el = this.el;
    el.overKicker.textContent = won ? 'THE NINE ARE YOURS' : data.kicker || 'THE HOLLOW KEEPS YOU';
    el.overTitle.textContent = won ? 'DAWN RESTORED' : data.title || 'LOST TO THE HOLLOW';
    el.overLine.textContent = data.line;
    el.overScore.textContent = String(data.score);
    el.overShards.textContent = data.shards + ' / ' + FW.blocks.shardTotal;
    el.overTime.textContent = data.time;
    el.over.classList.toggle('win', !!won);
    document.body.dataset.screen = won ? 'won' : 'lost';
    el.over.classList.remove('hidden');
  };

  FW.Hud = Hud;
})();
