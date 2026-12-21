import type { Relationship, Table } from '../types/schema';

export const LAYOUT_TABLE_WIDTH = 272;
const HEADER_HEIGHT = 44;
const ROW_HEIGHT = 27;

export function getLayoutTableHeight(table: Table): number {
  if (table.collapsed) return HEADER_HEIGHT;
  return HEADER_HEIGHT + Math.max(1, table.columns.length) * ROW_HEIGHT;
}

interface GridPos {
  r: number;
  c: number;
}

type EdgePair = [number, number];

function segCross(
  a: GridPos,
  b: GridPos,
  c: GridPos,
  d: GridPos
): boolean {
  // Compartir un nodo no es un cruce de aristas
  if (
    (a.r === c.r && a.c === c.c) ||
    (a.r === d.r && a.c === d.c) ||
    (b.r === c.r && b.c === c.c) ||
    (b.r === d.r && b.c === d.c)
  ) {
    return false;
  }

  const orient = (p: GridPos, q: GridPos, r: GridPos) =>
    (q.c - p.c) * (r.r - p.r) - (q.r - p.r) * (r.c - p.c);

  const onSeg = (p: GridPos, q: GridPos, r: GridPos) =>
    r.c <= Math.max(p.c, q.c) &&
    r.c >= Math.min(p.c, q.c) &&
    r.r <= Math.max(p.r, q.r) &&
    r.r >= Math.min(p.r, q.r);

  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);

  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) {
    return true;
  }
  if (o1 === 0 && onSeg(a, b, c)) return true;
  if (o2 === 0 && onSeg(a, b, d)) return true;
  if (o3 === 0 && onSeg(c, d, a)) return true;
  if (o4 === 0 && onSeg(c, d, b)) return true;
  return false;
}

function edgeBlockedByNode(
  a: GridPos,
  b: GridPos,
  positions: GridPos[],
  iA: number,
  iB: number
): boolean {
  const minR = Math.min(a.r, b.r);
  const maxR = Math.max(a.r, b.r);
  const minC = Math.min(a.c, b.c);
  const maxC = Math.max(a.c, b.c);

  for (let k = 0; k < positions.length; k++) {
    if (k === iA || k === iB) continue;
    const p = positions[k];
    // Si comparten fila o columna y hay un nodo exactamente entre ambos
    if (a.r === b.r && p.r === a.r && p.c > minC && p.c < maxC) return true;
    if (a.c === b.c && p.c === a.c && p.r > minR && p.r < maxR) return true;
  }
  return false;
}

function scoreGridLayout(positions: GridPos[], edges: EdgePair[]): number {
  let crossings = 0;
  let blocked = 0;
  let manhattan = 0;
  let diagonal = 0;
  let maxLongEdge = 0;

  for (let i = 0; i < edges.length; i++) {
    const [u, v] = edges[i];
    const pu = positions[u];
    const pv = positions[v];
    const dr = Math.abs(pu.r - pv.r);
    const dc = Math.abs(pu.c - pv.c);
    const dist = dr + dc;
    manhattan += dist;
    if (dr > 0 && dc > 0) diagonal += 1;
    if (dist > maxLongEdge) maxLongEdge = dist;
    if (edgeBlockedByNode(pu, pv, positions, u, v)) blocked += 1;

    for (let j = i + 1; j < edges.length; j++) {
      const [x, y] = edges[j];
      if (segCross(pu, pv, positions[x], positions[y])) {
        crossings += 1;
      }
    }
  }

  return crossings * 1000 + blocked * 400 + manhattan * 18 + diagonal * 6 + maxLongEdge * 12;
}

/**
 * Ordena un componente conectado usando layout 2D (horizontal + vertical) minimizando
 * cruces de aristas, bloqueos por tablas intermedias y longitud de líneas.
 */
function layoutComponent2D(
  compTables: Table[],
  edges: EdgePair[]
): Map<string, { x: number; y: number }> {
  const n = compTables.length;
  const result = new Map<string, { x: number; y: number }>();

  if (n === 1) {
    result.set(compTables[0].id, { x: 0, y: 0 });
    return result;
  }

  // Matriz de adyacencia y distancias mínimas (BFS)
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [u, v] of edges) {
    adj[u].push(v);
    adj[v].push(u);
  }

  // Elegir tamaño de grilla compacto con ligero margen horizontal (aspecto ~1.4-1.6)
  const totalCols = Math.max(2, Math.ceil(Math.sqrt(n * 1.45)));
  const totalRows = Math.max(Math.ceil(n / totalCols), n <= 2 ? 1 : 2);

  // Construir semilla inicial colocando primero el nodo con mayor grado en el centro
  // y luego sus vecinos en celdas adyacentes (BFS radial).
  const initialPos: GridPos[] = new Array(n);
  const occupied = new Set<string>();
  const placed = new Set<number>();

  const seed = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => adj[b].length - adj[a].length
  )[0];

  const centerR = Math.floor((totalRows - 1) / 2);
  const centerC = Math.floor((totalCols - 1) / 2);
  const key = (r: number, c: number) => `${r},${c}`;

  initialPos[seed] = { r: centerR, c: centerC };
  occupied.add(key(centerR, centerC));
  placed.add(seed);

  const bfsQueue: number[] = [seed];
  const candidateCells: GridPos[] = [];
  for (let r = 0; r < totalRows; r++) {
    for (let c = 0; c < totalCols; c++) {
      candidateCells.push({ r, c });
    }
  }

  while (placed.size < n) {
    let nextNode = -1;
    while (bfsQueue.length > 0 && nextNode === -1) {
      const curr = bfsQueue.shift()!;
      const unplacedNeighbors = adj[curr]
        .filter((nb) => !placed.has(nb))
        .sort((a, b) => adj[b].length - adj[a].length);
      if (unplacedNeighbors.length > 0) {
        nextNode = unplacedNeighbors[0];
        if (unplacedNeighbors.length > 1) bfsQueue.unshift(curr);
      }
    }
    if (nextNode === -1) {
      for (let i = 0; i < n; i++) {
        if (!placed.has(i)) {
          nextNode = i;
          break;
        }
      }
    }

    const placedNeighbors = adj[nextNode].filter((nb) => placed.has(nb));
    let bestCell = candidateCells.find((cell) => !occupied.has(key(cell.r, cell.c)))!;
    let bestDist = Infinity;
    for (const cell of candidateCells) {
      if (occupied.has(key(cell.r, cell.c))) continue;
      let d = 0;
      if (placedNeighbors.length > 0) {
        for (const nb of placedNeighbors) {
          d += Math.abs(cell.r - initialPos[nb].r) + Math.abs(cell.c - initialPos[nb].c);
        }
      } else {
        d = Math.abs(cell.r - centerR) + Math.abs(cell.c - centerC);
      }
      if (d < bestDist) {
        bestDist = d;
        bestCell = cell;
      }
    }

    initialPos[nextNode] = bestCell;
    occupied.add(key(bestCell.r, bestCell.c));
    placed.add(nextNode);
    bfsQueue.push(nextNode);
  }

  // Optimización local 2-opt: probar intercambiar pares de nodos y mover nodos a celdas libres
  const bestPositions = initialPos.map((p) => ({ ...p }));
  let bestScore = scoreGridLayout(bestPositions, edges);

  const maxIters = n <= 10 ? 12 : n <= 18 ? 6 : 3;
  for (let iter = 0; iter < maxIters; iter++) {
    let improved = false;

    // 1. Intercambiar posiciones entre dos tablas
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const tmp = bestPositions[i];
        bestPositions[i] = bestPositions[j];
        bestPositions[j] = tmp;

        const sc = scoreGridLayout(bestPositions, edges);
        if (sc < bestScore) {
          bestScore = sc;
          improved = true;
        } else {
          // revertir
          bestPositions[j] = bestPositions[i];
          bestPositions[i] = tmp;
        }
      }
    }

    // 2. Mover una tabla a una celda vacía del grid (manteniendo usedSet actualizado para evitar superposiciones)
    const usedSet = new Set(bestPositions.map((p) => key(p.r, p.c)));
    if (usedSet.size < candidateCells.length && n <= 14) {
      for (let i = 0; i < n; i++) {
        const orig = bestPositions[i];
        const origKey = key(orig.r, orig.c);
        for (const cell of candidateCells) {
          const cellKey = key(cell.r, cell.c);
          if (usedSet.has(cellKey)) continue;
          bestPositions[i] = cell;
          const sc = scoreGridLayout(bestPositions, edges);
          if (sc < bestScore) {
            bestScore = sc;
            usedSet.delete(origKey);
            usedSet.add(cellKey);
            improved = true;
            break;
          } else {
            bestPositions[i] = orig;
          }
        }
      }
    }

    if (!improved) break;
  }

  // Compactar índices de filas/columnas vacías
  const usedRows = Array.from(new Set(bestPositions.map((p) => p.r))).sort((a, b) => a - b);
  const usedCols = Array.from(new Set(bestPositions.map((p) => p.c))).sort((a, b) => a - b);
  const rowMap = new Map(usedRows.map((r, i) => [r, i]));
  const colMap = new Map(usedCols.map((c, i) => [c, i]));

  const rowHeights = new Array<number>(usedRows.length).fill(0);
  const compNormalized = bestPositions.map((p, i) => {
    const r = rowMap.get(p.r)!;
    const c = colMap.get(p.c)!;
    rowHeights[r] = Math.max(rowHeights[r], getLayoutTableHeight(compTables[i]));
    return { r, c };
  });

  // Calcular espacios generosos entre filas y columnas según densidad de aristas
  const colEdges = new Array<number>(usedCols.length).fill(0);
  const rowEdges = new Array<number>(usedRows.length).fill(0);
  for (const [u, v] of edges) {
    const pu = compNormalized[u];
    const pv = compNormalized[v];
    if (pu.c !== pv.c) {
      for (let c = Math.min(pu.c, pv.c); c < Math.max(pu.c, pv.c); c++) colEdges[c]++;
    }
    if (pu.r !== pv.r) {
      for (let r = Math.min(pu.r, pv.r); r < Math.max(pu.r, pv.r); r++) rowEdges[r]++;
    }
  }

  const colX: number[] = [0];
  for (let c = 0; c < usedCols.length - 1; c++) {
    const gap = Math.max(128, 96 + colEdges[c] * 22);
    colX.push(colX[c] + LAYOUT_TABLE_WIDTH + gap);
  }

  const rowY: number[] = [0];
  for (let r = 0; r < usedRows.length - 1; r++) {
    const gap = Math.max(96, 72 + rowEdges[r] * 18);
    rowY.push(rowY[r] + rowHeights[r] + gap);
  }

  for (let i = 0; i < n; i++) {
    const { r, c } = compNormalized[i];
    const t = compTables[i];
    const h = getLayoutTableHeight(t);
    // Centrar verticalmente las tablas más bajas dentro de su fila
    const yOffset = Math.round((rowHeights[r] - h) / 2);
    result.set(t.id, {
      x: Math.round(colX[c] / 16) * 16,
      y: Math.round((rowY[r] + yOffset) / 16) * 16,
    });
  }

  return result;
}

/**
 * Calcula un auto-ordenado 2D (horizontal + vertical) robusto para cualquier diagrama ER:
 * - Componentes conectadas separadas en bloques compactos.
 * - Tablas aisladas en cuadrícula ordenada al final.
 * - Mínimos cruces de aristas y sin tablas tapando líneas.
 */
export function computeAutoLayout(
  tables: Table[],
  relationships: Relationship[]
): Map<string, { x: number; y: number }> {
  const posMap = new Map<string, { x: number; y: number }>();
  if (tables.length === 0) return posMap;

  const idxById = new Map<string, number>();
  tables.forEach((t, i) => idxById.set(t.id, i));

  // Grafo no dirigido deduplicado (sin self-loops)
  const undirAdj: Set<number>[] = Array.from({ length: tables.length }, () => new Set());
  for (const rel of relationships) {
    const u = idxById.get(rel.primaryTableId);
    const v = idxById.get(rel.foreignTableId);
    if (u === undefined || v === undefined || u === v) continue;
    undirAdj[u].add(v);
    undirAdj[v].add(u);
  }

  const visited = new Set<number>();
  const components: number[][] = [];
  const isolated: Table[] = [];

  for (let i = 0; i < tables.length; i++) {
    if (undirAdj[i].size === 0) {
      isolated.push(tables[i]);
      continue;
    }
    if (visited.has(i)) continue;
    const comp: number[] = [];
    const q = [i];
    visited.add(i);
    while (q.length > 0) {
      const curr = q.shift()!;
      comp.push(curr);
      for (const nb of undirAdj[curr]) {
        if (!visited.has(nb)) {
          visited.add(nb);
          q.push(nb);
        }
      }
    }
    components.push(comp);
  }

  components.sort((a, b) => b.length - a.length);

  const START_X = 80;
  let curY = 80;
  const COMP_GAP_Y = 128;

  for (const comp of components) {
    const compTables = comp.map((idx) => tables[idx]);
    const localIdx = new Map<number, number>();
    comp.forEach((globalI, li) => localIdx.set(globalI, li));

    const edgeSet = new Set<string>();
    const edges: EdgePair[] = [];
    for (const u of comp) {
      for (const v of undirAdj[u]) {
        const a = localIdx.get(u);
        const b = localIdx.get(v);
        if (a === undefined || b === undefined || a >= b) continue;
        const ek = `${a}-${b}`;
        if (!edgeSet.has(ek)) {
          edgeSet.add(ek);
          edges.push([a, b]);
        }
      }
    }

    const compLayout = layoutComponent2D(compTables, edges);
    let maxBottom = curY;
    for (const t of compTables) {
      const p = compLayout.get(t.id) || { x: 0, y: 0 };
      const finalX = START_X + p.x;
      const finalY = curY + p.y;
      posMap.set(t.id, { x: finalX, y: finalY });
      maxBottom = Math.max(maxBottom, finalY + getLayoutTableHeight(t));
    }
    curY = maxBottom + COMP_GAP_Y;
  }

  if (isolated.length > 0) {
    isolated.sort((a, b) => a.name.localeCompare(b.name));
    const cols = Math.max(2, Math.min(4, Math.ceil(Math.sqrt(isolated.length * 1.4))));
    for (let i = 0; i < isolated.length; i += cols) {
      const row = isolated.slice(i, i + cols);
      let rowMaxH = 0;
      row.forEach((t, colIdx) => {
        posMap.set(t.id, {
          x: Math.round((START_X + colIdx * (LAYOUT_TABLE_WIDTH + 96)) / 16) * 16,
          y: Math.round(curY / 16) * 16,
        });
        rowMaxH = Math.max(rowMaxH, getLayoutTableHeight(t));
      });
      curY += rowMaxH + 96;
    }
  }

  return posMap;
}
