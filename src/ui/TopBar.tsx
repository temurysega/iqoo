import { setState, switchMode, useApp } from '../app/store';
import { listExperiments } from '../storage/repo';
import { useDb } from './hooks';
import { useDueCount } from './useReviews';

export function TopBar ()
{
    const mode = useApp(s => s.mode);
    const count = useDb(async () => (await listExperiments()).length, [], ['experiments']) ?? 0;
    const due = useDueCount();

    return (
        <header className="topbar">
            <div className="brand"><span className="brand-mark" aria-hidden="true" /><span className="brand-text">Живой конспект</span></div>
            <div className="spacer" />
            <div className="segmented" role="group" aria-label="Режим">
                <button aria-pressed={mode === 'adventure'} onClick={() => mode !== 'adventure' && switchMode('adventure')}>Приключение</button>
                <button aria-pressed={mode === 'notes'} onClick={() => mode !== 'notes' && switchMode('notes')}>Конспект</button>
            </div>
            {due > 0 && (
                <button className="icon-btn review-btn" aria-label={`Повторить сегодня: ${due}`} title="Повторение" onClick={() => switchMode('notes', { route: { name: 'review' } })}>
                    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><path d="M20.5 3.5v6h-6z" fill="currentColor" /><path d="M8.5 12.2l2.4 2.4 4.6-4.6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    <span className="badge">{due}</span>
                </button>
            )}
            <button className="icon-btn" aria-label={`Дневник исследователя: записей ${count}`} title="Дневник (J)" onClick={() => setState({ diaryOpen: true })}>
                <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h11a3 3 0 0 1 3 3v15H8a3 3 0 0 1-3-3V3z" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M9 8h6M9 12h6" stroke="currentColor" strokeWidth="2" /></svg>
                {count > 0 && <span className="badge">{count}</span>}
            </button>
        </header>
    );
}
