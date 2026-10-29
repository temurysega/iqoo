import { lab } from '../lab/controller';
import { mathLab } from '../lab/mathController';
import { mlLab } from '../lab/mlController';
import { AnyTaskId, isMathTaskId, isMlTaskId } from '../learning/catalog';
import { openLab, setState } from './store';

/** Открыть лабораторию нужного предмета: физика — сани, математика — луч обсерватории, ML — Обучающая башня. */
export function launchTask (taskId: AnyTaskId, opts: { sourceExperimentId?: string | null } = {}): void
{
    if (isMathTaskId(taskId))
    {
        setState({ planet: 'light' });
        openLab(taskId);
        mathLab.open(taskId);
        return;
    }
    if (isMlTaskId(taskId))
    {
        setState({ planet: 'data' });
        openLab(taskId);
        mlLab.open(taskId);
        return;
    }
    setState({ planet: 'ice' });
    openLab(taskId);
    void lab.openTask(taskId, opts);
}
