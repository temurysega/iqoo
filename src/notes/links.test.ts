import { describe, expect, it } from 'vitest';
import type { Note } from '../shared/model';
import { backlinks, extractLinks, normalizeTitle, resolveLink } from './links';

const doc = (...paras: string[]) => ({ type: 'doc', content: paras.map(t => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })) });
const note = (id: string, title: string, links: string[] = []): Note => ({ id, topicIds: [], title, editorJson: doc(), blockIds: [], links, revision: 1, updatedAt: 1 });

describe('ссылки [[…]] между заметками', () =>
{
    it('находит ссылки во всех абзацах, без повторов и с нормализацией', () =>
    {
        const json = doc('Сегодня на уроке: [[Инерция]] и [[ инерция ]].', 'См. [[Урок 12 октября]], [[Ошибка модели MSE]]');
        expect(extractLinks(json)).toEqual(['инерция', 'урок 12 октября', 'ошибка модели mse']);
        expect(normalizeTitle('  Ёлка  и   ЛЁД ')).toBe('елка и лед');
    });

    it('ссылка не склеивается через границу абзаца', () =>
    {
        expect(extractLinks(doc('[[Начало', 'конец]]'))).toEqual([]);
    });

    it('сначала ищет тему, потом свою заметку, иначе предлагает создать', () =>
    {
        const notes = [note('free-1', 'Урок 12 октября')];
        expect(resolveLink('инерция', notes)).toEqual({ kind: 'topic', topicId: 'inertia' });
        expect(resolveLink('урок 12 Октября', notes)).toEqual({ kind: 'note', noteId: 'free-1' });
        expect(resolveLink('Новая тема', notes)).toEqual({ kind: 'missing', title: 'Новая тема' });
    });

    it('обратные ссылки — заметки, которые ссылаются на название', () =>
    {
        const a = note('free-a', 'Конспект урока', ['инерция']);
        const b = note('note-velocity', 'Мой конспект: Скорость', ['инерция', 'конспект урока']);
        expect(backlinks('Инерция', [a, b], null).map(n => n.id)).toEqual(['free-a', 'note-velocity']);
        expect(backlinks('Конспект урока', [a, b], 'free-a').map(n => n.id)).toEqual(['note-velocity']);
    });
});
