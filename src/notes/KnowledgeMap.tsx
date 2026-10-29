import { BaseEdge, Connection, ConnectionMode, Edge, EdgeProps, Handle, MarkerType, Node, NodeProps, Position, ReactFlow, ReactFlowInstance } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { notesPush, showToast, useApp } from '../app/store';
import { deriveStatuses, TopicStatus } from '../learning/status';
import { SUBJECTS } from '../learning/subjects';
import { RELATION_LABEL, RELATIONS, TopicId, TOPICS, topicsOf } from '../learning/topics';
import { uid } from '../shared/model';
import { listEvents, listExperiments, listNotes, updateProgress } from '../storage/repo';
import { useDb } from '../ui/hooks';
import { SubjectTabs } from './common';
import { isFreeNoteId, resolveLink } from './links';

// Карта понятий одного предмета: темы сверху вниз в порядке изучения (номера),
// связи — дуги справа, без подписей на линиях. Наведи на тему — останутся только её связи.
// Связи с другими предметами и свои заметки — списками под картой, а не линиями через всё поле.

const ROW = 88;
const NODE_W = 260;

type TopicNodeData = { topicId: TopicId; status: TopicStatus; n: number; dim: boolean };

function TopicNode ({ data }: NodeProps<Node<TopicNodeData>>)
{
    const s = data.status;
    const t = TOPICS[data.topicId];
    return (
        <div className={`kn-node ${t.subject} ${data.dim ? 'dim' : ''}`}>
            <span className="kn-num" aria-hidden="true">{data.n}</span>
            <b>{t.title}</b>
            <span className="kn-dots" aria-label="Наблюдаемые события">
                <span className={s.predictions > 0 ? 'on' : ''} title="прогноз записан" />
                <span className={s.experiments > 0 ? 'on' : ''} title="опыт проведён" />
                <span className={s.conclusions > 0 ? 'on' : ''} title="вывод добавлен" />
                <span className={s.transfer === 'no_hint' ? 'on' : s.transfer === 'with_hint' ? 'hint' : ''} title="новая задача" />
            </span>
            {/* Обе точки справа: связи рисуются дугами по одну сторону от списка. */}
            <Handle type="source" id="out" position={Position.Right} style={{ top: '38%' }} />
            <Handle type="target" id="in" position={Position.Right} style={{ top: '62%' }} />
        </div>
    );
}

/** Насколько дуга выходит вправо: чем дальше темы друг от друга, тем шире. */
function bulgeFor (dy: number): number
{
    return 22 + dy * 0.32;
}

/** Дуга справа от списка. */
function ArcEdge ({ id, sourceX, sourceY, targetX, targetY, style, markerEnd }: EdgeProps)
{
    const bulge = bulgeFor(Math.abs(targetY - sourceY));
    const x = Math.max(sourceX, targetX) + bulge;
    return <BaseEdge id={id} path={`M ${sourceX},${sourceY} C ${x},${sourceY} ${x},${targetY} ${targetX},${targetY}`} style={style} markerEnd={markerEnd} />;
}

/** Невидимая точка справа: вписывание карты учитывает ширину дуг, а не только тем. */
function SpacerNode ()
{
    return <div className="kn-spacer" />;
}

const nodeTypes = { topic: TopicNode, spacer: SpacerNode };
const edgeTypes = { arc: ArcEdge };

const COLOR = { related: '#8A9099', recall: '#B4BAC4', mine: '#F0B419', hot: '#242933' };

export function KnowledgeMap ()
{
    const subject = useApp(s => s.subject);
    const links = useApp(s => s.progress.personalLinks);
    const events = useDb(listEvents, [], ['events']);
    const experiments = useDb(listExperiments, [], ['experiments']);
    const notes = useDb(listNotes, [], ['notes']);
    const statuses = useMemo(() => deriveStatuses(events ?? [], experiments ?? []), [events, experiments]);
    const [hover, setHover] = useState<TopicId | null>(null);
    const flow = useRef<ReactFlowInstance<Node<TopicNodeData>, Edge> | null>(null);
    const wrap = useRef<HTMLDivElement | null>(null);

    // Поворот телефона или смена ширины окна: карта заново вписывается в рамку.
    useEffect(() =>
    {
        const el = wrap.current;
        if (!el) return;
        const ro = new ResizeObserver(() => { void flow.current?.fitView({ padding: 0.08 }); });
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    const ids = topicsOf(subject);
    const inside = (id: TopicId) => ids.includes(id);

    // Только связи внутри предмета и свои связи между его темами.
    const edges: Edge[] = useMemo(() =>
    {
        const touched = (a: string, b: string) => !hover || a === hover || b === hover;
        const style = (color: string, a: string, b: string, dashed: boolean, width = 1.6) =>
        {
            const on = touched(a, b);
            return {
                stroke: hover && on ? COLOR.hot : color,
                strokeWidth: hover && on ? 2.2 : width,
                strokeDasharray: dashed ? '5 5' : undefined,
                opacity: on ? 1 : 0.15
            };
        };
        const out: Edge[] = RELATIONS.filter(r => inside(r.source) && inside(r.target)).map(r => ({
            id: r.id,
            source: r.source,
            target: r.target,
            sourceHandle: 'out',
            targetHandle: 'in',
            type: 'arc',
            style: style(r.kind === 'recall' ? COLOR.recall : COLOR.related, r.source, r.target, r.kind === 'recall'),
            markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: hover && touched(r.source, r.target) ? COLOR.hot : r.kind === 'recall' ? COLOR.recall : COLOR.related },
            deletable: false
        }));
        for (const l of links.filter(x => inside(x.source) && inside(x.target)))
        {
            out.push({
                id: l.id,
                source: l.source,
                target: l.target,
                sourceHandle: 'out',
                targetHandle: 'in',
                type: 'arc',
                style: style(COLOR.mine, l.source, l.target, false, 2.2),
                markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: COLOR.mine },
                data: { personal: true }
            });
        }
        return out;
    }, [subject, links, hover]); // eslint-disable-line react-hooks/exhaustive-deps

    const connected = useMemo(() =>
    {
        if (!hover) return null;
        const set = new Set<string>([hover]);
        for (const e of edges) if (e.source === hover || e.target === hover) { set.add(e.source); set.add(e.target); }
        return set;
    }, [edges, hover]);

    const nodes: Node<TopicNodeData>[] = useMemo(() =>
    {
        const span = Math.max(0, ...edges.map(e => Math.abs(ids.indexOf(e.target as TopicId) - ids.indexOf(e.source as TopicId)) * ROW));
        const list: Node<TopicNodeData>[] = ids.map((id, i) => ({
            id,
            type: 'topic',
            position: { x: 0, y: i * ROW },
            style: { width: NODE_W },
            data: { topicId: id, status: statuses[id], n: i + 1, dim: !!connected && !connected.has(id) }
        }));
        list.push({
            id: '__spacer',
            type: 'spacer',
            position: { x: NODE_W + bulgeFor(span) + 6, y: 0 },
            selectable: false,
            connectable: false,
            style: { width: 1, height: 1, pointerEvents: 'none' },
            data: list[0].data
        });
        return list;
    }, [ids, statuses, connected, edges]);

    // Подпись под картой: что значат связи темы под курсором.
    const hoverText = hover
        ? RELATIONS.filter(r => (r.source === hover || r.target === hover) && inside(r.source) && inside(r.target))
            .map(r => `${TOPICS[r.source].title} — ${RELATION_LABEL[r.kind]} — ${TOPICS[r.target].title}: ${r.note}`)
        : [];

    const bridges = RELATIONS.filter(r => inside(r.source) !== inside(r.target));
    const myCross = links.filter(l => inside(l.source) !== inside(l.target));
    const notesHere = (notes ?? []).filter(n => isFreeNoteId(n.id) && (n.links ?? []).some(t =>
    {
        const target = resolveLink(t, notes ?? []);
        return target.kind === 'topic' && inside(target.topicId);
    }));

    const onConnect = (c: Connection) =>
    {
        if (!c.source || !c.target || c.source === c.target) return;
        void addPersonalLink(c.source as TopicId, c.target as TopicId, 'моя связь');
    };

    return (
        <div className="stack map-page">
            <SubjectTabs />
            <div ref={wrap} className="graph-wrap" style={{ height: Math.max(380, ids.length * ROW + 40) }}>
                <ReactFlow
                    key={subject}
                    onInit={inst => { flow.current = inst; }}
                    nodes={nodes}
                    edges={edges}
                    nodeTypes={nodeTypes}
                    edgeTypes={edgeTypes}
                    connectionMode={ConnectionMode.Loose}
                    onConnect={onConnect}
                    onNodeClick={(_, n) => { if (n.type === 'topic') notesPush({ name: 'topic', topicId: n.id as TopicId }); }}
                    onNodeMouseEnter={(_, n) => { if (n.type === 'topic') setHover(n.id as TopicId); }}
                    onNodeMouseLeave={() => setHover(null)}
                    onEdgeClick={(_, e) =>
                    {
                        if (e.data?.personal && window.confirm('Удалить личную связь?')) void removePersonalLink(e.id);
                    }}
                    nodesDraggable={false}
                    panOnDrag={false}
                    zoomOnScroll={false}
                    zoomOnPinch={false}
                    zoomOnDoubleClick={false}
                    preventScrolling={false}
                    fitView
                    fitViewOptions={{ padding: 0.08 }}
                    proOptions={{ hideAttribution: true }}
                />
            </div>
            <p className="small muted map-caption" aria-live="polite">
                {hoverText.length
                    ? hoverText.join(' · ')
                    : 'Номер — порядок изучения. Сплошная дуга — «связано с», пунктир — «полезно вспомнить», жёлтая — твоя связь. Наведи на тему, чтобы увидеть только её связи; нажми — чтобы открыть.'}
            </p>

            {(bridges.length > 0 || myCross.length > 0) && (
                <section className="card stack">
                    <h3>Связи с другими предметами</h3>
                    <div className="relations">
                        {bridges.map(r =>
                        {
                            const mine = inside(r.source) ? r.source : r.target;
                            const other = mine === r.source ? r.target : r.source;
                            return (
                                <div className="relation" key={r.id}>
                                    <button className="btn small ghost" onClick={() => notesPush({ name: 'topic', topicId: mine })}>{TOPICS[mine].title}</button>
                                    <span className="kind">{RELATION_LABEL[r.kind]}</span>
                                    <button className="btn small soft" onClick={() => notesPush({ name: 'topic', topicId: other })}>{TOPICS[other].title} · {SUBJECTS[TOPICS[other].subject].title.toLowerCase()}</button>
                                    <span className="small muted">{r.note}</span>
                                </div>
                            );
                        })}
                        {myCross.map(l =>
                        {
                            const mine = inside(l.source) ? l.source : l.target;
                            const other = mine === l.source ? l.target : l.source;
                            return (
                                <div className="relation" key={l.id}>
                                    <button className="btn small ghost" onClick={() => notesPush({ name: 'topic', topicId: mine })}>{TOPICS[mine].title}</button>
                                    <span className="kind">моя связь</span>
                                    <button className="btn small soft" onClick={() => notesPush({ name: 'topic', topicId: other })}>{TOPICS[other].title} · {SUBJECTS[TOPICS[other].subject].title.toLowerCase()}</button>
                                    <span className="small muted">{l.label}</span>
                                </div>
                            );
                        })}
                    </div>
                </section>
            )}

            {notesHere.length > 0 && (
                <section className="card stack">
                    <h3>Мои заметки по этим темам</h3>
                    <div className="relations">
                        {notesHere.map(n => (
                            <div className="relation" key={n.id}>
                                <button className="btn small soft" onClick={() => notesPush({ name: 'note', noteId: n.id })}>{n.title}</button>
                                <span className="small muted">ссылок: {(n.links ?? []).length}</span>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            <p className="tiny">Свою связь между темами можно протянуть от точки справа у одной темы к другой или добавить на странице темы. Автоматической «карты причин ошибок» здесь нет: каждая связь объясняется конкретной попыткой.</p>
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
