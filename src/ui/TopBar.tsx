import { setState, switchMode, useApp } from '../app/store';
import { listExperiments } from '../storage/repo';
import { useDb } from './hooks';

export function TopBar ()
{
    const mode = useApp(s => s.mode);
    const count = useDb(async () => (await listExperiments()).length, [], ['experiments']) ?? 0;

    return (
        <header className="topbar">
            <div className="brand"><span className="brand-mark" aria-hidden="true" /><span className="brand-text">Живой конспект</span></div>
            <div className="spacer" />
            <div className="segmented" role="group" aria-label="Режим">
                <button aria-pressed={mode === 'adventure'} onClick={() => mode !== 'adventure' && switchMode('adventure')}>Приключение</button>
                <button aria-pressed={mode === 'notes'} onClick={() => mode !== 'notes' && switchMode('notes')}>Конспект</button>
            </div>
            <button className="icon-btn" aria-label={`Дневник исследователя: записей ${count}`} title="Дневник (J)" onClick={() => setState({ diaryOpen: true })}>
                <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h11a3 3 0 0 1 3 3v15H8a3 3 0 0 1-3-3V3z" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M9 8h6M9 12h6" stroke="currentColor" strokeWidth="2" /></svg>
                {count > 0 && <span className="badge">{count}</span>}
            </button>
        </header>
    );
}
