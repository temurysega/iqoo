import { DependencyList, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { lab, LabSnapshot } from '../lab/controller';
import type { DataStore } from '../storage/db';
import { subscribe } from '../storage/repo';

/** Асинхронный запрос к хранилищу; перезапускается после записи в указанные хранилища. */
export function useDb<T> (query: () => Promise<T>, deps: DependencyList, stores?: DataStore[]): T | undefined
{
    const [data, setData] = useState<T | undefined>(undefined);
    const [tick, setTick] = useState(0);
    const queryRef = useRef(query);
    queryRef.current = query;

    useEffect(() => subscribe(changed =>
    {
        if (!stores || changed.some(s => stores.includes(s))) setTick(t => t + 1);
    }), [stores?.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() =>
    {
        let alive = true;
        queryRef.current().then(v => { if (alive) setData(v); }).catch(err => console.error(err));
        return () => { alive = false; };
    }, [...deps, tick]); // eslint-disable-line react-hooks/exhaustive-deps

    return data;
}

export function useLab (): LabSnapshot
{
    return useSyncExternalStore(lab.subscribe, lab.getSnapshot, lab.getSnapshot);
}

export function formatDate (ts: number): string
{
    return new Date(ts).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function num (n: number, digits = 2): string
{
    return n.toFixed(digits).replace('.', ',').replace(/^-0,0+$/, '0,00');
}
