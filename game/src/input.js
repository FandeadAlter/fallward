// Keyboard and mouse, collected into small queues the game drains once a frame. Pointer lock is
// what makes the mouse look; everything else works with the keyboard alone.
(function () {
  'use strict';
  const FW = (window.FW = window.FW || {});

  function Input(canvas) {
    this.canvas = canvas;
    this.held = Object.create(null);
    this.presses = [];
    this.buttons = { left: false, right: false };
    this.buttonPresses = [];
    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code === 'Tab' || e.code === 'ArrowUp' || e.code === 'ArrowDown') e.preventDefault();
      if (!this.held[e.code]) this.presses.push(e.code);
      this.held[e.code] = true;
    });
    window.addEventListener('keyup', (e) => {
      this.held[e.code] = false;
    });
    window.addEventListener('blur', () => {
      this.held = Object.create(null);
      this.buttons.left = false;
      this.buttons.right = false;
    });

    canvas.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (e.button === 0) {
        this.buttons.left = true;
        this.buttonPresses.push('left');
      } else if (e.button === 2) {
        this.buttons.right = true;
        this.buttonPresses.push('right');
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.buttons.left = false;
      if (e.button === 2) this.buttons.right = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener(
      'wheel',
      (e) => {
        this.wheel += Math.sign(e.deltaY);
        e.preventDefault();
      },
      { passive: false },
    );
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas) return;
      this.dx += e.movementX || 0;
      this.dy += e.movementY || 0;
    });
  }

  Input.prototype.takeLook = function () {
    const look = { dx: this.dx, dy: this.dy };
    this.dx = 0;
    this.dy = 0;
    return look;
  };
  Input.prototype.takePresses = function () {
    const p = this.presses;
    this.presses = [];
    return p;
  };
  Input.prototype.takeButtons = function () {
    const b = this.buttonPresses;
    this.buttonPresses = [];
    return b;
  };
  Input.prototype.takeWheel = function () {
    const w = this.wheel;
    this.wheel = 0;
    return w;
  };

  FW.Input = Input;
})();
