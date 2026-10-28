import { Camera, Vector3 } from 'three';

// Подписи в 3D-сцене — обычный HTML поверх холста: текст не запекается
// в картинки, остаётся чётким при увеличении и доступен для чтения с экрана.

export type Anchor = 'top' | 'right' | 'left';

interface Item
{
    anchor: Anchor;
    el: HTMLDivElement;
    pos: Vector3;
    text: string;
    cls: string;
    hidden: boolean;
    /** Ширина подписи, измеряется один раз после смены текста. */
    width: number;
    /** Скрыть, если вернёт true (например, станция на обратной стороне планеты). */
    occluded?: () => boolean;
}

const tmp = new Vector3();

export class LabelLayer
{
    readonly root: HTMLDivElement;
    private items = new Map<string, Item>();

    constructor (host: HTMLElement)
    {
        this.root = document.createElement('div');
        this.root.className = 'labels3d';
        this.root.setAttribute('aria-hidden', 'true');
        host.appendChild(this.root);
    }

    set (id: string, text: string, pos: Vector3, cls = '', occluded?: () => boolean, anchor: Anchor = 'top'): void
    {
        let it = this.items.get(id);
        if (!it)
        {
            const el = document.createElement('div');
            el.className = `label3d ${cls}`;
            el.textContent = text;
            this.root.appendChild(el);
            it = { el, pos: pos.clone(), text, cls, hidden: false, width: 0, occluded, anchor };
            this.items.set(id, it);
            return;
        }
        it.pos.copy(pos);
        it.occluded = occluded;
        it.anchor = anchor;
        if (it.text !== text)
        {
            it.text = text;
            it.el.textContent = text;
            it.width = 0;
        }
        if (it.cls !== cls)
        {
            it.cls = cls;
            it.el.className = `label3d ${cls}`;
        }
    }

    has (id: string): boolean
    {
        return this.items.has(id);
    }

    hide (id: string): void
    {
        const it = this.items.get(id);
        if (it && !it.hidden)
        {
            it.hidden = true;
            it.el.style.display = 'none';
        }
    }

    remove (id: string): void
    {
        const it = this.items.get(id);
        if (!it) return;
        it.el.remove();
        this.items.delete(id);
    }

    removePrefix (prefix: string): void
    {
        for (const id of [...this.items.keys()]) if (id.startsWith(prefix)) this.remove(id);
    }

    clear (): void
    {
        for (const it of this.items.values()) it.el.remove();
        this.items.clear();
    }

    update (camera: Camera, w: number, h: number): void
    {
        for (const it of this.items.values())
        {
            tmp.copy(it.pos).project(camera);
            const behind = tmp.z > 1 || tmp.z < -1 || (it.occluded?.() ?? false);
            if (behind)
            {
                if (!it.hidden)
                {
                    it.hidden = true;
                    it.el.style.display = 'none';
                }
                continue;
            }
            if (it.hidden)
            {
                it.hidden = false;
                it.el.style.display = '';
            }
            if (!it.width) it.width = it.el.offsetWidth;
            const rawX = (tmp.x + 1) / 2 * w;
            const y = Math.min(h - 8, Math.max(28, (1 - tmp.y) / 2 * h));
            if (it.anchor !== 'top')
            {
                // Подпись у кончика стрелки: справа или слева от точки.
                const right = it.anchor === 'right';
                const x = right ? Math.min(w - it.width - 4, rawX + 6) : Math.max(it.width + 4, rawX - 6);
                it.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(${right ? '0' : '-100%'}, -50%)`;
                continue;
            }
            const half = it.width / 2 + 6;
            const x = Math.min(w - half, Math.max(half, rawX));
            // За краем экрана подпись становится указателем направления.
            it.el.classList.toggle('edge-left', rawX < half - 2);
            it.el.classList.toggle('edge-right', rawX > w - half + 2);
            it.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
        }
    }
}
