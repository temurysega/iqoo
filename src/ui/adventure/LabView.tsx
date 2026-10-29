import { ReactNode, useEffect, useId, useState } from 'react';
import { closeLab, setState, switchMode, updateSettings, useApp } from '../../app/store';
import { describeResult, lab, LabSnapshot, ProgramStep } from '../../lab/controller';
import { nextTask, TASKS, TaskDef } from '../../learning/tasks';
import { MISCONCEPTION_CAPTION, uid } from '../../shared/model';
import { Direction } from '../../simulation/types';
import { Chart } from '../Chart';
import { num, useLab } from '../hooks';

const PAUSE_TEXT: Record<string, string> = {
    user: 'Пауза',
    hidden: 'Пауза: приложение было свёрнуто',
    blur: 'Пауза: окно потеряло фокус, ввод очищен',
    modal: 'Пауза: открыта панель',
    mode: 'Пауза: ты переходил в другой режим',
    technical: 'Техническая пауза: кадр задержался. Время опыта не потеряно',
    recovered: 'Опыт восстановлен после закрытия: ввод очищен, успех не засчитан автоматически'
};

function isTyping (t: EventTarget | null): boolean
{
    return t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
}

function keyDir (code: string): -1 | 1 | 0
{
    if (code === 'KeyA' || code === 'ArrowLeft') return -1;
    if (code === 'KeyD' || code === 'ArrowRight') return 1;
    return 0;
}

/** Клавиатура, потеря фокуса и сворачивание: пауза и очистка ввода. */
export function useLabKeys (): void
{
    useEffect(() =>
    {
        const down = (e: KeyboardEvent) =>
        {
            if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
            const d = keyDir(e.code);
            if (d !== 0)
            {
                e.preventDefault();
                if (!e.repeat) lab.press(d, `kbd-${e.code}`);
                return;
            }
            if (e.code === 'Space')
            {
                e.preventDefault();
                lab.togglePause();
            }
            else if (e.code === 'KeyR') lab.reset();
            else if (e.code === 'KeyJ')
            {
                lab.pause('modal');
                setState({ diaryOpen: true });
            }
        };
        const up = (e: KeyboardEvent) =>
        {
            const d = keyDir(e.code);
            if (d !== 0) lab.release(d, `kbd-${e.code}`);
        };
        const blur = () => lab.pause('blur');
        const vis = () => { if (document.hidden) lab.pause('hidden'); };
        window.addEventListener('keydown', down);
        window.addEventListener('keyup', up);
        window.addEventListener('blur', blur);
        document.addEventListener('visibilitychange', vis);
        return () =>
        {
            window.removeEventListener('keydown', down);
            window.removeEventListener('keyup', up);
            window.removeEventListener('blur', blur);
            document.removeEventListener('visibilitychange', vis);
            // Уход с экрана лаборатории (в том числе кнопкой «Назад»): пауза и запись.
            lab.suspend('mode');
        };
    }, []);
}

function useDelayed (flag: boolean, ms: number): boolean
{
    const [v, setV] = useState(flag);
    useEffect(() =>
    {
        if (!flag) { setV(false); return; }
        const reduced = document.documentElement.classList.contains('reduced-motion');
        if (reduced || ms <= 0) { setV(true); return; }
        const t = setTimeout(() => setV(true), ms);
        return () => clearTimeout(t);
    }, [flag, ms]);
    return v;
}

// ---------- поверх сцены ----------

export function LabOverlay ()
{
    const s = useLab();
    const task = s.taskId ? TASKS[s.taskId] : null;
    const [compareIntro, setCompareIntro] = useState(false);
    const showResult = useDelayed(s.phase === 'finished' || s.phase === 'saved', s.result?.outcome === 'success' && s.phase === 'finished' ? 1300 : 0);
    if (!task) return null;
    const night = task.id === 'rescue';
    const c = task.conditions;
    const isCompare = s.kind === 'compare';

    return (
        <div className="overlay">
            <div className="lab-top">
            <div className={`lab-info ${night ? 'night' : ''}`}>
                <h2>{isCompare ? 'Режим СБОЙ: две модели' : task.title}</h2>
                {isCompare
                    ? <p className="goal"><span className="misconception-caption">{MISCONCEPTION_CAPTION}</span></p>
                    : <p className="goal">{task.storyGoal}</p>}
                <div className="chips">
                    <span className="chip">m = {c.mass} кг</span>
                    <span className="chip">F = ±{c.force} Н</span>
                    <span className="chip">сопротивление выключено</span>
                    {s.kind === 'program' && <span className="chip hint">программа импульсов</span>}
                    {s.kind === 'replay' && <span className="chip hint">повтор записи</span>}
                </div>
                <details>
                    <summary>Условия опыта</summary>
                    <p className="small">Идеальная поверхность без сопротивления: «ледяная» — только художественная среда. По вертикали сила тяжести уравновешена опорой, двигатели действуют горизонтально. Старт: x = {c.x0} м, v = {c.v0} м/с. {task.goal.kind === 'stop' ? 'Зона цели — не стена и не тормоз.' : ''}</p>
                    <p className="small" style={{ marginTop: 6 }}><b>Учебная цель:</b> {task.learningGoal}</p>
                </details>
            </div>

            <div className="readouts" aria-live="off">
                <span><i>t</i> <b>{num(s.t, 1)} с</b></span>
                <span><i>x</i> <b>{num(s.x)} м</b></span>
                <span><i>v</i> <b>{num(s.v)} м/с</b></span>
                <span><i>F</i> <b>{s.force > 0 ? '+' : ''}{s.force} Н</b></span>
                {task.goal.kind === 'stop' && !isCompare && <span><i>покой</i> <b>{num(Math.min(s.dwell, task.goal.dwell), 1)}/{task.goal.dwell} с</b></span>}
            </div>
            </div>

            <StatusLine s={s} task={task} />

            {s.phase === 'prediction' && <PredictionModal task={task} />}
            {showResult && (s.phase === 'finished' || s.phase === 'saved') && !compareIntro && (
                <ResultModal s={s} task={task} onCompare={() => setCompareIntro(true)} />
            )}
            {compareIntro && <CompareIntro onClose={() => setCompareIntro(false)} />}
        </div>
    );
}

function StatusLine ({ s, task }: { s: LabSnapshot; task: TaskDef })
{
    let text: string | null = null;
    let tone = '';
    if (s.phase === 'paused')
    {
        text = PAUSE_TEXT[s.pauseReason ?? 'user'];
        tone = s.pauseReason === 'technical' || s.pauseReason === 'recovered' ? 'warn' : 'calm';
    }
    else if (s.phase === 'ready')
    {
        if (s.kind === 'manual') text = 'Нажми и удерживай тягу, чтобы начать';
        else text = s.kind === 'compare' ? 'Одна запись управления — две модели. Запусти их' : 'Запись готова к запуску';
        tone = 'calm';
    }
    else if (s.phase === 'running' && s.powerCut)
    {
        text = 'Нет питания: двигатели не работают';
        tone = 'calm';
    }
    else if (s.phase === 'running' && task.goal.kind === 'stop' && s.dwell > 0 && s.kind !== 'compare')
    {
        text = 'Платформа в зоне: держи покой 1 секунду';
    }
    if (!text) return null;
    return (
        <div className={`status-line ${tone}`} role="status">
            {text}
            {s.phase === 'paused' && <button className="btn small primary" style={{ marginLeft: 10, minHeight: 36 }} onClick={() => lab.resume()}>Продолжить</button>}
        </div>
    );
}

function PredictionModal ({ task }: { task: TaskDef })
{
    return (
        <PredictionCard
            prediction={task.prediction}
            note={task.id === 'cargo' ? <>Изменилась только масса: <b>2 кг → 4 кг</b>. Сила двигателей и все остальные условия — прежние.</> : null}
            onRecord={(choice, text) => lab.recordPrediction(choice, text)}
            onSkip={() => lab.skipPrediction()}
        />
    );
}

/** Прогноз до запуска: общий для всех лабораторий. Ответ не оценивается. */
export function PredictionCard ({ prediction, note, onRecord, onSkip }: {
    prediction: { question: string; options: { id: string; text: string }[] };
    note?: ReactNode;
    onRecord: (choice: string | null, text: string) => void;
    onSkip: () => void;
})
{
    const [choice, setChoice] = useState<string | null>(null);
    const [text, setText] = useState('');
    return (
        <div className="modal-back">
            <div className="modal" role="dialog" aria-labelledby="pred-title">
                <p className="tiny muted">Прогноз до запуска · ответ не оценивается и не мешает опыту</p>
                {note && <p className="hint-box" style={{ margin: '8px 0' }}>{note}</p>}
                <h2 id="pred-title">{prediction.question}</h2>
                <div className="options">
                    {prediction.options.map(o => (
                        <button key={o.id} className="option" aria-pressed={choice === o.id} onClick={() => setChoice(o.id)}>
                            <span className="dot" aria-hidden="true" />{o.text}
                        </button>
                    ))}
                </div>
                <label className="small muted" htmlFor="pred-text">Своими словами (необязательно)</label>
                <input id="pred-text" type="text" value={text} maxLength={300} onChange={e => setText(e.target.value)} placeholder="Я думаю, что…" />
                <div className="row end" style={{ marginTop: 14 }}>
                    <button className="btn ghost" onClick={onSkip}>Пропустить</button>
                    <button className="btn primary" disabled={!choice && !text.trim()} onClick={() => onRecord(choice, text)}>Записать прогноз</button>
                </div>
            </div>
        </div>
    );
}

function ResultModal ({ s, task, onCompare }: { s: LabSnapshot; task: TaskDef; onCompare: () => void })
{
    const [text, setText] = useState('');
    const [unclear, setUnclear] = useState(false);
    const r = s.result!;
    const runner = lab.currentRunner;
    const samples = runner?.samples ?? [];
    const next = nextTask(task.id);
    const saved = s.phase === 'saved';
    const hints = lab.currentHints().length;

    const goNext = () =>
    {
        if (!next) return;
        lab.close();
        closeLab();
        setState({ pendingWalk: next });
    };
    const openNotes = () =>
    {
        lab.close();
        switchMode('notes', { topicId: task.primaryTopicId, experimentId: s.savedExperimentId, route: s.savedExperimentId ? { name: 'experiment', experimentId: s.savedExperimentId } : { name: 'topic', topicId: task.primaryTopicId } });
    };
    const toMap = () =>
    {
        lab.close();
        closeLab();
    };

    // Повтор манёвра: сравнение до ручного управления.
    if (s.kind === 'replay' && !saved)
    {
        const srcX = s.replay?.sourceX ?? 9;
        return (
            <div className="modal-back">
                <div className="modal" role="dialog" aria-labelledby="res-title">
                    <div className="result-head">
                        <span className="result-icon neutral" aria-hidden="true">≈</span>
                        <div>
                            <h2 id="res-title">Тот же манёвр, вдвое больше масса</h2>
                            <p className="muted small">{s.replay?.label}{s.replay?.authorExample ? ' · помечено как пример' : ''}</p>
                        </div>
                    </div>
                    <p style={{ margin: '10px 0' }}>При 2 кг запись закончилась у <b>x = {num(srcX, 1)} м</b>. Сейчас при 4 кг — у <b>x = {num(r.x, 1)} м</b>, v = {num(r.v)} м/с. Перемещение от старта: {num(srcX - task.conditions.x0, 1)} м → {num(r.x - task.conditions.x0, 1)} м.</p>
                    <Chart field="v" series={[
                        { label: 'Прежний запуск, 2 кг', color: '#8A9AA6', samples: lab.ghost ?? [], dashed: true },
                        { label: 'Тяжёлая платформа, 4 кг', color: '#3F6B5B', samples }
                    ]} />
                    <p className="small muted" style={{ marginTop: 8 }}>Недолёт получился из модели, а не из заранее заданного проигрыша.</p>
                    <div className="row end" style={{ marginTop: 12 }}>
                        <button className="btn soft" onClick={() => void lab.startReplay()}>Ещё раз</button>
                        <button className="btn primary" onClick={() => lab.toManual()}>К ручному управлению</button>
                    </div>
                </div>
            </div>
        );
    }

    if (s.kind === 'compare')
    {
        const hyp = lab.hypothesisRunner;
        return (
            <div className="modal-back">
                <div className="modal" role="dialog" aria-labelledby="res-title">
                    <h2 id="res-title">Где траектории расходятся?</h2>
                    <span className="misconception-caption">{MISCONCEPTION_CAPTION}</span>
                    <p style={{ margin: '10px 0' }}>Физическая модель: x = {num(r.x, 1)} м. Модель гипотезы: x = {num(s.compare?.x ?? 0, 1)} м. Масса, сила, время и запись управления одинаковы.</p>
                    <Chart field="x" series={[
                        { label: 'Физическая модель', color: '#3F6B5B', samples },
                        { label: 'Гипотеза ученика', color: '#C0704E', samples: hyp?.samples ?? [], dashed: true }
                    ]} />
                    {!saved ? (
                        <>
                            <p className="diary-prompt">Опиши, когда траектории расходятся и какое правило вызвало различие</p>
                            <textarea value={text} onChange={e => setText(e.target.value)} maxLength={2000} placeholder="Расходятся на отметке…, потому что…" />
                            <label className="check"><input type="checkbox" checked={unclear} onChange={e => setUnclear(e.target.checked)} />Мне всё ещё непонятно различие</label>
                            <p className="tiny muted">Симуляция показывает последствия введённых правил, но не доказывает закон природы. Проверенное объяснение — в теме «Инерция».</p>
                            <div className="row end" style={{ marginTop: 10 }}>
                                <button className="btn ghost" onClick={toMap}>На карту</button>
                                <button className="btn primary" disabled={s.saving} onClick={() => void lab.saveConclusion(text || null, { stillUnclear: unclear })}>Сохранить</button>
                            </div>
                        </>
                    ) : (
                        <div className="row end" style={{ marginTop: 12 }}>
                            <button className="btn soft" onClick={toMap}>На карту</button>
                            <button className="btn primary" onClick={openNotes}>Открыть в конспекте</button>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    if (r.outcome !== 'success')
    {
        const program = s.kind === 'program';
        return (
            <div className="modal-back">
                <div className="modal" role="dialog" aria-labelledby="res-title">
                    <div className="result-head">
                        <span className="result-icon neutral" aria-hidden="true">↺</span>
                        <div>
                            <h2 id="res-title">{r.outcome === 'out_of_bounds' ? 'Платформа вышла за участок' : program ? 'Программа выполнена' : 'Попытка закончилась'}</h2>
                            <p className="muted small">{describeResult(task, s.kind, r, hints)}</p>
                        </div>
                    </div>
                    <p style={{ margin: '10px 0' }}>Ни жизней, ни штрафов за пробы. {task.goal.kind === 'stop' ? 'В следующей попытке на дорожке появится след: ○ — где ты отпустил тягу, ▶ ◀ — где включил.' : 'Попробуй разогнаться сильнее до отметки 3 м.'}</p>
                    {samples.length > 2 && <Chart field="v" series={[{ label: 'Скорость v(t)', color: '#3F6B5B', samples }]} />}
                    <div className="row end" style={{ marginTop: 12 }}>
                        <button className="btn soft" onClick={toMap}>На карту</button>
                        <button className="btn primary" onClick={() => lab.reset()}>Сначала</button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="modal-back">
            <div className="modal" role="dialog" aria-labelledby="res-title">
                <div className="result-head">
                    <span className="result-icon" aria-hidden="true">◆</span>
                    <div>
                        <h2 id="res-title">{saved ? 'Запись в дневнике' : 'Получилось!'}</h2>
                        <p className="muted small">{task.successText}</p>
                    </div>
                </div>
                <p className="small" style={{ margin: '10px 0' }}>{describeResult(task, s.kind, r, hints)}{s.recovered ? '; опыт был восстановлен после закрытия' : ''}</p>
                {!saved && samples.length > 2 && <Chart field="v" series={[{ label: 'Скорость v(t)', color: '#3F6B5B', samples }]} />}
                {!saved ? (
                    <>
                        <p className="diary-prompt">Дневник исследователя · закончи фразу</p>
                        <label htmlFor="concl">{task.diaryPrompt}</label>
                        <textarea id="concl" value={text} onChange={e => setText(e.target.value)} maxLength={2000} placeholder="…" />
                        <div className="row end" style={{ marginTop: 10 }}>
                            <button className="btn ghost" disabled={s.saving} onClick={() => void lab.saveConclusion(null)}>Вернусь к объяснению</button>
                            <button className="btn primary" disabled={s.saving || !text.trim()} onClick={() => void lab.saveConclusion(text)}>Сохранить вывод</button>
                        </div>
                        <p className="tiny muted" style={{ marginTop: 8 }}>Сюжетный успех и объяснение хранятся отдельно: само прохождение не означает «тема освоена».</p>
                    </>
                ) : (
                    <div className="stack" style={{ marginTop: 6 }}>
                        <div className="criterion"><b>Сравни с критерием:</b> {task.rubric}</div>
                        <div className="row">
                            <button className="btn primary" onClick={openNotes}>Открыть в конспекте</button>
                            <button className="btn soft" onClick={() => lab.reset()}>Повторить в лаборатории</button>
                        </div>
                        <div className="row">
                            {task.id === 'unpowered' && <button className="btn soft" onClick={onCompare}>Проверить гипотезу (СБОЙ)</button>}
                            {next && <button className="btn gold" onClick={goNext}>{TASKS[next].isTransfer ? 'Новая задача: ' : 'Дальше: '}{TASKS[next].title}</button>}
                            <button className="btn ghost" onClick={toMap}>На карту</button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

const DEFAULT_HYPOTHESIS = 'Если двигатель выключен, движение сразу прекращается';

function CompareIntro ({ onClose }: { onClose: () => void })
{
    const [editing, setEditing] = useState(false);
    const [text, setText] = useState(DEFAULT_HYPOTHESIS);
    const changed = text.trim() !== DEFAULT_HYPOTHESIS;
    return (
        <div className="modal-back">
            <div className="modal" role="dialog" aria-labelledby="cmp-title">
                <p className="tiny muted">Режим СБОЙ · дополнительное исследование</p>
                <h2 id="cmp-title">Проверим одну гипотезу</h2>
                <p style={{ margin: '8px 0' }}>Сравним две модели с одной и той же записью управления: настоящую и ту, где действует правило:</p>
                {!editing
                    ? <blockquote className="criterion">«{text}»</blockquote>
                    : <textarea value={text} onChange={e => setText(e.target.value)} maxLength={300} />}
                {changed && <p className="small muted" style={{ marginTop: 6 }}>Модель проверяет только правило «нет фактической силы — скорость сразу 0». Твоя формулировка сохранится рядом, но модель не выдаётся за её точное воспроизведение.</p>}
                <p className="small" style={{ marginTop: 8 }}>Это то, что ты хочешь проверить?</p>
                <div className="row end" style={{ marginTop: 12 }}>
                    <button className="btn ghost" onClick={onClose}>Отказаться</button>
                    {!editing && <button className="btn soft" onClick={() => setEditing(true)}>Исправить формулировку</button>}
                    <button className="btn primary" onClick={() => { onClose(); void lab.startCompare(text.trim() || DEFAULT_HYPOTHESIS); }}>Да, проверить</button>
                </div>
            </div>
        </div>
    );
}

// ---------- панель управления ----------

function HoldButton ({ dir, label, s, highlight }: { dir: -1 | 1; label: string; s: LabSnapshot; highlight: boolean })
{
    const id = useId();
    const source = `ptr${id}`;
    const pressed = dir < 0 ? s.held.left : s.held.right;
    const enabled = s.kind === 'manual' && (s.phase === 'ready' || s.phase === 'running');
    const up = () => lab.release(dir, source);
    return (
        <button
            className={`${s.powerCut ? 'nopower' : ''} ${highlight ? 'highlight' : ''}`}
            aria-pressed={pressed}
            disabled={!enabled}
            onPointerDown={e =>
            {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                lab.press(dir, source);
            }}
            onPointerUp={up}
            onPointerCancel={up}
            onLostPointerCapture={up}
            onContextMenu={e => e.preventDefault()}
            onKeyDown={e =>
            {
                if (e.key === 'Enter' || e.key === ' ')
                {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!e.repeat) lab.press(dir, `${source}k`);
                }
            }}
            onKeyUp={e =>
            {
                if (e.key === 'Enter' || e.key === ' ')
                {
                    e.stopPropagation();
                    lab.release(dir, `${source}k`);
                }
            }}
        >
            {label}
        </button>
    );
}

function ProgramEditor ({ disabled }: { disabled: boolean })
{
    const [steps, setSteps] = useState<ProgramStep[]>([{ id: uid(), dir: 1, seconds: 1 }]);
    const set = (id: string, patch: Partial<ProgramStep>) => setSteps(list => list.map(p => (p.id === id ? { ...p, ...patch } : p)));
    const total = steps.reduce((a, p) => a + p.seconds, 0);
    return (
        <div className="program" aria-label="Программа импульсов">
            {steps.map((p, i) => (
                <div className="program-step" key={p.id}>
                    <select aria-label={`Шаг ${i + 1}: направление`} value={p.dir} onChange={e => set(p.id, { dir: Number(e.target.value) as Direction })}>
                        <option value={1}>Тяга вправо →</option>
                        <option value={-1}>← Тяга влево</option>
                        <option value={0}>Без тяги</option>
                    </select>
                    <button className="btn soft" aria-label="Короче на 0,1 с" onClick={() => set(p.id, { seconds: Math.max(0.1, Math.round((p.seconds - 0.1) * 10) / 10) })}>−</button>
                    <span style={{ minWidth: 52, textAlign: 'center', fontWeight: 700 }}>{num(p.seconds, 1)} с</span>
                    <button className="btn soft" aria-label="Длиннее на 0,1 с" onClick={() => set(p.id, { seconds: Math.min(20, Math.round((p.seconds + 0.1) * 10) / 10) })}>+</button>
                </div>
            ))}
            <div className="row">
                <button className="btn small soft" onClick={() => setSteps(l => [...l, { id: uid(), dir: -1, seconds: 1 }])}>Добавить шаг</button>
                {steps.length > 1 && <button className="btn small ghost" onClick={() => setSteps(l => l.slice(0, -1))}>Убрать последний</button>}
                <span className="small muted">всего {num(total, 1)} с</span>
            </div>
            <button className="btn primary block" disabled={disabled} onClick={() => lab.startProgram(steps)}>Запустить программу</button>
        </div>
    );
}

export function LabPanel ()
{
    const s = useLab();
    const inputMode = useApp(st => st.settings.inputMode);
    useLabKeys();
    const task = s.taskId ? TASKS[s.taskId] : null;
    if (!task) return null;

    const scheduled = s.kind !== 'manual';
    const reverseHighlight = s.reveals.includes('reverse') && Math.abs(s.v) > 0.05;
    const hints = lab.currentHints();
    const lastHint = hints[hints.length - 1];
    const canReplay = task.id === 'cargo' && s.kind === 'manual' && s.phase === 'ready';

    return (
        <section className="lab-panel" aria-label="Управление лабораторией">
            {!scheduled && inputMode === 'hold' && (
                <div className="thrust">
                    <HoldButton dir={-1} label="← Тяга влево" s={s} highlight={reverseHighlight && s.v > 0} />
                    <HoldButton dir={1} label="Тяга вправо →" s={s} highlight={reverseHighlight && s.v < 0} />
                </div>
            )}
            {!scheduled && inputMode === 'program' && <ProgramEditor disabled={s.phase !== 'ready'} />}
            {scheduled && s.phase === 'ready' && (
                <button className="btn primary block" style={{ minHeight: 64 }} onClick={() => lab.runScheduled()}>
                    {s.kind === 'replay' ? 'Запустить повтор' : s.kind === 'compare' ? 'Запустить обе модели' : 'Запустить'}
                </button>
            )}
            {scheduled && (s.phase === 'running' || s.phase === 'paused') && (
                <button className="btn soft block" style={{ minHeight: 64 }} onClick={() => lab.reset()}>Остановить запись</button>
            )}

            {canReplay && (
                <button className="btn gold block" onClick={() => void lab.startReplay()}>Повторить мой манёвр из задания 2</button>
            )}

            {lastHint && (
                <div className="hint-box" role="status">
                    <b>Подсказка {lastHint.level} из 3.</b> {lastHint.text}
                </div>
            )}

            <div className="lab-actions">
                <button className="btn soft" onClick={() => lab.togglePause()} disabled={s.phase !== 'running' && s.phase !== 'paused'} title="Пробел">
                    {s.phase === 'paused' ? 'Продолжить' : 'Пауза'}
                </button>
                <button className="btn soft" onClick={() => lab.reset()} title="R">Сначала</button>
                <button className="btn soft" onClick={() => lab.nextHint()} disabled={s.hintLevel >= 3 || s.kind === 'compare'}>Подсказка {s.hintLevel}/3</button>
                <button className={`btn soft ${s.arrows ? 'on' : ''}`} aria-pressed={s.arrows} onClick={() => lab.toggleArrows()}>Стрелки</button>
                <button className="btn soft" onClick={() => { lab.pause('modal'); setState({ diaryOpen: true }); }} title="J">Дневник</button>
                {s.kind === 'manual' && (
                    <button className="btn ghost small" onClick={() => void updateSettings({ inputMode: inputMode === 'hold' ? 'program' : 'hold' })}>
                        {inputMode === 'hold' ? 'Программа импульсов' : 'Удержание кнопок'}
                    </button>
                )}
            </div>
        </section>
    );
}
