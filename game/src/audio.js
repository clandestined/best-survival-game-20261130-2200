// Emberfall Vale — every sound is synthesized with WebAudio. No audio files,
// no network: oscillators and filtered noise, shaped into the vale's voice.

/** Create the sound system. It stays silent until the player interacts. */
export function createAudio() {
  return {
    ctx: null,
    master: null,
    muted: false,
    crackleTimer: 0,
    /** Build the context on first user gesture (browsers require it). */
    ensure() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.4;
      this.master.connect(this.ctx.destination);
    },
    toggleMute() {
      this.muted = !this.muted;
      if (this.master) this.master.gain.value = this.muted ? 0 : 0.4;
      return this.muted;
    },
  };
}

/** A short tone: frequency slide, shape and length. */
function tone(audio, freqA, freqB, seconds, type, volume, when = 0) {
  if (!audio.ctx || audio.muted) return;
  const t0 = audio.ctx.currentTime + when;
  const osc = audio.ctx.createOscillator();
  const gain = audio.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqA, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqB), t0 + seconds);
  gain.gain.setValueAtTime(volume, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
  osc.connect(gain);
  gain.connect(audio.master);
  osc.start(t0);
  osc.stop(t0 + seconds + 0.02);
}

/** A burst of filtered noise: thuds, rustles, crackles. */
function noise(audio, seconds, filterFreq, volume, type = 'lowpass') {
  if (!audio.ctx || audio.muted) return;
  const len = Math.floor(audio.ctx.sampleRate * seconds);
  const buffer = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
  const src = audio.ctx.createBufferSource();
  src.buffer = buffer;
  const filter = audio.ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = filterFreq;
  const gain = audio.ctx.createGain();
  gain.gain.setValueAtTime(volume, audio.ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.ctx.currentTime + seconds);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(audio.master);
  src.start();
}

/** Play one named game event. Unknown names are ignored. */
export function playSound(audio, name) {
  if (!audio.ctx || audio.muted) return;
  switch (name) {
    case 'chop':
      noise(audio, 0.09, 900, 0.5);
      tone(audio, 160, 90, 0.08, 'triangle', 0.25);
      break;
    case 'mine':
      tone(audio, 1200, 500, 0.06, 'square', 0.12);
      noise(audio, 0.07, 2400, 0.3);
      break;
    case 'pick':
      tone(audio, 700, 1050, 0.12, 'sine', 0.22);
      break;
    case 'eat':
      tone(audio, 420, 640, 0.1, 'sine', 0.2);
      tone(audio, 520, 780, 0.1, 'sine', 0.15, 0.09);
      break;
    case 'swing':
      noise(audio, 0.12, 1800, 0.16, 'bandpass');
      break;
    case 'hitWolf':
      noise(audio, 0.12, 500, 0.5);
      tone(audio, 220, 70, 0.16, 'sawtooth', 0.25);
      break;
    case 'wolfFled':
      tone(audio, 500, 900, 0.3, 'sine', 0.18);
      break;
    case 'growl':
      tone(audio, 68, 52, 0.7, 'sawtooth', 0.16);
      tone(audio, 92, 70, 0.6, 'sawtooth', 0.1, 0.05);
      break;
    case 'lunge':
      noise(audio, 0.18, 700, 0.3, 'bandpass');
      break;
    case 'hurt':
      tone(audio, 200, 60, 0.25, 'sawtooth', 0.3);
      break;
    case 'craftFire':
      noise(audio, 0.4, 1200, 0.25);
      tone(audio, 300, 520, 0.2, 'sine', 0.15);
      break;
    case 'craftTorch':
      tone(audio, 360, 540, 0.14, 'sine', 0.18);
      break;
    case 'craftShelter':
      noise(audio, 0.25, 500, 0.4);
      tone(audio, 180, 260, 0.2, 'triangle', 0.2);
      break;
    case 'feedFire':
      noise(audio, 0.25, 1400, 0.3);
      tone(audio, 300, 460, 0.15, 'sine', 0.14);
      break;
    case 'cantFeed':
    case 'cantCraft':
      tone(audio, 160, 110, 0.14, 'square', 0.1);
      break;
    case 'dawn':
      tone(audio, 392, 392, 0.4, 'sine', 0.14);
      tone(audio, 494, 494, 0.4, 'sine', 0.14, 0.18);
      tone(audio, 587, 587, 0.5, 'sine', 0.14, 0.36);
      break;
    case 'dusk':
      tone(audio, 330, 262, 0.5, 'sine', 0.14);
      tone(audio, 262, 196, 0.6, 'sine', 0.12, 0.2);
      break;
    case 'sleep':
      tone(audio, 440, 330, 0.5, 'sine', 0.12);
      tone(audio, 330, 220, 0.7, 'sine', 0.1, 0.3);
      break;
    case 'win':
      [523, 659, 784, 1047].forEach((f, i) => tone(audio, f, f, 0.4, 'sine', 0.16, i * 0.16));
      break;
    case 'lose':
      [392, 330, 262, 196].forEach((f, i) => tone(audio, f, f * 0.9, 0.5, 'sine', 0.14, i * 0.2));
      break;
    default:
      break;
  }
}

/** A soft crackle while a campfire burns nearby. Call once a frame. */
export function crackle(audio, nearFire, dt) {
  if (!audio.ctx || audio.muted || !nearFire) return;
  audio.crackleTimer -= dt;
  if (audio.crackleTimer <= 0) {
    audio.crackleTimer = 0.08 + Math.random() * 0.22;
    noise(audio, 0.05, 2600 + Math.random() * 1200, 0.05 + Math.random() * 0.06, 'highpass');
  }
}
