import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import { getState, initApp, openLab, setState, switchMode } from './app/store';
import { lab } from './lab/controller';
import { mathLab } from './lab/mathController';
import { initPwa } from './platform/pwa';
import './styles.css';
import './notes/notes-theme.css';

// Для ручной проверки QA в режиме разработки: управление попыткой из консоли.
if (import.meta.env.DEV) Object.assign(window, { __lab: lab, __math: mathLab, __app: { getState, setState, openLab, switchMode } });

initPwa();

void initApp().catch(err =>
{
    console.error(err);
    document.body.textContent = 'Не удалось открыть локальное хранилище. Проверьте, что приложению разрешено хранить данные.';
});

ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <App />
    </React.StrictMode>,
);
