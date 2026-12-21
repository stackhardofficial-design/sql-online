import { create } from 'zustand';
import { computeAutoLayout } from '../utils/autoLayout';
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

let lastCursorWorldPos: { x: number; y: number } | null = null;

export function setLastCursorWorldPos(x: number, y: number) {
  lastCursorWorldPos = { x, y };
}

export function getLastCursorWorldPos(): { x: number; y: number } | null {
  return lastCursorWorldPos;
}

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

function normalizeFkType(t: string): string {
  if (t === 'SERIAL') return 'INTEGER';
  if (t === 'BIGSERIAL') return 'BIGINT';
  if (t === 'SMALLSERIAL') return 'SMALLINT';
  return t;
}

/**
 * Repara relaciones 1:N / N:1 donde la FK no se pasó correctamente al lado "muchos" (0..*)
 * — p.ej. cuando la relación quedó apuntando a la propia PK de la tabla hija (ej. codProducto
 * como FKPK en vez de recibir codCategoria desde CategoriaProducto) y limpia columnas huérfanas
 * `${hija}_id` en el lado "uno" (1).
 */
export function normalizeDiagramRelationships(schema: DiagramSchema): DiagramSchema {
  if (!schema || !Array.isArray(schema.tables) || !Array.isArray(schema.relationships)) {
    return schema;
  }

  let changed = false;
  let nextTables = schema.tables.map((t) => ({ ...t, columns: [...t.columns] }));
  let nextRels = schema.relationships.map((r) => ({ ...r }));

  // Contar cuántas relaciones entrantes FKPK tiene cada tabla (para detectar tablas intermedias reales N:N)
  const incomingCountByTable = new Map<string, number>();
  for (const rel of nextRels) {
    const fk = getRelationshipFkInfo(rel);
    if (!fk || fk.fkTableId === fk.refTableId) continue;
    incomingCountByTable.set(fk.fkTableId, (incomingCountByTable.get(fk.fkTableId) ?? 0) + 1);
  }

  for (let i = 0; i < nextRels.length; i++) {
    const rel = nextRels[i];
    const fkInfo = getRelationshipFkInfo(rel);
    if (!fkInfo || fkInfo.fkTableId === fkInfo.refTableId) continue;

    const refTableIdx = nextTables.findIndex((t) => t.id === fkInfo.refTableId);
    const fkTableIdx = nextTables.findIndex((t) => t.id === fkInfo.fkTableId);
    if (refTableIdx === -1 || fkTableIdx === -1) continue;

    const refTable = nextTables[refTableIdx];
    const fkTable = nextTables[fkTableIdx];
    const refCol =
      refTable.columns.find((c) => c.id === fkInfo.refColumnId) ||
      refTable.columns.find((c) => c.primary) ||
      refTable.columns[0];
    if (!refCol) continue;

    const fkCol = fkTable.columns.find((c) => c.id === fkInfo.fkColumnId);

    // Determinar si es una tabla intermedia real (2+ FK que son PK)
    const fkPkLinks = nextRels.filter((r) => {
      const info = getRelationshipFkInfo(r);
      if (!info || info.fkTableId !== fkTable.id) return false;
      const col = fkTable.columns.find((c) => c.id === info.fkColumnId);
      return Boolean(col?.primary);
    }).length;
    const isJunction = fkPkLinks >= 2;

    const wrongOwnPk =
      Boolean(fkCol?.primary) &&
      !isJunction &&
      fkCol!.name.trim().toLowerCase() !== refCol.name.trim().toLowerCase();

    if (!fkCol || wrongOwnPk) {
      // Buscar si ya existe en fkTable una columna con el nombre de la PK referenciada (ej. codCategoria)
      const desiredName = refCol.name.trim() || `${refTable.name.replace(/s$/i, '')}_id`;
      let targetCol = fkTable.columns.find(
        (c) => c.name.trim().toLowerCase() === desiredName.toLowerCase() && !c.primary
      );

      if (!targetCol) {
        const newCol: Column = {
          id: `col_${uid()}`,
          name: desiredName,
          type: normalizeFkType(refCol.type),
          size: refCol.size,
          nullable: false,
          primary: false,
          unique: false,
          autoIncrement: false,
        };
        fkTable.columns.push(newCol);
        targetCol = newCol;
      }

      if (rel.cardinality === 'one_to_many') {
        nextRels[i] = {
          ...rel,
          primaryColumnId: refCol.id,
          foreignColumnId: targetCol.id,
        };
      } else {
        nextRels[i] = {
          ...rel,
          primaryColumnId: targetCol.id,
          foreignColumnId: refCol.id,
        };
      }
      changed = true;

      // Limpiar columna huérfana `${fkTable.name}_id` en el lado "1" (ej. Producto_id en CategoriaProducto)
      const orphanPattern = `${fkTable.name.replace(/s$/i, '')}_id`.toLowerCase();
      const orphanCol = refTable.columns.find(
        (c) =>
          !c.primary &&
          c.name.trim().toLowerCase() === orphanPattern &&
          !nextRels.some(
            (r) =>
              (r.primaryTableId === refTable.id && r.primaryColumnId === c.id) ||
              (r.foreignTableId === refTable.id && r.foreignColumnId === c.id)
          )
      );
      if (orphanCol) {
        refTable.columns = refTable.columns.filter((c) => c.id !== orphanCol.id);
      }
    }
  }

  // Limpiar relaciones y columnas huérfanas / auto-nombradas inválidas (ej. Factura_id en Factura y Semana, Producto_id, ConfigPrecio_id, Venta_id)
  const tableNamePatterns = new Set<string>();
  for (const t of nextTables) {
    const lower = t.name.trim().toLowerCase();
    if (lower) {
      tableNamePatterns.add(`${lower}_id`);
      tableNamePatterns.add(`${lower.replace(/s$/i, '')}_id`);
    }
  }

  // Detectar relaciones no-recursivas cuya columna FK es erróneamente `<nombreDeLaPropiaTabla>_id`
  // (ej. Semana -> Factura apuntando a Factura_id dentro de Semana y de Factura)
  const badRelIds = new Set<string>();
  for (const rel of nextRels) {
    if (rel.primaryTableId === rel.foreignTableId) continue;
    const fkInfo = getRelationshipFkInfo(rel);
    if (!fkInfo) continue;
    const refTable = nextTables.find((t) => t.id === fkInfo.refTableId);
    const fkTable = nextTables.find((t) => t.id === fkInfo.fkTableId);
    if (!refTable || !fkTable) continue;
    const fkCol = fkTable.columns.find((c) => c.id === fkInfo.fkColumnId);
    const refCol = refTable.columns.find((c) => c.id === fkInfo.refColumnId);
    const selfIdPattern = `${fkTable.name.trim().toLowerCase()}_id`;
    if (
      fkCol &&
      !fkCol.primary &&
      fkCol.name.trim().toLowerCase() === selfIdPattern &&
      refCol &&
      !refCol.primary &&
      refCol.name.trim().toLowerCase() === selfIdPattern
    ) {
      badRelIds.add(rel.id);
    }
  }
  if (badRelIds.size > 0) {
    nextRels = nextRels.filter((r) => !badRelIds.has(r.id));
    changed = true;
  }

  for (const t of nextTables) {
    const selfIdPattern = `${t.name.trim().toLowerCase()}_id`;
    const filtered = t.columns.filter((c) => {
      if (c.primary) return true;
      const cLower = c.name.trim().toLowerCase();
      const usedInRel = nextRels.some(
        (r) =>
          (r.primaryTableId === t.id && r.primaryColumnId === c.id) ||
          (r.foreignTableId === t.id && r.foreignColumnId === c.id)
      );
      if (usedInRel) return true;
      // Si es una columna huérfana con patrón `<tabla>_id` (incluida la propia tabla), eliminarla
      if (cLower === selfIdPattern || tableNamePatterns.has(cLower)) {
        return false;
      }
      return true;
    });
    if (filtered.length !== t.columns.length) {
      t.columns = filtered;
      changed = true;
    }
  }

  // Limpiar nombres automáticos antiguos "fk_..." para que las relaciones queden vacías por defecto
  for (let i = 0; i < nextRels.length; i++) {
    const r = nextRels[i];
    if (typeof r.name === 'string' && /^fk_/i.test(r.name.trim())) {
      nextRels[i] = { ...r, name: undefined };
      changed = true;
    }
  }

  if (!changed) return schema;
  return {
    ...schema,
    tables: nextTables,
    relationships: nextRels,
  };
}

function loadInitialSchema(): DiagramSchema {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DiagramSchema;
      const healed = normalizeDiagramRelationships(parsed);
      if (healed !== parsed) persistSchema(healed);
      return healed;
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
  loadSchema: (schema: DiagramSchema, recordHistory?: boolean, fromRemote?: boolean) => void;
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
      name?: string;
      cardinality?: Cardinality;
      startLabel?: string;
      endLabel?: string;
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
    loadSchema: (schema, recordHistory = true, fromRemote = false) => {
      const next = fromRemote ? schema : normalizeDiagramRelationships(schema);
      persistSchema(next);
      set((s) => ({
        schema: next,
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
        const posMap = computeAutoLayout(s.tables, s.relationships);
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
      const snap = get().snapToGrid;
      const existingTables = get().schema.tables;

      let targetX: number;
      let targetY: number;
      if (x !== undefined && y !== undefined) {
        targetX = x;
        targetY = y;
      } else if (lastCursorWorldPos) {
        // Ubicar la nueva tabla cerca/centrada respecto a la posición actual del cursor
        targetX = lastCursorWorldPos.x - 136;
        targetY = lastCursorWorldPos.y - 24;
      } else {
        targetX = 120 + ((count - 1) % 3) * 310;
        targetY = 100 + Math.floor((count - 1) / 3) * 240;
      }

      if (snap) {
        targetX = Math.round(targetX / 16) * 16;
        targetY = Math.round(targetY / 16) * 16;
      }

      // Evitar encimar exactamente dos tablas si se presiona el atajo varias veces sin mover el cursor
      let safety = 0;
      while (
        safety < 12 &&
        existingTables.some((t) => Math.abs(t.x - targetX) < 24 && Math.abs(t.y - targetY) < 24)
      ) {
        targetX += 32;
        targetY += 32;
        safety++;
      }

      const newTable: Table = {
        id,
        name: tableName,
        x: targetX,
        y: targetY,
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
                  r.id === rel.id && r.name?.startsWith('fk_')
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
                    r.id === rel.id && r.name?.startsWith('fk_')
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
      const requestedCard = options?.cardinality ?? 'one_to_many';

      // Si el usuario elige N:1 (many_to_one) desde A hacia B, el lado "1" es B y el lado "muchos" (donde va la FK) es A.
      // Canonicalizamos a one_to_many (B -> A) para que la FK SIEMPRE se cree en el lado muchos y nunca en el lado 1.
      let effPrimaryTableId = primaryTableId;
      let effPrimaryColId = primaryColumnId;
      let effForeignTableId = foreignTableId;
      let effForeignColId = foreignColumnId;
      let effCard: Cardinality = requestedCard;
      let effNewFkName = options?.newForeignColName;

      if (requestedCard === 'many_to_one' && primaryTableId !== foreignTableId) {
        const oneTable = state.tables.find((t) => t.id === foreignTableId);
        const manyTable = state.tables.find((t) => t.id === primaryTableId);
        if (!oneTable || !manyTable) return;
        const onePk =
          oneTable.columns.find((c) => c.primary) ||
          oneTable.columns.find((c) => c.id === foreignColumnId) ||
          oneTable.columns[0];
        if (!onePk) return;

        effPrimaryTableId = oneTable.id;
        effPrimaryColId = onePk.id;
        effForeignTableId = manyTable.id;
        effCard = 'one_to_many';

        const desiredName =
          onePk.name.trim().toLowerCase() === 'id'
            ? `${oneTable.name.replace(/s$/i, '')}_id`
            : onePk.name.trim();
        const existingOnMany = manyTable.columns.find(
          (c) => c.name.trim().toLowerCase() === desiredName.toLowerCase() && !c.primary
        );
        if (existingOnMany) {
          effForeignColId = existingOnMany.id;
          effNewFkName = undefined;
        } else {
          effForeignColId = '';
          effNewFkName = desiredName;
        }
      }

      const pTable = state.tables.find((t) => t.id === effPrimaryTableId);
      const fTable = state.tables.find((t) => t.id === effForeignTableId);
      if (!pTable || !fTable) return;

      const pCol = pTable.columns.find((c) => c.id === effPrimaryColId);
      if (!pCol) return;

      let resolvedForeignColId = effForeignColId;
      let newColToAdd: Column | null = null;

      if (effNewFkName) {
        const cleanFkName =
          effPrimaryTableId !== effForeignTableId &&
          pCol.name.trim().toLowerCase() !== 'id' &&
          effNewFkName.toLowerCase() === `${pTable.name.replace(/s$/i, '').toLowerCase()}_id`
            ? pCol.name.trim()
            : effNewFkName;
        const colId = `col_${uid()}`;
        resolvedForeignColId = colId;
        newColToAdd = {
          id: colId,
          name: cleanFkName,
          type: normalizeFkType(pCol.type),
          size: pCol.size,
          nullable: options?.makePrimary ? false : effPrimaryTableId === effForeignTableId,
          primary: Boolean(options?.makePrimary),
          unique: false,
          autoIncrement: false,
        };
      }

      if (effPrimaryTableId === effForeignTableId && effPrimaryColId === resolvedForeignColId) return;

      const exists = state.relationships.some(
        (r) =>
          (r.primaryColumnId === effPrimaryColId && r.foreignColumnId === resolvedForeignColId) ||
          (r.primaryColumnId === resolvedForeignColId && r.foreignColumnId === effPrimaryColId)
      );
      if (exists) return;

      const rel: Relationship = {
        id: `rel_${uid()}`,
        name: options?.name?.trim() || undefined,
        primaryTableId: effPrimaryTableId,
        primaryColumnId: effPrimaryColId,
        foreignTableId: effForeignTableId,
        foreignColumnId: resolvedForeignColId,
        cardinality: effCard,
        startLabel:
          requestedCard === 'many_to_one' && primaryTableId !== foreignTableId
            ? options?.endLabel?.trim() || undefined
            : options?.startLabel?.trim() || undefined,
        endLabel:
          requestedCard === 'many_to_one' && primaryTableId !== foreignTableId
            ? options?.startLabel?.trim() || undefined
            : options?.endLabel?.trim() || undefined,
        onUpdate: options?.onUpdate ?? 'CASCADE',
        onDelete: options?.onDelete ?? 'CASCADE',
      };

      commit((s) => ({
        ...s,
        tables: s.tables.map((t) => {
          if (t.id !== effForeignTableId) return t;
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
        name: undefined,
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
        name: undefined,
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
        name: undefined,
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
        name: undefined,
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
              name: undefined,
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
