import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { Experiment, Note } from '../shared/model';
import { buildVaultZip, fileName, vaultFiles } from './obsidian';

const doc = (...paras: string[]) => ({ type: 'doc', content: paras.map(t => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })) });
const note = (id: string, title: string, text: string, topicIds: Note['topicIds'] = []): Note => ({ id, topicIds, title, editorJson: doc(text), blockIds: [], links: [], revision: 1, updatedAt: 1 });

describe('выгрузка для Obsidian', () =>
{
    const notes = [
        note('free-1', 'Урок 12/10: инерция?', 'Разобрали [[Инерция]] и [[Скорость]].'),
        note('note-inertia', 'Мой конспект: Инерция', 'Платформа едет сама.', ['inertia'])
    ];
    const exps = [{ id: 'e', taskId: 'unpowered', topicIds: ['inertia'], learnerConclusion: 'После выключения двигателя платформа едет дальше.' } as unknown as Experiment];

    it('по файлу на каждую из 18 тем, свои заметки отдельно, имена без запрещённых символов', () =>
    {
        const files = vaultFiles(notes, exps, new Date(2026, 9, 29));
        const paths = Object.keys(files);
        expect(paths.filter(p => p.includes('/Физика/') || p.includes('/Математика/') || p.includes('/Машинное обучение/'))).toHaveLength(18);
        expect(paths).toContain('Живой конспект/Мои заметки/Урок 12 10 инерция.md');
        expect(fileName('a/b:c*d?')).toBe('a b c d');
    });

    it('тема содержит теорию, связи [[…]], мой конспект и выводы; ссылки заметки сохранены', () =>
    {
        const files = vaultFiles(notes, exps, new Date(2026, 9, 29));
        const inertia = files['Живой конспект/Физика/Инерция.md'];
        expect(inertia).toContain('# Инерция');
        expect(inertia).toContain('[[Скорость]]');
        expect(inertia).toContain('Платформа едет сама.');
        expect(inertia).toContain('После выключения двигателя платформа едет дальше.');
        expect(files['Живой конспект/Мои заметки/Урок 12 10 инерция.md']).toContain('Разобрали [[Инерция]] и [[Скорость]].');
        expect(files['Живой конспект/Начало.md']).toContain('[[Урок 12 10 инерция]]');
    });

    it('архив .zip читается и содержит те же файлы', () =>
    {
        const out = unzipSync(buildVaultZip(notes, exps));
        expect(Object.keys(out).length).toBe(1 + 18 + 1);
        expect(strFromU8(out['Живой конспект/Мои заметки/Урок 12 10 инерция.md'])).toContain('[[Инерция]]');
    });
});
