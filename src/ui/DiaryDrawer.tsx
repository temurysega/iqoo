import { useEffect, useRef } from 'react';
import { setState, useApp } from '../app/store';
import { listExperiments } from '../storage/repo';
import { ExperimentCard } from './ExperimentCard';
import { useDb } from './hooks';

// Дневник исследователя — та же коллекция карточек опытов, что и в конспекте.
// Он не копируется в отдельную базу.
export function DiaryDrawer ()
{
    const open = useApp(s => s.diaryOpen);
    const mode = useApp(s => s.mode);
    const list = useDb(listExperiments, [], ['experiments']);
    const closeRef = useRef<HTMLButtonElement | null>(null);

    useEffect(() =>
    {
        if (open) closeRef.current?.focus();
    }, [open]);

    if (!open) return null;
    return (
        <>
            <div className="drawer-back" onClick={() => setState({ diaryOpen: false })} />
            <aside className="drawer" role="dialog" aria-label="Дневник исследователя">
                <div className="drawer-head">
                    <h2>Дневник исследователя</h2>
                    <div className="spacer" />
                    <button ref={closeRef} className="btn ghost" onClick={() => setState({ diaryOpen: false })} aria-label="Закрыть дневник">Закрыть</button>
                </div>
                <div className="drawer-body">
                    {list && list.length === 0 && <div className="empty">Пока пусто. Заверши опыт и закончи фразу — запись появится здесь и в конспекте темы.</div>}
                    {list?.map(e => <ExperimentCard key={e.id} experimentId={e.id} variant="compact" context={mode === 'notes' ? 'notes' : 'adventure'} />)}
                </div>
            </aside>
        </>
    );
}
