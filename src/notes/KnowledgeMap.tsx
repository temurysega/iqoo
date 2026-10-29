import { Background, Connection, Controls, Edge, Handle, MarkerType, Node, NodeProps, Position, ReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useEffect, useMemo, useState } from 'react';
import { notesPush, showToast, useApp } from '../app/store';
import { deriveStatuses, TopicStatus } from '../learning/status';
import { RELATION_LABEL, RELATIONS, TOPIC_ORDER, TopicId, TOPICS } from '../learning/topics';
import { uid } from '../shared/model';
import { listEvents, listExperiments, listNotes, updateProgress } from '../storage/repo';
import { useDb } from '../ui/hooks';
import { isFreeNoteId, resolveLink } from './links';

// Карта понятий трёх предметов. Связи «связано с» и «полезно вспомнить» задаёт автор
// содержания; ученик может добавить личную связь, протянув линию между узлами.

const WIDE: Record<TopicId, { x: number; y: number }> = {
    idealization: { x: -300, y: 130 },
    inertia: { x: 0, y: 130 },
    velocity: { x: 300, y: 0 },
    force: { x: 300, y: 260 },
    acceleration: { x: 600, y: 130 },
    mass: { x: 300, y: 440 },
    rate: { x: 880, y: -40 },
    linear: { x: 880, y: 300 },
    slope: { x: 1140, y: -40 },
    intercept: { x: 1140, y: 300 },
    parallel: { x: 1400, y: 130 },
    coords: { x: 1140, y: 520 },
    dataset: { x: 250, y: 780 },
    model: { x: 560, y: 680 },
    overfit: { x: 400, y: 960 },
    loss: { x: 900, y: 800 },
    gradient: { x: 1420, y: 700 },
    lrate: { x: 1420, y: 920 }
};

// Вертикальная раскладка для телефона: узлы остаются читаемыми без масштабирования.
const TALL: Record<TopicId, { x: number; y: number }> = {
    velocity: { x: 90, y: 0 },
    inertia: { x: 0, y: 150 },
    acceleration: { x: 190, y: 150 },
    force: { x: 90, y: 300 },
    idealization: { x: 0, y: 450 },
    mass: { x: 190, y: 450 },
    rate: { x: 90, y: 640 },
    linear: { x: 0, y: 790 },
    slope: { x: 190, y: 790 },
    intercept: { x: 90, y: 940 },
    parallel: { x: 190, y: 1090 },
    coords: { x: 0, y: 1090 },
    model: { x: 90, y: 1280 },
    dataset: { x: 0, y: 1430 },
    loss: { x: 190, y: 1430 },
    overfit: { x: 0, y: 1580 },
    gradient: { x: 190, y: 1580 },
    lrate: { x: 190, y: 1730 }
};

function useNarrow (): boolean
{
    const [narrow, setNarrow] = useState(() => window.innerWidth < 640);
    useEffect(() =>
    {
        const on = () => setNarrow(window.innerWidth < 640);
        window.addEventListener('resize', on);
        return () => window.removeEventListener('resize', on);
    }, []);
    return narrow;
}

type TopicNodeData = { topicId: TopicId; status: TopicStatus };

function TopicNode ({ data }: NodeProps<Node<TopicNodeData>>)
{
    const s = data.status;
    const t = TOPICS[data.topicId];
    return (
        <div className={`kn-node ${t.subject}`}>
            <Handle type="target" position={Position.Left} />
            <b>{t.title}</b>
            <div className="kn-dots" aria-label="Наблюдаемые события">
                <span className={s.predictions > 0 ? 'on' : ''} title="прогноз записан" />
                <span className={s.experiments > 0 ? 'on' : ''} title="опыт проведён" />
                <span className={s.conclusions > 0 ? 'on' : ''} title="вывод добавлен" />
                <span className={s.transfer === 'no_hint' ? 'on' : s.transfer === 'with_hint' ? 'hint' : ''} title="новая задача" />
            </div>
            <Handle type="source" position={Position.Right} />
        </div>
    );
}

type NoteNodeData = { title: string; links: number };

/** Своя заметка на карте: пунктирная рамка, связи — ссылки [[…]] из текста. */
function NoteNode ({ data }: NodeProps<Node<NoteNodeData>>)
{
    return (
        <div className="kn-node note">
            <Handle type="target" position={Position.Left} />
            <b>✎ {data.title}</b>
            <div className="tiny muted">ссылок: {data.links}</div>
            <Handle type="source" position={Position.Right} />
        </div>
    );
}

const nodeTypes = { topic: TopicNode, note: NoteNode };

function notePosition (i: number, narrow: boolean): { x: number; y: number }
{
    return narrow
        ? { x: (i % 2) * 190, y: 1900 + Math.floor(i / 2) * 140 }
        : { x: 250 + (i % 5) * 290, y: 1150 + Math.floor(i / 5) * 120 };
}

export function KnowledgeMap ()
{
    const links = useApp(s => s.progress.personalLinks);
    const events = useDb(listEvents, [], ['events']);
    const experiments = useDb(listExperiments, [], ['experiments']);
    const statuses = useMemo(() => deriveStatuses(events ?? [], experiments ?? []), [events, experiments]);
    const narrow = useNarrow();
    const notes = useDb(listNotes, [], ['notes']);
    const freeNotes = useMemo(() => (notes ?? []).filter(n => isFreeNoteId(n.id)).sort((a, b) => a.updatedAt - b.updatedAt), [notes]);

    const nodes: Node<TopicNodeData | NoteNodeData>[] = useMemo(() => [
        ...TOPIC_ORDER.map(id => ({
            id,
            type: 'topic',
            position: (narrow ? TALL : WIDE)[id],
            data: { topicId: id, status: statuses[id] }
        })),
        ...freeNotes.map((n, i) => ({
            id: n.id,
            type: 'note',
            position: notePosition(i, narrow),
            data: { title: n.title, links: (n.links ?? []).length }
        }))
    ], [statuses, narrow, freeNotes]);

    // Ссылки [[…]] из своих заметок и из конспектов тем.
    const linkEdges: Edge[] = useMemo(() =>
    {
        const out: Edge[] = [];
        for (const n of notes ?? [])
        {
            const source = isFreeNoteId(n.id) ? n.id : n.topicIds[0];
            if (!source) continue;
            for (const title of n.links ?? [])
            {
                const t = resolveLink(title, notes ?? []);
                const target = t.kind === 'topic' ? t.topicId : t.kind === 'note' ? t.noteId : null;
                if (!target || target === source) continue;
                out.push({
                    id: `w-${source}-${target}`,
                    source,
                    target,
                    style: { stroke: '#7A8B95', strokeWidth: 1.6, strokeDasharray: '2 5' },
                    markerEnd: { type: MarkerType.ArrowClosed, color: '#7A8B95' },
                    deletable: false
                });
            }
        }
        return out;
    }, [notes]);

    const edges: Edge[] = useMemo(() => [
        ...RELATIONS.map(r => ({
            id: r.id,
            source: r.source,
            target: r.target,
            label: RELATION_LABEL[r.kind],
            // Мосты между предметами выделены золотом.
            style: { stroke: TOPICS[r.source].subject !== TOPICS[r.target].subject ? '#B8862E' : '#4A5A68', strokeWidth: TOPICS[r.source].subject !== TOPICS[r.target].subject ? 3 : 2, strokeDasharray: r.kind === 'recall' ? '6 5' : undefined },
            markerEnd: { type: MarkerType.ArrowClosed, color: TOPICS[r.source].subject !== TOPICS[r.target].subject ? '#B8862E' : '#4A5A68' },
            deletable: false
        })),
        ...links.map(l => ({
            id: l.id,
            source: l.source,
            target: l.target,
            label: l.label,
            style: { stroke: '#D5AE64', strokeWidth: 3, strokeDasharray: '4 4' },
            markerEnd: { type: MarkerType.ArrowClosed, color: '#D5AE64' },
            data: { personal: true }
        })),
        ...linkEdges
    ], [links, linkEdges]);

    const onConnect = (c: Connection) =>
    {
        if (!c.source || !c.target || c.source === c.target) return;
        // Личные связи — только между темами; заметки связываются ссылками [[…]] в тексте.
        if (isFreeNoteId(c.source) || isFreeNoteId(c.target)) return;
        void addPersonalLink(c.source as TopicId, c.target as TopicId, 'моя связь');
    };

    return (
        <div className="stack">
            <div className="graph-wrap">
                <ReactFlow
                    key={narrow ? 'tall' : 'wide'}
                    nodes={nodes}
                    edges={edges}
                    nodeTypes={nodeTypes}
                    onConnect={onConnect}
                    onNodeClick={(_, n) => (n.type === 'note' ? notesPush({ name: 'note', noteId: n.id }) : notesPush({ name: 'topic', topicId: n.id as TopicId }))}
                    onEdgeClick={(_, e) =>
                    {
                        if (e.data?.personal && window.confirm('Удалить личную связь?')) void removePersonalLink(e.id);
                    }}
                    nodesDraggable={false}
                    fitView
                    fitViewOptions={{ padding: 0.15 }}
                    minZoom={0.3}
                    proOptions={{ hideAttribution: true }}
                >
                    <Background gap={24} color="#E4E0D4" />
                    <Controls showInteractive={false} position="top-right" />
                </ReactFlow>
            </div>
            <div className="legend">
                <span><i style={{ background: '#4A5A68' }} />связано с</span>
                <span><i style={{ background: 'repeating-linear-gradient(90deg,#4A5A68 0 6px,transparent 6px 11px)' }} />полезно вспомнить</span>
                <span><i style={{ background: '#D5AE64' }} />моя связь</span>
                <span><i style={{ background: '#B8862E' }} />мост между предметами</span>
                <span><i style={{ background: 'repeating-linear-gradient(90deg,#7A8B95 0 2px,transparent 2px 7px)' }} />✎ мои заметки и ссылки [[…]]</span>
                <span>● кружки: прогноз · опыт · вывод · новая задача</span>
            </div>
            <p className="small muted">Нажми на тему, чтобы открыть её. Чтобы добавить личную связь, протяни линию от правой точки одной темы к другой (или сделай это на странице темы). Автоматической «карты причин ошибок» здесь нет: каждая связь объясняется конкретной попыткой.</p>
        </div>
    );
}

export async function addPersonalLink (source: TopicId, target: TopicId, label: string): Promise<void>
{
    let added = false;
    await updateProgress(p =>
    {
        if (!p.personalLinks.some(l => l.source === source && l.target === target))
        {
            p.personalLinks.push({ id: `p-${uid()}`, source, target, label: label.trim().slice(0, 60) || 'моя связь', createdAt: Date.now() });
            added = true;
        }
        return p;
    });
    showToast(added ? `Связь «${TOPICS[source].title} → ${TOPICS[target].title}» добавлена` : 'Такая связь уже есть');
}

export async function removePersonalLink (id: string): Promise<void>
{
    await updateProgress(p => ({ ...p, personalLinks: p.personalLinks.filter(l => l.id !== id) }));
}
