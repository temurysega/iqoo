import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Engine, webglAvailable, WorldKey } from './three/engine';
import { LabWorld } from './three/LabWorld';
import { DATA_PLANET, ICE_PLANET, LIGHT_PLANET, MapWorld } from './three/MapWorld';
import { MathLabWorld } from './three/MathLabWorld';
import { MLLabWorld } from './three/MLLabWorld';

interface Props
{
    scene: WorldKey;
    /** Когда открыт конспект, кадры не считаются. */
    active: boolean;
}

// Мост React ↔ 3D: движок создаётся один раз и уничтожается при размонтировании;
// переключение режимов не создаёт второй экземпляр игры.
export function Stage3D ({ scene, active }: Props)
{
    const host = useRef<HTMLDivElement | null>(null);
    const engine = useRef<Engine | null>(null);
    const [supported] = useState(webglAvailable);

    useLayoutEffect(() =>
    {
        const el = host.current;
        if (!el || !supported) return;
        const e = new Engine(el, {
            Map: (labels, renderer) => new MapWorld(labels, renderer, ICE_PLANET),
            MapLight: (labels, renderer) => new MapWorld(labels, renderer, LIGHT_PLANET),
            MapData: (labels, renderer) => new MapWorld(labels, renderer, DATA_PLANET),
            Lab: (labels, renderer) => new LabWorld(labels, renderer),
            MathLab: (labels, renderer) => new MathLabWorld(labels, renderer),
            MLLab: (labels, renderer) => new MLLabWorld(labels, renderer)
        });
        engine.current = e;
        if (import.meta.env.DEV) Object.assign(window, { __engine: e });
        const rect = el.getBoundingClientRect();
        e.resize(rect.width, rect.height);
        const ro = new ResizeObserver(entries =>
        {
            const r = entries[0]?.contentRect;
            if (r) e.resize(r.width, r.height);
        });
        ro.observe(el);
        return () =>
        {
            ro.disconnect();
            e.destroy();
            engine.current = null;
        };
    }, [supported]);

    useEffect(() =>
    {
        engine.current?.show(scene);
    }, [scene, supported]);

    useEffect(() =>
    {
        const e = engine.current;
        if (!e) return;
        if (active) e.wake();
        else e.sleep();
    }, [active, supported]);

    if (!supported)
    {
        return (
            <div className="stage3d no-webgl">
                <p>На этом устройстве недоступна 3D-графика (WebGL). Конспект, темы и карточки опытов работают — переключитесь на «Конспект».</p>
            </div>
        );
    }
    return <div ref={host} className="stage3d" />;
}
