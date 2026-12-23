/*
 * The small copy of a clip: 720p with sound, under 30 MB, made on the phone
 * for fast playback and for the review. Also the poster, one still frame.
 *
 *   makePlayback(file, { onProgress, signal }) -> { blob, type, path } or null
 *   makePoster(file) -> Blob (JPEG) or null
 *
 * Two ways, tried in order:
 *  1. The browser's own video encoder (WebCodecs), driven by the mediabunny
 *     library. Faster than real time, keeps the sound. The library is loaded
 *     only when a copy is made, so it adds nothing to the app's first load.
 *  2. Playing the clip into a recorder with its sound attached. Takes as long
 *     as the clip, so it is only tried for clips of three minutes or less.
 * If neither works the answer is null and the app plays the original instead.
 * A cancel (signal) rejects with code 'cancelled'.
 */
import { grabFrames } from './frames.js';
import { shrinkVideo } from './shrink.js';

const TARGET_BYTES = 27 * 1048576;
const MAX_BYTES = 30 * 1048576;
const AUDIO_BPS = 96_000;
const LONG_SIDE = 1280;

const cancelled = () => Object.assign(new Error('Stopped.'), { code: 'cancelled' });

async function withEncoder(file, { onProgress, signal }) {
  if (typeof VideoEncoder === 'undefined') return null;
  const mb = await import('mediabunny');
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) return null;
  const seconds = await input.computeDuration();
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  const wide = track.displayWidth >= track.displayHeight;
  const side = Math.min(LONG_SIDE, wide ? track.displayWidth : track.displayHeight);
  const videoBps = Math.max(300_000, Math.min(2_500_000, Math.floor((TARGET_BYTES * 8) / seconds - AUDIO_BPS)));
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new mb.BufferTarget() });
  const conversion = await mb.Conversion.init({
    input,
    output,
    video: { ...(wide ? { width: side } : { height: side }), bitrate: videoBps, frameRate: 30 },
    audio: { bitrate: AUDIO_BPS },
  });
  if (!conversion.isValid || conversion.discardedTracks.some((d) => d.track.type === 'video')) return null;
  conversion.onProgress = (p) => onProgress && onProgress(p);
  const stop = () => conversion.cancel().catch(() => {});
  if (signal) signal.addEventListener('abort', stop, { once: true });
  try {
    await conversion.execute();
  } finally {
    if (signal) signal.removeEventListener('abort', stop);
  }
  if (signal && signal.aborted) throw cancelled();
  const blob = new Blob([output.target.buffer], { type: 'video/mp4' });
  if (!blob.size || blob.size > MAX_BYTES) return null;
  return { blob, type: 'video/mp4', path: 'encoder' };
}

async function withRecorder(file, { onProgress, signal }) {
  const src = URL.createObjectURL(file);
  try {
    const r = await shrinkVideo(src, { audio: true, signal, onProg: (t, len) => onProgress && onProgress(len ? t / len : 0) });
    if (r.blob.size > MAX_BYTES) return null;
    return { blob: r.blob, type: r.type, path: 'recorder' };
  } finally {
    URL.revokeObjectURL(src);
  }
}

export async function makePlayback(file, opts = {}) {
  for (const way of [withEncoder, withRecorder]) {
    if (opts.signal && opts.signal.aborted) throw cancelled();
    try {
      const made = await way(file, opts);
      if (made) return made;
    } catch (err) {
      if ((err && err.code === 'cancelled') || (opts.signal && opts.signal.aborted)) throw cancelled();
      console.warn('Could not make the small copy this way', err);
    }
  }
  return null;
}

export async function makePoster(file) {
  const src = URL.createObjectURL(file);
  try {
    const [frame] = await grabFrames(src, { count: 1 });
    URL.revokeObjectURL(frame.url);
    return frame.blob;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(src);
  }
}
