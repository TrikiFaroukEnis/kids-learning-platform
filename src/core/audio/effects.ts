/** Short synthesized sound effects (no audio files needed). */
type Effect = 'success' | 'error' | 'flip' | 'win';

const NOTES: Record<Effect, [frequency: number, start: number, duration: number][]> = {
  success: [[660, 0, 0.12], [880, 0.1, 0.18]],
  error: [[220, 0, 0.18]],
  flip: [[520, 0, 0.06]],
  win: [[523, 0, 0.15], [659, 0.14, 0.15], [784, 0.28, 0.15], [1046, 0.42, 0.3]]
};

let context: AudioContext | undefined;

export function playEffect(effect: Effect, volume = 1) {
  const AudioContextClass = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass || volume <= 0) return;
  try {
    context ??= new AudioContextClass();
    if (context.state === 'suspended') void context.resume();
    const now = context.currentTime;
    for (const [frequency, start, duration] of NOTES[effect]) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = effect === 'error' ? 'triangle' : 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(0.18 * volume, now + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(now + start);
      oscillator.stop(now + start + duration + 0.05);
    }
  } catch {
    // Effects are decorative.
  }
}
