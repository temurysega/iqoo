import type { MathTaskDef } from '../learning/mathTasks';
import { clipLine, fmt, lineFormula } from '../math/beam';

/** Мини-график прямой и звёзд для карточки опыта: обычный SVG с подписями. */
export function LinePlot ({ task, k, b }: { task: MathTaskDef; k: number; b: number })
{
    const v = task.view;
    const W = 320;
    const pad = 22;
    const sx = (W - pad * 2) / (v.xMax - v.xMin);
    const H = Math.round(pad * 2 + (v.yMax - v.yMin) * sx * 0.6);
    const sy = (H - pad * 2) / (v.yMax - v.yMin);
    const X = (x: number) => pad + (x - v.xMin) * sx;
    const Y = (y: number) => H - pad - (y - v.yMin) * sy;
    const seg = clipLine(k, b, v);
    const names = { x: task.names.x, y: task.names.y };
    const ax = v.yMin <= 0 && v.yMax >= 0 ? 0 : v.yMin;
    const ay = v.xMin <= 0 && v.xMax >= 0 ? 0 : v.xMin;
    const gridX: number[] = [];
    for (let x = Math.ceil(v.xMin); x <= v.xMax; x++) gridX.push(x);
    const gridY: number[] = [];
    for (let y = Math.ceil(v.yMin); y <= v.yMax; y++) gridY.push(y);
    return (
        <figure style={{ margin: 0 }}>
            <svg className="chart lineplot" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`График ${lineFormula(k, b, names)}`}>
                <rect x={0} y={0} width={W} height={H} rx={10} fill="#1C1838" />
                {gridX.map(x => <line key={`gx${x}`} x1={X(x)} x2={X(x)} y1={Y(v.yMin)} y2={Y(v.yMax)} stroke="#4A4384" strokeWidth={0.8} />)}
                {gridY.map(y => <line key={`gy${y}`} x1={X(v.xMin)} x2={X(v.xMax)} y1={Y(y)} y2={Y(y)} stroke="#4A4384" strokeWidth={0.8} />)}
                <line x1={X(v.xMin)} x2={X(v.xMax)} y1={Y(ax)} y2={Y(ax)} stroke="#F2EEFF" strokeWidth={1.4} />
                <line x1={X(ay)} x2={X(ay)} y1={Y(v.yMin)} y2={Y(v.yMax)} stroke="#F2EEFF" strokeWidth={1.4} />
                <text x={X(v.xMax) - 4} y={Y(ax) - 5} textAnchor="end" style={{ fill: '#F2EEFF' }}>{task.names.x}</text>
                <text x={X(ay) + 5} y={Y(v.yMax) + 11} style={{ fill: '#F2EEFF' }}>{task.names.y}</text>
                {seg && <line x1={X(seg[0].x)} y1={Y(seg[0].y)} x2={X(seg[1].x)} y2={Y(seg[1].y)} stroke="#FFE3A0" strokeWidth={3} strokeLinecap="round" />}
                {task.targets.map((p, i) => (
                    <g key={i}>
                        <circle cx={X(p.x)} cy={Y(p.y)} r={6} fill="#D5AE64" stroke="#FFF1C9" strokeWidth={1.5} />
                        <text x={X(p.x) + 8} y={Y(p.y) - 6} style={{ fill: '#EBD3A0' }}>({fmt(p.x)}; {fmt(p.y)})</text>
                    </g>
                ))}
            </svg>
            <figcaption className="legend"><span><i style={{ background: '#FFE3A0' }} />{lineFormula(k, b, names)}</span></figcaption>
        </figure>
    );
}
