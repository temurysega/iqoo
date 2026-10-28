import type { Sample } from '../simulation/types';

export interface Series
{
    label: string;
    color: string;
    samples: Sample[];
    dashed?: boolean;
}

interface Props
{
    series: Series[];
    field: 'v' | 'x';
    height?: number;
    /** Горизонтальная полоса цели (например, зона маяка). */
    band?: { min: number; max: number };
}

// Графики рисуются программно в SVG: подписи — обычный текст, а не картинка.
export function Chart ({ series, field, height = 150, band }: Props)
{
    const W = 320;
    const H = height;
    const pad = { l: 34, r: 8, t: 8, b: 22 };
    const all = series.flatMap(s => s.samples);
    if (all.length < 2) return null;
    const tMax = Math.max(1, ...all.map(s => s.t));
    let lo = Math.min(0, ...all.map(s => s[field]));
    let hi = Math.max(field === 'x' ? 1 : 0.5, ...all.map(s => s[field]));
    if (band) { lo = Math.min(lo, band.min); hi = Math.max(hi, band.max); }
    if (hi - lo < 1e-6) hi = lo + 1;
    const sx = (t: number) => pad.l + (t / tMax) * (W - pad.l - pad.r);
    const sy = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
    const ticksY = niceTicks(lo, hi, 4);
    const ticksT = niceTicks(0, tMax, 5);
    const unit = field === 'v' ? 'м/с' : 'м';

    return (
        <figure style={{ margin: 0 }}>
            <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`График ${field === 'v' ? 'скорости' : 'координаты'} от времени`}>
                {band && <rect x={pad.l} width={W - pad.l - pad.r} y={sy(band.max)} height={Math.max(1, sy(band.min) - sy(band.max))} fill="#D5AE64" opacity=".22" />}
                {ticksY.map(v => (
                    <g key={`y${v}`}>
                        <line x1={pad.l} x2={W - pad.r} y1={sy(v)} y2={sy(v)} stroke={v === 0 ? '#4A5A68' : '#DDD8CB'} strokeWidth={v === 0 ? 1.2 : 1} />
                        <text x={pad.l - 4} y={sy(v) + 4} textAnchor="end">{String(v).replace('.', ',')}</text>
                    </g>
                ))}
                {ticksT.filter(t => sx(t) < W - pad.r - 26).map(t => (
                    <text key={`t${t}`} x={sx(t)} y={H - 6} textAnchor="middle">{String(t).replace('.', ',')}</text>
                ))}
                <text x={W - pad.r} y={H - 6} textAnchor="end">t, с</text>
                <text x={2} y={pad.t + 8}>{unit}</text>
                {series.map(s => (
                    <polyline
                        key={s.label}
                        fill="none"
                        stroke={s.color}
                        strokeWidth={2.4}
                        strokeDasharray={s.dashed ? '6 5' : undefined}
                        strokeLinejoin="round"
                        points={s.samples.map(p => `${sx(p.t).toFixed(1)},${sy(p[field]).toFixed(1)}`).join(' ')}
                    />
                ))}
            </svg>
            <figcaption className="legend">
                {series.map(s => <span key={s.label}><i style={{ background: s.color }} />{s.label}</span>)}
            </figcaption>
        </figure>
    );
}

function niceTicks (lo: number, hi: number, count: number): number[]
{
    const span = hi - lo;
    const raw = span / count;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => span / s <= count) ?? mag * 10;
    const out: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
    return out;
}
