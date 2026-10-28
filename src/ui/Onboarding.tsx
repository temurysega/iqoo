import { switchMode } from '../app/store';

// Первый экран: выбор без возрастного запрета, его можно изменить в любой момент.
export function Onboarding ()
{
    return (
        <div className="onboarding">
            <div className="onboarding-inner">
                <div className="stack" style={{ gap: 6 }}>
                    <div className="brand"><span className="brand-mark" aria-hidden="true" /> Живой конспект</div>
                    <h1>Физика, которую можно потрогать</h1>
                    <p className="muted">Инерция, сила и масса: сначала опыт и твой прогноз, потом объяснение своими словами.</p>
                </div>
                <div className="mode-cards">
                    <button className="mode-card" onClick={() => switchMode('adventure')}>
                        <b>Исследовать мир</b>
                        <span className="muted">Ледяная планета, погасший маяк и три станции. Помоги фонарщику доставить кристаллы — двигателями и законами Ньютона.</span>
                        <span className="small"><b>≈ 10–15 минут</b></span>
                    </button>
                    <button className="mode-card alt" onClick={() => switchMode('notes')}>
                        <b>Открыть конспект</b>
                        <span className="muted">Шесть тем, карта понятий, твои заметки и карточки опытов. Быстрый вход, чтобы найти правило или свою ошибку.</span>
                        <span className="small"><b>Без сюжета</b></span>
                    </button>
                </div>
                <p className="shared-note">Результаты общие: опыт из приключения появляется в конспекте, а из конспекта можно сразу запустить лабораторию.</p>
                <p className="tiny muted">Записи хранятся только на этом устройстве. Аккаунт, имя и возраст не нужны.</p>
            </div>
        </div>
    );
}
