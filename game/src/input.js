// Emberfall Vale — keyboard and mouse, with a virtual override the
// screenshot autopilot drives instead of a human hand.

const KEYMAP = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  KeyE: 'gather',
  KeyF: 'eat',
  Space: 'swing',
  Digit1: 'craft1',
  Digit2: 'craft2',
  Digit3: 'craft3',
  KeyM: 'mute',
  KeyR: 'restart',
  Enter: 'start',
};

/** Fresh input state: held keys, edge-triggered presses, mouse aim. */
export function createInput() {
  return {
    held: new Set(),
    pressed: new Set(),
    // The aim starts at the middle of the screen, not the top-left corner,
    // so a keyboard-only player swings forward until the mouse moves.
    mouseX: 480,
    mouseY: 300,
    mouseDown: false,
    // The autopilot's override: when set, it replaces the real keys.
    virtual: null,
    attach(canvas, onFirstGesture) {
      window.addEventListener('keydown', (e) => {
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
          e.preventDefault();
        }
        if (!e.repeat) this.pressed.add(KEYMAP[e.code] ?? e.code);
        this.held.add(KEYMAP[e.code] ?? e.code);
        onFirstGesture();
      });
      window.addEventListener('keyup', (e) => {
        this.held.delete(KEYMAP[e.code] ?? e.code);
      });
      canvas.addEventListener('mousemove', (e) => {
        const rect = canvas.getBoundingClientRect();
        this.mouseX = (e.clientX - rect.left) * (canvas.width / rect.width);
        this.mouseY = (e.clientY - rect.top) * (canvas.height / rect.height);
      });
      canvas.addEventListener('mousedown', (e) => {
        this.mouseDown = true;
        this.pressed.add('swing');
        const rect = canvas.getBoundingClientRect();
        this.mouseX = (e.clientX - rect.left) * (canvas.width / rect.width);
        this.mouseY = (e.clientY - rect.top) * (canvas.height / rect.height);
        onFirstGesture();
      });
      window.addEventListener('mouseup', () => {
        this.mouseDown = false;
      });
      window.addEventListener('blur', () => {
        this.held.clear();
      });
    },
    /** Read the current frame's input: real keys, or the virtual override. */
    read() {
      if (this.virtual) {
        const v = this.virtual;
        return {
          up: !!v.up,
          down: !!v.down,
          left: !!v.left,
          right: !!v.right,
          gather: !!v.gather,
          feed: !!v.feed,
          eat: !!v.eat,
          swing: !!v.swing,
          craft1: !!v.craft1,
          craft2: !!v.craft2,
          craft3: !!v.craft3,
          mute: false,
          restart: !!v.restart,
          start: !!v.start,
          mouseX: v.mouseX ?? 480,
          mouseY: v.mouseY ?? 300,
        };
      }
      const h = this.held;
      const p = this.pressed;
      return {
        up: h.has('up'),
        down: h.has('down'),
        left: h.has('left'),
        right: h.has('right'),
        gather: h.has('gather'),
        // E's press edge: feeding a fire is one press, one wood — holding E
        // must never drain the pack. Gather above stays the held key.
        feed: p.has('gather'),
        eat: p.has('eat'),
        // Holding the mouse keeps swinging; a single click swings once.
        swing: p.has('swing') || this.mouseDown,
        craft1: p.has('craft1'),
        craft2: p.has('craft2'),
        craft3: p.has('craft3'),
        mute: p.has('mute'),
        restart: p.has('restart'),
        start: p.has('start'),
        mouseX: this.mouseX,
        mouseY: this.mouseY,
      };
    },
    /** Clear edge-triggered presses at the end of the frame. */
    endFrame() {
      this.pressed.clear();
    },
  };
}
