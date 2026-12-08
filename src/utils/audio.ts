/**
 * Professional Web Audio API Synthesizer for POS System:
 * - Authentic retail cash register success chimes
 * - Barcode scan detection beeps
 * - Out-of-stock & error warning tones
 * - Autoplay restriction unlocker for iOS Safari and Android Chrome
 * - Staff sound on/off preference persistence
 */

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!sharedAudioContext) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        sharedAudioContext = new AudioCtx();
      }
    }
    if (sharedAudioContext && sharedAudioContext.state === 'suspended') {
      sharedAudioContext.resume().catch(() => {});
    }
    return sharedAudioContext;
  } catch (e) {
    console.warn('AudioContext init note:', e);
    return null;
  }
}

// User-gesture audio unlock for mobile Safari & Chrome
export function unlockAudioOnUserGesture(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

/**
 * Check if POS sound notifications are enabled by cashier setting.
 */
export function isPosSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  return localStorage.getItem('mile_pos_sound_enabled') !== 'false';
}

/**
 * Toggle or set POS sound preference.
 */
export function setPosSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem('mile_pos_sound_enabled', enabled ? 'true' : 'false');
}

/**
 * Authentic Retail Cash Register Sale Completion Chime.
 * Triggers ONLY after backend/state confirms sale committed.
 * Rich 3-oscillator harmonic chord with pleasant metallic bell envelope.
 */
export function playSuccessChime(): void {
  if (!isPosSoundEnabled()) return;

  try {
    const audioCtx = getAudioContext();
    if (!audioCtx) return;

    const now = audioCtx.currentTime;

    // Harmonic 1: Bell fundamental tone (E6 ~ 1318.5 Hz)
    const osc1 = audioCtx.createOscillator();
    const gain1 = audioCtx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(1046.5, now); // C6
    osc1.frequency.exponentialRampToValueAtTime(1318.51, now + 0.1); // E6

    gain1.gain.setValueAtTime(0.28, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.55);

    osc1.connect(gain1);
    gain1.connect(audioCtx.destination);
    osc1.start(now);
    osc1.stop(now + 0.55);

    // Harmonic 2: Cash-register high ring (G6 ~ 1567.98 Hz -> C7 ~ 2093 Hz)
    const osc2 = audioCtx.createOscillator();
    const gain2 = audioCtx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(1567.98, now + 0.08);
    osc2.frequency.exponentialRampToValueAtTime(2093.0, now + 0.18);

    gain2.gain.setValueAtTime(0.22, now + 0.08);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.7);

    osc2.connect(gain2);
    gain2.connect(audioCtx.destination);
    osc2.start(now + 0.08);
    osc2.stop(now + 0.7);

    // Harmonic 3: Warm resonance undertone (C5 ~ 523.25 Hz)
    const osc3 = audioCtx.createOscillator();
    const gain3 = audioCtx.createGain();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(523.25, now + 0.04);
    osc3.frequency.exponentialRampToValueAtTime(659.25, now + 0.2); // E5

    gain3.gain.setValueAtTime(0.18, now + 0.04);
    gain3.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    osc3.connect(gain3);
    gain3.connect(audioCtx.destination);
    osc3.start(now + 0.04);
    osc3.stop(now + 0.5);
  } catch (e) {
    console.warn('Audio chime notice:', e);
  }
}

/**
 * High-pitched pleasant POS register beep for successful product scan.
 */
export function playScanBeep(): void {
  if (!isPosSoundEnabled()) return;

  try {
    const audioCtx = getAudioContext();
    if (!audioCtx) return;

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(1450, now); // 1450 Hz crisp retail beep

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start(now);
    osc.stop(now + 0.08);
  } catch (e) {
    console.warn('Scan beep notice:', e);
  }
}

/**
 * Soft feedback tone when a duplicate scan is safely debounced.
 */
export function playDuplicateScanBeep(): void {
  if (!isPosSoundEnabled()) return;

  try {
    const audioCtx = getAudioContext();
    if (!audioCtx) return;

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, now);

    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start(now);
    osc.stop(now + 0.04);
  } catch {
    // Ignore
  }
}

/**
 * Distinct lower double buzz for unknown product, insufficient stock, or payment failure.
 */
export function playWarningBeep(): void {
  if (!isPosSoundEnabled()) return;

  try {
    const audioCtx = getAudioContext();
    if (!audioCtx) return;

    const now = audioCtx.currentTime;

    // Buzz 1
    const osc1 = audioCtx.createOscillator();
    const gain1 = audioCtx.createGain();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(320, now);

    gain1.gain.setValueAtTime(0.18, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc1.connect(gain1);
    gain1.connect(audioCtx.destination);
    osc1.start(now);
    osc1.stop(now + 0.1);

    // Buzz 2
    const osc2 = audioCtx.createOscillator();
    const gain2 = audioCtx.createGain();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(220, now + 0.12);

    gain2.gain.setValueAtTime(0.18, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc2.connect(gain2);
    gain2.connect(audioCtx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.24);
  } catch (e) {
    console.warn('Warning beep notice:', e);
  }
}
