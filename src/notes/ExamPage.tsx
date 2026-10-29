import { useMemo, useState } from 'react';
import { notesPush } from '../app/store';
import { subjectOfTask, taskMeta } from '../learning/catalog';
import { buildExam } from '../learning/exam';
import { recentMistakes } from '../learning/status';
import { SUBJECTS, SubjectId } from '../learning/subjects';
import { TOPICS } from '../learning/topics';
import { addEvents, listAttempts, listMathAttempts, listMlAttempts, makeEvent } from '../storage/repo';
import { useDb } from '../ui/hooks';
import { Crumbs, LAB_NAME, startLab, transferOf } from './common';

// Мини-проверка перед контрольной: вопросы опытов предмета, первыми — где были ошибки.
// После ответа сразу видно объяснение из рубрики и путь к опыту.

export function ExamPage ({ subject }: { subject: SubjectId })
{
    const attempts = useDb(listAttempts, [], ['attempts']);
    const math = useDb(listMathAttempts, [], ['mathAttempts']);
    const ml = useDb(listMlAttempts, [], ['mlAttempts']);
    const [round, setRound] = useState(0);
    const loaded = !!attempts && !!math && !!ml;
    const mistakes = useMemo(() => (loaded ? recentMistakes(attempts!, 60, math!, ml!).filter(m => subjectOfTask(m.taskId) === subject) : []), [loaded, attempts, math, ml, subject]);
    // Набор вопросов фиксируется на круг: новые попытки не перестраивают проверку на ходу.
    const exam = useMemo(() => (loaded ? buildExam(subject, mistakes) : null), [loaded, subject, round]); // eslint-disable-line react-hooks/exhaustive-deps
    const [i, setI] = useState(0);
    const [answers, setAnswers] = useState<Record<number, string>>({});
    const s = SUBJECTS[subject];
    const transfer = taskMeta(transferOf(subject));

    if (!exam) return <><Crumbs title="Подготовка к контрольной" /><p className="muted">Собираю вопросы…</p></>;

    const restart = () =>
    {
        setAnswers({});
        setI(0);
        setRound(r => r + 1);
    };

    const answer = (optionId: string) =>
    {
        if (answers[i] !== undefined) return;
        const q = exam[i];
        setAnswers(a => ({ ...a, [i]: optionId }));
        void addEvents([makeEvent({ type: 'exam_answered', taskId: q.taskId, attemptId: null, experimentId: null, topicIds: taskMeta(q.taskId).topicIds, data: { correct: optionId === q.correctId, optionId } })]);
    };

    const header = (
        <>
            <Crumbs title="Подготовка к контрольной" />
            <div className="stack" style={{ gap: 4 }}>
                <h1>Подготовка к контрольной: {s.title.toLowerCase()}</h1>
                <p className="muted">Вопросы из твоих опытов: сначала те, где была ошибка. После ответа — объяснение и путь к опыту.</p>
            </div>
        </>
    );

    if (i >= exam.length)
    {
        const wrong = exam.filter((q, k) => answers[k] !== q.correctId);
        const right = exam.length - wrong.length;
        return (
            <>
                {header}
                <section className={`card stack exam-summary ${subject}`}>
                    <h2>Верно: {right} из {exam.length}</h2>
                    <p className="small muted">{wrong.length === 0
                        ? 'Все ответы совпали с наблюдениями из опытов. Закрепи на новой задаче — там другие условия.'
                        : 'Повтори темы ниже: открой опыт и сравни свой прогноз с тем, что произойдёт.'}</p>
                    {wrong.map(q => (
                        <div className="relation" key={q.taskId}>
                            <span className="kind">{taskMeta(q.taskId).title}</span>
                            <button className="btn small soft" onClick={() => notesPush({ name: 'topic', topicId: q.topicId })}>Тема «{TOPICS[q.topicId].title}»</button>
                            <button className="btn small soft" onClick={() => startLab(q.taskId, q.topicId)}>{LAB_NAME[subject]}</button>
                        </div>
                    ))}
                    {mistakes.length > 0 && (
                        <div className="stack" style={{ gap: 4 }}>
                            <h4>Из твоих опытов</h4>
                            <ul className="exam-mistakes">{mistakes.slice(0, 3).map(m => <li key={m.id}><b>{m.title}.</b> <span className="muted">{m.detail}</span></li>)}</ul>
                        </div>
                    )}
                    <div className="row">
                        <button className="btn gold" onClick={() => startLab(transfer.id, transfer.primaryTopicId)}>Новая задача: {transfer.title}</button>
                        <button className="btn soft" onClick={restart}>Пройти ещё раз</button>
                        <button className="link-more" onClick={() => notesPush({ name: 'mistakes' })}>Все мои ошибки</button>
                    </div>
                </section>
            </>
        );
    }

    const q = exam[i];
    const task = taskMeta(q.taskId);
    const chosen = answers[i];
    const answered = chosen !== undefined;
    const correct = chosen === q.correctId;
    const correctText = q.options.find(o => o.id === q.correctId)?.text ?? '';

    return (
        <>
            {header}
            <section className={`card stack exam-card ${subject}`} aria-live="polite">
                <div className="row between">
                    <span className="small muted">Вопрос {i + 1} из {exam.length}</span>
                    {q.reason === 'mistake' && <span className="chip warn">здесь была ошибка</span>}
                    {q.reason === 'transfer' && <span className="chip hint">задача переноса</span>}
                </div>
                <p className="small muted">Опыт «{task.title}»: {q.context}</p>
                <h2>{q.question}</h2>
                <div className="options">
                    {q.options.map(o => (
                        <button key={o.id} className={`option ${answered && o.id === q.correctId ? 'right' : ''} ${answered && o.id === chosen && !correct ? 'wrong' : ''}`}
                            aria-pressed={chosen === o.id} disabled={answered} onClick={() => answer(o.id)}>
                            <span className="dot" aria-hidden="true" />{o.text}
                        </button>
                    ))}
                </div>
                {answered && (
                    <div className={`hint-box ${correct ? '' : 'miss-box'}`} role="status">
                        <b>{correct ? 'Верно.' : `Не совсем. Верно: «${correctText}».`}</b> {q.explanation}
                    </div>
                )}
                <div className="row end">
                    {answered && <button className="btn soft" onClick={() => startLab(q.taskId, q.topicId)}>Открыть опыт</button>}
                    <button className="btn primary" disabled={!answered} onClick={() => setI(i + 1)}>{i === exam.length - 1 ? 'Итоги' : 'Дальше'}</button>
                </div>
            </section>
        </>
    );
}
