import { useEffect, useState } from 'react';
import { launchTask } from '../../app/launch';
import { setState, switchMode, useApp } from '../../app/store';
import { AnyTaskId, PLANET_TASKS, taskMeta } from '../../learning/catalog';
import { PLANET_ORDER, PlanetId, SUBJECTS, subjectOfPlanet } from '../../learning/subjects';
import { emit, on } from '../../shared/events';
import type { StoryFlags } from '../../shared/model';

// Короткая сюжетная заставка показывается один раз за сессию для каждой планеты.
const introShown = new Set<PlanetId>();

const INTRO: Record<PlanetId, string[]> = {
    ice: [
        'На маленькой ледяной планете погас маяк.',
        'Без его света путники теряют дорогу. Фонарщик ждёт помощи — и трёх кристаллов.'
    ],
    light: [
        'Планета Света живёт по прямым линиям: её звёзды-навигаторы зажигает луч обсерватории.',
        'Звёзды погасли. Звездочёт настраивает луч — и ему нужен тот, кто умеет считать наклон.'
    ],
    data: [
        'На Планете Данных стоит Обучающая башня: её модели предсказывали маршруты кораблей.',
        'Сбой стёр все модели. Робот Бит собрал данные — осталось научить модели заново.'
    ]
};

const NPC: Record<PlanetId, { name: string; avatar: string; done: string }> = {
    ice: { name: 'Фонарщик', avatar: '', done: 'кристалл доставлен' },
    light: { name: 'Звездочёт', avatar: 'stargazer', done: 'звёзды горят' },
    data: { name: 'Робот Бит', avatar: 'robot', done: 'модель обучена' }
};

function StoryIntro ({ planet }: { planet: PlanetId })
{
    const lines = INTRO[planet];
    const [step, setStep] = useState(introShown.has(planet) ? -1 : 0);
    useEffect(() =>
    {
        setStep(introShown.has(planet) ? -1 : 0);
    }, [planet]);
    useEffect(() =>
    {
        if (step < 0) return;
        introShown.add(planet);
        if (document.documentElement.classList.contains('reduced-motion')) { setStep(-1); return; }
        const t = setTimeout(() => setStep(s => (s >= lines.length - 1 ? -1 : s + 1)), 2800);
        return () => clearTimeout(t);
    }, [step, lines.length, planet]);
    if (step < 0) return null;
    return (
        <div className={`story-intro ${planet}`} role="dialog" aria-label="Начало истории" onClick={() => setStep(s => (s >= lines.length - 1 ? -1 : s + 1))}>
            <p key={`${planet}-${step}`}>{lines[step]}<small>Нажми, чтобы продолжить</small></p>
        </div>
    );
}

function planetState (planet: PlanetId, f: StoryFlags): { lit: boolean; transferDone: boolean }
{
    if (planet === 'ice') return { lit: f.lighthouseLit, transferDone: f.rescueDocked };
    if (planet === 'light') return { lit: f.observatoryLit, transferDone: f.bridgeDone };
    return { lit: f.towerLit, transferDone: f.forecastDone };
}

export function MapHud ()
{
    const flags = useApp(s => s.progress.storyFlags);
    const station = useApp(s => s.station);
    const planet = useApp(s => s.planet);

    useEffect(() => on('map:arrived', ({ taskId }) => setState({ station: taskId })), []);
    useEffect(() => { emit('map:progress', { ...flags }); }, [flags, planet]);
    useEffect(() => { emit('map:dialog', { taskId: station }); }, [station]);

    const { story, transfer } = PLANET_TASKS[planet];
    const next = story.find(t => !flags.delivered.includes(t));
    const { lit } = planetState(planet, flags);
    const list: AnyTaskId[] = lit ? [...story, transfer] : story;
    const subject = SUBJECTS[subjectOfPlanet(planet)];

    return (
        <div className={`overlay planet-${planet}`}>
            <div className="map-title">
                <h1>{subject.planetTitle}</h1>
            </div>
            <div className="planet-switch" role="group" aria-label="Планета">
                {PLANET_ORDER.map(p =>
                {
                    const sub = SUBJECTS[subjectOfPlanet(p)];
                    return (
                        <button key={p} className={`planet-chip ${p}`} aria-pressed={planet === p}
                            onClick={() => planet !== p && setState({ planet: p, station: null })}>
                            <span aria-hidden="true">{sub.icon}</span>
                            <span><b>{sub.title}</b><small>{sub.planetTitle}</small></span>
                        </button>
                    );
                })}
            </div>
            {!station && (
                <nav className="stations" aria-label="Станции">
                    {list.map(id =>
                    {
                        const t = taskMeta(id);
                        const done = flags.delivered.includes(id);
                        return (
                            <button key={id} className={`station-btn ${done ? 'done' : ''} ${id === next ? 'next' : ''}`}
                                onClick={() => (id === transfer ? setState({ station: transfer }) : emit('map:walk-to', { taskId: id }))}>
                                <span className="num" aria-hidden="true">{done ? '✓' : t.order}</span>
                                <span>{t.title}<small>{done ? NPC[planet].done : t.isTransfer ? 'новая задача' : t.station}</small></span>
                            </button>
                        );
                    })}
                </nav>
            )}
            {station && <StationDialog taskId={station} planet={planet} />}
            <StoryIntro planet={planet} />
        </div>
    );
}

function StationDialog ({ taskId, planet }: { taskId: AnyTaskId; planet: PlanetId })
{
    const task = taskMeta(taskId);
    const [i, setI] = useState(0);
    const lines = task.intro;
    const atEnd = i >= lines.length - 1;
    const speaker = task.isTransfer
        ? (planet === 'ice' ? 'Сигнал с орбиты' : 'Сигнал с Ледяной планеты')
        : NPC[planet].name;

    useEffect(() => { setI(0); }, [taskId]);

    return (
        <section className="dialog" role="dialog" aria-label={task.title}>
            <div className="speaker">
                <span className={`avatar ${NPC[planet].avatar}`} aria-hidden="true" />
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
                {atEnd && <button className="btn primary" onClick={() => launchTask(taskId)}>Начать опыт</button>}
            </div>
        </section>
    );
}
