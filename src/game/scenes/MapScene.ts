import { Math as PhaserMath, Scene } from 'phaser';
import { getState } from '../../app/store';
import { STORY_TASKS, TaskId } from '../../learning/tasks';
import { emit, on } from '../../shared/events';
import { C, CSS, dprOf, font, reducedMotion } from '../art';

const Vec2 = PhaserMath.Vector2;

// Карта первой планеты: три станции на фиксированной дорожке. Без прыжков и
// проверки ловкости — клик по станции ведёт персонажа автоматически.

interface StationSpot
{
    id: TaskId;
    u: number;
    shape: 'circle' | 'square' | 'diamond';
    label: string;
}

const SPOTS: StationSpot[] = [
    { id: 'unpowered', u: 0.24, shape: 'circle', label: 'Тихий участок' },
    { id: 'cargo', u: 0.5, shape: 'square', label: 'Причал' },
    { id: 'lighthouse', u: 0.83, shape: 'diamond', label: 'Маяк' }
];

const SHARDS = [0.08, 0.15, 0.36, 0.43, 0.61, 0.69, 0.93];

export class MapScene extends Scene
{
    private bg!: Phaser.GameObjects.Graphics;
    private fx!: Phaser.GameObjects.Graphics;
    private hero!: Phaser.GameObjects.Sprite;
    private lamp!: Phaser.GameObjects.Sprite;
    private lighthouse!: Phaser.GameObjects.Image;
    private capsule!: Phaser.GameObjects.Image;
    private labels: Phaser.GameObjects.Text[] = [];
    private zones: Phaser.GameObjects.Zone[] = [];
    private unsubs: (() => void)[] = [];
    private heroU = 0.1;
    private walk: Phaser.Tweens.Tween | null = null;
    private flags = { delivered: [] as TaskId[], lighthouseLit: false, rescueDocked: false };
    private geo = { w: 1, h: 1, cx: 0, cy: 0, r: 1, unit: 1, heroScale: 0.5 };
    private time0 = 0;

    constructor ()
    {
        super('Map');
    }

    create ()
    {
        this.flags = { ...getState().progress.storyFlags };
        this.bg = this.add.graphics();
        this.fx = this.add.graphics();
        this.lighthouse = this.add.image(0, 0, this.flags.lighthouseLit ? 'lighthouse-lit' : 'lighthouse-dark').setOrigin(0.5, 0.98);
        this.lamp = this.add.sprite(0, 0, 'lamp-idle-0').setOrigin(0.5, 0.95);
        this.lamp.play('lamp-idle');
        this.hero = this.add.sprite(0, 0, 'hero-idle-0').setOrigin(0.5, 0.94);
        this.hero.play('hero-idle');
        this.capsule = this.add.image(0, 0, 'capsule').setVisible(false);
        this.capsule.setInteractive({ useHandCursor: true });
        this.capsule.on('pointerup', () => emit('map:arrived', { taskId: 'rescue' }));
        this.time0 = this.time.now;

        this.layout();
        this.scale.on('resize', this.layout, this);
        this.unsubs.push(on('map:walk-to', ({ taskId }) => this.walkTo(taskId)));
        this.unsubs.push(on('map:progress', p =>
        {
            this.flags = { ...p };
            this.layout();
        }));
        // Подписки снимаются при закрытии сцены: повторный вход их не удваивает.
        this.events.once('shutdown', () =>
        {
            for (const u of this.unsubs) u();
            this.unsubs = [];
            this.scale.off('resize', this.layout, this);
            this.walk?.stop();
            this.walk = null;
        });
        emit('scene:ready', { key: 'Map' });
    }

    private groundAt (x: number): number
    {
        const { cx, cy, r } = this.geo;
        const dx = x - cx;
        return cy - Math.sqrt(Math.max(0, r * r - dx * dx));
    }

    private placeOnGround (obj: Phaser.GameObjects.Components.Transform, u: number): void
    {
        const x = this.geo.w * u;
        const y = this.groundAt(x);
        obj.setPosition(x, y);
        obj.setRotation(Math.asin((x - this.geo.cx) / this.geo.r));
    }

    private layout (): void
    {
        const w = this.scale.width;
        const h = this.scale.height;
        const dpr = dprOf(this);
        const unit = dpr;
        const portrait = h > w;
        const r = Math.max(w * 1.25, h * 0.9);
        const top = h * (portrait ? 0.5 : 0.62);
        const heroPx = Math.min((portrait ? 92 : 78) * unit, h * 0.17);
        this.geo = { w, h, cx: w / 2, cy: top + r, r, unit, heroScale: heroPx / 128 };

        const g = this.bg;
        g.clear();
        // небо: два слоя глубины
        g.fillStyle(C.bg, 1);
        g.fillRect(0, 0, w, h);
        // мягкий переход неба без резкой границы
        for (let i = 0; i < 6; i++)
        {
            g.fillStyle(C.sky, 0.55 - i * 0.09);
            g.fillRect(0, (h * 0.32 * i) / 6, w, (h * 0.32) / 6);
        }
        g.fillStyle(C.env, 0.16);
        g.fillCircle(w * 0.14, h * 0.18, Math.min(w, h) * 0.07);
        g.fillStyle(C.gold, 0.5);
        for (const [sx, sy, sr] of [[0.3, 0.1, 2], [0.47, 0.2, 1.5], [0.72, 0.08, 2.2], [0.9, 0.24, 1.6], [0.56, 0.34, 1.2], [0.2, 0.38, 1.4]])
        {
            g.fillCircle(w * sx, h * sy, sr * unit);
        }
        // планета
        g.fillStyle(C.iceDeep, 1);
        g.fillCircle(this.geo.cx, this.geo.cy + 10 * unit, r);
        g.fillStyle(C.ice, 1);
        g.fillCircle(this.geo.cx, this.geo.cy, r);
        // ледяные осколки
        for (const u of SHARDS)
        {
            const x = w * u;
            const y = this.groundAt(x) + 22 * unit;
            g.fillStyle(C.env, 0.28);
            g.fillTriangle(x - 7 * unit, y, x + 7 * unit, y, x, y - 14 * unit);
        }
        // дорожка
        g.lineStyle(3 * unit, C.ink, 0.22);
        for (let u = 0.06; u < 0.95; u += 0.022)
        {
            const x1 = w * u;
            const x2 = w * (u + 0.011);
            g.lineBetween(x1, this.groundAt(x1) + 2 * unit, x2, this.groundAt(x2) + 2 * unit);
        }
        // фонари вдоль дорожки зажигаются вместе с маяком
        for (const u of [0.15, 0.37, 0.64])
        {
            const x = w * u;
            const y = this.groundAt(x);
            g.lineStyle(2 * unit, C.ink, 0.6);
            g.lineBetween(x, y, x, y - 22 * unit);
            g.fillStyle(this.flags.lighthouseLit ? C.gold : C.muted, 1);
            g.fillCircle(x, y - 24 * unit, 4 * unit);
            if (this.flags.lighthouseLit)
            {
                g.fillStyle(C.gold, 0.2);
                g.fillCircle(x, y - 24 * unit, 12 * unit);
            }
        }

        for (const l of this.labels) l.destroy();
        for (const z of this.zones) z.destroy();
        this.labels = [];
        this.zones = [];

        for (const s of SPOTS)
        {
            const x = w * s.u;
            const y = this.groundAt(x);
            const done = this.flags.delivered.includes(s.id);
            const postH = 30 * unit;
            g.lineStyle(3 * unit, C.ink, 0.8);
            g.lineBetween(x, y, x, y - postH);
            const my = y - postH - 12 * unit;
            const size = 12 * unit;
            g.fillStyle(done ? C.gold : C.bg, 1);
            g.lineStyle(3 * unit, C.ink, 1);
            if (s.shape === 'circle')
            {
                g.fillCircle(x, my, size);
                g.strokeCircle(x, my, size);
            }
            else if (s.shape === 'square')
            {
                g.fillRect(x - size, my - size, size * 2, size * 2);
                g.strokeRect(x - size, my - size, size * 2, size * 2);
            }
            else
            {
                const pts = [
                    new Vec2(x, my - size * 1.25),
                    new Vec2(x + size * 1.25, my),
                    new Vec2(x, my + size * 1.25),
                    new Vec2(x - size * 1.25, my)
                ];
                g.fillPoints(pts, true);
                g.strokePoints(pts, true);
            }
            if (done)
            {
                g.lineStyle(3 * unit, C.ink, 1);
                g.lineBetween(x - 5 * unit, my, x - 1 * unit, my + 4 * unit);
                g.lineBetween(x - 1 * unit, my + 4 * unit, x + 6 * unit, my - 5 * unit);
            }
            const label = this.add.text(x, y + 14 * unit, s.label, font(this, 13, CSS.ink, '700')).setOrigin(0.5, 0);
            label.setRotation(Math.asin((x - this.geo.cx) / r));
            this.labels.push(label);
            const zone = this.add.zone(x, y - postH / 2, 64 * unit, postH + 64 * unit).setInteractive({ useHandCursor: true });
            zone.on('pointerup', () => this.walkTo(s.id));
            this.zones.push(zone);
        }

        // маяк, фонарщик, герой
        const lightU = SPOTS[2].u;
        this.lighthouse.setTexture(this.flags.lighthouseLit ? 'lighthouse-lit' : 'lighthouse-dark');
        this.lighthouse.setScale(Math.min(140 * unit, h * 0.3) / 160);
        this.placeOnGround(this.lighthouse, lightU + 0.06);
        this.lamp.setScale(this.geo.heroScale * 1.1);
        this.placeOnGround(this.lamp, lightU - 0.07);
        this.lamp.setFlipX(true);
        this.hero.setScale(this.geo.heroScale);
        this.placeOnGround(this.hero, this.heroU);

        this.capsule.setVisible(this.flags.lighthouseLit && !this.flags.rescueDocked);
        this.capsule.setScale(Math.min(70 * unit, w * 0.14) / 128);
        this.capsule.setPosition(w * 0.62, h * 0.2);
    }

    walkTo (taskId: TaskId): void
    {
        if (taskId === 'rescue')
        {
            emit('map:arrived', { taskId });
            return;
        }
        const spot = SPOTS.find(s => s.id === taskId);
        if (!spot) return;
        const target = spot.id === 'lighthouse' ? spot.u - 0.15 : spot.u - 0.045;
        this.walk?.stop();
        const from = this.heroU;
        const dist = Math.abs(target - from);
        const arrive = () =>
        {
            this.walk = null;
            this.hero.play('hero-interact');
            this.hero.once('animationcomplete', () => this.hero.play('hero-idle'));
            emit('map:arrived', { taskId });
        };
        if (dist < 0.005 || reducedMotion())
        {
            this.heroU = target;
            this.placeOnGround(this.hero, target);
            this.hero.setFlipX(target < from);
            arrive();
            return;
        }
        this.hero.setFlipX(target < from);
        this.hero.play('hero-walk');
        const counter = { u: from };
        this.walk = this.tweens.add({
            targets: counter,
            u: target,
            duration: Math.max(350, dist * 2600),
            ease: 'Sine.easeInOut',
            onUpdate: () =>
            {
                this.heroU = counter.u;
                this.placeOnGround(this.hero, counter.u);
            },
            onComplete: arrive
        });
    }

    update (time: number)
    {
        const g = this.fx;
        g.clear();
        const unit = this.geo.unit;
        if (this.flags.lighthouseLit)
        {
            // мягкий свет маяка; при отключённом декоративном движении — без вращения
            const lx = this.lighthouse.x;
            const ly = this.lighthouse.y - this.lighthouse.displayHeight * 0.69;
            const angle = reducedMotion() ? -0.4 : ((time - this.time0) / 2400) % (Math.PI * 2);
            const len = Math.max(this.geo.w, this.geo.h) * 0.7;
            g.fillStyle(C.gold, 0.18);
            g.fillCircle(lx, ly, 34 * unit);
            g.fillStyle(C.gold, 0.12);
            for (const a of [angle, angle + Math.PI])
            {
                g.fillTriangle(lx, ly,
                    lx + Math.cos(a - 0.08) * len, ly + Math.sin(a - 0.08) * len,
                    lx + Math.cos(a + 0.08) * len, ly + Math.sin(a + 0.08) * len);
            }
        }
        if (this.capsule.visible)
        {
            const bob = reducedMotion() ? 0 : Math.sin(time / 600) * 5 * unit;
            this.capsule.y = this.geo.h * 0.2 + bob;
            const pulse = reducedMotion() ? 0.5 : (Math.sin(time / 400) + 1) / 2;
            g.lineStyle(2 * unit, C.terra, 0.25 + pulse * 0.4);
            g.strokeCircle(this.capsule.x, this.capsule.y, (46 + pulse * 10) * unit);
        }
        // рекомендуемая станция мягко пульсирует
        const nextId = STORY_TASKS.find(t => !this.flags.delivered.includes(t));
        const next = SPOTS.find(s => s.id === nextId);
        if (next)
        {
            const x = this.geo.w * next.u;
            const y = this.groundAt(x) - 42 * unit;
            const pulse = reducedMotion() ? 0.6 : (Math.sin(time / 350) + 1) / 2;
            g.lineStyle(2 * unit, C.env, 0.3 + pulse * 0.5);
            g.strokeCircle(x, y, (20 + pulse * 6) * unit);
        }
    }
}
