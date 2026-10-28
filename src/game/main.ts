import { AUTO, Game, Scale } from 'phaser';
import { Boot } from './scenes/Boot';
import { LabScene } from './scenes/LabScene';
import { MapScene } from './scenes/MapScene';

export type SceneKey = 'Map' | 'Lab';

/** Плотность пикселей ограничена 2: чёткость на телефонах без лишней нагрузки на GPU. */
function pixelRatio (): number
{
    return Math.min(2, Math.max(1, window.devicePixelRatio || 1));
}

const StartGame = (parent: HTMLElement) =>
{
    const dpr = pixelRatio();
    const w = Math.max(1, parent.clientWidth);
    const h = Math.max(1, parent.clientHeight);
    const game = new Game({
        type: AUTO,
        parent,
        backgroundColor: '#F4F2EA',
        banner: false,
        // Игра работает в физических пикселях устройства, CSS-размер = размер / dpr.
        scale: { mode: Scale.NONE, width: Math.round(w * dpr), height: Math.round(h * dpr), zoom: 1 / dpr },
        render: { antialias: true, roundPixels: false },
        input: { activePointers: 3 },
        audio: { noAudio: true },
        disableContextMenu: true,
        scene: [Boot, MapScene, LabScene]
    });
    game.registry.set('dpr', dpr);
    return game;
};

export function resizeGame (game: Game, cssW: number, cssH: number): void
{
    const dpr = (game.registry.get('dpr') as number | undefined) ?? 1;
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    if (game.scale.width === w && game.scale.height === h) return;
    game.scale.resize(w, h);
    game.scale.setZoom(1 / dpr);
}

/** Показать сцену: одна активна, вторая остановлена. Новые экземпляры игры не создаются. */
export function showScene (game: Game, key: SceneKey): void
{
    if (!game.registry.get('booted'))
    {
        game.registry.set('wantScene', key);
        return;
    }
    const other: SceneKey = key === 'Map' ? 'Lab' : 'Map';
    if (game.scene.isActive(other) || game.scene.isPaused(other)) game.scene.stop(other);
    if (!game.scene.isActive(key)) game.scene.start(key);
}

export default StartGame;
