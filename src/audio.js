export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.compressor = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.muted = false;
  }

  _ensureContext() {
    if (this.ctx) return this.ctx;

    const AudioContextClass =
      window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;

    try {
      this.ctx = new AudioContextClass();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-18, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.24, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(
        this.muted ? 0 : 0.75,
        this.ctx.currentTime
      );

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // One reusable second of noise: effects create new sources, not new buffers.
      const frameCount = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, frameCount, this.ctx.sampleRate);
      const channel = this.noiseBuffer.getChannelData(0);
      for (let index = 0; index < frameCount; index += 1) {
        channel[index] = Math.random() * 2 - 1;
      }
    } catch (error) {
      this.ctx = null;
      this.compressor = null;
      this.masterGain = null;
      this.noiseBuffer = null;
      console.warn("Web Audio could not be initialized:", error);
    }

    return this.ctx;
  }

  unlock() {
    const ctx = this._ensureContext();
    if (!ctx) return Promise.resolve(false);

    if (ctx.state === "suspended") {
      return ctx.resume().then(() => true).catch(() => false);
    }
    return Promise.resolve(true);
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (!this.masterGain || !this.ctx) return this.muted;

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(
      this.muted ? 0 : 0.75,
      now,
      0.018
    );
    return this.muted;
  }

  toggleMuted() {
    return this.setMuted(!this.muted);
  }

  _ready() {
    if (this.muted) return null;
    const ctx = this._ensureContext();
    if (!ctx || ctx.state !== "running") return null;
    return ctx;
  }

  _envelope(gain, now, peak, attack, duration, endValue = 0.0001) {
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + attack);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, endValue),
      now + duration
    );
  }

  _oscillator(type, startHz, endHz, duration, peak, options = {}) {
    const ctx = this._ready();
    if (!ctx) return;

    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(Math.max(1, startHz), now);
    if (endHz !== startHz) {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(1, endHz),
        now + duration
      );
    }

    let output = oscillator;
    if (options.filter) {
      const filter = ctx.createBiquadFilter();
      filter.type = options.filter.type ?? "lowpass";
      filter.frequency.setValueAtTime(options.filter.frequency ?? 4000, now);
      if (options.filter.endFrequency) {
        filter.frequency.exponentialRampToValueAtTime(
          options.filter.endFrequency,
          now + duration
        );
      }
      filter.Q.setValueAtTime(options.filter.Q ?? 0.7, now);
      oscillator.connect(filter);
      output = filter;
    }

    output.connect(gain);
    gain.connect(this.compressor);
    this._envelope(gain, now, peak, options.attack ?? 0.005, duration, options.endValue);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.015);
  }

  _noise(duration, options = {}) {
    const ctx = this._ready();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    source.buffer = this.noiseBuffer;
    filter.type = options.type ?? "bandpass";
    filter.frequency.setValueAtTime(options.startFrequency ?? 1200, now);
    if (options.endFrequency) {
      filter.frequency.exponentialRampToValueAtTime(
        options.endFrequency,
        now + duration
      );
    }
    filter.Q.setValueAtTime(options.Q ?? 0.9, now);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    this._envelope(
      gain,
      now,
      options.peak ?? 0.08,
      options.attack ?? 0.002,
      duration,
      options.endValue ?? 0.0001
    );
    source.start(now);
    source.stop(now + duration + 0.01);
  }

  _impactShatter(basePeak = 0.11) {
    this._oscillator("sine", 140, 32, 0.45, basePeak, {
      attack: 0.008,
      endValue: 0.0001
    });
    this._noise(0.16, {
      type: "highpass",
      startFrequency: 2400,
      endFrequency: 800,
      Q: 0.8,
      peak: 0.10,
      attack: 0.001
    });
    this._oscillator("triangle", 2100, 620, 0.12, 0.045, {
      attack: 0.001,
      filter: { type: "highpass", frequency: 900 }
    });
  }

  playParry(streak = 1) {
    const multiplier = 1 + Math.min(6, Math.max(0, streak - 1)) * 0.06;
    this._oscillator("triangle", 1100 * multiplier, 880 * multiplier, 0.18, 0.12, {
      attack: 0.005
    });
    this._oscillator("square", 1680 * multiplier, 1260 * multiplier, 0.18, 0.045, {
      attack: 0.005,
      filter: { type: "highpass", frequency: 7000 }
    });
    this._noise(0.075, {
      type: "bandpass",
      startFrequency: 3100,
      endFrequency: 1450,
      Q: 3.2,
      peak: 0.055,
      attack: 0.001
    });
  }

  playVolley(volleyCount = 1) {
    const frequency = 520 * Math.pow(1.15, Math.max(0, volleyCount));
    this._oscillator("sine", frequency, frequency * 1.52, 0.19, 0.10, {
      attack: 0.003,
      filter: { type: "bandpass", frequency: 1800, Q: 4 }
    });
    this._oscillator("sawtooth", frequency * 2.02, frequency * 1.45, 0.12, 0.025, {
      attack: 0.002,
      filter: { type: "lowpass", frequency: 5200 }
    });
  }

  playPostureBreak() {
    this._impactShatter(0.14);
  }

  playFinisher() {
    this._impactShatter(0.19);
    this._oscillator("sine", 880, 110, 0.24, 0.055, { attack: 0.002 });
  }

  playSlash(comboStep = 0) {
    const step = Math.max(0, Math.min(2, Math.floor(comboStep)));
    const highStart = [920, 1120, 1380][step];
    const highEnd = [540, 660, 820][step];
    this._noise(0.105 + step * 0.012, {
      type: "bandpass",
      startFrequency: 3600 + step * 450,
      endFrequency: 1450 + step * 220,
      Q: 1.8,
      peak: 0.072,
      attack: 0.001
    });
    this._oscillator("sine", highStart, highEnd, 0.13 + step * 0.012, 0.052, {
      attack: 0.002,
      filter: { type: "highpass", frequency: 520 }
    });
  }

  playHitConfirm() {
    this._noise(0.045, {
      type: "highpass",
      startFrequency: 5200,
      endFrequency: 2100,
      Q: 1.25,
      peak: 0.085,
      attack: 0.001
    });
    this._oscillator("triangle", 260, 118, 0.075, 0.065, {
      attack: 0.001,
      filter: { type: "lowpass", frequency: 1200 }
    });
  }

  playDodge() {
    this._noise(0.12, {
      type: "bandpass",
      startFrequency: 1200,
      endFrequency: 400,
      Q: 0.85,
      peak: 0.075,
      attack: 0.003
    });
  }

  playPlayerHit() {
    this._noise(0.12, {
      type: "lowpass",
      startFrequency: 720,
      endFrequency: 280,
      Q: 0.7,
      peak: 0.14,
      attack: 0.001
    });
    this._oscillator("sawtooth", 90, 45, 0.22, 0.085, {
      attack: 0.004,
      filter: { type: "lowpass", frequency: 360 }
    });
  }

  playPhaseTwo() {
    this._oscillator("sine", 65, 48, 0.9, 0.13, {
      attack: 0.22,
      endValue: 0.0001
    });
    this._oscillator("triangle", 98, 73, 0.9, 0.07, {
      attack: 0.28,
      endValue: 0.0001
    });
    this._noise(0.55, {
      type: "lowpass",
      startFrequency: 150,
      endFrequency: 75,
      Q: 0.65,
      peak: 0.025,
      attack: 0.18
    });
  }
}

export const audio = new AudioEngine();
