import { Events } from 'phaser';

// Транспорт событий между HTML (React) и сценами Phaser.
// Типизированная обёртка с отпиской — src/shared/events.ts.
export const EventBus = new Events.EventEmitter();
