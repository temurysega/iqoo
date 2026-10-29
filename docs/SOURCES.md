# Источники кода, библиотек и ресурсов

Дата фиксации: 28 октября 2026. Окружение сборки: Node 24.19.0, npm 11.17.0, JDK Temurin 21.0.12, Android SDK platform 36, build-tools 36.0.0, Gradle 8.14.3 (wrapper), Android Gradle Plugin 8.13.0.

## Основа проекта

| Репозиторий | Ревизия | Назначение | Лицензия |
|---|---|---|---|
| https://github.com/phaserjs/template-react-ts | `c7265972c856906cacf1f2892d8565d64a358d34` (21.04.2026, «Update README.md») | Мост React ↔ Phaser (`src/PhaserGame.tsx`), `EventBus`, конфигурация Vite | MIT, `LICENSE` в корне сохранён |

Что сделано с шаблоном:
- `src/PhaserGame.tsx`, `src/game/EventBus.ts`, `src/game/main.ts` — роль моста сохранена, добавлены масштабирование под плотность пикселей, сон игрового цикла в режиме конспекта, типизированные события с отпиской.
- Демонстрационные сцены (`Boot/Preloader/MainMenu/Game/GameOver`) и ресурсы (`bg.png`, `logo.png`, `star.png`) удалены.
- **Переход на 3D (раздел 15 спецификации).** Рендерер Phaser заменён на Three.js: `src/PhaserGame.tsx` → `src/Stage3D.tsx` (тот же принцип моста: один экземпляр, сон в режиме конспекта), сцены → `src/three/MapWorld.ts` и `src/three/LabWorld.ts`. `EventBus` переписан без зависимости от Phaser. Phaser и Three.js в одном мире не смешиваются: Phaser из проекта удалён. Физическое ядро, хранилище и конспект не менялись.
- Скрипт `log.js` (отправлял событие сборки на внешний сервер) удалён; команды `dev`/`build` его не вызывают.
- **Lockfile шаблона не совпадал с package.json** (в lock — `phaser@3.88.2`, в package.json — `4.0.0`; также `eventemitter3`). `npm ci` отказался ставить зависимости. Причина: в шаблоне обновили версию Phaser без обновления lockfile. Осознанное решение: `npm install` по зафиксированному `package.json` (Phaser 4.0.0), новый `package-lock.json` закоммичен. Остальные версии шаблона не повышались.

## Библиотеки (точные версии в package.json)

| Пакет | Версия | Лицензия | Для чего |
|---|---|---|---|
| three | 0.186.1 | MIT | 3D-планета и 3D-лаборатория (заменил phaser 4.0.0 при переходе на 3D) |
| react, react-dom | 19.1 | MIT | Оболочка, конспект, HUD |
| @tiptap/react, @tiptap/starter-kit, @tiptap/pm, @tiptap/core, @tiptap/extensions | 3.32.1 | MIT | Редактор заметок (только открытые пакеты) |
| @xyflow/react | 12.12.0 | MIT | Карта понятий |
| idb | 8.0.4 | ISC | Обёртка IndexedDB |
| @capacitor/core, @capacitor/android, @capacitor/cli | 8.6.0 | MIT | Android-оболочка |
| @capacitor/app 8.1.2, @capacitor/filesystem 8.1.5, @capacitor/share 8.0.3 | — | MIT | Кнопка «Назад», пауза в фоне, экспорт файлом |
| vitest | 4.1.12 | MIT | Тесты (совместим с Vite 6 из шаблона) |
| @capacitor/local-notifications | 8.3.1 | MIT | Уведомления о повторении на Android |
| fflate | 0.8.3 | MIT | Архив .zip для выгрузки в Obsidian |

Платные расширения Tiptap, облачные сервисы и Pro-шаблоны не используются.

## Тематические репозитории — только ориентир

| Источник | Как использован |
|---|---|
| https://github.com/KevinLEEEEEEE/theLittlePrince | Визуальный референс «маленькой планеты». Код и картинки не переносились. |
| https://github.com/elenaisnanocat/TheLittleTraveler | Референс структуры мира (карта, диалоги). Код и медиа не переносились: лицензия не подтверждена. |
| https://github.com/Jeevan2410/Tiny-Planet-Action-RPG | Ориентир жанра «крошечная планета» для 3D. Код не переносился: движение по сфере и модели написаны заново. |
| https://littleprince.dev/ | Готовый продукт команды (Unity WebGL, только ПК, без исходников). Референс настроения. Название и изображения «Маленького принца» по спецификации не используются. |

## Медиа

Все модели, изображения и звуки — собственные и **создаются кодом**: 3D-модели путешественника, фонарщика, маяка, саней, капсулы, станций и декора — `src/three/models.ts`; робот Бит, Обучающая башня, нейронные деревья и «чаша ошибки» Планеты Данных — `src/three/dataModels.ts` и `src/three/MLLabWorld.ts`; планета, небо и материалы — `src/three/MapWorld.ts`, `src/three/sky.ts`, `src/three/kit.ts`; звуки — синтез WebAudio в `src/game/sound.ts`; иконка и заставка Android — `tools/make_icons.py`. Сторонних архивов (Kenney и др.) в сборке нет. Реестр — `ASSET_SOURCES.csv`.

## Машинное обучение

Алгоритмы Планеты Данных написаны с нуля в `src/ml/regression.ts` без сторонних библиотек: метод наименьших квадратов (А. М. Лежандр, 1805; К. Ф. Гаусс, 1809), градиентный спуск (О. Коши, 1847) и многочленная регрессия через нормальные уравнения с масштабированием x. Данные заданий подобраны и проверены в numpy (`numpy.polyfit`, `numpy.linalg.lstsq`); эталонные значения закреплены тестами `src/ml/regression.test.ts`.
