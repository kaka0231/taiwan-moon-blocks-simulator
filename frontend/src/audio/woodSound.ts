/**
 * Procedural Web Audio API synthesizer for authentic Taiwanese wooden Jiaobei clacks
 * and dignified bronze temple chimes. Zero external audio assets required.
 */

class TempleAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.noiseBuffer && this.ctx) {
      const length = Math.floor(this.ctx.sampleRate * 0.12);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        // Fast exponential decay white noise for crisp hardwood-on-stone contact transient
        const env = Math.exp((-i / length) * 14);
        data[i] = (Math.random() * 2 - 1) * env;
      }
      this.noiseBuffer = buffer;
    }

    return this.ctx;
  }

  /**
   * Warm wood-on-wood gentle tap when holding blocks together before tossing.
   */
  public playPrepareTap(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.045);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /**
   * Authentic hardwood Jiaobei landing/bouncing on temple stone courtyard.
   * @param intensity 0.15 to 1.0 impact velocity factor
   * @param pitchRatio slight pitch difference between left & right moon blocks (e.g. 0.92 - 1.12)
   */
  public playWoodClack(intensity = 0.85, pitchRatio = 1.0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const clamped = Math.max(0.12, Math.min(1.0, intensity));
    const now = ctx.currentTime;

    // Master envelope bus
    const master = ctx.createGain();
    master.gain.setValueAtTime(clamped * 0.42, now);
    master.connect(ctx.destination);

    // 1. Stone-wood impact transient (bandpass filtered noise burst)
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1650 * pitchRatio, now);
      filter.Q.setValueAtTime(2.6, now);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.95, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(master);
      noise.start(now);
      noise.stop(now + 0.045);
    }

    // 2. Primary hollow wood body resonance (characteristic Taiwanese 筊杯 "喀" tone)
    const bodyOsc1 = ctx.createOscillator();
    const bodyGain1 = ctx.createGain();
    bodyOsc1.type = 'triangle';
    const f1 = (540 + Math.random() * 55) * pitchRatio;
    bodyOsc1.frequency.setValueAtTime(f1 * 1.18, now);
    bodyOsc1.frequency.exponentialRampToValueAtTime(f1, now + 0.025);

    bodyGain1.gain.setValueAtTime(0.001, now);
    bodyGain1.gain.linearRampToValueAtTime(0.65, now + 0.003);
    bodyGain1.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);

    bodyOsc1.connect(bodyGain1);
    bodyGain1.connect(master);
    bodyOsc1.start(now);
    bodyOsc1.stop(now + 0.095);

    // 3. Upper wood overtone resonance ("啦" crispness)
    const bodyOsc2 = ctx.createOscillator();
    const bodyGain2 = ctx.createGain();
    bodyOsc2.type = 'sine';
    const f2 = (1180 + Math.random() * 140) * pitchRatio;
    bodyOsc2.frequency.setValueAtTime(f2, now);
    bodyOsc2.frequency.exponentialRampToValueAtTime(f2 * 0.91, now + 0.045);

    bodyGain2.gain.setValueAtTime(0.001, now);
    bodyGain2.gain.linearRampToValueAtTime(0.42, now + 0.002);
    bodyGain2.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);

    bodyOsc2.connect(bodyGain2);
    bodyGain2.connect(master);
    bodyOsc2.start(now);
    bodyOsc2.stop(now + 0.065);
  }

  /**
   * Dignified bronze temple bowl chime (磬聲) for 三聖筊 completion or rare 立筊.
   */
  public playTempleChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const partials = [
      { freq: 440, gain: 0.16, decay: 2.6 },
      { freq: 888, gain: 0.09, decay: 1.9 },
      { freq: 1318, gain: 0.055, decay: 1.4 },
      { freq: 1985, gain: 0.03, decay: 0.9 },
    ];

    partials.forEach((p) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);

      g.gain.setValueAtTime(0.0005, now);
      g.gain.linearRampToValueAtTime(p.gain, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0004, now + p.decay);

      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + p.decay + 0.05);
    });
  }
}

export const templeAudio = new TempleAudioEngine();
