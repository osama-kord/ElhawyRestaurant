/** Short tones generated with Web Audio, so no audio file is needed. */
type AudioCtor = typeof AudioContext;

let shared: AudioContext | null = null;

const audioContext = (): AudioContext | null => {
  try {
    const Ctor: AudioCtor | undefined = window.AudioContext || (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
    if (!Ctor) return null;
    if (!shared || shared.state === 'closed') shared = new Ctor();
    return shared;
  } catch {
    return null;
  }
};

/** Call from a tap or click: browsers keep audio muted until a page has one. */
export const unlockAudio = async (): Promise<boolean> => {
  const context = audioContext();
  if (!context) return false;
  try { if (context.state === 'suspended') await context.resume(); } catch { /* still locked */ }
  return context.state === 'running';
};

export const audioUnlocked = () => shared?.state === 'running';

const play = (frequencies: number[], step = 0.18, volume = 0.25) => {
  const context = audioContext();
  if (!context) return;
  try {
    frequencies.forEach((frequency, index) => {
      const at = context.currentTime + index * step;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(volume, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + 0.32);
    });
  } catch { /* audio not available */ }
};

/** Rising two-tone: a new order. */
export const playChime = () => play([880, 1320]);

/** Falling, repeated: an order the kitchen started was cancelled. */
export const playAlarm = () => play([660, 440, 660, 440], 0.22, 0.3);
