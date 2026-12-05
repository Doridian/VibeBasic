// Where the run session plays rendered sounds (SoundFX): Web Audio when there is an AudioContext, otherwise a silent output that
// keeps time, so Done, IsPlaying and Stop work the same without a sound device (tests, a machine with no audio).
import { SAMPLE_RATE } from './synth';

export interface PlayOptions {
  /** 0 to 1. */
  volume: number;
  /** -1 left to 1 right. */
  pan: number;
  loop: boolean;
}

/** A sound that is playing. */
export interface Voice {
  /** Stops it at once; onEnd is not called. */
  stop(): void;
  setVolume(volume: number): void;
}

export interface AudioOut {
  /** Starts `samples` (mono, SAMPLE_RATE). `onEnd` runs when it finishes by itself (never for a loop or a stopped voice). */
  play(samples: Float32Array, o: PlayOptions, onEnd: () => void): Voice;
  /** Stops everything; the output cannot be used afterwards. */
  close(): void;
}

/** Plays nothing, but ends each voice after its length. */
export class SilentOut implements AudioOut {
  private timers = new Set<ReturnType<typeof setTimeout>>();
  play(samples: Float32Array, o: PlayOptions, onEnd: () => void): Voice {
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (!o.loop) {
      timer = setTimeout(() => { this.timers.delete(timer!); onEnd(); }, samples.length / SAMPLE_RATE * 1000);
      this.timers.add(timer);
    }
    return {
      stop: () => { if (timer !== undefined) { clearTimeout(timer); this.timers.delete(timer); timer = undefined; } },
      setVolume: () => { /* silent */ },
    };
  }
  close(): void { for (const t of this.timers) clearTimeout(t); this.timers.clear(); }
}

/** Plays through an AudioContext (closed by its owner). Each sample array becomes one AudioBuffer, reused while it lives. */
export class WebAudioOut implements AudioOut {
  private buffers = new WeakMap<Float32Array, AudioBuffer>();
  private voices = new Set<AudioBufferSourceNode>();
  constructor(private ctx: AudioContext) {}

  play(samples: Float32Array, o: PlayOptions, onEnd: () => void): Voice {
    const ctx = this.ctx;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => { /* stays silent */ });
    let buf = this.buffers.get(samples);
    if (!buf) {
      buf = ctx.createBuffer(1, Math.max(1, samples.length), SAMPLE_RATE);
      buf.getChannelData(0).set(samples);
      this.buffers.set(samples, buf);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = o.loop;
    const gain = ctx.createGain();
    gain.gain.value = o.volume;
    let tail: AudioNode = src.connect(gain);
    if (o.pan && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, o.pan));
      tail = tail.connect(p);
    }
    tail.connect(ctx.destination);
    let stopped = false;
    src.onended = () => {
      this.voices.delete(src);
      try { src.disconnect(); gain.disconnect(); } catch { /* gone */ }
      if (!stopped) onEnd();
    };
    this.voices.add(src);
    src.start();
    return {
      stop: () => { if (stopped) return; stopped = true; try { src.stop(); } catch { /* not started or ended */ } },
      setVolume: v => { gain.gain.value = v; },
    };
  }

  close(): void {
    for (const v of this.voices) { v.onended = null; try { v.stop(); } catch { /* ended */ } }
    this.voices.clear();
  }
}
