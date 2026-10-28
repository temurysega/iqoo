// Учебная физика: одна горизонтальная ось, СИ, без сопротивления.
// Пиксели здесь не встречаются: они появляются только при отрисовке.

export type Direction = -1 | 0 | 1;

/** Фиксированный физический шаг, с. */
export const DT = 1 / 120;
/** Основная (корректная) модель. Сохраняется в каждой попытке. */
export const MODEL_VERSION = 'newton-1d@1';
/** Намеренно неверная модель для режима СБОЙ. Не заменяет основную. */
export const MISCONCEPTION_MODEL_ID = 'stop-when-no-force@1';

export type ModelId = typeof MODEL_VERSION | typeof MISCONCEPTION_MODEL_ID;

export interface Range
{
    min: number;
    max: number;
}

/** Условия одного запуска. Видны до старта; масса меняется только между запусками. */
export interface Conditions
{
    /** кг */
    mass: number;
    /** Н, модуль тяги одного двигателя */
    force: number;
    /** м */
    x0: number;
    /** м/с */
    v0: number;
    /** Участок опыта, м */
    track: Range;
    /** Участок без питания: фактическая тяга равна нулю */
    powerOff?: Range;
    /** Сопротивление в MVP всегда отсутствует; поле записано явно, чтобы попасть в карточку опыта. */
    resistance: 0;
}

export type Goal =
    | { kind: 'cross'; x: number; afterPowerOff: boolean }
    | { kind: 'stop'; zone: Range; maxSpeed: number; dwell: number };

export type Outcome = 'success' | 'out_of_bounds';

export interface SimState
{
    tick: number;
    x: number;
    v: number;
    /** Фактически приложенная сила на последнем участке шага, Н */
    force: number;
    /** Запрошенное направление тяги на последнем шаге */
    requested: Direction;
    /** Время непрерывного выполнения условия остановки, с (физическое время) */
    dwell: number;
    /** Платформа хотя бы раз заходила на участок без питания */
    enteredPowerOff: boolean;
    outcome: Outcome | null;
}

export interface InputEvent
{
    /** Номер шага, начиная с которого действует направление */
    tick: number;
    dir: Direction;
}

export interface Sample
{
    t: number;
    x: number;
    v: number;
    f: number;
}
