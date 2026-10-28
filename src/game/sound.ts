// Процедурные негромкие звуки: без сторонних аудиофайлов.

let ctx: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled (v: boolean): void
{
    enabled = v;
}

function audio (): AudioContext | null
{
    if (!enabled) return null;
    try
    {
        if (!ctx)
        {
            const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!Ctor) return null;
            ctx = new Ctor();
        }
        if (ctx.state === 'suspended') void ctx.resume();
        return ctx;
    }
    catch
    {
        return null;
    }
}

function tone (freq: number, start: number, duration: number, gain = 0.06, type: OscillatorType = 'sine'): void
{
    const a = audio();
    if (!a) return;
    const t0 = a.currentTime + start;
    const osc = a.createOscillator();
    const g = a.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g).connect(a.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
}

export const sound = {
    tap (): void { tone(660, 0, 0.08, 0.035, 'triangle'); },
    success (): void { tone(523.25, 0, 0.35); tone(659.25, 0.12, 0.35); tone(783.99, 0.24, 0.5); },
    soft (): void { tone(330, 0, 0.3, 0.05, 'triangle'); },
    light (): void { [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.11, 0.6, 0.05)); }
};
