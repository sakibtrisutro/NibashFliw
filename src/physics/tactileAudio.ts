// Offline Web Audio synthesizer for soothing low-volume ambient music
// and subtle commit feedback (never plays continuous knocking).

let audioCtx: AudioContext | null = null;
let musicPlaying = false;
let musicMuted = false;
let masterGain: GainNode | null = null;
let schedulerTimer: number | null = null;
let stepIndex = 0;

// Calm C-major / A-minor pentatonic frequencies (soft warm register)
const MELODY_NOTES = [
  261.63, // C4
  329.63, // E4
  392.0,  // G4
  440.0,  // A4
  392.0,  // G4
  329.63, // E4
  293.66, // D4
  261.63, // C4
  220.0,  // A3
  261.63, // C4
  329.63, // E4
  293.66, // D4
];

const PAD_CHORDS = [
  [130.81, 196.0, 246.94], // Cmaj7
  [110.0, 164.81, 220.0],  // Am
  [174.61, 220.0, 261.63], // Fmaj
  [146.83, 220.0, 261.63], // Dm7
];

function ensureAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playSoftTone(freq: number, durationSec: number, peakGain: number, type: OscillatorType = 'sine'): void {
  const ctx = ensureAudioContext();
  if (!ctx || !masterGain || musicMuted) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const env = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(900, now);

  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.6, durationSec * 0.28));
  env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(filter);
  filter.connect(env);
  env.connect(masterGain);

  osc.start(now);
  osc.stop(now + durationSec + 0.05);
}

function scheduleAmbientStep(): void {
  if (!musicPlaying || musicMuted) return;
  const note = MELODY_NOTES[stepIndex % MELODY_NOTES.length];
  // Gentle single bell/kalimba-like note every 1.6s
  playSoftTone(note, 2.4, 0.22, 'sine');

  // Every 4 steps, swell a soft warm background chord pad
  if (stepIndex % 4 === 0) {
    const chord = PAD_CHORDS[Math.floor(stepIndex / 4) % PAD_CHORDS.length];
    for (const f of chord) {
      playSoftTone(f, 5.8, 0.12, 'triangle');
    }
  }
  stepIndex += 1;
}

/**
 * Starts soothing low-volume ambient music (must be called after user gesture).
 */
export function startAmbientMusic(): void {
  if (musicMuted || musicPlaying) return;
  const ctx = ensureAudioContext();
  if (!ctx) return;

  if (!masterGain) {
    masterGain = ctx.createGain();
    // Very calm low volume so it never overwhelms an older user
    masterGain.gain.setValueAtTime(0.06, ctx.currentTime);
    masterGain.connect(ctx.destination);
  } else {
    masterGain.gain.setTargetAtTime(0.06, ctx.currentTime, 0.2);
  }

  musicPlaying = true;
  scheduleAmbientStep();
  schedulerTimer = window.setInterval(scheduleAmbientStep, 1750);
}

export function stopAmbientMusic(): void {
  musicPlaying = false;
  if (schedulerTimer !== null) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
  if (audioCtx && masterGain) {
    masterGain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.15);
  }
}

export function setAmbientMusicEnabled(enabled: boolean): void {
  musicMuted = !enabled;
  if (enabled) {
    startAmbientMusic();
  } else {
    stopAmbientMusic();
  }
}

export function isAmbientMusicEnabled(): boolean {
  return !musicMuted;
}

/**
 * Gentle, quiet tactile chime ONLY when a financial or backup commit actually saves.
 * No continuous knocking on physics bumps.
 */
export function playCardCommitTick(): void {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(329.63, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.12);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  } catch {
    // Ignore audio errors
  }
}
