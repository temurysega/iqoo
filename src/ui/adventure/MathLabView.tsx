import { useEffect, useState, useSyncExternalStore } from 'react';
import { closeLab, setState, switchMode } from '../../app/store';
import { mathLab, MathSnapshot } from '../../lab/mathController';
import { nextAnyTask, taskMeta } from '../../learning/catalog';
import { MATH_TASKS, MathTaskDef } from '../../learning/mathTasks';
import { fmt, lineFormula } from '../../math/beam';
import { PredictionCard } from './LabView';

function useMath (): MathSnapshot
{
    return useSyncExternalStore(mathLab.subscribe, mathLab.getSnapshot, mathLab.getSnapshot);
}

/** Клавиатура: стрелки меняют k и b, Enter — выстрел. */
function useMathKeys (): void
{
    useEffect(() =>
    {
        const down = (e: KeyboardEvent) =>
        {
            const t = e.target as HTMLElement | null;
            if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(t.tagName))) return;
            if (e.code === 'ArrowUp') { e.preventDefault(); mathLab.nudge('b', 1); }
            else if (e.code === 'ArrowDown') { e.preventDefault(); mathLab.nudge('b', -1); }
            else if (e.code === 'ArrowRight') { e.preventDefault(); mathLab.nudge('k', 1); }
            else if (e.code === 'ArrowLeft') { e.preventDefault(); mathLab.nudge('k', -1); }
            else if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); mathLab.fire(); }
            else if (e.code === 'KeyJ') setState({ diaryOpen: true });
        };
        window.addEventListener('keydown', down);
        return () =>
        {
            window.removeEventListener('keydown', down);
            mathLab.close();
        };
    }, []);
}

function formula (task: MathTaskDef, k: number, b: number): string
{
    return lineFormula(k, b, { x: task.names.x, y: task.names.y });
}

export function MathLabOverlay ()
{
    const s = useMath();
    const task = s.taskId ? MATH_TASKS[s.taskId] : null;
    if (!task) return null;
    const general = task.names.x === 'x' ? 'y = kx + b' : 'x = v·t + x₀';
    return (
        <div className="overlay">
            <div className="lab-top">
                <div className="lab-info">
                    <h2>{task.title}</h2>
                    <p className="goal">{task.storyGoal}</p>
                    <div className="chips">
                        <span className="chip">{general}</span>
                        {task.targets.map((p, i) => <span key={i} className="chip">✦ ({fmt(p.x)}; {fmt(p.y)})</span>)}
                        {task.isTransfer && <span className="chip hint">задача переноса</span>}
                    </div>
                    <details>
                        <summary>Условия опыта</summary>
                        <p className="small">Луч обсерватории — прямая {general}. {task.names.k} — наклон, {task.names.b} — значение {task.names.y} при {task.names.x} = 0. Числа меняются шагом {fmt(task.kStep)}. Луч должен пройти точно через все звёзды.</p>
                        <p className="small" style={{ marginTop: 6 }}><b>Учебная цель:</b> {task.learningGoal}</p>
                    </details>
                </div>
                <div className="readouts formula-box" aria-live="polite">
                    <span><b>{formula(task, s.k, s.b)}</b></span>
                    <span><i>выстрелов</i> <b>{s.shots}</b></span>
                </div>
            </div>
            {s.phase === 'prediction' && (
                <PredictionCard prediction={task.prediction} onRecord={(c, t) => mathLab.recordPrediction(c, t)} onSkip={() => mathLab.skipPrediction()} />
            )}
            {(s.phase === 'success' || s.phase === 'saved') && <MathResult s={s} task={task} />}
        </div>
    );
}

function MathResult ({ s, task }: { s: MathSnapshot; task: MathTaskDef })
{
    const [text, setText] = useState('');
    const [show, setShow] = useState(false);
    const saved = s.phase === 'saved';
    const next = nextAnyTask(task.id);
    useEffect(() =>
    {
        const reduced = document.documentElement.classList.contains('reduced-motion');
        const t = setTimeout(() => setShow(true), reduced ? 0 : 900);
        return () => clearTimeout(t);
    }, []);
    if (!show) return null;

    const toMap = () =>
    {
        mathLab.close();
        closeLab();
    };
    const openNotes = () =>
    {
        switchMode('notes', { topicId: task.primaryTopicId, experimentId: s.savedExperimentId, route: s.savedExperimentId ? { name: 'experiment', experimentId: s.savedExperimentId } : { name: 'topic', topicId: task.primaryTopicId } });
    };
    const goNext = () =>
    {
        if (!next) return;
        closeLab();
        setState({ pendingWalk: next });
    };

    return (
        <div className="modal-back">
            <div className="modal" role="dialog" aria-labelledby="mres-title">
                <div className="result-head">
                    <span className="result-icon" aria-hidden="true">✦</span>
                    <div>
                        <h2 id="mres-title">{saved ? 'Запись в дневнике' : 'Звёзды зажглись!'}</h2>
                        <p className="muted small">{task.successText}</p>
                    </div>
                </div>
                <p className="small" style={{ margin: '10px 0' }}>{mathLab.describe()}.</p>
                {!saved ? (
                    <>
                        <p className="diary-prompt">Дневник исследователя · закончи фразу</p>
                        <label htmlFor="mconcl">{task.diaryPrompt}</label>
                        <textarea id="mconcl" value={text} onChange={e => setText(e.target.value)} maxLength={2000} placeholder="…" />
                        <div className="row end" style={{ marginTop: 10 }}>
                            <button className="btn ghost" disabled={s.saving} onClick={() => void mathLab.saveConclusion(null)}>Вернусь к объяснению</button>
                            <button className="btn primary" disabled={s.saving || !text.trim()} onClick={() => void mathLab.saveConclusion(text)}>Сохранить вывод</button>
                        </div>
                    </>
                ) : (
                    <div className="stack" style={{ marginTop: 6 }}>
                        <div className="criterion"><b>Сравни с критерием:</b> {task.rubric}</div>
                        <div className="row">
                            <button className="btn primary" onClick={openNotes}>Открыть в конспекте</button>
                            <button className="btn soft" onClick={() => mathLab.retry()}>Ещё раз</button>
                        </div>
                        <div className="row">
                            {next && <button className="btn gold" onClick={goNext}>{taskMeta(next).isTransfer ? 'Новая задача: ' : 'Дальше: '}{taskMeta(next).title}</button>}
                            <button className="btn ghost" onClick={toMap}>На карту</button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

function Stepper ({ label, value, onMinus, onPlus, disabled }: { label: string; value: number; onMinus: () => void; onPlus: () => void; disabled: boolean })
{
    return (
        <div className="stepper" role="group" aria-label={label}>
            <span className="stepper-label">{label}</span>
            <button className="btn soft" aria-label={`${label}: меньше`} disabled={disabled} onClick={onMinus}>−</button>
            <output className="stepper-value">{fmt(value)}</output>
            <button className="btn soft" aria-label={`${label}: больше`} disabled={disabled} onClick={onPlus}>+</button>
        </div>
    );
}

export function MathLabPanel ()
{
    const s = useMath();
    useMathKeys();
    const task = s.taskId ? MATH_TASKS[s.taskId] : null;
    if (!task) return null;
    const aiming = s.phase === 'aiming' || s.phase === 'missed';
    const hints = mathLab.currentHints();
    const lastHint = hints[hints.length - 1];
    const misses = s.phase === 'missed' ? mathLab.missText() : [];

    return (
        <section className="lab-panel" aria-label="Управление лучом">
            <div className="steppers">
                <Stepper label={`${task.names.k} (наклон)`} value={s.k} disabled={!aiming} onMinus={() => mathLab.nudge('k', -1)} onPlus={() => mathLab.nudge('k', 1)} />
                <Stepper label={`${task.names.b} (сдвиг)`} value={s.b} disabled={!aiming} onMinus={() => mathLab.nudge('b', -1)} onPlus={() => mathLab.nudge('b', 1)} />
            </div>
            <button className="btn gold block" style={{ minHeight: 60 }} disabled={!aiming} onClick={() => mathLab.fire()}>
                {s.phase === 'firing' ? 'Луч идёт…' : `Зажечь луч: ${formula(task, s.k, s.b)}`}
            </button>
            {misses.length > 0 && (
                <div className="hint-box miss-box" role="status">
                    <b>Мимо.</b> {misses.join('; ')}. Измени {task.names.k} или {task.names.b} и попробуй снова — попыток сколько угодно.
                </div>
            )}
            {lastHint && (
                <div className="hint-box" role="status">
                    <b>Подсказка {lastHint.level} из 3.</b> {lastHint.text}
                </div>
            )}
            <div className="lab-actions">
                <button className="btn soft" onClick={() => mathLab.nextHint()} disabled={s.hintLevel >= 3}>Подсказка {s.hintLevel}/3</button>
                <button className="btn soft" onClick={() => setState({ diaryOpen: true })} title="J">Дневник</button>
                <button className="btn ghost" onClick={() => { mathLab.close(); closeLab(); }}>На карту</button>
            </div>
        </section>
    );
}
