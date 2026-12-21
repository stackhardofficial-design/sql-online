import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  Scan,
  Trash2,
} from 'lucide-react';
import { setLastCursorWorldPos, useDiagramStore } from '../store/useDiagramStore';
import { findDuplicateTableName, findForeignKeyInfo, SIZED_TYPES } from '../utils/sqlGenerator';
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

  const horizGap = Math.max(0, Math.abs(dx) - TABLE_WIDTH);
  const vertGap = Math.max(0, Math.abs(dy) - (getTableHeight(pTable) + getTableHeight(fTable)) / 2);

  // Usar conexión vertical (top/bottom) siempre que las tablas estén más cerca o alineadas verticalmente
  if (vertGap > 24 && (Math.abs(dx) < TABLE_WIDTH * 0.95 || Math.abs(dy) > Math.abs(dx) * 0.72)) {
    return dy >= 0
      ? { startSide: 'bottom', endSide: 'top' }
      : { startSide: 'top', endSide: 'bottom' };
  }

  if (horizGap === 0 && vertGap > 0) {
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
  laneShift = 0,
  obstacles: Array<{ x: number; y: number; w: number; h: number }> = []
): { d: string; midX: number; midY: number } {
  const ox = offset?.x ?? 0;
  const oy = offset?.y ?? 0;
  const stub = 28 + Math.abs(laneShift) * 0.35;

  const horizHitsObstacle = (x1: number, x2: number, y: number) => {
    const lo = Math.min(x1, x2);
    const hi = Math.max(x1, x2);
    return obstacles.filter(
      (o) => y >= o.y - 12 && y <= o.y + o.h + 12 && hi >= o.x - 8 && lo <= o.x + o.w + 8
    );
  };

  const vertHitsObstacle = (y1: number, y2: number, x: number) => {
    const lo = Math.min(y1, y2);
    const hi = Math.max(y1, y2);
    return obstacles.filter(
      (o) => x >= o.x - 12 && x <= o.x + o.w + 12 && hi >= o.y - 8 && lo <= o.y + o.h + 8
    );
  };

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
      // Si el tramo recto horizontal choca contra alguna tabla intermedia, rodearla limpiamente por arriba o por abajo
      if (Math.abs(oy) < 4 && obstacles.length > 0) {
        const sOut = start.side === 'right' ? start.x + 30 : start.x - 30;
        const eIn = end.side === 'left' ? end.x - 30 : end.x + 30;
        const blockers = [
          ...horizHitsObstacle(sOut, eIn, start.y),
          ...horizHitsObstacle(sOut, eIn, end.y),
        ];
        if (blockers.length > 0) {
          const minTop = Math.min(...blockers.map((b) => b.y));
          const maxBot = Math.max(...blockers.map((b) => b.y + b.h));
          const avgY = (start.y + end.y) / 2;
          const detourTop = minTop - 38 - Math.abs(laneShift);
          const detourBot = maxBot + 38 + Math.abs(laneShift);
          const channelY =
            Math.abs(avgY - detourTop) <= Math.abs(detourBot - avgY) ? detourTop : detourBot;
          const d = `M ${start.x} ${start.y} L ${sOut} ${start.y} L ${sOut} ${channelY} L ${eIn} ${channelY} L ${eIn} ${end.y} L ${end.x} ${end.y}`;
          return { d, midX: (sOut + eIn) / 2, midY: channelY };
        }
      }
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
      // Si el tramo recto vertical choca contra alguna tabla intermedia, rodearla limpiamente por izquierda o derecha
      if (Math.abs(ox) < 4 && obstacles.length > 0) {
        const sOut = start.side === 'bottom' ? start.y + 30 : start.y - 30;
        const eIn = end.side === 'top' ? end.y - 30 : end.y + 30;
        const blockers = [
          ...vertHitsObstacle(sOut, eIn, start.x),
          ...vertHitsObstacle(sOut, eIn, end.x),
        ];
        if (blockers.length > 0) {
          const minLeft = Math.min(...blockers.map((b) => b.x));
          const maxRight = Math.max(...blockers.map((b) => b.x + b.w));
          const avgX = (start.x + end.x) / 2;
          const detourLeft = minLeft - 42 - Math.abs(laneShift);
          const detourRight = maxRight + 42 + Math.abs(laneShift);
          const channelX =
            Math.abs(avgX - detourLeft) <= Math.abs(detourRight - avgX) ? detourLeft : detourRight;
          const d = `M ${start.x} ${start.y} L ${start.x} ${sOut} L ${channelX} ${sOut} L ${channelX} ${eIn} L ${end.x} ${eIn} L ${end.x} ${end.y}`;
          return { d, midX: channelX, midY: (sOut + eIn) / 2 };
        }
      }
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

function buildSelfLoopPath(
  table: Table,
  start: { x: number; y: number; side: AnchorSide },
  end: { x: number; y: number; side: AnchorSide },
  offset?: { x: number; y: number },
  laneShift = 0
): { d: string; midX: number; midY: number } {
  const ox = offset?.x ?? 0;
  const oy = offset?.y ?? 0;
  const loopOut = 48 + Math.abs(laneShift);
  const outX = table.x + TABLE_WIDTH + loopOut + ox;
  const topY = table.y - 36 - Math.abs(laneShift) * 0.6 + oy;

  if (start.side === 'right' && end.side === 'top') {
    const d = `M ${start.x} ${start.y} L ${outX} ${start.y} L ${outX} ${topY} L ${end.x} ${topY} L ${end.x} ${end.y}`;
    return { d, midX: outX, midY: (start.y + topY) / 2 };
  }
  if (start.side === 'top' && end.side === 'right') {
    const d = `M ${start.x} ${start.y} L ${start.x} ${topY} L ${outX} ${topY} L ${outX} ${end.y} L ${end.x} ${end.y}`;
    return { d, midX: outX, midY: (topY + end.y) / 2 };
  }
  return buildOrthogonalPath(start, end, offset, laneShift + 24);
}

interface CanvasProps {
  onOpenExportSql: () => void;
  remoteCursors?: RemoteCursor[];
  remotePeers?: PeerInfo[];
  myUserId?: string;
  onCursorMove?: (x: number, y: number) => void;
  anyPanelOpen?: boolean;
  onToggleAllPanels?: () => void;
}

export const Canvas: React.FC<CanvasProps> = ({
  onOpenExportSql,
  remoteCursors = [],
  remotePeers = [],
  myUserId,
  onCursorMove,
  anyPanelOpen = true,
  onToggleAllPanels,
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
    moveTables,
    deleteTables,
    updateTable,
    updateColumn,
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
    | {
        type: 'marquee';
        startWorldX: number;
        startWorldY: number;
        currWorldX: number;
        currWorldY: number;
        additive: boolean;
        initialSelection: string[];
      }
    | {
        type: 'table';
        id: string;
        startX: number;
        startY: number;
        origPositions: Record<string, { x: number; y: number }>;
      }
    | { type: 'note'; id: string; startX: number; startY: number; origX: number; origY: number }
    | { type: 'area'; id: string; startX: number; startY: number; origX: number; origY: number }
    | {
        type: 'areaResize';
        id: string;
        startX: number;
        startY: number;
        origW: number;
        origH: number;
      }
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
  const [selectedTableIds, setSelectedTableIds] = useState<string[]>([]);
  const [editingTableId, setEditingTableId] = useState<string | null>(null);
  const [editingTableName, setEditingTableName] = useState('');
  const [editingAreaId, setEditingAreaId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);

  const zoomRef = useRef(zoom);
  const panRef = useRef({ x: panX, y: panY });
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);
  useEffect(() => {
    panRef.current = { x: panX, y: panY };
  }, [panX, panY]);

  // Tecla Espacio para pan rápido, Escape para limpiar selección y Supr/Backspace para borrar selección masiva
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT'
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
      } else if (e.key === 'Escape') {
        setSelectedTableIds([]);
        setSelectedTableId(null);
        setSelectedRelId(null);
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedTableIds.length > 0
      ) {
        e.preventDefault();
        deleteTables(selectedTableIds);
        setSelectedTableIds([]);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [selectedTableIds, deleteTables, setSelectedTableId, setSelectedRelId]);

  // Zoom suave hacia el puntero del ratón (listener non-passive para bloquear zoom del navegador)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const curZoom = zoomRef.current;
      const curPan = panRef.current;

      // Shift + rueda o desplazamiento horizontal: pan fluido
      if (e.shiftKey || (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey && !e.metaKey)) {
        const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
        const dy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
        setPan(curPan.x - dx, curPan.y - dy);
        return;
      }

      // Zoom multiplicativo suave hacia la posición exacta del cursor
      const rect = el.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const factor = Math.exp(-e.deltaY * (e.ctrlKey || e.metaKey ? 0.004 : 0.0014));
      const nextZoom = Math.min(3, Math.max(0.15, Number((curZoom * factor).toFixed(3))));
      if (nextZoom === curZoom) return;

      const ratio = nextZoom / curZoom;
      const nextPanX = mouseX - (mouseX - curPan.x) * ratio;
      const nextPanY = mouseY - (mouseY - curPan.y) * ratio;
      setZoom(nextZoom);
      setPan(nextPanX, nextPanY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [setZoom, setPan]);

  const zoomAtCenter = useCallback(
    (nextZoomRaw: number) => {
      const nextZoom = Math.min(3, Math.max(0.15, Number(nextZoomRaw.toFixed(2))));
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) {
        setZoom(nextZoom);
        return;
      }
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const ratio = nextZoom / zoom;
      setZoom(nextZoom);
      setPan(cx - (cx - panX) * ratio, cy - (cy - panY) * ratio);
    },
    [zoom, panX, panY, setZoom, setPan]
  );

  const fitToScreen = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    const visible = schema.tables.filter((t) => t.visible !== false);
    if (!rect || visible.length === 0) {
      resetView();
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const t of visible) {
      minX = Math.min(minX, t.x);
      minY = Math.min(minY, t.y);
      maxX = Math.max(maxX, t.x + TABLE_WIDTH);
      maxY = Math.max(maxY, t.y + getTableHeight(t));
    }
    for (const a of schema.areas) {
      if (a.visible === false) continue;
      minX = Math.min(minX, a.x);
      minY = Math.min(minY, a.y);
      maxX = Math.max(maxX, a.x + a.width);
      maxY = Math.max(maxY, a.y + a.height);
    }
    const pad = 72;
    const contentW = Math.max(100, maxX - minX);
    const contentH = Math.max(100, maxY - minY);
    const fitZoom = Math.min(
      1.25,
      Math.max(0.2, Math.min((rect.width - pad * 2) / contentW, (rect.height - pad * 2) / contentH))
    );
    const nextZoom = Number(fitZoom.toFixed(2));
    const nextPanX = (rect.width - contentW * nextZoom) / 2 - minX * nextZoom;
    const nextPanY = (rect.height - contentH * nextZoom) / 2 - minY * nextZoom;
    setZoom(nextZoom);
    setPan(nextPanX, nextPanY);
  }, [schema.tables, schema.areas, resetView, setZoom, setPan]);

  const toWorld = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - panX) / zoom,
      y: (clientY - rect.top - panY) / zoom,
    };
  };

  const handleMouseDownCanvas = (e: React.MouseEvent) => {
    setSelectedRelId(null);
    setEditingTableId(null);
    setEditingAreaId(null);
    setEditingNoteId(null);

    // Clic central, clic derecho o Espacio + clic izquierdo => Pan del lienzo
    if (e.button === 1 || e.button === 2 || (e.button === 0 && spacePressed)) {
      e.preventDefault();
      setDragState({
        type: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origPanX: panX,
        origPanY: panY,
      });
      return;
    }

    if (e.button !== 0) return;

    // Clic izquierdo en el fondo => Caja de selección masiva estilo Windows
    const pt = toWorld(e.clientX, e.clientY);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    if (!additive) {
      setSelectedTableIds([]);
      setSelectedTableId(null);
    }
    setDragState({
      type: 'marquee',
      startWorldX: pt.x,
      startWorldY: pt.y,
      currWorldX: pt.x,
      currWorldY: pt.y,
      additive,
      initialSelection: additive ? selectedTableIds : [],
    });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const worldPt = toWorld(e.clientX, e.clientY);
    setLastCursorWorldPos(worldPt.x, worldPt.y);
    if (onCursorMove) {
      onCursorMove(worldPt.x, worldPt.y);
    }
    if (!dragState) return;
    if (dragState.type === 'pan') {
      setPan(
        dragState.origPanX + (e.clientX - dragState.startX),
        dragState.origPanY + (e.clientY - dragState.startY)
      );
    } else if (dragState.type === 'marquee') {
      const pt = toWorld(e.clientX, e.clientY);
      setDragState({ ...dragState, currWorldX: pt.x, currWorldY: pt.y });

      const minX = Math.min(dragState.startWorldX, pt.x);
      const maxX = Math.max(dragState.startWorldX, pt.x);
      const minY = Math.min(dragState.startWorldY, pt.y);
      const maxY = Math.max(dragState.startWorldY, pt.y);

      const hits = schema.tables
        .filter((t) => {
          if (t.visible === false) return false;
          const tRight = t.x + TABLE_WIDTH;
          const tBottom = t.y + getTableHeight(t);
          return t.x <= maxX && tRight >= minX && t.y <= maxY && tBottom >= minY;
        })
        .map((t) => t.id);

      const merged = dragState.additive
        ? Array.from(new Set([...dragState.initialSelection, ...hits]))
        : hits;
      setSelectedTableIds(merged);
      if (merged.length === 1) {
        setSelectedTableId(merged[0]);
      } else if (merged.length === 0) {
        setSelectedTableId(null);
      }
    } else if (dragState.type === 'table') {
      const dx = (e.clientX - dragState.startX) / zoom;
      const dy = (e.clientY - dragState.startY) / zoom;
      const entries = Object.entries(dragState.origPositions);
      if (entries.length === 1) {
        const [tid, pos] = entries[0];
        moveTable(tid, pos.x + dx, pos.y + dy);
      } else {
        const nextPositions: Record<string, { x: number; y: number }> = {};
        for (const [tid, pos] of entries) {
          nextPositions[tid] = { x: pos.x + dx, y: pos.y + dy };
        }
        moveTables(nextPositions);
      }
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
    } else if (dragState.type === 'areaResize') {
      const dx = (e.clientX - dragState.startX) / zoom;
      const dy = (e.clientY - dragState.startY) / zoom;
      updateArea(
        dragState.id,
        {
          width: Math.max(180, Math.round(dragState.origW + dx)),
          height: Math.max(120, Math.round(dragState.origH + dy)),
        },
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
        setHoveredTableId(targetId);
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
      // Permitir también toTableId === dragState.fromTableId para relaciones recursivas
      if (toTableId) {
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
      onMouseDown={handleMouseDownCanvas}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative flex-1 h-full overflow-hidden select-none ${
        dragState?.type === 'pan'
          ? 'cursor-grabbing'
          : spacePressed
            ? 'cursor-grab'
            : 'cursor-default'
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
        <div className="flex items-center gap-1.5">
          {onToggleAllPanels && (
            <button
              onClick={onToggleAllPanels}
              className="text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-2.5 py-0.5 rounded hover:bg-blue-100 dark:hover:bg-blue-900/60 cursor-pointer"
              title="Cerrar o abrir todos los paneles laterales de un clic"
            >
              {anyPanelOpen ? 'Cerrar paneles' : 'Abrir paneles'}
            </button>
          )}
          <button
            onClick={() => setPropertiesOpen(!propertiesOpen)}
            className="text-[11px] text-slate-600 dark:text-slate-300 hover:text-blue-600 px-2 py-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
          >
            {propertiesOpen ? 'Ocultar Properties' : 'Mostrar Properties'}
          </button>
        </div>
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
                if (spacePressed || e.button === 1) return;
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
              className="absolute rounded border border-dashed pointer-events-auto cursor-move group"
            >
              <div
                style={{ backgroundColor: area.color }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingAreaId(area.id);
                }}
                title="Doble clic para renombrar esta área"
                className="inline-block px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white rounded-br"
              >
                {editingAreaId === area.id ? (
                  <input
                    autoFocus
                    value={area.name}
                    onMouseDown={(e) => e.stopPropagation()}
                    onChange={(e) => updateArea(area.id, { name: e.target.value }, false)}
                    onBlur={() => setEditingAreaId(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Escape') setEditingAreaId(null);
                    }}
                    className="bg-black/25 text-white outline-none px-1 rounded w-36 text-[10px] font-bold uppercase"
                  />
                ) : (
                  area.name
                )}
              </div>

              {/* Tirador de redimensionamiento en la esquina inferior derecha */}
              <div
                onMouseDown={(e) => {
                  e.stopPropagation();
                  setDragState({
                    type: 'areaResize',
                    id: area.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origW: area.width,
                    origH: area.height,
                  });
                }}
                title="Arrastra para redimensionar el área"
                style={{ borderColor: area.color }}
                className="absolute right-0 bottom-0 w-3.5 h-3.5 cursor-nwse-resize border-r-2 border-b-2 opacity-60 group-hover:opacity-100"
              />
            </div>
          ))}

        {/* 2. Capa SVG de Relaciones (Ortogonales estilo Enterprise Architect, sin salidas superpuestas) */}
        <svg
          className="overflow-visible absolute top-0 left-0 w-1 h-1 pointer-events-none"
          style={{ zIndex: 5 }}
        >
          {(() => {
            // 1. Precalcular lados de entrada/salida y agrupar extremos automáticos por (tableId, side)
            // para distribuirlos uniformemente y que ninguna relación salga ni llegue al mismo punto.
            type PreparedRel = {
              rel: (typeof schema.relationships)[number];
              pTable: Table;
              fTable: Table;
              isSelf: boolean;
              startSide: AnchorSide;
              endSide: AnchorSide;
            };

            const prepared: PreparedRel[] = [];
            for (const rel of schema.relationships) {
              const pTable = visibleTables.find((t) => t.id === rel.primaryTableId);
              const fTable = visibleTables.find((t) => t.id === rel.foreignTableId);
              if (!pTable || !fTable) continue;
              const isSelf = pTable.id === fTable.id;
              const { startSide, endSide } = isSelf
                ? { startSide: 'right' as AnchorSide, endSide: 'top' as AnchorSide }
                : getSmartSides(pTable, fTable);
              prepared.push({ rel, pTable, fTable, isSelf, startSide, endSide });
            }

            type PortEntry = {
              key: string; // `${relId}:start` o `${relId}:end`
              sortCoord: number;
            };
            const portGroups = new Map<string, PortEntry[]>();
            const registerPort = (
              table: Table,
              side: AnchorSide,
              key: string,
              otherTable: Table,
              hasManualAnchor: boolean
            ) => {
              if (hasManualAnchor) return;
              const gKey = `${table.id}:${side}`;
              if (!portGroups.has(gKey)) portGroups.set(gKey, []);
              const isVerticalSide = side === 'left' || side === 'right';
              const sortCoord = isVerticalSide
                ? otherTable.y + getTableHeight(otherTable) / 2
                : otherTable.x + TABLE_WIDTH / 2;
              portGroups.get(gKey)!.push({ key, sortCoord });
            };

            for (const item of prepared) {
              registerPort(
                item.pTable,
                item.startSide,
                `${item.rel.id}:start`,
                item.fTable,
                Boolean(item.rel.startAnchor)
              );
              registerPort(
                item.fTable,
                item.endSide,
                `${item.rel.id}:end`,
                item.pTable,
                Boolean(item.rel.endAnchor)
              );
            }

            const distributedOffset = new Map<string, number>();
            for (const [gKey, entries] of portGroups.entries()) {
              if (entries.length <= 1) continue;
              entries.sort((a, b) => a.sortCoord - b.sortCoord || a.key.localeCompare(b.key));
              const n = entries.length;
              const isHorizEdge = gKey.endsWith(':top') || gKey.endsWith(':bottom');
              const pad = isHorizEdge ? 0.16 : 0.22;
              const span = 1 - pad * 2;
              entries.forEach((entry, idx) => {
                // Repartir uniformemente a lo largo del borde sin tocar las esquinas
                const t = pad + (idx / (n - 1)) * span;
                distributedOffset.set(entry.key, t);
              });
            }

            return prepared.map((item, relIndex) => {
              const { rel, pTable, fTable, isSelf, startSide, endSide } = item;

              const startDist = distributedOffset.get(`${rel.id}:start`);
              const endDist = distributedOffset.get(`${rel.id}:end`);

              const start = getTableAnchor(
                pTable,
                rel.primaryColumnId,
                rel.startAnchor ?? (startDist !== undefined ? { side: startSide, offset: startDist } : undefined),
                startSide
              );
              const end = getTableAnchor(
                fTable,
                rel.foreignColumnId,
                rel.endAnchor ?? (endDist !== undefined ? { side: endSide, offset: endDist } : undefined),
                endSide
              );

              // Separar carriles ordenados por dirección vertical para evitar cruces en el mismo canal
              const siblings = prepared
                .filter(
                  (x) =>
                    x.rel.primaryTableId === rel.primaryTableId &&
                    x.rel.foreignTableId === rel.foreignTableId
                )
                .sort((a, b) => a.rel.id.localeCompare(b.rel.id));
              const laneIdx = siblings.findIndex((x) => x.rel.id === rel.id);
              const laneShift =
                siblings.length > 1
                  ? (laneIdx - (siblings.length - 1) / 2) * 20
                  : ((relIndex % 3) - 1) * 4;

              const obstacles = visibleTables
                .filter((t) => t.id !== pTable.id && t.id !== fTable.id)
                .map((t) => ({ x: t.x, y: t.y, w: TABLE_WIDTH, h: getTableHeight(t) }));

              const { d: pathD, midX, midY } = isSelf
                ? buildSelfLoopPath(pTable, start, end, rel.controlOffset, laneShift)
                : buildOrthogonalPath(start, end, rel.controlOffset, laneShift, obstacles);

            const isSelected = selectedRelId === rel.id;
            const strokeColor = isSelected ? '#2563eb' : rel.color || '#475569';

            const leftLabel =
              rel.startLabel?.trim() || (rel.cardinality === 'many_to_one' ? '0..*' : '1');
            const rightLabel =
              rel.endLabel?.trim() ||
              (rel.cardinality === 'one_to_one'
                ? '1'
                : rel.cardinality === 'one_to_many'
                  ? '0..*'
                  : '1');
            const leftBadgeW = Math.max(26, Math.round(leftLabel.length * 6.5 + 10));
            const rightBadgeW = Math.max(26, Math.round(rightLabel.length * 6.5 + 10));
            const rawRelName = rel.name?.trim() || '';
            const relDisplayName = rawRelName && !/^fk_/i.test(rawRelName) ? rawRelName : '';
            const relNameW = Math.max(44, Math.round(relDisplayName.length * 6 + 14));

            const badgeOffset = (side: AnchorSide, bw: number) => {
              const half = Math.round(bw / 2) + 4;
              if (side === 'right') return { dx: half, dy: -12 };
              if (side === 'left') return { dx: -half, dy: -12 };
              if (side === 'top') return { dx: half, dy: -14 };
              return { dx: half, dy: 14 };
            };
            const bStart = badgeOffset(start.side, leftBadgeW);
            const bEnd = badgeOffset(end.side, rightBadgeW);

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

                {/* Etiqueta opcional con el nombre de la relación en el centro */}
                {relDisplayName && (
                  <g transform={`translate(${midX}, ${midY - 12})`}>
                    <rect
                      x={-relNameW / 2}
                      y={-9}
                      width={relNameW}
                      height={18}
                      rx={4}
                      fill={theme === 'dark' ? '#0f172a' : '#ffffff'}
                      stroke={isSelected ? '#2563eb' : '#cbd5e1'}
                      strokeWidth={1}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={9.5}
                      fontWeight={600}
                      fill={theme === 'dark' ? '#e2e8f0' : '#334155'}
                    >
                      {relDisplayName}
                    </text>
                  </g>
                )}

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
                        x={-leftBadgeW / 2}
                        y={-9}
                        width={leftBadgeW}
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
                        x={-rightBadgeW / 2}
                        y={-9}
                        width={rightBadgeW}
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
            });
          })()}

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
          const isInMulti = selectedTableIds.includes(table.id);
          const isSelected = selectedTableId === table.id || isInMulti;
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
                if (spacePressed || e.button === 1 || e.button === 2) return;
                e.stopPropagation();
                if (e.shiftKey || e.ctrlKey || e.metaKey) {
                  setSelectedTableIds((prev) => {
                    const base = prev.length > 0 ? prev : selectedTableId ? [selectedTableId] : [];
                    return base.includes(table.id)
                      ? base.filter((id) => id !== table.id)
                      : [...base, table.id];
                  });
                } else if (!isInMulti) {
                  setSelectedTableIds([table.id]);
                }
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
              {/* Botón + arrastrable para crear relación (incluye recursiva sobre la misma tabla) */}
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
                title="Arrastra este + hacia otra tabla (o sobre esta misma para una relación recursiva)"
                className="absolute -right-3 top-3 w-5 h-5 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow border border-white dark:border-slate-900 flex items-center justify-center cursor-crosshair z-30 transition-transform hover:scale-110"
              >
                <Plus className="w-3 h-3" />
              </button>

              {/* Cabecera UML / EA: título matemáticamente centrado + doble clic para editar */}
              <div
                style={{ borderTopColor: table.color }}
                onMouseDown={(e) => {
                  if (spacePressed || e.button === 1 || e.button === 2) return;
                  if (table.locked || editingTableId === table.id) return;
                  e.stopPropagation();
                  const activeIds =
                    selectedTableIds.includes(table.id) && selectedTableIds.length > 1
                      ? selectedTableIds
                      : [table.id];
                  if (!selectedTableIds.includes(table.id)) {
                    setSelectedTableIds([table.id]);
                  }
                  setSelectedTableId(table.id);

                  const origPositions: Record<string, { x: number; y: number }> = {};
                  for (const tid of activeIds) {
                    const tObj = schema.tables.find((t) => t.id === tid);
                    if (tObj && !tObj.locked) {
                      origPositions[tid] = { x: tObj.x, y: tObj.y };
                    }
                  }
                  setDragState({
                    type: 'table',
                    id: table.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origPositions,
                  });
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setSelectedTableId(table.id);
                  setPropertiesOpen(true);
                  setEditingTableId(table.id);
                  setEditingTableName(table.name);
                }}
                title="Doble clic para modificar el nombre y propiedades de la tabla"
                className={`relative h-11 px-11 border-t-[3px] border-b border-[#d4c8b4] dark:border-slate-700 bg-[#f6ecd9] dark:bg-slate-800/90 flex flex-col items-center justify-center text-center ${
                  table.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
                }`}
              >
                <div className="text-[9px] font-mono text-slate-600 dark:text-slate-400 leading-none mb-0.5">
                  «table»
                </div>
                {editingTableId === table.id ? (
                  (() => {
                    const isTableNameDup = findDuplicateTableName(
                      schema,
                      table.id,
                      editingTableName
                    );
                    return (
                      <div className="relative w-full">
                        <input
                          autoFocus
                          value={editingTableName}
                          onMouseDown={(e) => e.stopPropagation()}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => {
                            const next = e.target.value;
                            setEditingTableName(next);
                            if (!findDuplicateTableName(schema, table.id, next)) {
                              updateTable(table.id, { name: next }, false);
                            }
                          }}
                          onBlur={() => {
                            const clean = editingTableName.trim();
                            if (clean && !findDuplicateTableName(schema, table.id, clean)) {
                              updateTable(table.id, { name: clean }, true);
                            }
                            setEditingTableId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              const clean = editingTableName.trim();
                              if (clean && !findDuplicateTableName(schema, table.id, clean)) {
                                updateTable(table.id, { name: clean }, true);
                                setEditingTableId(null);
                              }
                            } else if (e.key === 'Escape') {
                              setEditingTableId(null);
                            }
                          }}
                          className={`w-full text-center text-xs font-bold rounded px-1 py-0.2 outline-none border ${
                            isTableNameDup
                              ? 'border-red-500 bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-300 ring-1 ring-red-500/70'
                              : 'border-blue-500 text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900'
                          }`}
                        />
                        {isTableNameDup && (
                          <div className="absolute left-1/2 -translate-x-1/2 -top-8 whitespace-nowrap px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-semibold shadow-md z-50">
                            Ya existe una tabla con ese nombre
                          </div>
                        )}
                      </div>
                    );
                  })()
                ) : (
                  <div className="w-full text-xs font-bold text-slate-900 dark:text-slate-100 truncate leading-tight">
                    {table.name || 'sin_nombre'}
                  </div>
                )}

                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                  <button
                    onMouseDown={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => e.stopPropagation()}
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
                    onDoubleClick={(e) => e.stopPropagation()}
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
                    const fkInfo = findForeignKeyInfo(schema.relationships, table.id, col.id);
                    const fkRel = fkInfo?.rel;
                    const isFk = Boolean(fkInfo);
                    const isFkPk = col.primary && isFk;
                    const fkTargetTable = fkInfo
                      ? schema.tables.find((t) => t.id === fkInfo.refTableId)
                      : undefined;
                    const fkTargetCol = fkTargetTable?.columns.find(
                      (c) => c.id === fkInfo?.refColumnId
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
                        title={
                          fkRel
                            ? `FK → ${fkTargetTable?.name || '?'}.${fkTargetCol?.name || '?'} (doble clic para editar)`
                            : 'Doble clic para editar este atributo'
                        }
                        className="group relative px-2 flex items-center justify-between text-[11px] hover:bg-blue-50/70 dark:hover:bg-slate-800/70 cursor-pointer"
                      >
                        {/* Puerto izquierdo */}
                        <div
                          onMouseDown={(e) => startPortDrag('left', e)}
                          title="Arrastra hacia otra columna para crear Foreign Key"
                          className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-blue-600 border border-white dark:border-slate-900 opacity-0 group-hover:opacity-100 cursor-crosshair transition-opacity"
                        />

                        <div className="flex items-center gap-1.5 min-w-0">
                          {isFkPk ? (
                            <button
                              type="button"
                              onMouseDown={(e) => e.stopPropagation()}
                              onDoubleClick={(e) => e.stopPropagation()}
                              onClick={() =>
                                updateColumn(table.id, col.id, { primary: false })
                              }
                              title={`FKPK → ${fkTargetTable?.name}.${fkTargetCol?.name} (clic para quitar PK y dejar solo FK)`}
                              className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1 py-0.2 rounded bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300 border border-violet-300/70 dark:border-violet-800 shrink-0 cursor-pointer hover:brightness-95"
                            >
                              <Key className="w-2.5 h-2.5" /> FKPK
                            </button>
                          ) : col.primary ? (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1 py-0.2 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 shrink-0">
                              <Key className="w-2.5 h-2.5" /> PK
                            </span>
                          ) : isFk ? (
                            <button
                              type="button"
                              onMouseDown={(e) => e.stopPropagation()}
                              onDoubleClick={(e) => e.stopPropagation()}
                              onClick={() =>
                                updateColumn(table.id, col.id, {
                                  primary: true,
                                  nullable: false,
                                })
                              }
                              title={`FK → ${fkTargetTable?.name}.${fkTargetCol?.name} (clic para seleccionar como FKPK)`}
                              className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1 py-0.2 rounded bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border border-blue-300/60 dark:border-blue-800 shrink-0 cursor-pointer hover:brightness-95"
                            >
                              <Link2 className="w-2.5 h-2.5" /> FK
                            </button>
                          ) : (
                            <span className="w-6 text-center text-[9px] font-mono text-slate-400 shrink-0">
                              ·
                            </span>
                          )}
                          <span
                            className={`truncate ${
                              col.primary
                                ? 'font-semibold text-slate-900 dark:text-white'
                                : isFk
                                  ? 'font-medium text-blue-900 dark:text-blue-200'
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

        {/* 4. Notas (doble clic para editar inline) */}
        {schema.notes.map((note) => {
          const isEditingNote = editingNoteId === note.id;
          return (
            <div
              key={note.id}
              onMouseDown={(e) => {
                if (spacePressed || e.button === 1 || isEditingNote) return;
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
              onDoubleClick={(e) => {
                e.stopPropagation();
                setEditingNoteId(note.id);
              }}
              title="Doble clic para editar nota"
              style={{ left: note.x, top: note.y, backgroundColor: note.color }}
              className="absolute w-56 rounded-sm shadow border border-amber-400/80 p-2.5 text-slate-900 pointer-events-auto cursor-move z-10"
            >
              <div className="text-[9px] font-mono text-amber-800/80 mb-0.5">«note»</div>
              {isEditingNote ? (
                <div onMouseDown={(e) => e.stopPropagation()} className="space-y-1">
                  <input
                    autoFocus
                    value={note.title}
                    onChange={(e) => updateNote(note.id, { title: e.target.value }, false)}
                    className="w-full text-xs font-bold bg-white/80 rounded px-1 py-0.5 outline-none border border-amber-500"
                  />
                  <textarea
                    value={note.content}
                    onChange={(e) => updateNote(note.id, { content: e.target.value }, false)}
                    rows={3}
                    className="w-full text-[11px] leading-snug bg-white/80 rounded px-1 py-0.5 outline-none border border-amber-500 resize-none"
                  />
                  <button
                    type="button"
                    onClick={() => setEditingNoteId(null)}
                    className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-600 text-white cursor-pointer"
                  >
                    Listo
                  </button>
                </div>
              ) : (
                <>
                  <div className="text-xs font-bold mb-1 truncate">{note.title}</div>
                  <div className="text-[11px] leading-snug whitespace-pre-wrap">
                    {note.content}
                  </div>
                </>
              )}
            </div>
          );
        })}

        {/* 5. Rectángulo de selección masiva estilo Windows */}
        {dragState?.type === 'marquee' && (
          <div
            style={{
              left: Math.min(dragState.startWorldX, dragState.currWorldX),
              top: Math.min(dragState.startWorldY, dragState.currWorldY),
              width: Math.abs(dragState.currWorldX - dragState.startWorldX),
              height: Math.abs(dragState.currWorldY - dragState.startWorldY),
              zIndex: 55,
            }}
            className="absolute pointer-events-none bg-blue-500/15 border border-blue-500 rounded-[1px]"
          />
        )}

        {/* 6. Cursores en tiempo real de tus amigos (GPU transform 0-delay) */}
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

      {/* Barra contextual cuando hay múltiples tablas seleccionadas */}
      {selectedTableIds.length > 1 && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute top-9 left-1/2 -translate-x-1/2 bg-slate-900/95 text-white text-[11px] px-3 py-1.5 rounded-full shadow-lg flex items-center gap-3 z-30"
        >
          <span>
            <strong className="text-blue-400">{selectedTableIds.length} tablas</strong> seleccionadas · Arrastra cualquiera para moverlas juntas
          </span>
          <button
            type="button"
            onClick={() => {
              deleteTables(selectedTableIds);
              setSelectedTableIds([]);
            }}
            className="px-2 py-0.5 rounded bg-red-600 hover:bg-red-700 text-white font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" /> Eliminar
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedTableIds([]);
              setSelectedTableId(null);
            }}
            className="text-slate-300 hover:text-white cursor-pointer"
          >
            Esc
          </button>
        </div>
      )}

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
          onClick={() => zoomAtCenter(zoom - 0.15)}
          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
          title="Alejar (Rueda del mouse hacia abajo)"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <input
          type="range"
          min={15}
          max={300}
          step={5}
          value={Math.round(zoom * 100)}
          onChange={(e) => zoomAtCenter(Number(e.target.value) / 100)}
          title="Desliza para ajustar zoom"
          className="hidden md:block w-20 accent-blue-600 cursor-pointer"
        />
        <button
          onClick={resetView}
          className="text-xs font-mono font-semibold w-11 text-center text-slate-700 dark:text-slate-200 hover:text-blue-600 cursor-pointer"
          title="Volver a 100%"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          onClick={() => zoomAtCenter(zoom + 0.15)}
          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
          title="Acercar (Rueda del mouse hacia arriba)"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          onClick={fitToScreen}
          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
          title="Encuadrar todo el diagrama en pantalla"
        >
          <Scan className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={resetView}
          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
          title="Restablecer vista (100%)"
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
          key={`${editingCol.tableId}:${editingCol.colId}`}
          tableId={editingCol.tableId}
          colId={editingCol.colId}
          onClose={() => setEditingCol(null)}
        />
      )}
    </main>
  );
};
