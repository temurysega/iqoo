import { useEffect, useState, useSyncExternalStore } from 'react';
import { closeLab, setState, switchMode } from '../../app/store';
import { mlLab, MlSnapshot } from '../../lab/mlController';
import { nextAnyTask, taskMeta } from '../../learning/catalog';
import { ML_TASKS, MlTaskDef } from '../../learning/mlTasks';
import { fmt } from '../../math/beam';
import { fmtLoss, mse, polyMse } from '../../ml/regression';
import { LossCurve } from '../MlPlot';
import { PredictionCard } from './LabView';

function useMl (): MlSnapshot
{
    return useSyncExternalStore(mlLab.subscribe, mlLab.getSnapshot, mlLab.getSnapshot);
}

/** Доля анимации обучения для кривой в панели; заодно завершает проверку без 3D. */
function useTrainProgress (training: boolean): number
{
    const [p, setP] = useState(training ? 0 : 1);
    useEffect(() =>
    {
        if (!training) { setP(1); return; }
        let raf = 0;
        const tick = () =>
        {
            const now = performance.now();
            mlLab.frame(now);
            const v = mlLab.trainProgress(now);
            setP(v);
            if (v < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [training]);
    return p;
}

/** Клавиатура: стрелки — k и b (или степень), цифры — шаг обучения, Enter — проверка. */
function useMlKeys (task: MlTaskDef | null): void
{
    useEffect(() =>
    {
        if (!task) return;
        const down = (e: KeyboardEvent) =>
        {
            const t = e.target as HTMLElement | null;
            if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(t.tagName))) return;
            const s = mlLab.getSnapshot();
            if (task.kind === 'fit')
            {
                if (e.code === 'ArrowUp') { e.preventDefault(); mlLab.nudge('b', 1); }
                else if (e.code === 'ArrowDown') { e.preventDefault(); mlLab.nudge('b', -1); }
                else if (e.code === 'ArrowRight') { e.preventDefault(); mlLab.nudge('k', 1); }
                else if (e.code === 'ArrowLeft') { e.preventDefault(); mlLab.nudge('k', -1); }
            }
            if (task.kind === 'overfit')
            {
                if (e.code === 'ArrowRight' || e.code === 'ArrowUp') { e.preventDefault(); mlLab.setDegree(s.degree + 1); }
                else if (e.code === 'ArrowLeft' || e.code === 'ArrowDown') { e.preventDefault(); mlLab.setDegree(s.degree - 1); }
            }
            const digit = /^Digit([1-9])$/.exec(e.code);
            if (digit && task.etas.length >= Number(digit[1])) mlLab.chooseEta(task.etas[Number(digit[1]) - 1]);
            if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); mlLab.start(); }
            else if (e.code === 'KeyJ') setState({ diaryOpen: true });
        };
        window.addEventListener('keydown', down);
        return () =>
        {
            window.removeEventListener('keydown', down);
            mlLab.close();
        };
    }, [task]);
}

function generalFormula (task: MlTaskDef): string
{
    if (task.kind === 'overfit') return 'ŷ = многочлен степени d';
    return task.names.x === 'x' ? 'ŷ = kx + b' : 'x̂ = k·t + b';
}

function conditionsText (task: MlTaskDef): string
{
    const n = task.data.length;
    if (task.kind === 'fit') return `Модель — прямая ŷ = kx + b; k и b меняются шагом ${fmt(task.kStep)}. Ошибка MSE — среднее квадратов отклонений ŷ − y по ${n} точкам: квадраты на доске — это и есть квадраты ошибок.`;
    if (task.kind === 'descent') return `Старт: k = ${fmt(task.start.k)}, b = ${fmt(task.start.b)}. За шаг спуска k и b сдвигаются против градиента ошибки: k ← k − η·∂MSE/∂k. Всего ${task.steps} шагов; запускать можно сколько угодно раз.`;
    if (task.kind === 'overfit') return `Многочлен степени от ${task.degrees[0]} до ${task.degrees[1]} подбирается по ${n} обучающим точкам методом наименьших квадратов. Ошибка на ${task.test?.length ?? 0} проверочных точках видна только после проверки.`;
    return `Замеры координаты платформы каждые 0,5 с, шум датчика до ±0,3 м. Старт: k = 0, b = 0, ${task.steps} шагов спуска. Затем модель продолжает прямую до t = ${fmt(task.forecastAt ?? 0)} с.`;
}

function liveLoss (task: MlTaskDef, s: MlSnapshot): number
{
    if (task.kind === 'fit') return mse(s.k, s.b, task.data);
    if (task.kind === 'overfit') return s.coeffs ? polyMse(s.coeffs, task.data, task.scale) : 0;
    return s.run ? s.run.final.loss : mse(task.start.k, task.start.b, task.data);
}

export function MlLabOverlay ()
{
    const s = useMl();
    const task = s.taskId ? ML_TASKS[s.taskId] : null;
    if (!task) return null;
    const checked = s.phase === 'failed' || s.phase === 'success' || s.phase === 'saved';
    const loss = liveLoss(task, s);
    const showLoss = task.kind === 'fit' || task.kind === 'overfit' || (!!s.run && checked);
    return (
        <div className="overlay ml-lab">
            <div className="lab-top">
                <div className="lab-info">
                    <h2>{task.title}</h2>
                    <p className="goal">{task.storyGoal}</p>
                    <div className="chips">
                        <span className="chip">{generalFormula(task)}</span>
                        <span className="chip">{task.data.length} точек{task.test ? ` + ${task.test.length} проверочных` : ''}</span>
                        <span className="chip">цель: MSE{task.kind === 'overfit' ? ' на проверке' : ''} ≤ {fmt(task.maxLoss)}</span>
                        {task.isTransfer && <span className="chip hint">задача переноса</span>}
                    </div>
                    <details>
                        <summary>Условия опыта</summary>
                        <p className="small">{conditionsText(task)}</p>
                        <p className="small" style={{ marginTop: 6 }}><b>Учебная цель:</b> {task.learningGoal}</p>
                    </details>
                </div>
                <div className="readouts formula-box" aria-live="polite">
                    {task.kind === 'fit' && <span><b>{mlLab.modelText(s.k, s.b)}</b></span>}
                    {task.kind === 'overfit' && <span><i>степень</i> <b>{s.degree}</b></span>}
                    {(task.kind === 'descent' || task.kind === 'forecast') && <span><i>η</i> <b>{s.eta === null ? '—' : fmt(s.eta)}</b></span>}
                    <span><i>{task.kind === 'overfit' ? 'MSE обучения' : 'MSE'}</i> <b>{showLoss ? fmtLoss(loss) : '—'}</b></span>
                    {task.kind === 'overfit' && <span><i>MSE проверки</i> <b>{checked && s.last?.testLoss !== null && s.last ? fmtLoss(s.last.testLoss ?? 0) : 'скрыта'}</b></span>}
                    {task.kind === 'forecast' && <span><i>{task.names.y}({fmt(task.forecastAt ?? 0)})</i> <b>{checked && s.last?.forecast !== null && s.last ? `${fmt(Math.round((s.last.forecast ?? 0) * 100) / 100)} ${task.names.yUnit}` : '—'}</b></span>}
                </div>
            </div>
            {s.phase === 'prediction' && (
                <PredictionCard prediction={task.prediction} onRecord={(c, t) => mlLab.recordPrediction(c, t)} onSkip={() => mlLab.skipPrediction()} />
            )}
            {(s.phase === 'success' || s.phase === 'saved') && <MlResult s={s} task={task} />}
        </div>
    );
}

function MlResult ({ s, task }: { s: MlSnapshot; task: MlTaskDef })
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
        mlLab.close();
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
            <div className="modal" role="dialog" aria-labelledby="mlres-title">
                <div className="result-head">
                    <span className="result-icon teal" aria-hidden="true">◆</span>
                    <div>
                        <h2 id="mlres-title">{saved ? 'Запись в дневнике' : 'Модель обучена!'}</h2>
                        <p className="muted small">{task.successText}</p>
                    </div>
                </div>
                <p className="small" style={{ margin: '10px 0' }}>{mlLab.describe()}.</p>
                {!saved ? (
                    <>
                        <p className="diary-prompt">Дневник исследователя · закончи фразу</p>
                        <label htmlFor="mlconcl">{task.diaryPrompt}</label>
                        <textarea id="mlconcl" value={text} onChange={e => setText(e.target.value)} maxLength={2000} placeholder="…" />
                        <div className="row end" style={{ marginTop: 10 }}>
                            <button className="btn ghost" disabled={s.saving} onClick={() => void mlLab.saveConclusion(null)}>Вернусь к объяснению</button>
                            <button className="btn primary" disabled={s.saving || !text.trim()} onClick={() => void mlLab.saveConclusion(text)}>Сохранить вывод</button>
                        </div>
                    </>
                ) : (
                    <div className="stack" style={{ marginTop: 6 }}>
                        <div className="criterion"><b>Сравни с критерием:</b> {task.rubric}</div>
                        <div className="row">
                            <button className="btn primary" onClick={openNotes}>Открыть в конспекте</button>
                            <button className="btn soft" onClick={() => mlLab.retry()}>Ещё раз</button>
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

function Stepper ({ label, value, onMinus, onPlus, disabled, text }: { label: string; value: number; onMinus: () => void; onPlus: () => void; disabled: boolean; text?: string })
{
    return (
        <div className="stepper" role="group" aria-label={label}>
            <span className="stepper-label">{label}</span>
            <button className="btn soft" aria-label={`${label}: меньше`} disabled={disabled} onClick={onMinus}>−</button>
            <output className="stepper-value">{text ?? fmt(value)}</output>
            <button className="btn soft" aria-label={`${label}: больше`} disabled={disabled} onClick={onPlus}>+</button>
        </div>
    );
}

export function MlLabPanel ()
{
    const s = useMl();
    const task = s.taskId ? ML_TASKS[s.taskId] : null;
    useMlKeys(task);
    const progress = useTrainProgress(s.phase === 'training');
    if (!task) return null;
    const tuning = s.phase === 'tuning' || s.phase === 'failed';
    const hints = mlLab.currentHints();
    const lastHint = hints[hints.length - 1];
    const fail = s.phase === 'failed' ? mlLab.failText() : '';
    const gd = task.kind === 'descent' || task.kind === 'forecast';

    let action = '';
    if (s.phase === 'training') action = gd ? 'Модель учится…' : task.kind === 'overfit' ? 'Проверяю на новых точках…' : 'Считаю ошибку…';
    else if (task.kind === 'fit') action = `Проверить модель: ${mlLab.modelText(s.k, s.b)}`;
    else if (task.kind === 'overfit') action = `Проверить на новых точках (степень ${s.degree})`;
    else action = s.eta === null ? 'Сначала выбери шаг обучения η' : `Обучить: ${task.steps} шагов, η = ${fmt(s.eta)}`;

    return (
        <section className="lab-panel" aria-label="Управление моделью">
            <div className="ml-controls">
                {task.kind === 'fit' && (
                    <div className="steppers">
                        <Stepper label="k (наклон)" value={s.k} disabled={!tuning} onMinus={() => mlLab.nudge('k', -1)} onPlus={() => mlLab.nudge('k', 1)} />
                        <Stepper label="b (сдвиг)" value={s.b} disabled={!tuning} onMinus={() => mlLab.nudge('b', -1)} onPlus={() => mlLab.nudge('b', 1)} />
                    </div>
                )}
                {task.kind === 'overfit' && (
                    <div className="steppers single">
                        <Stepper label="Степень многочлена" value={s.degree} disabled={!tuning} onMinus={() => mlLab.setDegree(s.degree - 1)} onPlus={() => mlLab.setDegree(s.degree + 1)}
                            text={`${s.degree}${s.degree === 1 ? ' — прямая' : s.degree === 2 ? ' — парабола' : ''}`} />
                    </div>
                )}
                {gd && (
                    <div className="stack" style={{ gap: 4 }}>
                        <span className="eta-caption" id="eta-caption">Шаг обучения η</span>
                        <div className="eta-options" role="radiogroup" aria-labelledby="eta-caption">
                            {task.etas.map((eta, i) => (
                                <button key={eta} role="radio" aria-checked={s.eta === eta} className="eta-option" disabled={!tuning} onClick={() => mlLab.chooseEta(eta)}>
                                    <span className="tiny muted">{i + 1}</span><span><span className="eta-name">η = </span>{fmt(eta)}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}
                <button className="btn gold block" style={{ minHeight: 60 }} disabled={!tuning || (gd && s.eta === null)} onClick={() => mlLab.start()}>
                    {action}
                </button>
            </div>
            {gd && s.run && (
                <LossCurve curve={s.run.path.map(p => p.loss)} steps={task.steps} target={task.maxLoss} progress={s.phase === 'training' ? progress : 1} />
            )}
            {fail && (
                <div className="hint-box miss-box" role="status">
                    <b>Пока не вышло.</b> {fail} Попробуй ещё — попыток сколько угодно.
                </div>
            )}
            {lastHint && (
                <div className="hint-box" role="status">
                    <b>Подсказка {lastHint.level} из 3.</b> {lastHint.text}
                </div>
            )}
            <div className="lab-actions">
                <button className="btn soft" onClick={() => mlLab.nextHint()} disabled={s.hintLevel >= 3}>Подсказка {s.hintLevel}/3</button>
                <button className="btn soft" onClick={() => setState({ diaryOpen: true })} title="J">Дневник</button>
                <button className="btn ghost" onClick={() => { mlLab.close(); closeLab(); }}>На карту</button>
            </div>
        </section>
    );
}
