import { setState, switchMode, updateSettings } from '../app/store';
import { SUBJECT_ORDER, SUBJECTS } from '../learning/subjects';
import type { Audience } from '../shared/model';

// Первый экран: выбор без возрастного запрета, его можно изменить в любой момент.
// Школьник попадает в приключение, старшеклассник или студент — в быстрый конспект.
export function Onboarding ()
{
    const choose = (audience: Audience) =>
    {
        void updateSettings({ audience });
        if (audience === 'school') switchMode('adventure');
        else
        {
            setState({ subject: 'physics' });
            switchMode('notes', { route: { name: 'home' } });
        }
    };
    return (
        <div className="onboarding">
            <div className="onboarding-inner">
                <div className="stack" style={{ gap: 6 }}>
                    <div className="brand"><span className="brand-mark" aria-hidden="true" /> Живой конспект</div>
                    <h1>Наука, которую можно потрогать</h1>
                    <p className="muted">Сначала опыт и твой прогноз, потом объяснение своими словами — и всё это сразу попадает в конспект.</p>
                </div>
                <div className="subject-chips" aria-label="Предметы">
                    {SUBJECT_ORDER.map(id => (
                        <span key={id} className={`chip subject-chip ${id}`}>{SUBJECTS[id].icon} {SUBJECTS[id].title} · {SUBJECTS[id].planetTitle}</span>
                    ))}
                </div>
                <h2>Кто ты?</h2>
                <div className="mode-cards">
                    <button className="mode-card" onClick={() => choose('school')}>
                        <b>Я школьник</b>
                        <span className="muted">Хочу понять через опыт: три планеты, станции и задания. Инерцию и силу — на Ледяной планете, графики прямых — на Планете Света, обучение моделей — на Планете Данных.</span>
                        <span className="small"><b>Приключение · ≈ 10–15 минут на планету</b></span>
                    </button>
                    <button className="mode-card alt" onClick={() => choose('student')}>
                        <b>Я старшеклассник или студент</b>
                        <span className="muted">Нужен быстрый конспект: формулы, строгие определения, мои выводы из опытов — от инерции до градиентного спуска. Конспект можно забрать файлом.</span>
                        <span className="small"><b>Быстрый конспект · без сюжета</b></span>
                    </button>
                </div>
                <p className="shared-note">Результаты общие: опыт из приключения появляется в конспекте, а из конспекта можно сразу запустить лабораторию. Выбор меняется в настройках.</p>
                <p className="tiny muted">Записи хранятся только на этом устройстве. Аккаунт, имя и возраст не нужны.</p>
            </div>
        </div>
    );
}
