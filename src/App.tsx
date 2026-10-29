import { lazy, Suspense, useEffect } from 'react';
import { goBack, onBeforeModeChange, setState, useApp } from './app/store';
import { lab } from './lab/controller';
import { isMathTaskId, isMlTaskId } from './learning/catalog';
import { emit, on } from './shared/events';
import { initNative } from './platform/native';
import { startReviewSync } from './app/reviewSync';
import { Stage3D } from './Stage3D';
import { LabOverlay, LabPanel } from './ui/adventure/LabView';
import { MathLabOverlay, MathLabPanel } from './ui/adventure/MathLabView';
import { MlLabOverlay, MlLabPanel } from './ui/adventure/MlLabView';
import { MapHud } from './ui/adventure/MapHud';
import { DiaryDrawer } from './ui/DiaryDrawer';
import { Onboarding } from './ui/Onboarding';
import { TopBar } from './ui/TopBar';

// Редактор и карта понятий подгружаются только при открытии конспекта.
const NotesMode = lazy(() => import('./notes/NotesMode').then(m => ({ default: m.NotesMode })));

function App ()
{
    const ready = useApp(s => s.ready);
    const mode = useApp(s => s.mode);
    const adventure = useApp(s => s.adventure);
    const diaryOpen = useApp(s => s.diaryOpen);
    const toast = useApp(s => s.toast);
    const celebrate = useApp(s => s.celebrate);
    const pendingWalk = useApp(s => s.pendingWalk);
    const planet = useApp(s => s.planet);
    const labTaskId = useApp(s => s.labTaskId);

    useEffect(() =>
    {
        initNative({
            back: goBack,
            background: () => lab.suspend('hidden')
        });
        // При переключении режима физическая попытка ставится на паузу и сохраняется.
        const off = onBeforeModeChange(() => lab.suspend('mode'));
        const onKey = (e: KeyboardEvent) =>
        {
            if (e.key === 'Escape') goBack();
        };
        window.addEventListener('keydown', onKey);
        return () =>
        {
            off();
            window.removeEventListener('keydown', onKey);
        };
    }, []);

    // Напоминания о повторении планируются после загрузки настроек.
    useEffect(() => (ready ? startReviewSync() : undefined), [ready]);

    // Открытие дневника — модальное окно: время опыта на паузе, ввод очищен.
    useEffect(() =>
    {
        if (diaryOpen) lab.pause('modal');
    }, [diaryOpen]);

    // После «Дальше» персонаж сам идёт к следующей станции, когда карта готова.
    useEffect(() =>
    {
        if (!pendingWalk || mode !== 'adventure' || adventure !== 'map') return;
        const go = () =>
        {
            setState({ pendingWalk: null });
            emit('map:walk-to', { taskId: pendingWalk });
        };
        const off = on('scene:ready', ({ key }) => { if (key === 'Map') go(); });
        const t = setTimeout(go, 600);
        return () => { off(); clearTimeout(t); };
    }, [pendingWalk, mode, adventure]);

    if (!ready) return <div className="app" aria-busy="true" />;

    const inLab = mode === 'adventure' && adventure === 'lab';
    const mathLab = inLab && isMathTaskId(labTaskId);
    const mlLab = inLab && isMlTaskId(labTaskId);
    const physLab = inLab && !mathLab && !mlLab;
    const scene = inLab
        ? (mathLab ? 'MathLab' : mlLab ? 'MLLab' : 'Lab')
        : (planet === 'light' ? 'MapLight' : planet === 'data' ? 'MapData' : 'Map');

    return (
        <div className={`app ${mode ? `mode-${mode}` : ''}`}>
            {mode !== null && <TopBar />}
            <main className="main">
                {mode === null && <Onboarding />}
                {mode !== null && (
                    <div className={`adventure ${mode !== 'adventure' ? 'hidden' : ''} ${inLab ? 'lab' : ''}`}>
                        <div className="stage-wrap">
                            <Stage3D scene={scene} active={mode === 'adventure'} />
                            {mode === 'adventure' && !inLab && <MapHud />}
                            {physLab && <LabOverlay />}
                            {mathLab && <MathLabOverlay />}
                            {mlLab && <MlLabOverlay />}
                        </div>
                        {physLab && <LabPanel />}
                        {mathLab && <MathLabPanel />}
                        {mlLab && <MlLabPanel />}
                    </div>
                )}
                {mode === 'notes' && (
                    <Suspense fallback={<div className="notes"><div className="notes-inner muted">Открываю конспект…</div></div>}>
                        <NotesMode />
                    </Suspense>
                )}
            </main>
            <DiaryDrawer />
            {celebrate === 'lighthouse' && (
                <div className="celebrate" role="dialog" aria-label="Маяк горит">
                    <div className="modal">
                        <div className="beacon" aria-hidden="true" />
                        <h2>Маяк снова горит!</h2>
                        <p style={{ margin: '8px 0 14px' }}>Три кристалла на месте, на карте появился свет. В атласе наблюдений — твои записи об инерции, силе и массе. А с орбиты пришёл сигнал: кому-то нужна помощь.</p>
                        <p className="small muted" style={{ marginBottom: 14 }}>Сюжет пройден — но это ещё не «тема освоена». Проверь себя на новой задаче.</p>
                        <button className="btn primary" onClick={() => setState({ celebrate: null })}>Посмотреть на карту</button>
                    </div>
                </div>
            )}
            {celebrate === 'observatory' && (
                <div className="celebrate" role="dialog" aria-label="Обсерватория сияет">
                    <div className="modal">
                        <div className="beacon violet" aria-hidden="true" />
                        <h2>Обсерватория сияет!</h2>
                        <p style={{ margin: '8px 0 14px' }}>Все звёзды-навигаторы горят: ты провёл луч по прямой через каждую из них. В конспекте — твои записи о наклоне k, сдвиге b и параллельных прямых. А с Ледяной планеты пришла запись движения платформы.</p>
                        <p className="small muted" style={{ marginBottom: 14 }}>Проверь себя: найди скорость по графику — это мост между физикой и математикой.</p>
                        <button className="btn primary" onClick={() => setState({ celebrate: null })}>Посмотреть на карту</button>
                    </div>
                </div>
            )}
            {celebrate === 'tower' && (
                <div className="celebrate" role="dialog" aria-label="Обучающая башня горит">
                    <div className="modal">
                        <div className="beacon teal" aria-hidden="true" />
                        <h2>Обучающая башня снова думает!</h2>
                        <p style={{ margin: '8px 0 14px' }}>Три модели обучены: ты подобрал прямую по ошибке MSE, запустил градиентный спуск и не дал модели переобучиться. В конспекте — твои выводы. А с Ледяной планеты пришли замеры платформы: нужен прогноз.</p>
                        <p className="small muted" style={{ marginBottom: 14 }}>Проверь себя на новых данных: подойдёт ли прежний шаг обучения?</p>
                        <button className="btn primary" onClick={() => setState({ celebrate: null })}>Посмотреть на карту</button>
                    </div>
                </div>
            )}
            {toast && <div className="toast" role="status">{toast}</div>}
        </div>
    );
}

export default App;
