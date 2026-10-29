import { ReactNode, useState } from 'react';
import { launchTask } from '../app/launch';
import { notesPush, openLab, setState, switchMode } from '../app/store';
import { lab } from '../lab/controller';
import { isMathTaskId, isMlTaskId, PLANET_TASKS, taskMeta } from '../learning/catalog';
import { MATH_TASKS, MathTaskDef } from '../learning/mathTasks';
import { ML_TASKS, MlTaskDef } from '../learning/mlTasks';
import { SUBJECTS } from '../learning/subjects';
import { TASKS } from '../learning/tasks';
import { TOPICS } from '../learning/topics';
import { fmt, lineFormula } from '../math/beam';
import { fmtLoss } from '../ml/regression';
import { Attempt, Experiment, MathAttempt, MISCONCEPTION_CAPTION, MlAttempt, RubricScore } from '../shared/model';
import { MODEL_VERSION } from '../simulation/types';
import { addEvents, getAttempt, getExperiment, getMathAttempt, getMlAttempt, getNote, makeEvent, updateExperiment } from '../storage/repo';
import { Chart } from './Chart';
import { formatDate, num, useDb } from './hooks';
import { LinePlot } from './LinePlot';
import { LossCurve, MlPlot } from './MlPlot';

interface Props
{
    experimentId: string;
    variant: 'compact' | 'full' | 'inline';
    /** Где показана карточка: из приключения кнопки ведут в конспект и обратно. */
    context: 'adventure' | 'notes';
}

const KIND_LABEL: Record<string, string> = {
    manual: 'удержание кнопок',
    program: 'программа импульсов',
    replay: 'повтор записи',
    compare: 'режим СБОЙ'
};

export function ExperimentCard ({ experimentId, variant, context }: Props)
{
    const exp = useDb(async () => (await getExperiment(experimentId)) ?? null, [experimentId], ['experiments']);
    const isMath = !!exp && isMathTaskId(exp.taskId);
    const isMl = !!exp && isMlTaskId(exp.taskId);
    const attempt = useDb(async () => (exp && !isMath && !isMl ? getAttempt(exp.attemptId) : undefined), [exp?.attemptId, isMath, isMl], ['attempts']);
    const mathAttempt = useDb(async () => (exp && isMath ? getMathAttempt(exp.attemptId) : undefined), [exp?.attemptId, isMath], ['mathAttempts']);
    const mlAttempt = useDb(async () => (exp && isMl ? getMlAttempt(exp.attemptId) : undefined), [exp?.attemptId, isMl], ['mlAttempts']);
    const note = useDb(async () => (exp ? getNote(exp.noteId) : undefined), [exp?.noteId], ['notes']);
    const [draft, setDraft] = useState('');

    if (exp === undefined) return <div className="card muted small">Загрузка опыта…</div>;
    if (exp === null) return <div className="card small">Опыт не найден: привязка утрачена. Блок можно удалить из заметки.</div>;

    const task = taskMeta(exp.taskId);
    const isCompare = !!exp.misconceptionModelId;
    const blockAlive = note ? note.blockIds.includes(exp.blockId) : true;
    const pred = isMath ? mathAttempt?.prediction : isMl ? mlAttempt?.prediction : attempt?.prediction;
    const predText = pred ? (task.prediction.options.find(o => o.id === pred.optionId)?.text ?? pred.text) : null;
    const primary = TOPICS[exp.topicIds[0]] ?? TOPICS[task.primaryTopicId];
    const hintCount = isMath ? mathAttempt?.hintIds.length : isMl ? mlAttempt?.hintIds.length : attempt?.hintIds.length;

    const openInNotes = () =>
    {
        setState({ diaryOpen: false });
        if (context === 'adventure') switchMode('notes', { topicId: task.primaryTopicId, experimentId: exp.id, route: { name: 'experiment', experimentId: exp.id } });
        else notesPush({ name: 'experiment', experimentId: exp.id });
    };

    // «Повторить в лаборатории»: новая попытка с прежними параметрами и связью с исходным опытом.
    const repeat = () =>
    {
        setState({ diaryOpen: false });
        if (isCompare)
        {
            switchMode('adventure');
            setState({ planet: 'ice' });
            openLab('unpowered');
            void lab.startCompare(exp.hypothesis ?? '');
            return;
        }
        if (context === 'notes') switchMode('adventure', { topicId: task.primaryTopicId, experimentId: exp.id });
        launchTask(exp.taskId, { sourceExperimentId: exp.id });
    };

    const addConclusion = async () =>
    {
        if (!draft.trim()) return;
        const text = `${task.diaryPrompt.replace(/…$/, '')} ${draft.trim()}`;
        await updateExperiment(exp.id, { learnerConclusion: text });
        await addEvents([makeEvent({ type: 'conclusion_added', taskId: exp.taskId, attemptId: exp.attemptId, experimentId: exp.id, topicIds: exp.topicIds, data: { later: true } })]);
        setDraft('');
    };

    const setScore = (v: string) =>
    {
        void updateExperiment(exp.id, { rubricScore: v === '' ? null : (Number(v) as RubricScore) });
    };

    const done = isMath ? !!mathAttempt?.success : isMl ? !!mlAttempt?.success : attempt?.result?.outcome === 'success' && !isCompare;
    const subject = SUBJECTS[task.subject];
    const header = (
        <div className="row between">
            <div>
                <h3>{isCompare ? 'СБОЙ: проверка гипотезы' : task.title}</h3>
                <div className="meta">{formatDate(exp.createdAt)} · {subject.title} · {primary.title}</div>
            </div>
            {done && <span className="chip done">Цель достигнута</span>}
        </div>
    );

    const conclusion = exp.learnerConclusion
        ? <blockquote>{exp.learnerConclusion}</blockquote>
        : <p className="muted small">Вывод отложен: «Вернусь к объяснению». Пропуск не засчитывается как проверка.</p>;

    const chips = (
        <div className="chips">
            {attempt && <span className="chip">{KIND_LABEL[attempt.kind]}</span>}
            {mathAttempt && <span className="chip">выстрел № {mathAttempt.shot}</span>}
            {mlAttempt && <span className="chip">проверка № {mlAttempt.shot}</span>}
            {hintCount !== undefined && (hintCount > 0
                ? <span className="chip hint">подсказок: {hintCount}</span>
                : <span className="chip">без подсказок</span>)}
            {attempt?.recovered && <span className="chip warn">восстановлено после закрытия</span>}
            {exp.stillUnclear && <span className="chip warn">нужна повторная проверка</span>}
            <span className="chip">{exp.rubricScore === null ? 'объяснение: не проверено' : `рубрика: ${exp.rubricScore} из 2`}</span>
        </div>
    );

    if (variant === 'compact' || variant === 'inline')
    {
        return (
            <div className={`card exp-card ${variant === 'inline' ? 'raised' : ''} ${task.subject}`} contentEditable={false}>
                {header}
                {isCompare && <span className="misconception-caption">{MISCONCEPTION_CAPTION}</span>}
                {conclusion}
                {chips}
                <div className="row">
                    <button className="btn small soft" onClick={openInNotes}>{context === 'adventure' ? 'Открыть в конспекте' : 'Открыть карточку'}</button>
                    <button className="btn small soft" onClick={repeat}>Повторить в лаборатории</button>
                </div>
            </div>
        );
    }

    const rubricBlock = (
        <>
            <div className="criterion"><b>Что ищем в объяснении:</b> {task.rubric}</div>
            <label className="small row">
                Оценка по рубрике (для автора содержания):
                <select style={{ width: 'auto' }} value={exp.rubricScore === null ? '' : String(exp.rubricScore)} onChange={e => setScore(e.target.value)}>
                    <option value="">не проверено</option>
                    <option value="0">0 — принцип не выражен</option>
                    <option value="1">1 — пропущено условие</option>
                    <option value="2">2 — принцип и условия</option>
                </select>
            </label>
        </>
    );

    const conclusionBlock = (
        <section className="stack">
            <h4>Мой вывод</h4>
            {conclusion}
            {!exp.learnerConclusion && !isCompare && (
                <div className="stack">
                    <label className="small" htmlFor={`later-${exp.id}`}>{task.diaryPrompt}</label>
                    <textarea id={`later-${exp.id}`} value={draft} onChange={e => setDraft(e.target.value)} maxLength={2000} />
                    <div className="row end"><button className="btn primary" disabled={!draft.trim()} onClick={() => void addConclusion()}>Добавить вывод</button></div>
                </div>
            )}
            {rubricBlock}
        </section>
    );

    const footer = (
        <>
            {chips}
            <p className="small muted">
                {blockAlive
                    ? <>Карточка живёт в конспекте темы «{TOPICS[note?.topicIds[0] ?? primary.id]?.title ?? primary.title}».</>
                    : <>Блок в заметке удалён — карточка сохранена в истории опытов.</>}
            </p>
            <div className="row">
                <button className="btn primary" onClick={repeat}>Повторить в лаборатории</button>
                {!isCompare && !task.isTransfer && (
                    <button className="btn soft" onClick={() => { switchMode('adventure'); launchTask(PLANET_TASKS[subject.planet].transfer); }}>Новая проверочная задача</button>
                )}
                <button className="btn soft" onClick={() => notesPush({ name: 'topic', topicId: primary.id })}>Тема «{primary.title}»</button>
            </div>
        </>
    );

    if (isMath)
    {
        const mt = MATH_TASKS[exp.taskId as keyof typeof MATH_TASKS];
        return (
            <article className="card exp-card math stack">
                {header}
                <section>
                    <h4>Предположение до запуска</h4>
                    <p>{predText ? `«${predText}»` : <span className="muted">Прогноз не записан</span>}</p>
                </section>
                <MathConditions task={mt} attempt={mathAttempt} />
                <section className="stack">
                    <h4>Наблюдение</h4>
                    <p>{exp.observedSummary}</p>
                    {mathAttempt && <LinePlot task={mt} k={mathAttempt.k} b={mathAttempt.b} />}
                </section>
                {conclusionBlock}
                {footer}
            </article>
        );
    }

    if (isMl)
    {
        const mt = ML_TASKS[exp.taskId as keyof typeof ML_TASKS];
        return (
            <article className="card exp-card ml stack">
                {header}
                <section>
                    <h4>Предположение до запуска</h4>
                    <p>{predText ? `«${predText}»` : <span className="muted">Прогноз не записан</span>}</p>
                </section>
                <MlConditions task={mt} attempt={mlAttempt} />
                <section className="stack">
                    <h4>Наблюдение</h4>
                    <p>{exp.observedSummary}</p>
                    {mlAttempt && <MlPlot task={mt} k={mlAttempt.k} b={mlAttempt.b} coeffs={mlAttempt.coeffs} forecast={mlAttempt.forecast} />}
                    {mlAttempt?.curve && mlAttempt.curve.length > 1 && <LossCurve curve={mlAttempt.curve} steps={mt.steps} target={mt.maxLoss} />}
                </section>
                {conclusionBlock}
                {footer}
            </article>
        );
    }

    return <PhysicsFull exp={exp} attempt={attempt} predText={predText} header={header} conclusionBlock={conclusionBlock} footer={footer} isCompare={isCompare} />;
}

function MlConditions ({ task, attempt }: { task: MlTaskDef; attempt: MlAttempt | undefined })
{
    const p = attempt?.params;
    return (
        <section>
            <h4>Условия</h4>
            <div className="chips">
                <span className="chip">{task.kind === 'overfit' ? 'многочлен' : task.names.x === 'x' ? 'ŷ = kx + b' : 'x̂ = k·t + b'}</span>
                <span className="chip">{task.data.length} обучающих точек{task.test ? `, ${task.test.length} проверочных` : ''}</span>
                {p?.eta !== undefined && <span className="chip">η = {fmt(p.eta)}, шагов: {p.steps}</span>}
                {p?.degree !== undefined && <span className="chip">степень {p.degree}</span>}
                {p?.k !== undefined && <span className="chip">k = {fmt(p.k)}, b = {fmt(p.b ?? 0)}</span>}
                {attempt && <span className="chip">MSE = {fmtLoss(attempt.loss)}{attempt.testLoss !== null ? ` · на проверке ${fmtLoss(attempt.testLoss)}` : ''}</span>}
                <span className="chip">цель ≤ {fmt(task.maxLoss)}</span>
                <span className="chip">модель {attempt?.modelVersion ?? 'ml-regression@1'}</span>
            </div>
        </section>
    );
}

function MathConditions ({ task, attempt }: { task: MathTaskDef; attempt: MathAttempt | undefined })
{
    const n = { x: task.names.x, y: task.names.y };
    return (
        <section>
            <h4>Условия</h4>
            <div className="chips">
                <span className="chip">{task.names.x === 'x' ? 'y = kx + b' : 'x = v·t + x₀'}</span>
                {task.targets.map((p, i) => <span key={i} className="chip">звезда ({fmt(p.x)}; {fmt(p.y)})</span>)}
                <span className="chip">шаг {task.names.k} и {task.names.b}: {fmt(task.kStep)}</span>
                {task.ghost && <span className="chip">прежний луч: {lineFormula(task.ghost.k, task.ghost.b, n)}</span>}
                <span className="chip">модель {attempt?.modelVersion ?? 'beam-line@1'}</span>
            </div>
        </section>
    );
}

function PhysicsFull ({ exp, attempt, predText, header, conclusionBlock, footer, isCompare }: {
    exp: Experiment;
    attempt: Attempt | undefined;
    predText: string | null;
    header: ReactNode;
    conclusionBlock: ReactNode;
    footer: ReactNode;
    isCompare: boolean;
})
{
    const task = TASKS[exp.taskId as keyof typeof TASKS];
    const c = attempt?.conditions ?? task.conditions;
    const goal = attempt?.goal ?? task.goal;
    const modelKnown = !attempt || attempt.modelVersion === MODEL_VERSION;
    return (
        <article className="card exp-card stack">
            {header}
            {isCompare && <span className="misconception-caption">{MISCONCEPTION_CAPTION}</span>}

            <section>
                <h4>Предположение до запуска</h4>
                {isCompare
                    ? <p>Гипотеза: «{exp.hypothesis}»</p>
                    : <p>{predText ? `«${predText}»` : <span className="muted">Прогноз не записан</span>}</p>}
            </section>

            <section>
                <h4>Условия</h4>
                <div className="chips">
                    <span className="chip">m = {c.mass} кг</span>
                    <span className="chip">F = ±{c.force} Н</span>
                    <span className="chip">сопротивление: нет</span>
                    <span className="chip">x₀ = {c.x0} м, v₀ = {c.v0} м/с</span>
                    {c.powerOff && <span className="chip">нет питания: {c.powerOff.min}–{c.powerOff.max} м</span>}
                    <span className="chip">{goal.kind === 'cross' ? `цель: пересечь ${goal.x} м` : `цель: ${num(goal.zone.min, 1)}–${num(goal.zone.max, 1)} м, |v| ≤ ${num(goal.maxSpeed, 1)} м/с ${goal.dwell} с`}</span>
                    <span className="chip">модель {attempt?.modelVersion ?? MODEL_VERSION}</span>
                </div>
                {!modelKnown && <p className="small muted">Расчётчик этой версии больше не входит в приложение: показан записанный итог, точное воспроизведение отключено.</p>}
            </section>

            <section className="stack">
                <h4>Наблюдение</h4>
                <p>{exp.observedSummary}</p>
                {attempt && attempt.samples.length > 2 && (
                    <Chart field="x" band={goal.kind === 'stop' ? goal.zone : undefined} series={[
                        { label: isCompare ? 'Физическая модель' : 'Координата x(t)', color: '#3F6B5B', samples: attempt.samples },
                        ...(attempt.compare ? [{ label: 'Гипотеза ученика', color: '#C0704E', samples: attempt.compare.samples, dashed: true }] : [])
                    ]} />
                )}
            </section>
            {conclusionBlock}
            {footer}
        </article>
    );
}

export function experimentTitle (e: Experiment): string
{
    return e.misconceptionModelId ? 'СБОЙ: проверка гипотезы' : taskMeta(e.taskId).title;
}
