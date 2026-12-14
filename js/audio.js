export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setEnabled(val) {
    this.enabled = Boolean(val);
  }

  playTone({ freqStart, freqEnd, duration, type = 'triangle', gainPeak = 0.25 }) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  hitSuccess(power = 0.6) {
    const clamped = Math.max(0.2, Math.min(1, power));
    this.playTone({
      freqStart: 420 + clamped * 260,
      freqEnd: 160,
      duration: 0.09,
      type: 'triangle',
      gainPeak: 0.22 + clamped * 0.14
    });
    if (navigator.vibrate) {
      navigator.vibrate(Math.round(20 + clamped * 35));
    }
  }

  tableBounce() {
    this.playTone({
      freqStart: 240,
      freqEnd: 110,
      duration: 0.06,
      type: 'sine',
      gainPeak: 0.18
    });
  }

  miss() {
    this.playTone({
      freqStart: 190,
      freqEnd: 75,
      duration: 0.24,
      type: 'sawtooth',
      gainPeak: 0.2
    });
  }

  scorePoint(playerScored) {
    if (playerScored) {
      this.playTone({ freqStart: 523.25, freqEnd: 783.99, duration: 0.22, type: 'triangle', gainPeak: 0.22 });
    } else {
      this.playTone({ freqStart: 311.13, freqEnd: 220, duration: 0.25, type: 'sine', gainPeak: 0.2 });
    }
  }
}