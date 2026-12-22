/*
 * Demo reviewer: returns one fixed sample review so the review screen, the
 * add-to-library button and plan-a-workout can be tried without a server.
 * It does not look at the frames. The text says so.
 *
 * Reviewer interface (Sprint 4 implements it with a server function):
 *   limits.maxFrames
 *   review({ clip, options, frames: [{ t, blob }], drillNames, signal, onText }) -> raw review object
 *   Errors carry a code: cancelled, not_granted, rate_limited, image_rejected, invalid_json, refused.
 */
const SAMPLE = {
  summary: 'Sample review (demo mode). This text is canned and does not describe your clip.',
  confidence: 'low',
  viewNote: 'Demo only.',
  strengths: ['Balanced setup'],
  findings: [{ title: 'Sample finding', evidence: 'frames 2-3: sample evidence', why: 'Sample reason', priority: 1 }],
  mainFix: 'Stay tall through contact',
  drills: [
    {
      name: 'Demo tee drill',
      existingDrill: null,
      category: 'hitting',
      how: 'Set the tee at belt height.',
      kid: 'Stay tall like a tree.',
      cues: 'Tall and through',
      sets: 3,
      reps: 8,
      mistakes: 'Bending at the waist',
    },
  ],
  cues: ['Stay tall'],
  tellPlayer: 'Nice work today.',
  nextVideo: 'Film from the side at hip height.',
};

const cancelled = () => Object.assign(new Error('Stopped.'), { code: 'cancelled' });

const pause = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal && signal.aborted) return reject(cancelled());
    const t = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(t);
          reject(cancelled());
        },
        { once: true },
      );
    }
  });

export const demoReviewer = {
  limits: { maxFrames: 12 },
  async review({ frames = [], signal, onText } = {}) {
    window.__cpzLastReview = { images: frames.length };
    await pause(400, signal);
    if (onText) onText();
    await pause(300, signal);
    return JSON.parse(JSON.stringify(SAMPLE));
  },
};
