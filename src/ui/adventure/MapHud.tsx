import { useEffect, useState } from 'react';
import { openLab, setState, switchMode, useApp } from '../../app/store';
import { lab } from '../../lab/controller';
import { STORY_TASKS, TASKS, TaskId } from '../../learning/tasks';
import { emit, on } from '../../shared/events';

// Короткая сюжетная заставка показывается один раз за сессию.
let introShown = false;

function StoryIntro ()
{
    const [step, setStep] = useState(introShown ? -1 : 0);
    const lines = [
        'На маленькой ледяной планете погас маяк.',
        'Без его света путники теряют дорогу. Фонарщик ждёт помощи — и трёх кристаллов.'
    ];
    useEffect(() =>
    {
        if (step < 0) return;
        introShown = true;
        if (document.documentElement.classList.contains('reduced-motion')) { setStep(-1); return; }
        const t = setTimeout(() => setStep(s => (s >= lines.length - 1 ? -1 : s + 1)), 2600);
        return () => clearTimeout(t);
    }, [step, lines.length]);
    if (step < 0) return null;
    return (
        <div className="story-intro" role="dialog" aria-label="Начало истории" onClick={() => setStep(s => (s >= lines.length - 1 ? -1 : s + 1))}>
            <p key={step}>{lines[step]}<small>Нажми, чтобы продолжить</small></p>
        </div>
    );
}

export function MapHud ()
{
    const flags = useApp(s => s.progress.storyFlags);
    const station = useApp(s => s.station);

    useEffect(() => on('map:arrived', ({ taskId }) => setState({ station: taskId })), []);
    useEffect(() => { emit('map:progress', { ...flags }); }, [flags]);
    useEffect(() => { emit('map:dialog', { taskId: station }); }, [station]);

    const next = STORY_TASKS.find(t => !flags.delivered.includes(t));
    const list: TaskId[] = flags.lighthouseLit ? [...STORY_TASKS, 'rescue'] : STORY_TASKS;

    const subtitle = flags.lighthouseLit
        ? (flags.rescueDocked ? 'Маяк горит, аппарат спасён. Можно повторить любой опыт или открыть конспект.' : 'Маяк горит! С орбиты пришёл сигнал — нажми на аппарат в небе.')
        : `Маяк погас. Фонарщику нужны кристаллы${next ? `: следующая станция — ${TASKS[next].station.replace('Станция ', '')}.` : '.'}`;

    return (
        <div className="overlay">
            <div className="map-title">
                <h1>Ледяная планета</h1>
                <p>{subtitle}</p>
            </div>
            {!station && (
                <nav className="stations" aria-label="Станции">
                    {list.map(id =>
                    {
                        const t = TASKS[id];
                        const done = flags.delivered.includes(id);
                        return (
                            <button key={id} className={`station-btn ${done ? 'done' : ''} ${id === next ? 'next' : ''}`}
                                onClick={() => (id === 'rescue' ? setState({ station: 'rescue' }) : emit('map:walk-to', { taskId: id }))}>
                                <span className="num" aria-hidden="true">{done ? '✓' : t.order}</span>
                                <span>{t.title}<small>{done ? 'кристалл доставлен' : t.isTransfer ? 'новая задача' : t.station}</small></span>
                            </button>
                        );
                    })}
                </nav>
            )}
            {station && <StationDialog taskId={station} />}
            <StoryIntro />
        </div>
    );
}

function StationDialog ({ taskId }: { taskId: TaskId })
{
    const task = TASKS[taskId];
    const [i, setI] = useState(0);
    const lines = task.intro;
    const atEnd = i >= lines.length - 1;
    const speaker = task.isTransfer ? 'Сигнал с орбиты' : 'Фонарщик';

    const start = () =>
    {
        openLab(taskId);
        void lab.openTask(taskId);
    };

    return (
        <section className="dialog" role="dialog" aria-label={task.title}>
            <div className="speaker">
                <span className="avatar" aria-hidden="true" />
                <div>
                    <b>{speaker}</b>
                    <div className="tiny muted">{task.title} · реплика {i + 1} из {lines.length}</div>
                </div>
                <div className="spacer" />
                <button className="btn ghost small" onClick={() => setState({ station: null })} aria-label="Закрыть">✕</button>
            </div>
            <p className="speech" aria-live="polite">{lines[i]}</p>
            <div className="row end" style={{ marginTop: 12 }}>
                {i > 0 && <button className="btn soft small" onClick={() => setI(i - 1)}>Назад</button>}
                {!atEnd && <button className="btn ghost small" onClick={() => setI(lines.length - 1)}>Пропустить</button>}
                {!atEnd && <button className="btn primary" onClick={() => setI(i + 1)}>Дальше</button>}
                {atEnd && <button className="btn soft" onClick={() => switchMode('notes', { topicId: task.primaryTopicId, route: { name: 'topic', topicId: task.primaryTopicId } })}>Тема в конспекте</button>}
                {atEnd && <button className="btn primary" onClick={start}>Начать опыт</button>}
            </div>
        </section>
    );
}
