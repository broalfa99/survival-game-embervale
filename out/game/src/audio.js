// Embervale — all sound is synthesised with WebAudio, no audio files. Short blips
// for pickups, a woody knock for chopping, a low growl for wolves, and a soft
// crackle loop while a campfire burns. Nothing plays until the first click or key.
export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.crackleNodes = null;
  }

  /** Create the context on the first user gesture; browsers block it before then. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx();
    } catch {
      this.ctx = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.stopCrackle();
    return this.muted;
  }

  /** A short oscillator blip: `freq` start, sliding to `to`, over `dur` seconds. */
  blip(freq, to, dur, type, vol) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    gain.gain.setValueAtTime(vol || 0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** Filtered noise burst, for chops, breaks and hits. */
  noise(dur, freq, vol) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq || 800;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol || 0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(t);
  }

  chop() {
    this.noise(0.09, 500, 0.22);
    this.blip(180, 90, 0.08, 'triangle', 0.1);
  }

  mine() {
    this.noise(0.07, 2400, 0.16);
    this.blip(900, 500, 0.06, 'square', 0.05);
  }

  pickup() {
    this.blip(620, 940, 0.09, 'sine', 0.12);
  }

  eat() {
    this.blip(300, 180, 0.12, 'triangle', 0.14);
    this.noise(0.08, 900, 0.08);
  }

  craft() {
    this.blip(440, 660, 0.1, 'triangle', 0.12);
    this.blip(660, 880, 0.12, 'triangle', 0.1);
  }

  hurt() {
    this.blip(220, 70, 0.25, 'sawtooth', 0.16);
    this.noise(0.15, 300, 0.14);
  }

  wolfDie() {
    this.blip(320, 60, 0.4, 'sawtooth', 0.12);
  }

  growl() {
    this.blip(95, 55, 0.7, 'sawtooth', 0.07);
  }

  win() {
    [523, 659, 784, 1047].forEach((f, i) => {
      setTimeout(() => this.blip(f, f, 0.35, 'triangle', 0.12), i * 140);
    });
  }

  lose() {
    [392, 330, 262, 196].forEach((f, i) => {
      setTimeout(() => this.blip(f, f * 0.94, 0.4, 'triangle', 0.1), i * 180);
    });
  }

  /** A quiet looping crackle while any campfire is on screen. */
  startCrackle() {
    if (!this.ctx || this.muted || this.crackleNodes) return;
    const len = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    filter.Q.value = 0.6;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.028;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 7;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.014;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
    lfo.start();
    this.crackleNodes = { src, lfo };
  }

  stopCrackle() {
    if (!this.crackleNodes) return;
    try {
      this.crackleNodes.src.stop();
      this.crackleNodes.lfo.stop();
    } catch {
      // Already stopped.
    }
    this.crackleNodes = null;
  }
}
