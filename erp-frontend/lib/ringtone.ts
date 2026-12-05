export type RingtoneStyle = 'chime' | 'bell' | 'alert';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as any).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Plays a pleasant Web Audio synthesized reminder melody.
 */
export function playReminderRingtone(style: RingtoneStyle = 'chime'): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const patterns: Record<RingtoneStyle, { freqs: number[]; dur: number; gap: number; type: OscillatorType }> = {
      chime: { freqs: [523.25, 659.25, 783.99, 1046.5], dur: 0.24, gap: 0.14, type: 'sine' },
      bell:  { freqs: [880, 1174.66, 880, 1174.66], dur: 0.28, gap: 0.18, type: 'triangle' },
      alert: { freqs: [740, 987.77, 740, 987.77, 1318.5], dur: 0.18, gap: 0.12, type: 'sine' },
    };

    const cfg = patterns[style] || patterns.chime;

    cfg.freqs.forEach((freq, idx) => {
      const start = now + idx * cfg.gap;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = cfg.type;
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.22, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + cfg.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + cfg.dur + 0.02);
    });
  } catch {
    // Ignore autoplay errors until user interacts
  }
}

export function getLocalYMD(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalHHMM(date: Date = new Date()): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function formatTime12h(hhmm?: string): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm || '';
  const [hStr, mStr] = hhmm.split(':');
  const h = parseInt(hStr, 10);
  if (isNaN(h)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr.padStart(2, '0')} ${suffix}`;
}
