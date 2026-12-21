import { create } from 'zustand';
import {
  findDuplicateColumnName,
  findDuplicateTableName,
  getRelationshipFkInfo,
} from '../utils/sqlGenerator';
import type {
  Cardinality,
  Column,
  DatabaseDialect,
  DiagramSchema,
  EnumItem,
  NoteItem,
  ReferentialAction,
  Relationship,
  SubjectArea,
  Table,
} from '../types/schema';

const STORAGE_KEY = 'sql-online-diagram-v1';

const TABLE_COLORS = [
  '#3b82f6',
  '#10b981',
  '#8b5cf6',
  '#f59e0b',
  '#ef4444',
  '#06b6d4',
  '#ec4899',
  '#6366f1',
];

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function createSampleSchema(dialect: DatabaseDialect = 'postgresql'): DiagramSchema {
  const usersId = 'tbl_users';
  const ordersId = 'tbl_orders';
  const productsId = 'tbl_products';
  const itemsId = 'tbl_order_items';

  return {
    id: uid(),
    name: 'Startup MVP Schema',
    dialect,
    sqlHeader: '-- Esquema inicial del proyecto',
    updatedAt: new Date().toISOString(),
    enums: [
      {
        id: 'enum_order_status',
        name: 'order_status',
        values: ['pending', 'paid', 'shipped', 'cancelled'],
      },
    ],
    areas: [
      {
        id: 'area_core',
        name: 'Core Ventas',
        x: 60,
        y: 60,
        width: 760,
        height: 520,
        color: '#3b82f6',
        visible: true,
      },
    ],
    notes: [
      {
        id: 'note_1',
        title: 'Regla de negocio',
        content: 'Cada pedido pertenece a un usuario y tiene 1 o más ítems.',
        x: 860,
        y: 90,
        color: '#fef08a',
      },
    ],
    tables: [
      {
        id: usersId,
        name: 'users',
        x: 100,
        y: 110,
        color: '#3b82f6',
        visible: true,
        columns: [
          {
            id: 'c_u_id',
            name: 'id',
            type: dialect === 'mysql' ? 'INT' : 'INTEGER',
            nullable: false,
            primary: true,
            unique: true,
            autoIncrement: true,
          },
          {
            id: 'c_u_email',
            name: 'email',
            type: 'VARCHAR',
            size: '255',
            nullable: false,
            primary: false,
            unique: true,
            autoIncrement: false,
          },
          {
            id: 'c_u_name',
            name: 'full_name',
            type: 'VARCHAR',
            size: '120',
            nullable: false,
            primary: false,
            unique: false,
            autoIncrement: false,
          },
          {
            id: 'c_u_created',
            name: 'created_at',
            type: dialect === 'sqlite' ? 'TEXT' : 'TIMESTAMP',
            nullable: false,
            primary: false,
            unique: false,
            autoIncrement: false,
            defaultValue: dialect === 'sqlite' ? 'CURRENT_TIMESTAMP' : 'NOW()',
          },
        ],
      },
      {
        id: ordersId,
        name: 'orders',
        x: 470,
        y: 110,
        color: '#10b981',
        visible: true,
        columns: [
          {
            id: 'c_o_id',
            name: 'id',
            type: dialect === 'mysql' ? 'INT' : 'INTEGER',
            nullable: false,
            primary: true,
            unique: true,
            autoIncrement: true,
          },
          {
            id: 'c_o_user_id',
            name: 'user_id',
            type: dialect === 'mysql' ? 'INT' : 'INTEGER',
            nullable: false,
            primary: false,
            unique: false,
            autoIncrement: false,
          },
          {
            id: 'c_o_total',
            name: 'total',
            type: dialect === 'sqlite' ? 'REAL' : 'DECIMAL',
            size: dialect === 'sqlite' ? undefined : '10,2',
            nullable: false,
            primary: false,
            unique: false,
            autoIncrement: false,
            defaultValue: '0',
          },
          {
            id: 'c_o_status',
            name: 'status',
            type: 'VARCHAR',
            size: '30',
            nullable: false,
            primary: false,
            unique: false,
            autoIncrement: false,
            defaultValue: "'pending'",
          },
        ],
      },
      {
        id: productsId,
        name: 'products',
        x: 100,
        y: 370,
        color: '#8b5cf6',
        visible: true,
        columns: [
          {
            id: 'c_p_id',
            name: 'id',
            type: dialect === 'mysql' ? 'INT' : 'INTEGER',
            nullable: false,
            primary: true,
            unique: true,
            autoIncrement: true,
          },
          {
            id: 'c_p_title',
            name: 'title',
            type: 'VARCHAR',
            size: '160',
            nullable: false,
            primary: false,
            unique: false,
            autoIncrement: false,
          },
          {
            id: 'c_p_price',
            name: 'price',
            type: dialect === 'sqlite' ? 'REAL' : 'DECIMAL',
            size: dialect === 'sqlite' ? undefined : '10,2',
            nullable: false,
            primary: false,
            unique: false,
            autoIncrement: false,
          },
        ],
      },
      {
        id: itemsId,
        name: 'order_items',
        x: 470,
        y: 370,
        color: '#f59e0b',
        visible: true,
        columns: [
          {
            id: 'c_oi_id',
            name: 'id',
            type: dialect === 'mysql' ? 'INT' : 'INTEGER',
            nullable: false,
            primary: true,
            unique: true,
            autoIncrement: true,
          },
          {
            id: 'c_oi_order_id',
            name: 'order_id',
            type: dialect === 'mysql' ? 'INT' : 'INTEGER',
            nullable: false,
            primary: false,
            unique: false,
            autoIncrement: false,
          },
          {
            id: 'c_oi_product_id',
            name: 'product_id',
            type: dialect === 'mysql' ? 'INT' : 'INTEGER',
            nullable: false,
            primary: false,
            unique: false,
            autoIncrement: false,
          },
          {
            id: 'c_oi_qty',
            name: 'quantity',
            type: dialect === 'mysql' ? 'INT' : 'INTEGER',
            nullable: false,
            primary: false,
            unique: false,
            autoIncrement: false,
            defaultValue: '1',
          },
        ],
      },
    ],
    relationships: [
      {
        id: 'rel_orders_users',
        name: 'fk_orders_user_id_users',
        primaryTableId: usersId,
        primaryColumnId: 'c_u_id',
        foreignTableId: ordersId,
        foreignColumnId: 'c_o_user_id',
        cardinality: 'one_to_many',
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      {
        id: 'rel_items_orders',
        name: 'fk_order_items_order_id_orders',
        primaryTableId: ordersId,
        primaryColumnId: 'c_o_id',
        foreignTableId: itemsId,
        foreignColumnId: 'c_oi_order_id',
        cardinality: 'one_to_many',
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      {
        id: 'rel_items_products',
        name: 'fk_order_items_product_id_products',
        primaryTableId: productsId,
        primaryColumnId: 'c_p_id',
        foreignTableId: itemsId,
        foreignColumnId: 'c_oi_product_id',
        cardinality: 'one_to_many',
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
    ],
  };
}

function loadInitialSchema(): DiagramSchema {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as DiagramSchema;
    }
  } catch {
    // ignore corrupted localStorage
  }
  return createSampleSchema('postgresql');
}

function persistSchema(schema: DiagramSchema) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(schema));
  } catch {
    // ignore quota errors
  }
}

export type SidebarTab =
  | 'tables'
  | 'relationships'
  | 'areas'
  | 'notes'
  | 'enums'
  | 'sqlHeader';

interface DiagramStore {
  schema: DiagramSchema;
  past: DiagramSchema[];
  future: DiagramSchema[];

  // UI state
  theme: 'light' | 'dark';
  sidebarOpen: boolean;
  propertiesOpen: boolean;
  problemsOpen: boolean;
  sidebarTab: SidebarTab;
  sidebarMode: 'structure' | 'code';
  selectedTableId: string | null;
  selectedRelId: string | null;
  zoom: number;
  panX: number;
  panY: number;
  showGrid: boolean;
  snapToGrid: boolean;
  showCardinality: boolean;
  showDatatypes: boolean;

  // History
  undo: () => void;
  redo: () => void;

  // UI setters
  setTheme: (theme: 'light' | 'dark') => void;
  toggleTheme: () => void;
  setSidebarOpen: (open: boolean) => void;
  setPropertiesOpen: (open: boolean) => void;
  setProblemsOpen: (open: boolean) => void;
  setSidebarTab: (tab: SidebarTab) => void;
  setSidebarMode: (mode: 'structure' | 'code') => void;
  setSelectedTableId: (id: string | null) => void;
  setSelectedRelId: (id: string | null) => void;
  setZoom: (zoom: number) => void;
  setPan: (x: number, y: number) => void;
  resetView: () => void;
  toggleGrid: () => void;
  toggleSnapToGrid: () => void;
  toggleCardinality: () => void;
  toggleDatatypes: () => void;

  // Schema mutations
  setDiagramName: (name: string) => void;
  setDialect: (dialect: DatabaseDialect) => void;
  setSqlHeader: (header: string) => void;
  loadSchema: (schema: DiagramSchema, recordHistory?: boolean) => void;
  createBlank: (dialect: DatabaseDialect) => void;
  autoArrange: () => void;

  // Tables
  addTable: (x?: number, y?: number) => string;
  updateTable: (id: string, patch: Partial<Table>, recordHistory?: boolean) => void;
  deleteTable: (id: string) => void;
  deleteTables: (ids: string[]) => void;
  moveTable: (id: string, x: number, y: number) => void;
  moveTables: (positions: Record<string, { x: number; y: number }>) => void;

  // Columns
  addColumn: (tableId: string) => void;
  updateColumn: (tableId: string, colId: string, patch: Partial<Column>) => void;
  deleteColumn: (tableId: string, colId: string) => void;

  // Relationships
  addRelationship: (
    primaryTableId: string,
    primaryColumnId: string,
    foreignTableId: string,
    foreignColumnId: string,
    options?: {
      cardinality?: Cardinality;
      onUpdate?: ReferentialAction;
      onDelete?: ReferentialAction;
      newForeignColName?: string;
      makePrimary?: boolean;
    }
  ) => void;
  createManyToManyRelationship: (
    tableAId: string,
    colAId: string,
    tableBId: string,
    colBId: string,
    options?: {
      onUpdate?: ReferentialAction;
      onDelete?: ReferentialAction;
    }
  ) => void;
  convertRelationshipToManyToMany: (
    relId: string,
    colAId?: string,
    colBId?: string,
    options?: {
      onUpdate?: ReferentialAction;
      onDelete?: ReferentialAction;
    }
  ) => void;
  updateRelationship: (
    id: string,
    patch: Partial<Relationship>,
    recordHistory?: boolean
  ) => void;
  deleteRelationship: (id: string) => void;
  swapRelationship: (id: string) => void;
  autoConnectForeignKeys: () => number;

  // Notes, Areas, Enums
  addNote: (x?: number, y?: number) => void;
  updateNote: (id: string, patch: Partial<NoteItem>, recordHistory?: boolean) => void;
  deleteNote: (id: string) => void;

  addArea: () => void;
  updateArea: (id: string, patch: Partial<SubjectArea>, recordHistory?: boolean) => void;
  deleteArea: (id: string) => void;

  addEnum: () => void;
  updateEnum: (id: string, patch: Partial<EnumItem>) => void;
  deleteEnum: (id: string) => void;
}

export const useDiagramStore = create<DiagramStore>((set, get) => {
  const commit = (updater: (prev: DiagramSchema) => DiagramSchema, recordHistory = true) => {
    set((state) => {
      const next = {
        ...updater(state.schema),
        updatedAt: new Date().toISOString(),
      };
      persistSchema(next);
      return {
        schema: next,
        past: recordHistory ? [...state.past.slice(-39), state.schema] : state.past,
        future: recordHistory ? [] : state.future,
      };
    });
  };

  return {
    schema: loadInitialSchema(),
    past: [],
    future: [],

    theme: 'light',
    sidebarOpen: true,
    propertiesOpen: true,
    problemsOpen: false,
    sidebarTab: 'tables',
    sidebarMode: 'structure',
    selectedTableId: null,
    selectedRelId: null,
    zoom: 1,
    panX: 0,
    panY: 0,
    showGrid: true,
    snapToGrid: true,
    showCardinality: true,
    showDatatypes: true,

    undo: () =>
      set((state) => {
        if (state.past.length === 0) return state;
        const previous = state.past[state.past.length - 1];
        persistSchema(previous);
        return {
          schema: previous,
          past: state.past.slice(0, -1),
          future: [state.schema, ...state.future],
        };
      }),

    redo: () =>
      set((state) => {
        if (state.future.length === 0) return state;
        const next = state.future[0];
        persistSchema(next);
        return {
          schema: next,
          past: [...state.past, state.schema],
          future: state.future.slice(1),
        };
      }),

    setTheme: (theme) => set({ theme }),
    toggleTheme: () => set((s) => ({ theme: s.theme === 'light' ? 'dark' : 'light' })),
    setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
    setPropertiesOpen: (propertiesOpen) => set({ propertiesOpen }),
    setProblemsOpen: (problemsOpen) => set({ problemsOpen }),
    setSidebarTab: (sidebarTab) => set({ sidebarTab }),
    setSidebarMode: (sidebarMode) => set({ sidebarMode }),
    setSelectedTableId: (selectedTableId) => set({ selectedTableId, selectedRelId: null }),
    setSelectedRelId: (selectedRelId) => set({ selectedRelId }),
    setZoom: (zoom) => set({ zoom: Math.min(3, Math.max(0.15, zoom)) }),
    setPan: (panX, panY) => set({ panX, panY }),
    resetView: () => set({ zoom: 1, panX: 0, panY: 0 }),
    toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
    toggleSnapToGrid: () => set((s) => ({ snapToGrid: !s.snapToGrid })),
    toggleCardinality: () => set((s) => ({ showCardinality: !s.showCardinality })),
    toggleDatatypes: () => set((s) => ({ showDatatypes: !s.showDatatypes })),

    setDiagramName: (name) => commit((s) => ({ ...s, name })),
    setDialect: (dialect) => commit((s) => ({ ...s, dialect })),
    setSqlHeader: (sqlHeader) => commit((s) => ({ ...s, sqlHeader })),
    loadSchema: (schema, recordHistory = true) => {
      persistSchema(schema);
      set((s) => ({
        schema,
        past: recordHistory ? [...s.past.slice(-39), s.schema] : s.past,
        future: recordHistory ? [] : s.future,
      }));
    },
    createBlank: (dialect) =>
      commit(() => ({
        id: uid(),
        name: 'Untitled Diagram',
        dialect,
        sqlHeader: '',
        tables: [],
        relationships: [],
        notes: [],
        areas: [],
        enums: [],
        updatedAt: new Date().toISOString(),
      })),

    autoArrange: () =>
      commit((s) => {
        if (s.tables.length === 0) return s;

        const TABLE_W = 272;
        const getH = (t: Table) =>
          t.collapsed ? 44 : 44 + Math.max(1, t.columns.length) * 27;

        const tableMap = new Map<string, Table>();
        for (const t of s.tables) tableMap.set(t.id, t);

        // 1. Construir aristas dirigidas (ref -> fk) sin self-loops
        const outAdj = new Map<string, Set<string>>();
        const inAdj = new Map<string, Set<string>>();
        const undirAdj = new Map<string, Set<string>>();
        for (const t of s.tables) {
          outAdj.set(t.id, new Set());
          inAdj.set(t.id, new Set());
          undirAdj.set(t.id, new Set());
        }

        for (const rel of s.relationships) {
          if (rel.primaryTableId === rel.foreignTableId) continue;
          if (!tableMap.has(rel.primaryTableId) || !tableMap.has(rel.foreignTableId)) continue;

          const fkInfo = getRelationshipFkInfo(rel);
          const fromId = fkInfo ? fkInfo.refTableId : rel.primaryTableId;
          const toId = fkInfo ? fkInfo.fkTableId : rel.foreignTableId;

          outAdj.get(fromId)?.add(toId);
          inAdj.get(toId)?.add(fromId);
          undirAdj.get(fromId)?.add(toId);
          undirAdj.get(toId)?.add(fromId);
        }

        // 2. Separar tablas aisladas (sin relaciones) de componentes conectadas
        const isolated: Table[] = [];
        const connectedIds = new Set<string>();
        for (const t of s.tables) {
          if ((undirAdj.get(t.id)?.size ?? 0) === 0) {
            isolated.push(t);
          } else {
            connectedIds.add(t.id);
          }
        }

        const visitedComp = new Set<string>();
        const components: string[][] = [];
        for (const id of connectedIds) {
          if (visitedComp.has(id)) continue;
          const comp: string[] = [];
          const q: string[] = [id];
          visitedComp.add(id);
          while (q.length > 0) {
            const curr = q.shift()!;
            comp.push(curr);
            for (const nb of undirAdj.get(curr) || []) {
              if (!visitedComp.has(nb)) {
                visitedComp.add(nb);
                q.push(nb);
              }
            }
          }
          components.push(comp);
        }

        // Ordenar componentes de mayor a menor tamaño
        components.sort((a, b) => b.length - a.length);

        const posMap = new Map<string, { x: number; y: number }>();
        const START_X = 80;
        let baseY = 80;
        const ROW_GAP = 88;
        const COMP_GAP = 120;

        for (const comp of components) {
          const compSet = new Set(comp);

          // 3. Asignar niveles topológicos de forma segura ante ciclos (Kahn / BFS con ruptura de ciclo)
          const level = new Map<string, number>();
          const inDeg = new Map<string, number>();
          for (const id of comp) {
            let deg = 0;
            for (const p of inAdj.get(id) || []) {
              if (compSet.has(p)) deg++;
            }
            inDeg.set(id, deg);
          }

          const remaining = new Set(comp);
          const queue: string[] = [];

          const seedZeroIn = () => {
            const zeros = Array.from(remaining).filter((id) => (inDeg.get(id) ?? 0) === 0);
            if (zeros.length > 0) {
              zeros.sort(
                (a, b) => (outAdj.get(b)?.size ?? 0) - (outAdj.get(a)?.size ?? 0)
              );
              for (const z of zeros) {
                level.set(z, level.get(z) ?? 0);
                queue.push(z);
                remaining.delete(z);
              }
              return true;
            }
            return false;
          };

          while (remaining.size > 0 || queue.length > 0) {
            if (queue.length === 0) {
              if (!seedZeroIn()) {
                // Hay un ciclo: elegir el nodo restante con mayor (salida - entrada)
                const pick = Array.from(remaining).sort((a, b) => {
                  const scoreA = (outAdj.get(a)?.size ?? 0) - (inAdj.get(a)?.size ?? 0);
                  const scoreB = (outAdj.get(b)?.size ?? 0) - (inAdj.get(b)?.size ?? 0);
                  return scoreB - scoreA;
                })[0];
                level.set(pick, level.get(pick) ?? 0);
                queue.push(pick);
                remaining.delete(pick);
              }
              continue;
            }

            const curr = queue.shift()!;
            const currLvl = level.get(curr) ?? 0;
            for (const child of outAdj.get(curr) || []) {
              if (!compSet.has(child)) continue;
              if (!remaining.has(child)) continue;
              const prev = level.get(child) ?? 0;
              if (currLvl + 1 > prev) level.set(child, currLvl + 1);
              const nextDeg = (inDeg.get(child) ?? 1) - 1;
              inDeg.set(child, nextDeg);
              if (nextDeg <= 0) {
                queue.push(child);
                remaining.delete(child);
              }
            }
          }

          // Agrupar en columnas por nivel
          const layers = new Map<number, string[]>();
          for (const id of comp) {
            const l = level.get(id) ?? 0;
            if (!layers.has(l)) layers.set(l, []);
            layers.get(l)!.push(id);
          }
          const sortedLevels = Array.from(layers.keys()).sort((a, b) => a - b);

          // 4. Ordenar dentro de cada columna minimizando cruces de aristas exactos + distancia vertical
          const rank = new Map<string, number>();
          const applyOrder = (lvl: number, order: string[]) => {
            layers.set(lvl, order);
            order.forEach((id, idx) => rank.set(id, idx));
          };
          for (const lvl of sortedLevels) {
            applyOrder(lvl, layers.get(lvl)!);
          }

          const countCrossingsBetween = (leftIds: string[], rightIds: string[]): number => {
            const rIdx = new Map<string, number>();
            rightIds.forEach((id, i) => rIdx.set(id, i));
            const edges: Array<[number, number]> = [];
            leftIds.forEach((lid, li) => {
              for (const nb of outAdj.get(lid) || []) {
                const ri = rIdx.get(nb);
                if (ri !== undefined) edges.push([li, ri]);
              }
            });
            let crossings = 0;
            for (let i = 0; i < edges.length; i++) {
              for (let j = i + 1; j < edges.length; j++) {
                const [l1, r1] = edges[i];
                const [l2, r2] = edges[j];
                if ((l1 < l2 && r1 > r2) || (l1 > l2 && r1 < r2)) crossings++;
              }
            }
            return crossings;
          };

          const computeScoreForLevel = (lvlIdx: number, candidate: string[]): number => {
            const lvl = sortedLevels[lvlIdx];
            const prevGroup = lvlIdx > 0 ? layers.get(sortedLevels[lvlIdx - 1])! : null;
            const nextGroup =
              lvlIdx < sortedLevels.length - 1 ? layers.get(sortedLevels[lvlIdx + 1])! : null;

            let crossings = 0;
            let dist = 0;
            const cIdx = new Map<string, number>();
            candidate.forEach((id, i) => cIdx.set(id, i));

            if (prevGroup) {
              crossings += countCrossingsBetween(prevGroup, candidate);
              const pLen = Math.max(1, prevGroup.length - 1);
              const cLen = Math.max(1, candidate.length - 1);
              prevGroup.forEach((pid, pi) => {
                for (const nb of outAdj.get(pid) || []) {
                  const ci = cIdx.get(nb);
                  if (ci !== undefined) dist += Math.abs(pi / pLen - ci / cLen);
                }
              });
            }
            if (nextGroup) {
              crossings += countCrossingsBetween(candidate, nextGroup);
              const nLen = Math.max(1, nextGroup.length - 1);
              const cLen = Math.max(1, candidate.length - 1);
              const nIdx = new Map<string, number>();
              nextGroup.forEach((nid, i) => nIdx.set(nid, i));
              candidate.forEach((cid, ci) => {
                for (const nb of outAdj.get(cid) || []) {
                  const ni = nIdx.get(nb);
                  if (ni !== undefined) dist += Math.abs(ci / cLen - ni / nLen);
                }
              });
            }

            // Penalizar fuerte cualquier cruce; desempatar por menor distancia vertical
            void lvl;
            return crossings * 1000 + dist;
          };

          const permute = (arr: string[]): string[][] => {
            if (arr.length <= 1) return [arr];
            const res: string[][] = [];
            for (let i = 0; i < arr.length; i++) {
              const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
              for (const p of permute(rest)) res.push([arr[i], ...p]);
            }
            return res;
          };

          const sortByNeighbors = (group: string[], getNeighbors: (id: string) => string[]) => {
            group.sort((a, b) => {
              const avg = (id: string) => {
                const nbs = getNeighbors(id)
                  .map((nid) => rank.get(nid))
                  .filter((v): v is number => v !== undefined);
                if (nbs.length === 0) return rank.get(id) ?? 0;
                return nbs.reduce((acc, v) => acc + v, 0) / nbs.length;
              };
              const diff = avg(a) - avg(b);
              if (diff !== 0) return diff;
              return (tableMap.get(a)?.name || '').localeCompare(tableMap.get(b)?.name || '');
            });
            group.forEach((id, idx) => rank.set(id, idx));
          };

          for (let pass = 0; pass < 5; pass++) {
            for (let i = 0; i < sortedLevels.length; i++) {
              const lvl = sortedLevels[i];
              const group = layers.get(lvl)!;
              if (group.length >= 2 && group.length <= 6) {
                let best = group;
                let bestScore = computeScoreForLevel(i, group);
                for (const cand of permute(group)) {
                  const sc = computeScoreForLevel(i, cand);
                  if (sc < bestScore) {
                    bestScore = sc;
                    best = cand;
                  }
                }
                applyOrder(lvl, best);
              } else {
                sortByNeighbors(group, (id) => Array.from(inAdj.get(id) || []));
              }
            }
            for (let i = sortedLevels.length - 1; i >= 0; i--) {
              const lvl = sortedLevels[i];
              const group = layers.get(lvl)!;
              if (group.length >= 2 && group.length <= 6) {
                let best = group;
                let bestScore = computeScoreForLevel(i, group);
                for (const cand of permute(group)) {
                  const sc = computeScoreForLevel(i, cand);
                  if (sc < bestScore) {
                    bestScore = sc;
                    best = cand;
                  }
                }
                applyOrder(lvl, best);
              } else {
                sortByNeighbors(group, (id) => Array.from(outAdj.get(id) || []));
              }
            }
          }

          // 5. Calcular ancho dinámico y centrar verticalmente cada columna
          const layerHeights = new Map<number, number>();
          let maxLayerHeight = 0;
          for (const lvl of sortedLevels) {
            const group = layers.get(lvl)!;
            const totalH =
              group.reduce((acc, id) => acc + getH(tableMap.get(id)!), 0) +
              Math.max(0, group.length - 1) * ROW_GAP;
            layerHeights.set(lvl, totalH);
            maxLayerHeight = Math.max(maxLayerHeight, totalH);
          }

          let curX = START_X;
          for (let i = 0; i < sortedLevels.length; i++) {
            const lvl = sortedLevels[i];
            const group = layers.get(lvl)!;
            const totalH = layerHeights.get(lvl) ?? 0;
            let curY = baseY + Math.round((maxLayerHeight - totalH) / 2);

            for (const id of group) {
              const t = tableMap.get(id)!;
              posMap.set(id, {
                x: Math.round(curX / 16) * 16,
                y: Math.round(curY / 16) * 16,
              });
              curY += getH(t) + ROW_GAP;
            }

            const nextLvlSet = new Set(layers.get(sortedLevels[i + 1]) || []);
            let edgesToNext = 0;
            for (const id of group) {
              for (const nb of outAdj.get(id) || []) {
                if (nextLvlSet.has(nb)) edgesToNext++;
              }
            }
            const colGap = Math.max(176, 136 + edgesToNext * 20);
            curX += TABLE_W + colGap;
          }

          baseY += maxLayerHeight + COMP_GAP;
        }

        // 6. Acomodar tablas aisladas en una cuadrícula ordenada al final
        if (isolated.length > 0) {
          isolated.sort((a, b) => a.name.localeCompare(b.name));
          const cols = Math.max(2, Math.min(4, Math.ceil(Math.sqrt(isolated.length))));
          let curY = baseY;
          for (let i = 0; i < isolated.length; i += cols) {
            const row = isolated.slice(i, i + cols);
            let rowMaxH = 0;
            row.forEach((t, colIdx) => {
              posMap.set(t.id, {
                x: Math.round((START_X + colIdx * (TABLE_W + 110)) / 16) * 16,
                y: Math.round(curY / 16) * 16,
              });
              rowMaxH = Math.max(rowMaxH, getH(t));
            });
            curY += rowMaxH + ROW_GAP;
          }
        }

        return {
          ...s,
          tables: s.tables.map((t) => ({
            ...t,
            ...(posMap.get(t.id) || {}),
          })),
          relationships: s.relationships.map((r) => ({
            ...r,
            startAnchor: undefined,
            endAnchor: undefined,
            controlOffset: undefined,
          })),
        };
      }),

    addTable: (x, y) => {
      const id = `tbl_${uid()}`;
      const existingNames = new Set(
        get().schema.tables.map((t) => t.name.trim().toLowerCase())
      );
      let count = get().schema.tables.length + 1;
      let tableName = `table_${count}`;
      while (existingNames.has(tableName.toLowerCase())) {
        count += 1;
        tableName = `table_${count}`;
      }
      const color = TABLE_COLORS[(count - 1) % TABLE_COLORS.length];
      const dialect = get().schema.dialect;
      const newTable: Table = {
        id,
        name: tableName,
        x: x ?? 120 + ((count - 1) % 3) * 310,
        y: y ?? 100 + Math.floor((count - 1) / 3) * 240,
        color,
        visible: true,
        columns: [
          {
            id: `col_${uid()}`,
            name: 'id',
            type: dialect === 'mysql' ? 'INT' : 'INTEGER',
            nullable: false,
            primary: true,
            unique: true,
            autoIncrement: true,
          },
        ],
      };
      commit((s) => ({ ...s, tables: [...s.tables, newTable] }));
      set({ selectedTableId: id, sidebarTab: 'tables' });
      return id;
    },

    updateTable: (id, patch, recordHistory = true) =>
      commit((s) => {
        const prevTable = s.tables.find((t) => t.id === id);
        if (
          prevTable &&
          patch.name !== undefined &&
          patch.name.trim().toLowerCase() !== prevTable.name.trim().toLowerCase() &&
          findDuplicateTableName(s, id, patch.name)
        ) {
          return s;
        }
        let nextTables = s.tables.map((t) => (t.id === id ? { ...t, ...patch } : t));
        let nextRels = s.relationships;

        // Si se renombra una tabla, actualizar las columnas FKPK prefijadas con el nombre anterior en tablas intermedias
        if (prevTable && patch.name !== undefined && patch.name !== prevTable.name) {
          const oldName = prevTable.name.trim();
          const newName = patch.name.trim();
          if (oldName && newName) {
            const oldLower = oldName.toLowerCase();
            const oldSingLower = oldName.replace(/s$/i, '').toLowerCase();
            const outgoingRels = s.relationships.filter(
              (r) => r.primaryTableId === id && r.foreignTableId !== id
            );

            for (const rel of outgoingRels) {
              const pCol = prevTable.columns.find((c) => c.id === rel.primaryColumnId);
              const childTable = nextTables.find((t) => t.id === rel.foreignTableId);
              const childCol = childTable?.columns.find((c) => c.id === rel.foreignColumnId);
              if (!pCol || !childTable || !childCol || !childCol.primary) continue;

              const pColLower = pCol.name.toLowerCase();
              const childLower = childCol.name.toLowerCase();
              if (
                childLower === `${oldLower}_${pColLower}` ||
                childLower === `${oldSingLower}_${pColLower}`
              ) {
                const updatedFkName = `${newName}_${pCol.name}`;
                nextTables = nextTables.map((t) =>
                  t.id === childTable.id
                    ? {
                        ...t,
                        columns: t.columns.map((c) =>
                          c.id === childCol.id ? { ...c, name: updatedFkName } : c
                        ),
                      }
                    : t
                );
                nextRels = nextRels.map((r) =>
                  r.id === rel.id && r.name.startsWith('fk_')
                    ? { ...r, name: `fk_${childTable.name}_${updatedFkName}_${newName}` }
                    : r
                );
              }
            }
          }
        }

        return {
          ...s,
          tables: nextTables,
          relationships: nextRels,
        };
      }, recordHistory),

    deleteTable: (id) =>
      commit((s) => ({
        ...s,
        tables: s.tables.filter((t) => t.id !== id),
        relationships: s.relationships.filter(
          (r) => r.primaryTableId !== id && r.foreignTableId !== id
        ),
      })),

    deleteTables: (ids) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      commit((s) => ({
        ...s,
        tables: s.tables.filter((t) => !idSet.has(t.id)),
        relationships: s.relationships.filter(
          (r) => !idSet.has(r.primaryTableId) && !idSet.has(r.foreignTableId)
        ),
      }));
      set({ selectedTableId: null, selectedRelId: null });
    },

    moveTable: (id, x, y) => {
      const snap = get().snapToGrid;
      const nx = snap ? Math.round(x / 16) * 16 : x;
      const ny = snap ? Math.round(y / 16) * 16 : y;
      commit(
        (s) => ({
          ...s,
          tables: s.tables.map((t) => (t.id === id ? { ...t, x: nx, y: ny } : t)),
        }),
        false
      );
    },

    moveTables: (positions) => {
      const snap = get().snapToGrid;
      commit(
        (s) => ({
          ...s,
          tables: s.tables.map((t) => {
            const p = positions[t.id];
            if (!p) return t;
            const nx = snap ? Math.round(p.x / 16) * 16 : p.x;
            const ny = snap ? Math.round(p.y / 16) * 16 : p.y;
            return { ...t, x: nx, y: ny };
          }),
        }),
        false
      );
    },

    addColumn: (tableId) =>
      commit((s) => {
        const allNames = new Set(
          s.tables.flatMap((tb) => tb.columns.map((c) => c.name.trim().toLowerCase()))
        );
        return {
          ...s,
          tables: s.tables.map((t) => {
            if (t.id !== tableId) return t;
            let idx = t.columns.length + 1;
            let candidate = `column_${idx}`;
            while (allNames.has(candidate.toLowerCase())) {
              idx += 1;
              candidate = `column_${idx}`;
            }
            return {
              ...t,
              columns: [
                ...t.columns,
                {
                  id: `col_${uid()}`,
                  name: candidate,
                  type: s.dialect === 'sqlite' ? 'TEXT' : 'VARCHAR',
                  size: s.dialect === 'sqlite' ? undefined : '255',
                  nullable: true,
                  primary: false,
                  unique: false,
                  autoIncrement: false,
                },
              ],
            };
          }),
        };
      }),

    updateColumn: (tableId, colId, patch) =>
      commit((s) => {
        const normalizeFkType = (t: string) =>
          t === 'SERIAL'
            ? 'INTEGER'
            : t === 'BIGSERIAL'
              ? 'BIGINT'
              : t === 'SMALLSERIAL'
                ? 'SMALLINT'
                : t;

        const origTable = s.tables.find((t) => t.id === tableId);
        const origCol = origTable?.columns.find((c) => c.id === colId);
        if (!origTable || !origCol) return s;

        // Bloquear nombres duplicados con cualquier otra tabla (excepto cadena FK/FKPK enlazada)
        if (
          patch.name !== undefined &&
          patch.name.trim().toLowerCase() !== origCol.name.trim().toLowerCase()
        ) {
          const dup = findDuplicateColumnName(s, tableId, colId, patch.name);
          if (dup) return s;
        }

        let nextTables = s.tables.map((t) =>
          t.id === tableId
            ? {
                ...t,
                columns: t.columns.map((c) => (c.id === colId ? { ...c, ...patch } : c)),
              }
            : t
        );
        let nextRels = s.relationships;

        // Propagar cambios (nombre, tipo, tamaño) a TODAS las columnas FK y FKPK dependientes en tiempo real
        const typeChanged = patch.type !== undefined && patch.type !== origCol.type;
        const sizeChanged = patch.size !== undefined && patch.size !== origCol.size;
        const nameChanged = patch.name !== undefined && patch.name !== origCol.name;

        if (typeChanged || sizeChanged || nameChanged) {
          const queue: Array<{
            parentTableId: string;
            parentColId: string;
            oldName: string;
            newName: string;
            newType: string;
            newSize?: string;
          }> = [
            {
              parentTableId: tableId,
              parentColId: colId,
              oldName: origCol.name,
              newName: patch.name ?? origCol.name,
              newType: patch.type ?? origCol.type,
              newSize: patch.size !== undefined ? patch.size : origCol.size,
            },
          ];
          const visited = new Set<string>([`${tableId}:${colId}`]);

          while (queue.length > 0) {
            const current = queue.shift()!;
            const parentTable = nextTables.find((t) => t.id === current.parentTableId);
            if (!parentTable) continue;

            for (const rel of nextRels) {
              const fkInfo = getRelationshipFkInfo(rel);
              if (
                !fkInfo ||
                fkInfo.refTableId !== current.parentTableId ||
                fkInfo.refColumnId !== current.parentColId
              ) {
                continue;
              }

              const fkKey = `${fkInfo.fkTableId}:${fkInfo.fkColumnId}`;
              if (visited.has(fkKey)) continue;
              visited.add(fkKey);

              const childTable = nextTables.find((t) => t.id === fkInfo.fkTableId);
              const childCol = childTable?.columns.find((c) => c.id === fkInfo.fkColumnId);
              if (!childTable || !childCol) continue;

              const fkPatch: Partial<Column> = {};
              if (typeChanged) fkPatch.type = normalizeFkType(current.newType);
              if (sizeChanged) fkPatch.size = current.newSize;

              let nextChildColName = childCol.name;
              // Sincronizar nombre tanto para FK comunes como para FKPK (excepto recursivas en la misma tabla)
              if (nameChanged && fkInfo.refTableId !== fkInfo.fkTableId) {
                const candidateDirect = current.newName;
                const candidatePrefixed = `${parentTable.name}_${current.newName}`;
                const otherNames = new Set(
                  childTable.columns
                    .filter((c) => c.id !== childCol.id)
                    .map((c) => c.name.toLowerCase())
                );

                if (candidateDirect.trim()) {
                  nextChildColName = otherNames.has(candidateDirect.toLowerCase())
                    ? candidatePrefixed
                    : candidateDirect;
                } else {
                  nextChildColName = candidateDirect;
                }

                if (nextChildColName !== childCol.name) {
                  fkPatch.name = nextChildColName;
                }
              }

              if (Object.keys(fkPatch).length > 0) {
                const prevChildName = childCol.name;
                nextTables = nextTables.map((t) =>
                  t.id === childTable.id
                    ? {
                        ...t,
                        columns: t.columns.map((c) =>
                          c.id === childCol.id ? { ...c, ...fkPatch } : c
                        ),
                      }
                    : t
                );

                if (fkPatch.name) {
                  nextRels = nextRels.map((r) =>
                    r.id === rel.id && r.name.startsWith('fk_')
                      ? {
                          ...r,
                          name: `fk_${childTable.name}_${fkPatch.name}_${parentTable.name}`,
                        }
                      : r
                  );
                }

                queue.push({
                  parentTableId: childTable.id,
                  parentColId: childCol.id,
                  oldName: prevChildName,
                  newName: nextChildColName,
                  newType: fkPatch.type ?? childCol.type,
                  newSize: fkPatch.size !== undefined ? fkPatch.size : childCol.size,
                });
              }
            }
          }
        }

        return {
          ...s,
          tables: nextTables,
          relationships: nextRels,
        };
      }),

    deleteColumn: (tableId, colId) =>
      commit((s) => ({
        ...s,
        tables: s.tables.map((t) =>
          t.id === tableId
            ? { ...t, columns: t.columns.filter((c) => c.id !== colId) }
            : t
        ),
        relationships: s.relationships.filter(
          (r) => r.primaryColumnId !== colId && r.foreignColumnId !== colId
        ),
      })),

    addRelationship: (
      primaryTableId,
      primaryColumnId,
      foreignTableId,
      foreignColumnId,
      options
    ) => {
      const state = get().schema;
      const pTable = state.tables.find((t) => t.id === primaryTableId);
      const fTable = state.tables.find((t) => t.id === foreignTableId);
      if (!pTable || !fTable) return;

      const pCol = pTable.columns.find((c) => c.id === primaryColumnId);
      if (!pCol) return;

      let resolvedForeignColId = foreignColumnId;
      let resolvedForeignColName =
        fTable.columns.find((c) => c.id === foreignColumnId)?.name || 'fk_col';
      let newColToAdd: Column | null = null;

      if (options?.newForeignColName) {
        const colId = `col_${uid()}`;
        resolvedForeignColId = colId;
        resolvedForeignColName = options.newForeignColName;
        newColToAdd = {
          id: colId,
          name: options.newForeignColName,
          type:
            pCol.type === 'SERIAL'
              ? 'INTEGER'
              : pCol.type === 'BIGSERIAL'
                ? 'BIGINT'
                : pCol.type === 'SMALLSERIAL'
                  ? 'SMALLINT'
                  : pCol.type,
          size: pCol.size,
          nullable: options?.makePrimary ? false : primaryTableId === foreignTableId,
          primary: Boolean(options?.makePrimary),
          unique: false,
          autoIncrement: false,
        };
      }

      if (primaryTableId === foreignTableId && primaryColumnId === resolvedForeignColId) return;

      const exists = state.relationships.some(
        (r) =>
          (r.primaryColumnId === primaryColumnId && r.foreignColumnId === resolvedForeignColId) ||
          (r.primaryColumnId === resolvedForeignColId && r.foreignColumnId === primaryColumnId)
      );
      if (exists) return;

      const rel: Relationship = {
        id: `rel_${uid()}`,
        name: `fk_${fTable.name}_${resolvedForeignColName}_${pTable.name}`,
        primaryTableId,
        primaryColumnId,
        foreignTableId,
        foreignColumnId: resolvedForeignColId,
        cardinality: options?.cardinality ?? 'one_to_many',
        onUpdate: options?.onUpdate ?? 'CASCADE',
        onDelete: options?.onDelete ?? 'CASCADE',
      };

      commit((s) => ({
        ...s,
        tables: s.tables.map((t) => {
          if (t.id !== foreignTableId) return t;
          if (newColToAdd) {
            return { ...t, columns: [...t.columns, newColToAdd] };
          }
          if (options?.makePrimary) {
            return {
              ...t,
              columns: t.columns.map((c) =>
                c.id === resolvedForeignColId ? { ...c, primary: true, nullable: false } : c
              ),
            };
          }
          return t;
        }),
        relationships: [...s.relationships, rel],
      }));
    },

    createManyToManyRelationship: (tableAId, colAId, tableBId, colBId, options) => {
      const state = get().schema;
      const tableA = state.tables.find((t) => t.id === tableAId);
      const tableB = state.tables.find((t) => t.id === tableBId);
      if (!tableA || !tableB) return;

      const colA = tableA.columns.find((c) => c.id === colAId);
      const colB = tableB.columns.find((c) => c.id === colBId);
      if (!colA || !colB) return;

      const normalizeType = (t: string) =>
        t === 'SERIAL'
          ? 'INTEGER'
          : t === 'BIGSERIAL'
            ? 'BIGINT'
            : t === 'SMALLSERIAL'
              ? 'SMALLINT'
              : t;

      const isSelf = tableA.id === tableB.id;
      const junctionId = `tbl_${uid()}`;
      const junctionName = isSelf ? `${tableA.name}_rel` : `${tableA.name}_${tableB.name}`;
      const fkColAId = `col_${uid()}`;
      const fkColBId = `col_${uid()}`;
      const sameColName = colA.name.toLowerCase() === colB.name.toLowerCase();
      const fkColAName = isSelf
        ? `${tableA.name.replace(/s$/i, '')}_origen_${colA.name}`
        : sameColName || colA.name.toLowerCase() === 'id'
          ? `${tableA.name}_${colA.name}`
          : colA.name;
      const fkColBName = isSelf
        ? `${tableB.name.replace(/s$/i, '')}_destino_${colB.name}`
        : sameColName || colB.name.toLowerCase() === 'id'
          ? `${tableB.name}_${colB.name}`
          : colB.name;

      const junctionTable: Table = {
        id: junctionId,
        name: junctionName,
        x: isSelf ? tableA.x + 340 : Math.round((tableA.x + tableB.x) / 2),
        y: isSelf ? tableA.y : Math.round((tableA.y + tableB.y) / 2),
        color: '#8b5cf6',
        visible: true,
        columns: [
          {
            id: fkColAId,
            name: fkColAName,
            type: normalizeType(colA.type),
            size: colA.size,
            nullable: false,
            primary: true,
            unique: false,
            autoIncrement: false,
          },
          {
            id: fkColBId,
            name: fkColBName,
            type: normalizeType(colB.type),
            size: colB.size,
            nullable: false,
            primary: true,
            unique: false,
            autoIncrement: false,
          },
        ],
      };

      const onUpdate = options?.onUpdate ?? 'CASCADE';
      const onDelete = options?.onDelete ?? 'CASCADE';

      const relA: Relationship = {
        id: `rel_${uid()}`,
        name: `fk_${junctionName}_${fkColAName}_${tableA.name}`,
        primaryTableId: tableA.id,
        primaryColumnId: colA.id,
        foreignTableId: junctionId,
        foreignColumnId: fkColAId,
        cardinality: 'one_to_many',
        onUpdate,
        onDelete,
      };

      const relB: Relationship = {
        id: `rel_${uid()}`,
        name: `fk_${junctionName}_${fkColBName}_${tableB.name}`,
        primaryTableId: tableB.id,
        primaryColumnId: colB.id,
        foreignTableId: junctionId,
        foreignColumnId: fkColBId,
        cardinality: 'one_to_many',
        onUpdate,
        onDelete,
      };

      commit((s) => ({
        ...s,
        tables: [...s.tables, junctionTable],
        relationships: [...s.relationships, relA, relB],
      }));
      set({ selectedTableId: junctionId });
    },

    convertRelationshipToManyToMany: (relId, colAId, colBId, options) => {
      const state = get().schema;
      const rel = state.relationships.find((r) => r.id === relId);
      if (!rel) return;

      const tableA = state.tables.find((t) => t.id === rel.primaryTableId);
      const tableB = state.tables.find((t) => t.id === rel.foreignTableId);
      if (!tableA || !tableB) return;

      const resolvedColAId =
        colAId || tableA.columns.find((c) => c.primary)?.id || rel.primaryColumnId;
      const resolvedColBId =
        colBId || tableB.columns.find((c) => c.primary)?.id || rel.foreignColumnId;

      const colA = tableA.columns.find((c) => c.id === resolvedColAId);
      const colB = tableB.columns.find((c) => c.id === resolvedColBId);
      if (!colA || !colB) return;

      const normalizeType = (t: string) =>
        t === 'SERIAL'
          ? 'INTEGER'
          : t === 'BIGSERIAL'
            ? 'BIGINT'
            : t === 'SMALLSERIAL'
              ? 'SMALLINT'
              : t;

      const isSelf = tableA.id === tableB.id;
      const junctionId = `tbl_${uid()}`;
      const junctionName = isSelf ? `${tableA.name}_rel` : `${tableA.name}_${tableB.name}`;
      const fkColAId = `col_${uid()}`;
      const fkColBId = `col_${uid()}`;
      const sameColName = colA.name.toLowerCase() === colB.name.toLowerCase();
      const fkColAName = isSelf
        ? `${tableA.name.replace(/s$/i, '')}_origen_${colA.name}`
        : sameColName || colA.name.toLowerCase() === 'id'
          ? `${tableA.name}_${colA.name}`
          : colA.name;
      const fkColBName = isSelf
        ? `${tableB.name.replace(/s$/i, '')}_destino_${colB.name}`
        : sameColName || colB.name.toLowerCase() === 'id'
          ? `${tableB.name}_${colB.name}`
          : colB.name;

      const junctionTable: Table = {
        id: junctionId,
        name: junctionName,
        x: isSelf ? tableA.x + 340 : Math.round((tableA.x + tableB.x) / 2),
        y: isSelf ? tableA.y : Math.round((tableA.y + tableB.y) / 2),
        color: '#8b5cf6',
        visible: true,
        columns: [
          {
            id: fkColAId,
            name: fkColAName,
            type: normalizeType(colA.type),
            size: colA.size,
            nullable: false,
            primary: true,
            unique: false,
            autoIncrement: false,
          },
          {
            id: fkColBId,
            name: fkColBName,
            type: normalizeType(colB.type),
            size: colB.size,
            nullable: false,
            primary: true,
            unique: false,
            autoIncrement: false,
          },
        ],
      };

      const onUpdate = options?.onUpdate ?? rel.onUpdate;
      const onDelete = options?.onDelete ?? rel.onDelete;

      const relA: Relationship = {
        id: `rel_${uid()}`,
        name: `fk_${junctionName}_${fkColAName}_${tableA.name}`,
        primaryTableId: tableA.id,
        primaryColumnId: colA.id,
        foreignTableId: junctionId,
        foreignColumnId: fkColAId,
        cardinality: 'one_to_many',
        onUpdate,
        onDelete,
      };

      const relB: Relationship = {
        id: `rel_${uid()}`,
        name: `fk_${junctionName}_${fkColBName}_${tableB.name}`,
        primaryTableId: tableB.id,
        primaryColumnId: colB.id,
        foreignTableId: junctionId,
        foreignColumnId: fkColBId,
        cardinality: 'one_to_many',
        onUpdate,
        onDelete,
      };

      commit((s) => ({
        ...s,
        tables: [...s.tables, junctionTable],
        relationships: [
          ...s.relationships.filter((r) => r.id !== relId),
          relA,
          relB,
        ],
      }));
      set({ selectedTableId: junctionId, selectedRelId: null });
    },

    updateRelationship: (id, patch, recordHistory = true) =>
      commit((s) => {
        const existing = s.relationships.find((r) => r.id === id);
        if (!existing) return s;

        const nextCard = patch.cardinality ?? existing.cardinality;
        const cardinalityChanged =
          patch.cardinality !== undefined && patch.cardinality !== existing.cardinality;

        if (!cardinalityChanged) {
          return {
            ...s,
            relationships: s.relationships.map((r) => (r.id === id ? { ...r, ...patch } : r)),
          };
        }

        const normalizeFkType = (t: string) =>
          t === 'SERIAL'
            ? 'INTEGER'
            : t === 'BIGSERIAL'
              ? 'BIGINT'
              : t === 'SMALLSERIAL'
                ? 'SMALLINT'
                : t;

        let nextTables = s.tables;
        const updatedRel: Relationship = { ...existing, ...patch };

        // 1. Limpiar columna FK anterior si ya no cumple condición de FK (p.ej. al pasar a 1:1 o invertir lado N)
        const oldFk = getRelationshipFkInfo(existing);
        const newFk = getRelationshipFkInfo(updatedRel);
        const fkSideChanged =
          oldFk &&
          (!newFk ||
            oldFk.fkTableId !== newFk.fkTableId ||
            oldFk.fkColumnId !== newFk.fkColumnId);

        if (fkSideChanged && oldFk) {
          const oldFkTable = nextTables.find((t) => t.id === oldFk.fkTableId);
          const oldFkCol = oldFkTable?.columns.find((c) => c.id === oldFk.fkColumnId);
          const usedByOtherRel = s.relationships.some(
            (r) =>
              r.id !== id &&
              ((r.primaryTableId === oldFk.fkTableId && r.primaryColumnId === oldFk.fkColumnId) ||
                (r.foreignTableId === oldFk.fkTableId && r.foreignColumnId === oldFk.fkColumnId))
          );

          // Si era una columna FK no-PK y no usada por otra relación, eliminarla y re-enlazar a la PK de esa tabla
          if (oldFkTable && oldFkCol && !oldFkCol.primary && !usedByOtherRel) {
            const fallbackPk =
              oldFkTable.columns.find((c) => c.primary && c.id !== oldFkCol.id) ||
              oldFkTable.columns.find((c) => c.id !== oldFkCol.id);

            nextTables = nextTables.map((t) =>
              t.id === oldFkTable.id
                ? { ...t, columns: t.columns.filter((c) => c.id !== oldFkCol.id) }
                : t
            );

            if (fallbackPk) {
              if (oldFk.fkTableId === updatedRel.foreignTableId) {
                updatedRel.foreignColumnId = fallbackPk.id;
              } else if (oldFk.fkTableId === updatedRel.primaryTableId) {
                updatedRel.primaryColumnId = fallbackPk.id;
              }
            }
          }
        }

        // 2. Si pasa a 1:N o N:1 y el nuevo lado N estaba apuntando directo a su PK (sin columna FK), crear la columna FK
        if (nextCard === 'one_to_many' || nextCard === 'many_to_one') {
          const fkSideTableId =
            nextCard === 'one_to_many' ? updatedRel.foreignTableId : updatedRel.primaryTableId;
          const fkSideColId =
            nextCard === 'one_to_many' ? updatedRel.foreignColumnId : updatedRel.primaryColumnId;
          const refSideTableId =
            nextCard === 'one_to_many' ? updatedRel.primaryTableId : updatedRel.foreignTableId;
          const refSideColId =
            nextCard === 'one_to_many' ? updatedRel.primaryColumnId : updatedRel.foreignColumnId;

          const fkTable = nextTables.find((t) => t.id === fkSideTableId);
          const refTable = nextTables.find((t) => t.id === refSideTableId);
          const fkCol = fkTable?.columns.find((c) => c.id === fkSideColId);
          const refCol =
            refTable?.columns.find((c) => c.id === refSideColId) ||
            refTable?.columns.find((c) => c.primary) ||
            refTable?.columns[0];

          if (fkTable && refTable && refCol && (!fkCol || fkCol.primary)) {
            const isSelf = fkTable.id === refTable.id;
            const suggestedName = isSelf
              ? `parent_${refTable.name.replace(/s$/i, '')}_id`
              : `${refTable.name.replace(/s$/i, '')}_id`;
            const existingCandidate = fkTable.columns.find(
              (c) =>
                c.name.toLowerCase() === suggestedName.toLowerCase() &&
                !(isSelf && c.id === refCol.id)
            );

            let resolvedColId = existingCandidate?.id;
            if (!resolvedColId) {
              resolvedColId = `col_${uid()}`;
              const newFkCol: Column = {
                id: resolvedColId,
                name: suggestedName,
                type: normalizeFkType(refCol.type),
                size: refCol.size,
                nullable: isSelf,
                primary: false,
                unique: false,
                autoIncrement: false,
              };
              nextTables = nextTables.map((t) =>
                t.id === fkTable.id ? { ...t, columns: [...t.columns, newFkCol] } : t
              );
            }

            if (nextCard === 'one_to_many') {
              updatedRel.foreignColumnId = resolvedColId;
              updatedRel.primaryColumnId = refCol.id;
            } else {
              updatedRel.primaryColumnId = resolvedColId;
              updatedRel.foreignColumnId = refCol.id;
            }
          }
        }

        return {
          ...s,
          tables: nextTables,
          relationships: s.relationships.map((r) => (r.id === id ? updatedRel : r)),
        };
      }, recordHistory),

    deleteRelationship: (id) => {
      commit((s) => {
        const rel = s.relationships.find((r) => r.id === id);
        if (!rel) return s;

        const remainingRels = s.relationships.filter((r) => r.id !== id);
        const fkInfo = getRelationshipFkInfo(rel);
        let nextTables = s.tables;

        // Si la relación tenía una columna FK o FKPK, eliminar esa columna SIN borrar la tabla
        if (fkInfo) {
          const stillUsed = remainingRels.some(
            (r) =>
              (r.primaryTableId === fkInfo.fkTableId && r.primaryColumnId === fkInfo.fkColumnId) ||
              (r.foreignTableId === fkInfo.fkTableId && r.foreignColumnId === fkInfo.fkColumnId)
          );

          if (!stillUsed) {
            nextTables = s.tables.map((t) =>
              t.id === fkInfo.fkTableId
                ? {
                    ...t,
                    columns: t.columns.filter((c) => c.id !== fkInfo.fkColumnId),
                  }
                : t
            );
          }
        }

        return {
          ...s,
          tables: nextTables,
          relationships: remainingRels,
        };
      });
      if (get().selectedRelId === id) {
        set({ selectedRelId: null });
      }
    },

    swapRelationship: (id) =>
      commit((s) => ({
        ...s,
        relationships: s.relationships.map((r) =>
          r.id === id
            ? {
                ...r,
                primaryTableId: r.foreignTableId,
                primaryColumnId: r.foreignColumnId,
                foreignTableId: r.primaryTableId,
                foreignColumnId: r.primaryColumnId,
              }
            : r
        ),
      })),

    autoConnectForeignKeys: () => {
      const s = get().schema;
      let added = 0;
      const newRels: Relationship[] = [];

      for (const fTable of s.tables) {
        for (const fCol of fTable.columns) {
          if (!fCol.name.endsWith('_id')) continue;
          const prefix = fCol.name.slice(0, -3).toLowerCase();
          const pTable = s.tables.find(
            (t) =>
              t.id !== fTable.id &&
              (t.name.toLowerCase() === prefix || t.name.toLowerCase() === `${prefix}s`)
          );
          if (!pTable) continue;
          const pCol = pTable.columns.find((c) => c.primary) || pTable.columns[0];
          if (!pCol) continue;

          const exists = [...s.relationships, ...newRels].some(
            (r) => r.primaryColumnId === pCol.id && r.foreignColumnId === fCol.id
          );
          if (!exists) {
            newRels.push({
              id: `rel_${uid()}`,
              name: `fk_${fTable.name}_${fCol.name}_${pTable.name}`,
              primaryTableId: pTable.id,
              primaryColumnId: pCol.id,
              foreignTableId: fTable.id,
              foreignColumnId: fCol.id,
              cardinality: 'one_to_many',
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            });
            added++;
          }
        }
      }

      if (added > 0) {
        commit((prev) => ({
          ...prev,
          relationships: [...prev.relationships, ...newRels],
        }));
      }
      return added;
    },

    addNote: (x, y) =>
      commit((s) => ({
        ...s,
        notes: [
          ...s.notes,
          {
            id: `note_${uid()}`,
            title: `Nota ${s.notes.length + 1}`,
            content: 'Escribe aquí una aclaración o regla de negocio...',
            x: x ?? 200,
            y: y ?? 200,
            color: '#fef08a',
          },
        ],
      })),

    updateNote: (id, patch, recordHistory = true) =>
      commit(
        (s) => ({
          ...s,
          notes: s.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
        }),
        recordHistory
      ),

    deleteNote: (id) =>
      commit((s) => ({
        ...s,
        notes: s.notes.filter((n) => n.id !== id),
      })),

    addArea: () =>
      commit((s) => ({
        ...s,
        areas: [
          ...s.areas,
          {
            id: `area_${uid()}`,
            name: `Dominio ${s.areas.length + 1}`,
            x: 80,
            y: 80,
            width: 360,
            height: 260,
            color: '#6366f1',
            visible: true,
          },
        ],
      })),

    updateArea: (id, patch, recordHistory = true) =>
      commit(
        (s) => ({
          ...s,
          areas: s.areas.map((a) => (a.id === id ? { ...a, ...patch } : a)),
        }),
        recordHistory
      ),

    deleteArea: (id) =>
      commit((s) => ({
        ...s,
        areas: s.areas.filter((a) => a.id !== id),
      })),

    addEnum: () =>
      commit((s) => ({
        ...s,
        enums: [
          ...s.enums,
          {
            id: `enum_${uid()}`,
            name: `enum_${s.enums.length + 1}`,
            values: ['valor_1', 'valor_2'],
          },
        ],
      })),

    updateEnum: (id, patch) =>
      commit((s) => ({
        ...s,
        enums: s.enums.map((e) => (e.id === id ? { ...e, ...patch } : e)),
      })),

    deleteEnum: (id) =>
      commit((s) => ({
        ...s,
        enums: s.enums.filter((e) => e.id !== id),
      })),
  };
});
