import React, { useRef, useState } from 'react';
import {
  Key,
  Lock,
  Unlock,
  ChevronUp,
  ChevronDown,
  Plus,
  ZoomIn,
  ZoomOut,
  Undo2,
  Redo2,
  Table2,
  SquareDashed,
  StickyNote,
  LayoutGrid,
  Sun,
  Moon,
  PanelLeft,
  Maximize2,
  Link2,
} from 'lucide-react';
import { useDiagramStore } from '../store/useDiagramStore';
import { SIZED_TYPES } from '../utils/sqlGenerator';
import { RelationshipModal } from './RelationshipModal';
import { ColumnEditModal } from './ColumnEditModal';
import type { AnchorPoint, AnchorSide, Table } from '../types/schema';
import type { PeerInfo, RemoteCursor } from '../hooks/useCollaboration';

const TABLE_WIDTH = 272;
const HEADER_HEIGHT = 44;
const ROW_HEIGHT = 27;

function getTableHeight(table: Table): number {
  if (table.collapsed) return HEADER_HEIGHT;
  const rows = Math.max(1, table.columns.length);
  return HEADER_HEIGHT + rows * ROW_HEIGHT;
}

function getSmartSides(pTable: Table, fTable: Table): {
  startSide: AnchorSide;
  endSide: AnchorSide;
} {
  const pCx = pTable.x + TABLE_WIDTH / 2;
  const pCy = pTable.y + getTableHeight(pTable) / 2;
  const fCx = fTable.x + TABLE_WIDTH / 2;
  const fCy = fTable.y + getTableHeight(fTable) / 2;

  const dx = fCx - pCx;
  const dy = fCy - pCy;

  // Si están mayormente alineadas verticalmente (una arriba de la otra), usar top/bottom
  if (Math.abs(dy) > Math.abs(dx) * 1.15 && Math.abs(dx) < TABLE_WIDTH * 0.9) {
    return dy >= 0
      ? { startSide: 'bottom', endSide: 'top' }
      : { startSide: 'top', endSide: 'bottom' };
  }

  return dx >= 0
    ? { startSide: 'right', endSide: 'left' }
    : { startSide: 'left', endSide: 'right' };
}

function getTableAnchor(
  table: Table,
  colId: string,
  anchor: AnchorPoint | undefined,
  fallbackSide: AnchorSide
): { x: number; y: number; side: AnchorSide } {
  const h = getTableHeight(table);
  if (anchor) {
    const t = Math.min(0.95, Math.max(0.05, anchor.offset));
    switch (anchor.side) {
      case 'top':
        return { x: table.x + TABLE_WIDTH * t, y: table.y, side: 'top' };
      case 'bottom':
        return { x: table.x + TABLE_WIDTH * t, y: table.y + h, side: 'bottom' };
      case 'left':
        return { x: table.x, y: table.y + h * t, side: 'left' };
      case 'right':
        return { x: table.x + TABLE_WIDTH, y: table.y + h * t, side: 'right' };
    }
  }

  if (fallbackSide === 'top') {
    return { x: table.x + TABLE_WIDTH / 2, y: table.y, side: 'top' };
  }
  if (fallbackSide === 'bottom') {
    return { x: table.x + TABLE_WIDTH / 2, y: table.y + h, side: 'bottom' };
  }

  const idx = table.columns.findIndex((c) => c.id === colId);
  const yOffset = table.collapsed
    ? HEADER_HEIGHT / 2
    : HEADER_HEIGHT + (idx >= 0 ? idx * ROW_HEIGHT + ROW_HEIGHT / 2 : 14);
  return {
    x: fallbackSide === 'left' ? table.x : table.x + TABLE_WIDTH,
    y: table.y + yOffset,
    side: fallbackSide,
  };
}

function projectToTablePerimeter(table: Table, wx: number, wy: number): AnchorPoint {
  const h = getTableHeight(table);
  const left = table.x;
  const right = table.x + TABLE_WIDTH;
  const top = table.y;
  const bottom = table.y + h;

  const clampedX = Math.min(right, Math.max(left, wx));
  const clampedY = Math.min(bottom, Math.max(top, wy));

  const dTop = Math.abs(wy - top);
  const dBottom = Math.abs(wy - bottom);
  const dLeft = Math.abs(wx - left);
  const dRight = Math.abs(wx - right);

  const minD = Math.min(dTop, dBottom, dLeft, dRight);
  if (minD === dTop) {
    return { side: 'top', offset: Math.min(0.95, Math.max(0.05, (clampedX - left) / TABLE_WIDTH)) };
  }
  if (minD === dBottom) {
    return { side: 'bottom', offset: Math.min(0.95, Math.max(0.05, (clampedX - left) / TABLE_WIDTH)) };
  }
  if (minD === dLeft) {
    return { side: 'left', offset: Math.min(0.95, Math.max(0.05, (clampedY - top) / h)) };
  }
  return { side: 'right', offset: Math.min(0.95, Math.max(0.05, (clampedY - top) / h)) };
}

function buildOrthogonalPath(
  start: { x: number; y: number; side: AnchorSide },
  end: { x: number; y: number; side: AnchorSide },
  offset?: { x: number; y: number },
  laneShift = 0
): { d: string; midX: number; midY: number } {
  const ox = offset?.x ?? 0;
  const oy = offset?.y ?? 0;
  const stub = 26 + Math.abs(laneShift) * 0.4;

  const sHoriz = start.side === 'left' || start.side === 'right';
  const eHoriz = end.side === 'left' || end.side === 'right';

  const sx1 =
    start.side === 'right'
      ? start.x + stub
      : start.side === 'left'
        ? start.x - stub
        : start.x;
  const sy1 =
    start.side === 'bottom'
      ? start.y + stub
      : start.side === 'top'
        ? start.y - stub
        : start.y;

  const ex1 =
    end.side === 'right'
      ? end.x + stub
      : end.side === 'left'
        ? end.x - stub
        : end.x;
  const ey1 =
    end.side === 'bottom'
      ? end.y + stub
      : end.side === 'top'
        ? end.y - stub
        : end.y;

  if (sHoriz && eHoriz) {
    // Si salen y entran enfrentadas (ej. right -> left con destino a la derecha), Z directa sin nudos
    const facingRight = start.side === 'right' && end.side === 'left' && end.x > start.x + 4;
    const facingLeft = start.side === 'left' && end.side === 'right' && end.x < start.x - 4;

    if (facingRight || facingLeft) {
      const gap = Math.abs(end.x - start.x);
      const safeShift = gap > 30 ? laneShift : 0;
      if (Math.abs(oy) >= 4) {
        const channelY = (start.y + end.y) / 2 + oy;
        const sOut = start.side === 'right' ? start.x + 22 : start.x - 22;
        const eIn = end.side === 'left' ? end.x - 22 : end.x + 22;
        const d = `M ${start.x} ${start.y} L ${sOut} ${start.y} L ${sOut} ${channelY} L ${eIn} ${channelY} L ${eIn} ${end.y} L ${end.x} ${end.y}`;
        return { d, midX: (sOut + eIn) / 2, midY: channelY };
      }
      const midX = (start.x + end.x) / 2 + ox + safeShift;
      const midY = (start.y + end.y) / 2;
      const d = `M ${start.x} ${start.y} L ${midX} ${start.y} L ${midX} ${end.y} L ${end.x} ${end.y}`;
      return { d, midX, midY };
    }

    // Mismo lado o hacia atrás: rodear limpio por arriba/abajo o por fuera
    if (start.side === end.side) {
      const outX =
        start.side === 'right'
          ? Math.max(sx1, ex1) + ox + laneShift
          : Math.min(sx1, ex1) + ox + laneShift;
      const d = `M ${start.x} ${start.y} L ${outX} ${start.y} L ${outX} ${end.y} L ${end.x} ${end.y}`;
      return { d, midX: outX, midY: (start.y + end.y) / 2 };
    }

    const detourY = Math.min(start.y, end.y) - 54 - Math.abs(laneShift) + oy;
    const d = `M ${start.x} ${start.y} L ${sx1} ${start.y} L ${sx1} ${detourY} L ${ex1} ${detourY} L ${ex1} ${end.y} L ${end.x} ${end.y}`;
    return { d, midX: (sx1 + ex1) / 2, midY: detourY };
  }

  if (!sHoriz && !eHoriz) {
    const facingDown = start.side === 'bottom' && end.side === 'top' && end.y > start.y + 4;
    const facingUp = start.side === 'top' && end.side === 'bottom' && end.y < start.y - 4;

    if (facingDown || facingUp) {
      const gap = Math.abs(end.y - start.y);
      const safeShift = gap > 30 ? laneShift : 0;
      if (Math.abs(ox) >= 4) {
        const channelX = (start.x + end.x) / 2 + ox;
        const sOut = start.side === 'bottom' ? start.y + 22 : start.y - 22;
        const eIn = end.side === 'top' ? end.y - 22 : end.y + 22;
        const d = `M ${start.x} ${start.y} L ${start.x} ${sOut} L ${channelX} ${sOut} L ${channelX} ${eIn} L ${end.x} ${eIn} L ${end.x} ${end.y}`;
        return { d, midX: channelX, midY: (sOut + eIn) / 2 };
      }
      const midY = (start.y + end.y) / 2 + oy + safeShift;
      const midX = (start.x + end.x) / 2;
      const d = `M ${start.x} ${start.y} L ${start.x} ${midY} L ${end.x} ${midY} L ${end.x} ${end.y}`;
      return { d, midX, midY };
    }

    if (start.side === end.side) {
      const outY =
        start.side === 'bottom'
          ? Math.max(sy1, ey1) + oy + laneShift
          : Math.min(sy1, ey1) + oy + laneShift;
      const d = `M ${start.x} ${start.y} L ${start.x} ${outY} L ${end.x} ${outY} L ${end.x} ${end.y}`;
      return { d, midX: (start.x + end.x) / 2, midY: outY };
    }

    const detourX = Math.min(start.x, end.x) - 54 - Math.abs(laneShift) + ox;
    const d = `M ${start.x} ${start.y} L ${start.x} ${sy1} L ${detourX} ${sy1} L ${detourX} ${ey1} L ${end.x} ${ey1} L ${end.x} ${end.y}`;
    return { d, midX: detourX, midY: (sy1 + ey1) / 2 };
  }

  if (sHoriz && !eHoriz) {
    const isTop = end.side === 'top';
    const onGoodSide = isTop ? start.y <= ey1 : start.y >= ey1;

    if (onGoodSide && ox === 0 && oy === 0) {
      // L limpia sin pasar por encima ni cruzar la tabla
      const d = `M ${start.x} ${start.y} L ${end.x} ${start.y} L ${end.x} ${end.y}`;
      return { d, midX: (start.x + end.x) / 2, midY: start.y };
    }

    // Si el origen está del lado opuesto (ej. más abajo que el borde 'top'), rodea por fuera hasta ey1
    const turnX =
      (start.side === 'right' && end.x > start.x) || (start.side === 'left' && end.x < start.x)
        ? (start.x + sx1) / 2 + ox
        : sx1 + ox;
    const turnY = ey1 + oy;
    const d = `M ${start.x} ${start.y} L ${turnX} ${start.y} L ${turnX} ${turnY} L ${end.x} ${turnY} L ${end.x} ${end.y}`;
    return { d, midX: (turnX + end.x) / 2, midY: turnY };
  }

  // !sHoriz && eHoriz
  const isLeft = end.side === 'left';
  const onGoodSide = isLeft ? start.x <= ex1 : start.x >= ex1;

  if (onGoodSide && ox === 0 && oy === 0) {
    const d = `M ${start.x} ${start.y} L ${start.x} ${end.y} L ${end.x} ${end.y}`;
    return { d, midX: start.x, midY: (start.y + end.y) / 2 };
  }

  const turnY =
    (start.side === 'bottom' && end.y > start.y) || (start.side === 'top' && end.y < start.y)
      ? (start.y + sy1) / 2 + oy
      : sy1 + oy;
  const turnX = ex1 + ox;
  const d = `M ${start.x} ${start.y} L ${start.x} ${turnY} L ${turnX} ${turnY} L ${turnX} ${end.y} L ${end.x} ${end.y}`;
  return { d, midX: turnX, midY: (turnY + end.y) / 2 };
}

interface CanvasProps {
  onOpenExportSql: () => void;
  remoteCursors?: RemoteCursor[];
  remotePeers?: PeerInfo[];
  myUserId?: string;
  onCursorMove?: (x: number, y: number) => void;
}

export const Canvas: React.FC<CanvasProps> = ({
  onOpenExportSql,
  remoteCursors = [],
  remotePeers = [],
  myUserId,
  onCursorMove,
}) => {
  const {
    schema,
    theme,
    toggleTheme,
    zoom,
    setZoom,
    panX,
    panY,
    setPan,
    resetView,
    showGrid,
    showCardinality,
    showDatatypes,
    selectedTableId,
    setSelectedTableId,
    selectedRelId,
    setSelectedRelId,
    setSidebarTab,
    sidebarOpen,
    setSidebarOpen,
    propertiesOpen,
    setPropertiesOpen,
    moveTable,
    updateTable,
    addTable,
    addArea,
    updateArea,
    addNote,
    updateNote,
    addRelationship,
    updateRelationship,
    autoArrange,
    undo,
    redo,
    past,
    future,
  } = useDiagramStore();

  const containerRef = useRef<HTMLDivElement>(null);

  const [dragState, setDragState] = useState<
    | { type: 'pan'; startX: number; startY: number; origPanX: number; origPanY: number }
    | { type: 'table'; id: string; startX: number; startY: number; origX: number; origY: number }
    | { type: 'note'; id: string; startX: number; startY: number; origX: number; origY: number }
    | { type: 'area'; id: string; startX: number; startY: number; origX: number; origY: number }
    | {
        type: 'connect';
        fromTableId: string;
        fromColId: string;
        startX: number;
        startY: number;
        currX: number;
        currY: number;
      }
    | {
        type: 'connectTable';
        fromTableId: string;
        startX: number;
        startY: number;
        currX: number;
        currY: number;
      }
    | {
        type: 'relHandle';
        relId: string;
        startX: number;
        startY: number;
        origOx: number;
        origOy: number;
      }
    | {
        type: 'relEndpoint';
        relId: string;
        end: 'start' | 'end';
        tableId: string;
      }
    | null
  >(null);

  const [pendingRel, setPendingRel] = useState<{
    fromTableId: string;
    toTableId: string;
    editingRelId?: string;
  } | null>(null);
  const [editingCol, setEditingCol] = useState<{
    tableId: string;
    colId: string;
  } | null>(null);
  const [hoveredTableId, setHoveredTableId] = useState<string | null>(null);

  const toWorld = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - panX) / zoom,
      y: (clientY - rect.top - panY) / zoom,
    };
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setZoom(Number((zoom + delta).toFixed(2)));
    } else {
      setPan(panX - e.deltaX, panY - e.deltaY);
    }
  };

  const handleMouseDownCanvas = (e: React.MouseEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    setSelectedRelId(null);
    setDragState({
      type: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      origPanX: panX,
      origPanY: panY,
    });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (onCursorMove) {
      const pt = toWorld(e.clientX, e.clientY);
      onCursorMove(pt.x, pt.y);
    }
    if (!dragState) return;
    if (dragState.type === 'pan') {
      setPan(
        dragState.origPanX + (e.clientX - dragState.startX),
        dragState.origPanY + (e.clientY - dragState.startY)
      );
    } else if (dragState.type === 'table') {
      const dx = (e.clientX - dragState.startX) / zoom;
      const dy = (e.clientY - dragState.startY) / zoom;
      moveTable(dragState.id, dragState.origX + dx, dragState.origY + dy);
    } else if (dragState.type === 'note') {
      const dx = (e.clientX - dragState.startX) / zoom;
      const dy = (e.clientY - dragState.startY) / zoom;
      updateNote(
        dragState.id,
        { x: dragState.origX + dx, y: dragState.origY + dy },
        false
      );
    } else if (dragState.type === 'area') {
      const dx = (e.clientX - dragState.startX) / zoom;
      const dy = (e.clientY - dragState.startY) / zoom;
      updateArea(
        dragState.id,
        { x: dragState.origX + dx, y: dragState.origY + dy },
        false
      );
    } else if (dragState.type === 'relHandle') {
      const dx = (e.clientX - dragState.startX) / zoom;
      const dy = (e.clientY - dragState.startY) / zoom;
      updateRelationship(
        dragState.relId,
        {
          controlOffset: {
            x: dragState.origOx + dx,
            y: dragState.origOy + dy,
          },
        },
        false
      );
    } else if (dragState.type === 'relEndpoint') {
      const table = schema.tables.find((t) => t.id === dragState.tableId);
      if (!table) return;
      const pt = toWorld(e.clientX, e.clientY);
      const anchor = projectToTablePerimeter(table, pt.x, pt.y);
      updateRelationship(
        dragState.relId,
        dragState.end === 'start'
          ? { startAnchor: anchor }
          : { endAnchor: anchor },
        false
      );
    } else if (dragState.type === 'connect' || dragState.type === 'connectTable') {
      const pt = toWorld(e.clientX, e.clientY);
      setDragState({ ...dragState, currX: pt.x, currY: pt.y });
      if (dragState.type === 'connectTable') {
        const target = document.elementFromPoint(e.clientX, e.clientY);
        const cardEl = target?.closest('[data-table-card-id]') as HTMLElement | null;
        const targetId = cardEl?.dataset.tableCardId || null;
        setHoveredTableId(targetId && targetId !== dragState.fromTableId ? targetId : null);
      }
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (dragState?.type === 'connect') {
      const target = document.elementFromPoint(e.clientX, e.clientY);
      const colEl = target?.closest('[data-col-id]') as HTMLElement | null;
      if (colEl) {
        const toTableId = colEl.dataset.tableId;
        const toColId = colEl.dataset.colId;
        if (toTableId && toColId) {
          addRelationship(
            dragState.fromTableId,
            dragState.fromColId,
            toTableId,
            toColId
          );
        }
      }
    } else if (dragState?.type === 'connectTable') {
      const target = document.elementFromPoint(e.clientX, e.clientY);
      const cardEl = target?.closest('[data-table-card-id]') as HTMLElement | null;
      const toTableId = cardEl?.dataset.tableCardId;
      if (toTableId && toTableId !== dragState.fromTableId) {
        setPendingRel({ fromTableId: dragState.fromTableId, toTableId });
      }
    }
    setHoveredTableId(null);
    setDragState(null);
  };

  const visibleTables = schema.tables.filter((t) => t.visible !== false);

  return (
    <main
      ref={containerRef}
      onWheel={handleWheel}
      onMouseDown={handleMouseDownCanvas}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      className={`relative flex-1 h-full overflow-hidden select-none ${
        dragState?.type === 'pan' ? 'cursor-grabbing' : 'cursor-default'
      } bg-white dark:bg-slate-950`}
      style={
        showGrid
          ? {
              backgroundImage:
                theme === 'dark'
                  ? 'linear-gradient(to right, rgba(148,163,184,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.07) 1px, transparent 1px)'
                  : 'linear-gradient(to right, rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.14) 1px, transparent 1px)',
              backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
              backgroundPosition: `${panX}px ${panY}px`,
            }
          : undefined
      }
    >
      {/* Barra de pestaña del diagrama estilo Enterprise Architect */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute top-0 left-0 right-0 h-7 bg-slate-100 dark:bg-slate-900 border-b border-slate-300 dark:border-slate-800 px-2 flex items-center justify-between z-20 select-none"
      >
        <div className="flex items-center gap-1 h-full">
          <div className="h-full px-3 bg-white dark:bg-slate-950 border-x border-t border-slate-300 dark:border-slate-700 flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100">
            <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400">
              erd
            </span>
            <span>[{schema.dialect}] {schema.name}</span>
          </div>
        </div>
        <button
          onClick={() => setPropertiesOpen(!propertiesOpen)}
          className="text-[11px] text-slate-600 dark:text-slate-300 hover:text-blue-600 px-2 py-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
        >
          {propertiesOpen ? 'Ocultar Properties' : 'Mostrar Properties'}
        </button>
      </div>
      {/* Mundo transformado */}
      <div
        className="absolute inset-0 origin-top-left pointer-events-none"
        style={{
          transform: `translate(${panX}px, ${panY}px) scale(${zoom})`,
        }}
      >
        {/* 1. Áreas de dominio */}
        {schema.areas
          .filter((a) => a.visible !== false)
          .map((area) => (
            <div
              key={area.id}
              onMouseDown={(e) => {
                e.stopPropagation();
                setDragState({
                  type: 'area',
                  id: area.id,
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: area.x,
                  origY: area.y,
                });
              }}
              style={{
                left: area.x,
                top: area.y,
                width: area.width,
                height: area.height,
                borderColor: area.color,
                backgroundColor: `${area.color}10`,
              }}
              className="absolute rounded border border-dashed pointer-events-auto cursor-move"
            >
              <div
                style={{ backgroundColor: area.color }}
                className="inline-block px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white rounded-br"
              >
                {area.name}
              </div>
            </div>
          ))}

        {/* 2. Capa SVG de Relaciones (Ortogonales estilo Enterprise Architect) */}
        <svg
          className="overflow-visible absolute top-0 left-0 w-1 h-1 pointer-events-none"
          style={{ zIndex: 5 }}
        >
          {schema.relationships.map((rel, relIndex) => {
            const pTable = visibleTables.find((t) => t.id === rel.primaryTableId);
            const fTable = visibleTables.find((t) => t.id === rel.foreignTableId);
            if (!pTable || !fTable) return null;

            const { startSide, endSide } = getSmartSides(pTable, fTable);
            const start = getTableAnchor(
              pTable,
              rel.primaryColumnId,
              rel.startAnchor,
              startSide
            );
            const end = getTableAnchor(
              fTable,
              rel.foreignColumnId,
              rel.endAnchor,
              endSide
            );

            // Separar carriles si hay varias relaciones compartiendo tablas para que no se pisen
            const siblings = schema.relationships.filter(
              (r) =>
                (r.primaryTableId === rel.primaryTableId &&
                  r.foreignTableId === rel.foreignTableId) ||
                (r.primaryTableId === rel.foreignTableId &&
                  r.foreignTableId === rel.primaryTableId) ||
                r.foreignTableId === rel.foreignTableId
            );
            const laneIdx = siblings.findIndex((r) => r.id === rel.id);
            const laneShift =
              siblings.length > 1
                ? (laneIdx - (siblings.length - 1) / 2) * 16
                : ((relIndex % 3) - 1) * 6;

            const { d: pathD, midX, midY } = buildOrthogonalPath(
              start,
              end,
              rel.controlOffset,
              laneShift
            );

            const isSelected = selectedRelId === rel.id;
            const strokeColor = isSelected ? '#2563eb' : rel.color || '#475569';

            const leftLabel = rel.cardinality === 'many_to_one' ? '0..*' : '1';
            const rightLabel =
              rel.cardinality === 'one_to_one'
                ? '1'
                : rel.cardinality === 'one_to_many'
                  ? '0..*'
                  : '1';

            const badgeOffset = (side: AnchorSide) => {
              if (side === 'right') return { dx: 16, dy: -12 };
              if (side === 'left') return { dx: -16, dy: -12 };
              if (side === 'top') return { dx: 14, dy: -14 };
              return { dx: 14, dy: 14 };
            };
            const bStart = badgeOffset(start.side);
            const bEnd = badgeOffset(end.side);

            return (
              <g
                key={rel.id}
                className="pointer-events-auto cursor-move"
                onMouseDown={(e) => {
                  e.stopPropagation();
                  setSelectedRelId(rel.id);
                  setSidebarTab('relationships');
                  setDragState({
                    type: 'relHandle',
                    relId: rel.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origOx: rel.controlOffset?.x ?? 0,
                    origOy: rel.controlOffset?.y ?? 0,
                  });
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setPendingRel({
                    fromTableId: rel.primaryTableId,
                    toTableId: rel.foreignTableId,
                    editingRelId: rel.id,
                  });
                }}
              >
                <path d={pathD} fill="none" stroke="transparent" strokeWidth={14} />
                <path
                  d={pathD}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isSelected ? 2.5 : 1.75}
                  strokeLinejoin="round"
                />

                {showCardinality && (
                  <>
                    <g
                      transform={`translate(${start.x + bStart.dx}, ${start.y + bStart.dy})`}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setSelectedRelId(rel.id);
                        setSidebarTab('relationships');
                        setDragState({
                          type: 'relEndpoint',
                          relId: rel.id,
                          end: 'start',
                          tableId: pTable.id,
                        });
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        updateRelationship(rel.id, { startAnchor: undefined });
                      }}
                      className="cursor-grab active:cursor-grabbing"
                    >
                      <title>Arrastra este cuadradito por los bordes de la tabla para acomodar de dónde parte (doble clic resetea)</title>
                      <rect
                        x={-13}
                        y={-9}
                        width={26}
                        height={18}
                        rx={3}
                        fill={theme === 'dark' ? '#0f172a' : '#fdf8ee'}
                        stroke={isSelected ? '#10b981' : strokeColor}
                        strokeWidth={isSelected ? 1.6 : 1}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={9.5}
                        fontWeight={700}
                        fill={strokeColor}
                      >
                        {leftLabel}
                      </text>
                    </g>
                    <g
                      transform={`translate(${end.x + bEnd.dx}, ${end.y + bEnd.dy})`}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setSelectedRelId(rel.id);
                        setSidebarTab('relationships');
                        setDragState({
                          type: 'relEndpoint',
                          relId: rel.id,
                          end: 'end',
                          tableId: fTable.id,
                        });
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        updateRelationship(rel.id, { endAnchor: undefined });
                      }}
                      className="cursor-grab active:cursor-grabbing"
                    >
                      <title>Arrastra este cuadradito por los bordes de la tabla para acomodar a dónde llega (doble clic resetea)</title>
                      <rect
                        x={-13}
                        y={-9}
                        width={26}
                        height={18}
                        rx={3}
                        fill={theme === 'dark' ? '#0f172a' : '#fdf8ee'}
                        stroke={isSelected ? '#f59e0b' : strokeColor}
                        strokeWidth={isSelected ? 1.6 : 1}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={9.5}
                        fontWeight={700}
                        fill={strokeColor}
                      >
                        {rightLabel}
                      </text>
                    </g>
                  </>
                )}

                {/* Tiradores cuando la relación está seleccionada */}
                {isSelected && (
                  <>
                    {/* Tirador de inicio (deslizable por los 4 bordes de Tabla Origen) */}
                    <g
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setDragState({
                          type: 'relEndpoint',
                          relId: rel.id,
                          end: 'start',
                          tableId: pTable.id,
                        });
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        updateRelationship(rel.id, { startAnchor: undefined });
                      }}
                      className="cursor-grab active:cursor-grabbing"
                    >
                      <title>Arrastra por los bordes de la tabla para mover el origen (doble clic resetea)</title>
                      <rect
                        x={start.x - 5}
                        y={start.y - 5}
                        width={10}
                        height={10}
                        rx={2}
                        fill="#10b981"
                        stroke="#ffffff"
                        strokeWidth={1.8}
                      />
                    </g>

                    {/* Tirador de fin (deslizable por los 4 bordes de Tabla Destino) */}
                    <g
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setDragState({
                          type: 'relEndpoint',
                          relId: rel.id,
                          end: 'end',
                          tableId: fTable.id,
                        });
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        updateRelationship(rel.id, { endAnchor: undefined });
                      }}
                      className="cursor-grab active:cursor-grabbing"
                    >
                      <title>Arrastra por los bordes de la tabla para mover la llegada (doble clic resetea)</title>
                      <rect
                        x={end.x - 5}
                        y={end.y - 5}
                        width={10}
                        height={10}
                        rx={2}
                        fill="#f59e0b"
                        stroke="#ffffff"
                        strokeWidth={1.8}
                      />
                    </g>

                    {/* Tirador central para mover el segmento medio */}
                    <g
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setDragState({
                          type: 'relHandle',
                          relId: rel.id,
                          startX: e.clientX,
                          startY: e.clientY,
                          origOx: rel.controlOffset?.x ?? 0,
                          origOy: rel.controlOffset?.y ?? 0,
                        });
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        updateRelationship(rel.id, { controlOffset: { x: 0, y: 0 } });
                      }}
                      className="cursor-move"
                    >
                      <title>Arrastra para mover la línea (doble clic centra)</title>
                      <circle
                        cx={midX}
                        cy={midY}
                        r={6}
                        fill="#2563eb"
                        stroke="#ffffff"
                        strokeWidth={1.8}
                      />
                    </g>
                  </>
                )}
              </g>
            );
          })}

          {/* Línea de conexión en vivo */}
          {(dragState?.type === 'connect' || dragState?.type === 'connectTable') && (
            <line
              x1={dragState.startX}
              y1={dragState.startY}
              x2={dragState.currX}
              y2={dragState.currY}
              stroke="#2563eb"
              strokeWidth={2}
              strokeDasharray="5 4"
            />
          )}
        </svg>

        {/* 3. Tablas estilo Enterprise Architect («table») */}
        {visibleTables.map((table) => {
          const isSelected = selectedTableId === table.id;
          const isDropTarget = hoveredTableId === table.id;
          const remoteEditors = remotePeers.filter(
            (p) => p.userId !== myUserId && p.selectedTableId === table.id
          );
          const remoteColor = remoteEditors[0]?.color;
          return (
            <div
              key={table.id}
              data-table-card-id={table.id}
              onMouseDown={(e) => {
                e.stopPropagation();
                setSelectedTableId(table.id);
                setSidebarTab('tables');
              }}
              style={{
                left: table.x,
                top: table.y,
                width: TABLE_WIDTH,
                zIndex: isSelected ? 20 : 10,
                boxShadow: remoteColor ? `0 0 0 2px ${remoteColor}` : undefined,
              }}
              className={`absolute rounded-sm shadow-sm border bg-[#fdf8ee] dark:bg-slate-900 pointer-events-auto transition-shadow ${
                isDropTarget
                  ? 'border-blue-600 ring-4 ring-blue-500/35 shadow-lg'
                  : isSelected
                    ? 'border-blue-600 ring-2 ring-blue-500/25 shadow-md'
                    : 'border-[#b9ab96] dark:border-slate-700'
              }`}
            >
              {/* Etiqueta de compañero editando esta tabla */}
              {remoteEditors.length > 0 && (
                <div className="absolute -top-5 left-0 flex items-center gap-1 pointer-events-none">
                  {remoteEditors.map((ed) => (
                    <span
                      key={ed.userId}
                      style={{ backgroundColor: ed.color }}
                      className="px-1.5 py-0.5 rounded text-[9px] font-bold text-white shadow-xs"
                    >
                      {ed.name}
                    </span>
                  ))}
                </div>
              )}
              {/* Botón + arrastrable para crear relación con otra tabla */}
              <button
                type="button"
                onMouseDown={(e) => {
                  e.stopPropagation();
                  const startX = table.x + TABLE_WIDTH + 10;
                  const startY = table.y + HEADER_HEIGHT / 2;
                  setDragState({
                    type: 'connectTable',
                    fromTableId: table.id,
                    startX,
                    startY,
                    currX: startX,
                    currY: startY,
                  });
                }}
                title="Arrastra este + hacia otra tabla para crear una relación"
                className="absolute -right-3 top-3 w-5 h-5 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow border border-white dark:border-slate-900 flex items-center justify-center cursor-crosshair z-30 transition-transform hover:scale-110"
              >
                <Plus className="w-3 h-3" />
              </button>

              {/* Cabecera UML / EA */}
              <div
                style={{ borderTopColor: table.color }}
                onMouseDown={(e) => {
                  if (table.locked) return;
                  e.stopPropagation();
                  setSelectedTableId(table.id);
                  setDragState({
                    type: 'table',
                    id: table.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: table.x,
                    origY: table.y,
                  });
                }}
                className={`h-11 px-2.5 border-t-[3px] border-b border-[#d4c8b4] dark:border-slate-700 bg-[#f6ecd9] dark:bg-slate-800/90 flex items-center justify-between ${
                  table.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
                }`}
              >
                <div className="min-w-0 flex-1 text-center leading-tight px-2">
                  <div className="text-[9px] font-mono text-slate-600 dark:text-slate-400">
                    «table»
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {table.name || 'sin_nombre'}
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => updateTable(table.id, { locked: !table.locked })}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    title={table.locked ? 'Desbloquear posición' : 'Bloquear posición'}
                  >
                    {table.locked ? (
                      <Lock className="w-3 h-3 text-amber-500" />
                    ) : (
                      <Unlock className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => updateTable(table.id, { collapsed: !table.collapsed })}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    title={table.collapsed ? 'Expandir' : 'Colapsar'}
                  >
                    {table.collapsed ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Columnas */}
              {!table.collapsed && (
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {table.columns.map((col) => {
                    const isFk = schema.relationships.some(
                      (r) => r.foreignTableId === table.id && r.foreignColumnId === col.id
                    );
                    const typeDisplay =
                      col.size && SIZED_TYPES.has(col.type.toUpperCase())
                        ? `${col.type}(${col.size})`
                        : col.type;

                    const startPortDrag = (side: 'left' | 'right', e: React.MouseEvent) => {
                      e.stopPropagation();
                      const anchor = getTableAnchor(table, col.id, undefined, side);
                      setDragState({
                        type: 'connect',
                        fromTableId: table.id,
                        fromColId: col.id,
                        startX: anchor.x,
                        startY: anchor.y,
                        currX: anchor.x,
                        currY: anchor.y,
                      });
                    };

                    return (
                      <div
                        key={col.id}
                        data-table-id={table.id}
                        data-col-id={col.id}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setEditingCol({ tableId: table.id, colId: col.id });
                        }}
                        style={{ height: ROW_HEIGHT }}
                        title="Doble clic para editar este atributo"
                        className="group relative px-2 flex items-center justify-between text-[11px] hover:bg-blue-50/70 dark:hover:bg-slate-800/70 cursor-pointer"
                      >
                        {/* Puerto izquierdo */}
                        <div
                          onMouseDown={(e) => startPortDrag('left', e)}
                          title="Arrastra hacia otra columna para crear Foreign Key"
                          className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-blue-600 border border-white dark:border-slate-900 opacity-0 group-hover:opacity-100 cursor-crosshair transition-opacity"
                        />

                        <div className="flex items-center gap-1.5 min-w-0">
                          {col.primary ? (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1 py-0.2 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 shrink-0">
                              <Key className="w-2.5 h-2.5" /> PK
                            </span>
                          ) : isFk ? (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1 py-0.2 rounded bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 shrink-0">
                              <Link2 className="w-2.5 h-2.5" /> FK
                            </span>
                          ) : (
                            <span className="w-6 text-center text-[9px] font-mono text-slate-400 shrink-0">
                              {!col.nullable ? 'NN' : '·'}
                            </span>
                          )}
                          <span
                            className={`truncate ${
                              col.primary
                                ? 'font-semibold text-slate-900 dark:text-white'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {col.name || 'col'}
                          </span>
                          {col.nullable && (
                            <span className="text-[10px] text-slate-400">?</span>
                          )}
                        </div>

                        {showDatatypes && (
                          <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 ml-2 shrink-0">
                            {typeDisplay}
                          </span>
                        )}

                        {/* Puerto derecho */}
                        <div
                          onMouseDown={(e) => startPortDrag('right', e)}
                          title="Arrastra hacia otra columna para crear Foreign Key"
                          className="absolute -right-1.5 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-blue-600 border border-white dark:border-slate-900 opacity-0 group-hover:opacity-100 cursor-crosshair transition-opacity"
                        />
                      </div>
                    );
                  })}
                  {table.columns.length === 0 && (
                    <div className="px-2.5 py-1.5 text-[11px] text-slate-400 italic">
                      Sin columnas
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* 4. Notas */}
        {schema.notes.map((note) => (
          <div
            key={note.id}
            onMouseDown={(e) => {
              e.stopPropagation();
              setDragState({
                type: 'note',
                id: note.id,
                startX: e.clientX,
                startY: e.clientY,
                origX: note.x,
                origY: note.y,
              });
            }}
            style={{ left: note.x, top: note.y, backgroundColor: note.color }}
            className="absolute w-52 rounded-sm shadow border border-amber-400/80 p-2.5 text-slate-900 pointer-events-auto cursor-move z-10"
          >
            <div className="text-[9px] font-mono text-amber-800/80 mb-0.5">«note»</div>
            <div className="text-xs font-bold mb-1 truncate">{note.title}</div>
            <div className="text-[11px] leading-snug whitespace-pre-wrap">
              {note.content}
            </div>
          </div>
        ))}

        {/* 5. Cursores en tiempo real de tus amigos (GPU transform 0-delay) */}
        {remoteCursors.map((cur) => (
          <div
            key={cur.userId}
            style={{
              left: 0,
              top: 0,
              transform: `translate3d(${cur.x}px, ${cur.y}px, 0)`,
              willChange: 'transform',
              zIndex: 60,
            }}
            className="absolute pointer-events-none transition-transform duration-[45ms] ease-linear"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              className="drop-shadow"
            >
              <path
                d="M2 2L7.5 16L10 10L16 7.5L2 2Z"
                fill={cur.color}
                stroke="#ffffff"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
            <div
              style={{ backgroundColor: cur.color }}
              className="ml-3 -mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold text-white shadow whitespace-nowrap"
            >
              {cur.name}
            </div>
          </div>
        ))}
      </div>

      {/* Tip contextual cuando hay una relación seleccionada */}
      {selectedRelId && (
        <div className="absolute top-9 left-1/2 -translate-x-1/2 bg-slate-900/90 text-white text-[11px] px-3 py-1 rounded-full shadow-lg flex items-center gap-3 z-30 pointer-events-none">
          <span>
            Arrastra los cuadraditos <strong className="text-emerald-400">1</strong> /{' '}
            <strong className="text-amber-400">0..*</strong> por los bordes de la tabla o el{' '}
            <strong className="text-blue-400">●</strong> central (doble clic resetea)
          </span>
        </div>
      )}

      {/* Barra flotante inferior */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-white/95 dark:bg-slate-900/95 backdrop-blur border border-slate-300 dark:border-slate-700 rounded-lg shadow-xl px-2 py-1.5 flex items-center gap-1 z-30"
      >
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
          title="Mostrar/ocultar Project Browser"
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-0.5" />

        <button
          onClick={() => setZoom(zoom - 0.15)}
          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
          title="Alejar"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <span className="text-xs font-mono font-semibold w-11 text-center text-slate-700 dark:text-slate-200">
          {Math.round(zoom * 100)}%
        </span>
        <button
          onClick={() => setZoom(zoom + 0.15)}
          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
          title="Acercar"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          onClick={resetView}
          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
          title="Centrar vista"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-0.5" />

        <button
          disabled={past.length === 0}
          onClick={undo}
          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 text-slate-600 dark:text-slate-300 cursor-pointer"
          title="Deshacer (Ctrl+Z)"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          disabled={future.length === 0}
          onClick={redo}
          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 text-slate-600 dark:text-slate-300 cursor-pointer"
          title="Rehacer (Ctrl+Y)"
        >
          <Redo2 className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-0.5" />

        <button
          onClick={() => addTable()}
          className="px-2 py-1.5 rounded hover:bg-blue-50 dark:hover:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center gap-1 text-xs font-semibold cursor-pointer"
          title="Agregar Tabla"
        >
          <Plus className="w-3.5 h-3.5" />
          <Table2 className="w-4 h-4" />
        </button>
        <button
          onClick={addArea}
          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
          title="Agregar Área"
        >
          <SquareDashed className="w-4 h-4" />
        </button>
        <button
          onClick={() => addNote()}
          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
          title="Agregar Nota"
        >
          <StickyNote className="w-4 h-4" />
        </button>
        <button
          onClick={autoArrange}
          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
          title="Auto-ordenar tablas"
        >
          <LayoutGrid className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-0.5" />

        <button
          onClick={toggleTheme}
          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
          title="Cambiar tema"
        >
          {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>
        <button
          onClick={onOpenExportSql}
          className="ml-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
        >
          SQL
        </button>
      </div>

      {pendingRel && (
        <RelationshipModal
          fromTableId={pendingRel.fromTableId}
          toTableId={pendingRel.toTableId}
          editingRelId={pendingRel.editingRelId}
          onClose={() => setPendingRel(null)}
        />
      )}

      {editingCol && (
        <ColumnEditModal
          tableId={editingCol.tableId}
          colId={editingCol.colId}
          onClose={() => setEditingCol(null)}
        />
      )}
    </main>
  );
};
