import type { MlTaskDef } from '../learning/mlTasks';
import { clipLine, fmt } from '../math/beam';
import { fmtLoss, polyEval } from '../ml/regression';

// Небольшие SVG-графики Обучающей башни: кривая обучения и данные с моделью.

const LOG_MIN = 0.01;

/** Кривая обучения: ошибка после каждого шага спуска, логарифмическая шкала. */
export function LossCurve ({ curve, steps, target, progress = 1 }: { curve: number[]; steps: number; target: number; progress?: number })
{
    const W = 320;
    const H = 120;
    const pl = 36;
    const pr = 10;
    const pt = 10;
    const pb = 20;
    const top = Math.max(100, (curve[0] ?? 1) * 1.6);
    const lo = Math.log10(LOG_MIN);
    const hi = Math.log10(top);
    const X = (i: number) => pl + (i / Math.max(1, steps)) * (W - pl - pr);
    const Y = (v: number) =>
    {
        const lv = Math.log10(Math.min(top, Math.max(LOG_MIN, v)));
        return pt + (1 - (lv - lo) / (hi - lo)) * (H - pt - pb);
    };
    const n = Math.max(1, Math.min(curve.length, Math.floor(progress * (curve.length - 1)) + 1));
    const shown = curve.slice(0, n);
    const last = shown[shown.length - 1] ?? 0;
    const ticks = [0.01, 0.1, 1, 10, 100].filter(v => v <= top);
    const escaped = last >= top;
    return (
        <figure className="loss-curve" style={{ margin: 0 }}>
            <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Кривая обучения: ошибка ${fmtLoss(curve[0] ?? 0)} → ${fmtLoss(last)}`}>
                <rect x={0} y={0} width={W} height={H} rx={10} fill="#0F2326" />
                {ticks.map(v => (
                    <g key={v}>
                        <line x1={pl} x2={W - pr} y1={Y(v)} y2={Y(v)} stroke="#2F6A66" strokeWidth={0.8} />
                        <text x={pl - 4} y={Y(v) + 3} textAnchor="end" style={{ fill: '#A9D9D1', fontSize: 9 }}>{fmt(v)}</text>
                    </g>
                ))}
                <line x1={pl} x2={W - pr} y1={Y(target)} y2={Y(target)} stroke="#6FE3CF" strokeWidth={1.4} strokeDasharray="5 4" />
                <text x={W - pr - 2} y={Y(target) - 4} textAnchor="end" style={{ fill: '#6FE3CF', fontSize: 9 }}>цель {fmt(target)}</text>
                <polyline points={shown.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')} fill="none" stroke="#FFD98A" strokeWidth={2.4} strokeLinejoin="round" />
                <circle cx={X(n - 1)} cy={Y(last)} r={4} fill={escaped ? '#F08A5D' : '#FFE3A0'} />
                {escaped && <text x={X(n - 1) > W * 0.6 ? X(n - 1) - 8 : X(n - 1) + 8} y={pt + 12} textAnchor={X(n - 1) > W * 0.6 ? 'end' : 'start'} style={{ fill: '#F6C7B0', fontSize: 10, fontWeight: 700 }}>↑ ошибка растёт</text>}
                <text x={pl} y={H - 6} style={{ fill: '#A9D9D1', fontSize: 9 }}>шаг 0</text>
                <text x={W - pr} y={H - 6} textAnchor="end" style={{ fill: '#A9D9D1', fontSize: 9 }}>шаг {steps}</text>
            </svg>
            <figcaption className="legend"><span><i style={{ background: '#FFD98A' }} />ошибка MSE после каждого шага</span></figcaption>
        </figure>
    );
}

/** Данные и модель для карточки опыта: обучающие и проверочные точки, прямая или многочлен. */
export function MlPlot ({ task, k, b, coeffs, forecast }: { task: MlTaskDef; k: number | null; b: number | null; coeffs: number[] | null; forecast: number | null })
{
    const v = task.view;
    const W = 320;
    const pad = 22;
    const sx = (W - pad * 2) / (v.xMax - v.xMin);
    const H = Math.round(Math.min(260, pad * 2 + (v.yMax - v.yMin) * sx * 0.6));
    const sy = (H - pad * 2) / (v.yMax - v.yMin);
    const X = (x: number) => pad + (x - v.xMin) * sx;
    const Yp = (y: number) => H - pad - (y - v.yMin) * sy;
    const ax = v.yMin <= 0 && v.yMax >= 0 ? 0 : v.yMin;
    const ay = v.xMin <= 0 && v.xMax >= 0 ? 0 : v.xMin;
    let model: string | null = null;
    if (coeffs)
    {
        // Кривая рвётся там, где уходит за край графика.
        const segs: string[][] = [[]];
        for (let i = 0; i <= 120; i++)
        {
            const x = v.xMin + ((v.xMax - v.xMin) * i) / 120;
            const y = polyEval(coeffs, x, task.scale);
            if (y >= v.yMin && y <= v.yMax) segs[segs.length - 1].push(`${X(x).toFixed(1)},${Yp(y).toFixed(1)}`);
            else if (segs[segs.length - 1].length) segs.push([]);
        }
        model = segs.filter(sg => sg.length > 1).map(sg => `M${sg.join(' L')}`).join(' ');
    }
    const seg = k !== null && b !== null && !coeffs ? clipLine(k, b, v) : null;
    return (
        <figure style={{ margin: 0 }}>
            <svg className="chart lineplot" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Данные и модель: ${task.title}`}>
                <rect x={0} y={0} width={W} height={H} rx={10} fill="#0F2326" />
                <line x1={X(v.xMin)} x2={X(v.xMax)} y1={Yp(ax)} y2={Yp(ax)} stroke="#E8FBF6" strokeWidth={1.2} />
                <line x1={X(ay)} x2={X(ay)} y1={Yp(v.yMin)} y2={Yp(v.yMax)} stroke="#E8FBF6" strokeWidth={1.2} />
                <text x={X(v.xMax) - 4} y={Yp(ax) - 5} textAnchor="end" style={{ fill: '#E8FBF6' }}>{task.names.x}</text>
                <text x={X(ay) + 5} y={Yp(v.yMax) + 11} style={{ fill: '#E8FBF6' }}>{task.names.y}</text>
                {seg && <line x1={X(seg[0].x)} y1={Yp(seg[0].y)} x2={X(seg[1].x)} y2={Yp(seg[1].y)} stroke="#FFE3A0" strokeWidth={3} strokeLinecap="round" />}
                {model && <path d={model} fill="none" stroke="#FFE3A0" strokeWidth={2.6} strokeLinejoin="round" />}
                {task.data.map((p, i) => <rect key={`d${i}`} x={X(p.x) - 4} y={Yp(p.y) - 4} width={8} height={8} rx={1.5} fill="#6FE3CF" />)}
                {(task.test ?? []).map((p, i) => <circle key={`t${i}`} cx={X(p.x)} cy={Yp(p.y)} r={4.5} fill="#FFB067" />)}
                {forecast !== null && task.forecastAt !== undefined && forecast >= v.yMin && forecast <= v.yMax && (
                    <g>
                        <line x1={X(task.forecastAt)} x2={X(task.forecastAt)} y1={Yp(v.yMin)} y2={Yp(v.yMax)} stroke="#BFF7EA" strokeDasharray="4 4" />
                        <circle cx={X(task.forecastAt)} cy={Yp(forecast)} r={6} fill="#FFE3A0" stroke="#FFF1C9" strokeWidth={1.5} />
                        <text x={X(task.forecastAt) - 8} y={Yp(forecast) - 8} textAnchor="end" style={{ fill: '#FFE3A0' }}>прогноз {fmt(Math.round(forecast * 100) / 100)}</text>
                    </g>
                )}
            </svg>
            <figcaption className="legend">
                <span><i style={{ background: '#6FE3CF' }} />обучающие точки</span>
                {task.test && <span><i style={{ background: '#FFB067' }} />проверочные точки</span>}
                <span><i style={{ background: '#FFE3A0' }} />модель</span>
            </figcaption>
        </figure>
    );
}
