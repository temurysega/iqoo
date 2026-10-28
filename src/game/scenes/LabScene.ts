import { Math as PhaserMath, Scene } from 'phaser';
import { lab } from '../../lab/controller';
import { TaskDef } from '../../learning/tasks';
import { MISCONCEPTION_CAPTION } from '../../shared/model';
import { SAMPLE_EVERY } from '../../simulation/runner';
import { DT, Sample } from '../../simulation/types';
import { C, CSS, dprOf, font, reducedMotion } from '../art';

const Vec2 = PhaserMath.Vector2;

// Лаборатория: камера неподвижна, платформа движется по горизонтальному участку.
// Сцена только рисует состояние SimRunner; своей формулы движения у неё нет.

type Variant = 'sled' | 'cargo' | 'capsule';

interface Layout
{
    w: number;
    h: number;
    u: number;
    left: number;
    ppm: number;
    lanes: number[];
    night: boolean;
    /** Сжатие вертикальных отступов на низком экране (телефон в альбомной ориентации). */
    k: number;
}

export class LabScene extends Scene
{
    private bg!: Phaser.GameObjects.Graphics;
    private fx!: Phaser.GameObjects.Graphics;
    private lighthouse!: Phaser.GameObjects.Image;
    private texts: Phaser.GameObjects.Text[] = [];
    private vLabel!: Phaser.GameObjects.Text;
    private fLabel!: Phaser.GameObjects.Text;
    private ghostLabel!: Phaser.GameObjects.Text;
    private L: Layout = { w: 1, h: 1, u: 1, left: 0, ppm: 1, lanes: [0], night: false, k: 1 };
    private layoutKey = '';
    private successAt: number | null = null;
    private lastAttemptId: string | null = null;

    constructor ()
    {
        super('Lab');
    }

    create ()
    {
        this.bg = this.add.graphics();
        this.lighthouse = this.add.image(0, 0, 'lighthouse-dark').setOrigin(0.5, 0.98).setVisible(false);
        this.fx = this.add.graphics();
        this.vLabel = this.add.text(0, 0, 'v', font(this, 14, CSS.env, '700')).setOrigin(0.5, 1).setVisible(false);
        this.fLabel = this.add.text(0, 0, 'F', font(this, 14, CSS.terra, '700')).setOrigin(0.5, 1).setVisible(false);
        this.ghostLabel = this.add.text(0, 0, '', font(this, 12, CSS.muted)).setOrigin(0.5, 1).setVisible(false);
        this.layoutKey = '';
        this.events.once('shutdown', () =>
        {
            for (const t of this.texts) t.destroy();
            this.texts = [];
        });
    }

    private X (m: number): number
    {
        return this.L.left + m * this.L.ppm;
    }

    private key (task: TaskDef): string
    {
        return [task.id, lab.currentKind, this.scale.width, this.scale.height, lab.hasReveal('midpoint'), lab.trace?.samples.length ?? 0].join('|');
    }

    private layout (task: TaskDef): void
    {
        const w = this.scale.width;
        const h = this.scale.height;
        const u = dprOf(this);
        const compare = lab.currentKind === 'compare';
        const night = task.id === 'rescue';
        const margin = Math.max(28 * u, w * 0.06);
        const ppm = (w - margin * 2) / (task.conditions.track.max - task.conditions.track.min);
        const k = Math.min(1, Math.max(0.55, h / u / 440));
        const lanes = compare ? [h * 0.44, h * 0.86] : [h * (h > w ? 0.7 : k < 1 ? 0.78 : 0.72)];
        this.L = { w, h, u, left: margin - task.conditions.track.min * ppm, ppm, lanes, night, k };
        const v = u * k;

        for (const t of this.texts) t.destroy();
        this.texts = [];
        const g = this.bg;
        g.clear();
        g.fillStyle(night ? C.night : C.bg, 1);
        g.fillRect(0, 0, w, h);
        if (night)
        {
            g.fillStyle(C.white, 0.7);
            for (let i = 0; i < 40; i++)
            {
                const sx = ((i * 7919) % 1000) / 1000;
                const sy = ((i * 104729) % 1000) / 1000;
                g.fillCircle(sx * w, sy * h * 0.75, (0.6 + (i % 3) * 0.5) * u);
            }
        }

        const text = (x: number, y: number, s: string, size: number, color: string, origin: [number, number] = [0.5, 1], weight = '500') =>
        {
            const t = this.add.text(x, y, s, font(this, size, color, weight)).setOrigin(origin[0], origin[1]);
            t.setDepth(1);
            this.texts.push(t);
            return t;
        };

        lanes.forEach((y, laneIndex) =>
        {
            if (!night)
            {
                g.fillStyle(C.ice, 1);
                g.fillRect(0, y, w, compare ? h * 0.09 : h - y);
            }
            g.lineStyle(2 * u, night ? C.muted : C.ink, night ? 0.6 : 0.55);
            g.lineBetween(this.X(task.conditions.track.min), y, this.X(task.conditions.track.max), y);

            // линейка
            const every = ppm >= 30 * u ? 1 : 2;
            for (let m = task.conditions.track.min; m <= task.conditions.track.max; m++)
            {
                const major = m % every === 0;
                g.lineStyle(1.5 * u, night ? C.muted : C.ink, major ? 0.6 : 0.3);
                g.lineBetween(this.X(m), y, this.X(m), y + (major ? 7 : 4) * u);
                if (major && (laneIndex === lanes.length - 1 || compare))
                {
                    text(this.X(m), y + 9 * u, m === 0 ? '0 м' : `${m}`, 11, night ? '#C9D3DA' : CSS.muted, [0.5, 0]);
                }
            }
            // старт
            g.fillStyle(night ? C.muted : C.ink, 0.5);
            g.fillTriangle(this.X(task.conditions.x0) - 5 * u, y + 20 * u, this.X(task.conditions.x0) + 5 * u, y + 20 * u, this.X(task.conditions.x0), y + 13 * u);

            const z = task.conditions.powerOff;
            if (z)
            {
                const top = y - 118 * v;
                g.fillStyle(C.muted, 0.08);
                g.fillRect(this.X(z.min), top, this.X(z.max) - this.X(z.min), y - top);
                g.lineStyle(1.5 * u, C.muted, 0.35);
                const step = 14 * u;
                for (let xx = this.X(z.min) - (y - top); xx < this.X(z.max); xx += step)
                {
                    const x1 = Math.max(xx, this.X(z.min));
                    const y1 = y - (x1 - xx);
                    const x2 = Math.min(xx + (y - top), this.X(z.max));
                    const y2 = y - (x2 - xx);
                    g.lineBetween(x1, y1, x2, y2);
                }
                g.lineStyle(2 * u, C.muted, 0.7);
                g.lineBetween(this.X(z.min), top, this.X(z.min), y);
                g.lineBetween(this.X(z.max), top, this.X(z.max), y);
                text((this.X(z.min) + this.X(z.max)) / 2, top - 4 * u, `Нет питания · ${z.min}–${z.max} м`, 12, CSS.muted, [0.5, 1], '700');
            }
            if (task.goal.kind === 'cross')
            {
                const fx = this.X(task.goal.x);
                g.lineStyle(3 * u, C.gold, 1);
                for (let yy = y - 92 * v; yy < y; yy += 10 * u) g.lineBetween(fx, yy, fx, Math.min(y, yy + 6 * u));
                g.fillStyle(C.gold, 1);
                g.fillTriangle(fx, y - 92 * v, fx + 20 * u, y - 92 * v + 8 * u, fx, y - 92 * v + 16 * u);
                text(fx + 4 * u, y - 94 * v, 'контрольная линия', 11, CSS.gold, [0, 1]);
            }
            else
            {
                const zone = task.goal.zone;
                const zx = this.X(zone.min);
                const zw = this.X(zone.max) - zx;
                g.fillStyle(C.gold, night ? 0.25 : 0.18);
                g.fillRect(zx, y - 70 * v, zw, 70 * v);
                g.fillStyle(C.gold, 1);
                g.fillRect(zx, y - 3 * u, zw, 6 * u);
                text(zx + zw / 2, y + 22 * u, `${String(zone.min).replace('.', ',')}–${String(zone.max).replace('.', ',')} м`, 11, night ? '#EBD3A0' : CSS.gold, [0.5, 0], '700');
                if (night)
                {
                    // станция для спасательного аппарата
                    const sx = this.X((zone.min + zone.max) / 2);
                    g.lineStyle(4 * u, C.env, 1);
                    g.strokeRoundedRect(sx - 26 * u, y - 96 * v, 52 * u, 40 * v, 8 * u);
                    g.lineBetween(sx, y - 56 * v, sx, y - 8 * u);
                    g.fillStyle(C.gold, 1);
                    g.fillCircle(sx, y - 76 * v, 5 * u);
                    text(sx, y - 100 * v, 'Станция', 12, '#C9D3DA', [0.5, 1], '700');
                }
            }
            if (lab.hasReveal('midpoint') && task.goal.kind === 'stop')
            {
                const mid = (task.conditions.x0 + (task.goal.zone.min + task.goal.zone.max) / 2) / 2;
                g.lineStyle(2 * u, night ? C.goldLight : C.envDark, 0.9);
                for (let yy = y - 70 * v; yy < y; yy += 9 * u) g.lineBetween(this.X(mid), yy, this.X(mid), yy + 5 * u);
                text(this.X(mid), y - 72 * v, `середина пути · ${String(mid).replace('.', ',')} м`, 11, night ? '#EBD3A0' : CSS.env, [0.5, 1], '700');
            }
            if (compare)
            {
                const caption = laneIndex === 0 ? 'Физическая модель' : MISCONCEPTION_CAPTION;
                text(16 * u, y - 100 * v, caption, 13, laneIndex === 0 ? CSS.env : CSS.terra, [0, 1], '700');
            }
        });

        const showLighthouse = task.goal.kind === 'stop' && !night && !compare;
        this.lighthouse.setVisible(showLighthouse);
        if (showLighthouse && task.goal.kind === 'stop')
        {
            const zx = this.X((task.goal.zone.min + task.goal.zone.max) / 2);
            this.lighthouse.setScale(Math.min(130 * u, h * 0.42) / 160);
            this.lighthouse.setPosition(zx + this.L.ppm * 1.2, lanes[0] - 2 * u);
            this.lighthouse.setTexture('lighthouse-dark');
        }
    }

    update (time: number)
    {
        lab.frame(performance.now());
        const task = lab.currentTask;
        const r = lab.currentRunner;
        const g = this.fx;
        g.clear();
        if (!task || !r)
        {
            this.vLabel.setVisible(false);
            this.fLabel.setVisible(false);
            this.ghostLabel.setVisible(false);
            return;
        }
        const k = this.key(task);
        if (k !== this.layoutKey)
        {
            this.layoutKey = k;
            this.layout(task);
        }
        const L = this.L;
        const u = L.u;
        const vk = u * L.k;
        const y = L.lanes[0];
        const compare = lab.currentKind === 'compare';

        const snap = lab.getSnapshot();
        if (snap.attemptId !== this.lastAttemptId)
        {
            this.lastAttemptId = snap.attemptId;
            this.successAt = null;
            if (this.lighthouse.visible) this.lighthouse.setTexture('lighthouse-dark');
        }
        if (snap.result?.outcome === 'success' && this.successAt === null) this.successAt = time;

        // След прошлой попытки и моменты смены тяги — без готового манёвра.
        if (lab.trace && !compare && lab.currentKind === 'manual')
        {
            const tr = lab.trace;
            g.fillStyle(L.night ? C.white : C.ink, 0.22);
            for (let i = 0; i < tr.samples.length; i += 2) g.fillCircle(this.X(tr.samples[i].x), y - 30 * vk, 2 * u);
            for (const ev of tr.inputLog)
            {
                const s = tr.samples[Math.min(tr.samples.length - 1, Math.round(ev.tick / SAMPLE_EVERY))];
                if (!s) continue;
                const mx = this.X(s.x);
                const my = y - 30 * vk;
                if (ev.dir === 0)
                {
                    g.lineStyle(2.5 * u, C.terra, 0.9);
                    g.strokeCircle(mx, my, 6 * u);
                }
                else
                {
                    g.fillStyle(C.terra, 0.9);
                    const d = ev.dir;
                    g.fillTriangle(mx - 6 * u * d, my - 6 * u, mx - 6 * u * d, my + 6 * u, mx + 7 * u * d, my);
                }
            }
        }

        // Призрак: та же запись при прежней массе.
        const ghost = lab.ghost;
        if (ghost && lab.currentKind === 'replay')
        {
            const gs = sampleAt(ghost, r.time);
            this.drawPlatform(this.X(gs.x), y, 'sled', 0.35, gs.f, 0);
            this.ghostLabel.setText('2 кг · прежний запуск').setPosition(this.X(gs.x), y - 40 * vk).setVisible(true);
        }
        else
        {
            this.ghostLabel.setVisible(false);
        }

        const x = r.renderX();
        const v = r.renderV();
        const variant: Variant = task.id === 'rescue' ? 'capsule' : task.id === 'cargo' ? 'cargo' : 'sled';
        const crystalLift = this.connectProgress(task, time);
        this.drawPlatform(this.X(x), y, variant, 1, r.state.force, crystalLift);

        if (compare && lab.hypothesisRunner)
        {
            const h = lab.hypothesisRunner;
            const a = r.alpha;
            const hx = h.prev.x + (h.state.x - h.prev.x) * a;
            this.drawPlatform(this.X(hx), L.lanes[1], 'sled', 1, h.state.force, 0);
            this.drawArrows(hx, h.state.v, h.state.force, L.lanes[1], true, true, false);
        }

        // Нет питания: тяга запрошена, фактическая сила нулевая.
        if (r.direction !== 0 && r.state.force === 0 && lab.currentPhase === 'running')
        {
            const px = this.X(x);
            const py = y - 46 * vk;
            g.lineStyle(2.5 * u, C.muted, 1);
            g.strokeCircle(px, py, 9 * u);
            g.lineBetween(px - 6 * u, py + 6 * u, px + 6 * u, py - 6 * u);
        }

        const showV = lab.arrowsVisible || task.arrowsByDefault.velocity;
        const showF = lab.arrowsVisible || task.arrowsByDefault.force;
        this.drawArrows(x, v, r.state.force, y, showV, showF, true);

        // Прогресс устойчивой остановки.
        if (task.goal.kind === 'stop' && r.state.dwell > 0 && !compare)
        {
            const zx = this.X(task.goal.zone.min);
            const zw = this.X(task.goal.zone.max) - zx;
            const p = Math.min(1, r.state.dwell / task.goal.dwell);
            g.fillStyle(L.night ? C.white : C.ink, 0.15);
            g.fillRect(zx - zw * 0.3, y + 40 * u, zw * 1.6, 6 * u);
            g.fillStyle(C.gold, 1);
            g.fillRect(zx - zw * 0.3, y + 40 * u, zw * 1.6 * p, 6 * u);
        }
    }

    /** После успешной остановки кристалл подключается к маяку — сюжетная анимация. */
    private connectProgress (task: TaskDef, time: number): number
    {
        if (this.successAt === null || task.goal.kind !== 'stop' || !this.lighthouse.visible) return 0;
        const p = reducedMotion() ? 1 : Math.min(1, (time - this.successAt) / 1200);
        if (p >= 1) this.lighthouse.setTexture('lighthouse-lit');
        return p;
    }

    private drawPlatform (px: number, y: number, variant: Variant, alpha: number, force: number, lift: number): void
    {
        const g = this.fx;
        const u = this.L.u;
        const bw = Math.max(0.9 * this.L.ppm, 50 * u);
        const bh = 14 * u;
        const top = y - 6 * u - bh;
        const flick = reducedMotion() ? 1 : 0.8 + Math.random() * 0.4;

        // струя двигателя с противоположной стороны от силы
        if (force !== 0 && alpha > 0.5)
        {
            const side = force > 0 ? -1 : 1;
            const ex = px + side * bw / 2;
            const len = 20 * u * flick;
            g.fillStyle(C.terra, 0.85);
            g.fillTriangle(ex, top + 2 * u, ex, top + bh - 2 * u, ex + side * len, top + bh / 2);
            g.fillStyle(C.gold, 1);
            g.fillTriangle(ex, top + 4 * u, ex, top + bh - 4 * u, ex + side * len * 0.55, top + bh / 2);
        }

        if (variant === 'capsule')
        {
            const cw = Math.max(bw, 60 * u);
            const ch = 28 * u;
            g.fillStyle(C.white, alpha);
            g.fillRoundedRect(px - cw / 2, y - ch - 6 * u, cw, ch, ch / 2);
            g.lineStyle(3 * u, C.ink, alpha);
            g.strokeRoundedRect(px - cw / 2, y - ch - 6 * u, cw, ch, ch / 2);
            g.fillStyle(C.env, alpha);
            g.fillCircle(px + cw * 0.22, y - ch / 2 - 6 * u, 7 * u);
            return;
        }

        // полозья
        g.lineStyle(3 * u, C.ink, alpha);
        g.lineBetween(px - bw / 2, y - 2 * u, px + bw / 2 - 6 * u, y - 2 * u);
        g.lineBetween(px + bw / 2 - 6 * u, y - 2 * u, px + bw / 2, y - 7 * u);
        g.lineBetween(px - bw * 0.3, y - 2 * u, px - bw * 0.3, top + bh);
        g.lineBetween(px + bw * 0.3, y - 2 * u, px + bw * 0.3, top + bh);
        // корпус
        g.fillStyle(C.ink, alpha);
        g.fillRoundedRect(px - bw / 2, top, bw, bh, 5 * u);

        if (variant === 'cargo')
        {
            const s = 18 * u;
            g.fillStyle(C.goldLight, alpha);
            g.fillRect(px - bw / 2 + 4 * u, top - s, s, s);
            g.lineStyle(2.5 * u, C.ink, alpha);
            g.strokeRect(px - bw / 2 + 4 * u, top - s, s, s);
            g.lineBetween(px - bw / 2 + 4 * u, top - s, px - bw / 2 + 4 * u + s, top);
        }

        // кристалл: после успеха поднимается к лампе маяка
        let cx = px + (variant === 'cargo' ? 8 * u : 0);
        let cy = top - 12 * u;
        if (lift > 0)
        {
            const lx = this.lighthouse.x;
            const ly = this.lighthouse.y - this.lighthouse.displayHeight * 0.71;
            const e = lift * lift * (3 - 2 * lift);
            cx = cx + (lx - cx) * e;
            cy = cy + (ly - cy) * e - Math.sin(e * Math.PI) * 30 * u;
        }
        if (lift < 1)
        {
            const s = 11 * u;
            g.fillStyle(C.gold, alpha);
            g.fillPoints([
                new Vec2(cx, cy - s),
                new Vec2(cx + s * 0.8, cy),
                new Vec2(cx, cy + s),
                new Vec2(cx - s * 0.8, cy)
            ], true);
            g.lineStyle(2 * u, C.ink, alpha);
            g.strokePoints([
                new Vec2(cx, cy - s),
                new Vec2(cx + s * 0.8, cy),
                new Vec2(cx, cy + s),
                new Vec2(cx - s * 0.8, cy)
            ], true);
        }
    }

    private drawArrows (x: number, v: number, force: number, y: number, showV: boolean, showF: boolean, labels: boolean): void
    {
        const g = this.fx;
        const u = this.L.u;
        const px = this.X(x);
        const maxLen = this.L.w * 0.32;
        const arrow = (yy: number, len: number, color: number) =>
        {
            const l = Math.max(-maxLen, Math.min(maxLen, len));
            g.lineStyle(5 * u, color, 1);
            g.lineBetween(px, yy, px + l, yy);
            const d = Math.sign(l);
            g.fillStyle(color, 1);
            g.fillTriangle(px + l + d * 10 * u, yy, px + l - d * 2 * u, yy - 8 * u, px + l - d * 2 * u, yy + 8 * u);
        };
        if (labels)
        {
            this.vLabel.setVisible(false);
            this.fLabel.setVisible(false);
        }
        if (showV)
        {
            const yy = y - 62 * u * this.L.k;
            const len = v * 0.5 * this.L.ppm;
            if (Math.abs(v) > 0.02) arrow(yy, len, C.envDark);
            else
            {
                g.fillStyle(C.envDark, 1);
                g.fillCircle(px, yy, 4 * u);
            }
            if (labels) this.vLabel.setText(`v = ${v.toFixed(2).replace('.', ',')} м/с`).setPosition(px + Math.max(-maxLen, Math.min(maxLen, len)) / 2, yy - 8 * u).setVisible(true);
        }
        if (showF)
        {
            const yy = y - 92 * u * this.L.k;
            if (force !== 0) arrow(yy, force * 0.3 * this.L.ppm, C.terra);
            else
            {
                g.lineStyle(2.5 * u, C.terra, 0.9);
                g.strokeCircle(px, yy, 5 * u);
            }
            if (labels) this.fLabel.setText(`F = ${force > 0 ? '+' : ''}${force} Н`).setPosition(px + (force * 0.3 * this.L.ppm) / 2, yy - 8 * u).setVisible(true);
        }
    }
}

function sampleAt (samples: Sample[], t: number): Sample
{
    const i = Math.max(0, Math.min(samples.length - 1, Math.floor(t / (SAMPLE_EVERY * DT))));
    return samples[i];
}
