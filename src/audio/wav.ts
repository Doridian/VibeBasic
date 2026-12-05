// WAV files of rendered sounds (SoundFX SaveWav, the sound designer's Export WAV): 16-bit PCM, mono.
import { SAMPLE_RATE } from './synth';

/** A mono 16-bit PCM WAV file of `samples` (-1 to 1; values outside are clipped). */
export function encodeWav(samples: Float32Array, rate = SAMPLE_RATE): Uint8Array {
  const dataBytes = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(buf);
  const ascii = (at: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  ascii(0, 'RIFF');
  v.setUint32(4, 36 + dataBytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  v.setUint32(16, 16, true);          // size of the fmt chunk
  v.setUint16(20, 1, true);           // PCM
  v.setUint16(22, 1, true);           // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);    // bytes per second
  v.setUint16(32, 2, true);           // bytes per frame
  v.setUint16(34, 16, true);          // bits per sample
  ascii(36, 'data');
  v.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i] || 0));
    v.setInt16(44 + i * 2, Math.round(x < 0 ? x * 32768 : x * 32767), true);
  }
  return new Uint8Array(buf);
}
