// Транспорт событий между HTML (React) и 3D-мирами.
// Типизированная обёртка с отпиской — src/shared/events.ts.

type Handler = (payload: never) => void;

class Emitter
{
    private handlers = new Map<string, Set<Handler>>();

    on (name: string, fn: Handler): void
    {
        let set = this.handlers.get(name);
        if (!set)
        {
            set = new Set();
            this.handlers.set(name, set);
        }
        set.add(fn);
    }

    off (name: string, fn: Handler): void
    {
        this.handlers.get(name)?.delete(fn);
    }

    emit (name: string, payload: unknown): void
    {
        const set = this.handlers.get(name);
        if (!set) return;
        for (const fn of [...set]) (fn as (p: unknown) => void)(payload);
    }
}

export const EventBus = new Emitter();
