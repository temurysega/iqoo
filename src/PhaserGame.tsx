import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import StartGame, { resizeGame, SceneKey, showScene } from './game/main';

export interface IRefPhaserGame
{
    game: Phaser.Game | null;
}

interface IProps
{
    scene: SceneKey;
    /** Когда открыт конспект, игровой цикл спит: без лишних расчётов и звука. */
    active: boolean;
}

// Мост React ↔ Phaser из шаблона: игра создаётся один раз и уничтожается
// при размонтировании; переключение режимов не создаёт второй экземпляр.
export const PhaserGame = forwardRef<IRefPhaserGame, IProps>(function PhaserGame ({ scene, active }, ref)
{
    const container = useRef<HTMLDivElement | null>(null);
    const game = useRef<Phaser.Game | null>(null);

    useImperativeHandle(ref, () => ({ game: game.current }), []);

    useLayoutEffect(() =>
    {
        if (game.current === null && container.current)
        {
            game.current = StartGame(container.current);
        }
        const el = container.current;
        const ro = new ResizeObserver(entries =>
        {
            const r = entries[0]?.contentRect;
            if (r && game.current && r.width > 0 && r.height > 0) resizeGame(game.current, r.width, r.height);
        });
        if (el) ro.observe(el);
        return () =>
        {
            ro.disconnect();
            if (game.current)
            {
                game.current.destroy(true);
                game.current = null;
            }
        };
    }, []);

    useEffect(() =>
    {
        if (game.current) showScene(game.current, scene);
    }, [scene]);

    useEffect(() =>
    {
        const g = game.current;
        if (!g) return;
        if (active) g.loop.wake();
        else g.loop.sleep();
    }, [active]);

    return <div ref={container} className="game-container" aria-hidden="true" />;
});
