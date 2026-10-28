import { Scene } from 'phaser';
import { makeTextures } from '../art';

export class Boot extends Scene
{
    constructor ()
    {
        super('Boot');
    }

    create ()
    {
        // Все ресурсы процедурные: загружать нечего, генерируем текстуры кадров.
        makeTextures(this);
        this.registry.set('booted', true);
        const want = (this.registry.get('wantScene') as string | undefined) ?? 'Map';
        this.scene.start(want);
    }
}
