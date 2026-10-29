import { ACESFilmicToneMapping, PCFShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, Vector2, WebGLRenderer } from 'three';
import { LabelLayer } from './labels';

export type WorldKey = 'Map' | 'MapLight' | 'MapData' | 'Lab' | 'MathLab' | 'MLLab';

export interface World
{
    readonly scene: Scene;
    readonly camera: PerspectiveCamera;
    enter (): void;
    leave (): void;
    update (dt: number, t: number): void;
    resize (w: number, h: number): void;
    /** Касание экрана в нормализованных координатах. */
    tap? (ndc: Vector2): void;
}

/** Качество графики: simple — без теней, плотность пикселей 1×, меньше декора. */
export type Quality = 'full' | 'simple';

export type WorldFactory = (labels: LabelLayer, renderer: WebGLRenderer, quality: Quality) => World;

/** Проверка WebGL до создания рендерера: без него 3D-мир недоступен, конспект работает. */
export function webglAvailable (): boolean
{
    try
    {
        const c = document.createElement('canvas');
        return !!(c.getContext('webgl2') || c.getContext('webgl'));
    }
    catch
    {
        return false;
    }
}

/**
 * Один рендерер и один цикл кадров на всё приложение. Миры (планета и лаборатория)
 * создаются один раз; переключение режима не создаёт второй экземпляр.
 */
export class Engine
{
    readonly renderer: WebGLRenderer;
    readonly labels: LabelLayer;
    private worlds = new Map<WorldKey, World>();
    private factories: Record<WorldKey, WorldFactory>;
    private active: World | null = null;
    private raf = 0;
    private last = 0;
    private asleep = false;
    private w = 1;
    private h = 1;
    private down: { x: number; y: number; t: number } | null = null;

    constructor (host: HTMLElement, factories: Record<WorldKey, WorldFactory>, readonly quality: Quality = 'full')
    {
        this.factories = factories;
        const simple = quality === 'simple';
        this.renderer = new WebGLRenderer({ antialias: !simple, powerPreference: simple ? 'low-power' : 'high-performance' });
        this.renderer.setPixelRatio(simple ? 1 : Math.min(2, window.devicePixelRatio || 1));
        this.renderer.outputColorSpace = SRGBColorSpace;
        this.renderer.toneMapping = ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.05;
        this.renderer.shadowMap.enabled = !simple;
        this.renderer.shadowMap.type = PCFShadowMap;
        const canvas = this.renderer.domElement;
        canvas.className = 'stage3d-canvas';
        canvas.addEventListener('webglcontextlost', e => e.preventDefault());
        canvas.addEventListener('pointerdown', this.onDown);
        canvas.addEventListener('pointerup', this.onUp);
        host.appendChild(canvas);
        this.labels = new LabelLayer(host);
        this.raf = requestAnimationFrame(this.loop);
    }

    private world (key: WorldKey): World
    {
        let w = this.worlds.get(key);
        if (!w)
        {
            w = this.factories[key](this.labels, this.renderer, this.quality);
            w.resize(this.w, this.h);
            this.worlds.set(key, w);
        }
        return w;
    }

    show (key: WorldKey): void
    {
        const next = this.world(key);
        if (this.active === next) return;
        this.active?.leave();
        this.labels.clear();
        this.active = next;
        next.resize(this.w, this.h);
        next.enter();
    }

    resize (w: number, h: number): void
    {
        if (w < 2 || h < 2) return;
        this.w = w;
        this.h = h;
        this.renderer.setSize(w, h, false);
        for (const world of this.worlds.values()) world.resize(w, h);
    }

    /** В режиме конспекта кадры не считаются. */
    sleep (): void
    {
        this.asleep = true;
    }

    wake (): void
    {
        this.asleep = false;
        this.last = performance.now();
    }

    destroy (): void
    {
        cancelAnimationFrame(this.raf);
        this.active?.leave();
        this.labels.clear();
        this.labels.root.remove();
        const canvas = this.renderer.domElement;
        canvas.removeEventListener('pointerdown', this.onDown);
        canvas.removeEventListener('pointerup', this.onUp);
        this.renderer.dispose();
        // Контекст WebGL освобождается сразу: при смене качества создаётся новый.
        this.renderer.forceContextLoss();
        canvas.remove();
    }

    /** Для проверки в режиме разработки: прогнать кадры без requestAnimationFrame. */
    debugAdvance (seconds: number): void
    {
        if (!this.active) return;
        const steps = Math.max(1, Math.round(seconds * 60));
        for (let i = 0; i < steps; i++)
        {
            this.last += 1000 / 60;
            this.active.update(1 / 60, this.last / 1000);
        }
        this.renderer.render(this.active.scene, this.active.camera);
        this.labels.update(this.active.camera, this.w, this.h);
    }

    private onDown = (e: PointerEvent) =>
    {
        this.down = { x: e.clientX, y: e.clientY, t: performance.now() };
    };

    private onUp = (e: PointerEvent) =>
    {
        const d = this.down;
        this.down = null;
        if (!d || !this.active?.tap) return;
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12 || performance.now() - d.t > 600) return;
        const rect = this.renderer.domElement.getBoundingClientRect();
        const ndc = new Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
        this.active.tap(ndc);
    };

    private loop = (now: number) =>
    {
        this.raf = requestAnimationFrame(this.loop);
        if (this.asleep || !this.active) return;
        const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
        this.last = now;
        this.active.update(dt, now / 1000);
        this.renderer.render(this.active.scene, this.active.camera);
        this.labels.update(this.active.camera, this.w, this.h);
    };
}
