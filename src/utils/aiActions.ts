import { uid, useDiagramStore } from '../store/useDiagramStore';
import type {
  Cardinality,
  Column,
  DatabaseDialect,
  ReferentialAction,
  Table,
} from '../types/schema';

export type AiAction =
  | {
      type: 'add_table';
      name: string;
      color?: string;
      comment?: string;
      columns?: Array<{
        name: string;
        type?: string;
        size?: string;
        primary?: boolean;
        nullable?: boolean;
        unique?: boolean;
        autoIncrement?: boolean;
        defaultValue?: string;
        comment?: string;
      }>;
    }
  | {
      type: 'update_table';
      tableName: string;
      newName?: string;
      color?: string;
      comment?: string;
    }
  | { type: 'delete_table'; tableName: string }
  | {
      type: 'add_column';
      tableName: string;
      column: {
        name: string;
        type?: string;
        size?: string;
        primary?: boolean;
        nullable?: boolean;
        unique?: boolean;
        autoIncrement?: boolean;
        defaultValue?: string;
        comment?: string;
      };
    }
  | {
      type: 'update_column';
      tableName: string;
      columnName: string;
      patch?: Partial<Column>;
      newType?: string;
      dataType?: string;
      newName?: string;
      size?: string;
      nullable?: boolean;
      primary?: boolean;
      unique?: boolean;
      autoIncrement?: boolean;
      defaultValue?: string;
    }
  | { type: 'delete_column'; tableName: string; columnName: string }
  | {
      type: 'add_relationship';
      fromTable: string;
      toTable: string;
      cardinality?: Cardinality;
      fromColumn?: string;
      toColumn?: string;
      newForeignColName?: string;
      makePrimary?: boolean;
      onDelete?: ReferentialAction;
      onUpdate?: ReferentialAction;
    }
  | {
      type: 'update_relationship';
      fromTable: string;
      toTable: string;
      cardinality?: Cardinality;
      onDelete?: ReferentialAction;
      onUpdate?: ReferentialAction;
      name?: string;
    }
  | { type: 'delete_relationship'; fromTable: string; toTable: string }
  | { type: 'add_note'; title: string; content: string; color?: string }
  | { type: 'add_enum'; name: string; values: string[] }
  | { type: 'set_dialect'; dialect: DatabaseDialect }
  | { type: 'set_diagram_name'; name: string }
  | { type: 'auto_arrange' };

const SIZED_SET = new Set([
  'VARCHAR',
  'CHAR',
  'DECIMAL',
  'NUMERIC',
  'STRING',
  'BIT',
  'VARBIT',
  'BINARY',
  'VARBINARY',
]);

function sanitizeSqlTypeAndSize(
  rawType: unknown,
  rawSize: unknown
): { type?: string; size?: string; primary?: boolean; autoIncrement?: boolean } {
  const out: { type?: string; size?: string; primary?: boolean; autoIncrement?: boolean } = {};
  if (typeof rawType === 'string' && rawType.trim()) {
    let t = rawType.trim();
    if (/\bPRIMARY\s+KEY\b/i.test(t)) {
      out.primary = true;
      t = t.replace(/\bPRIMARY\s+KEY\b/gi, '').trim();
    }
    if (/\bAUTO_?INCREMENT\b/i.test(t)) {
      out.autoIncrement = true;
      t = t.replace(/\bAUTO_?INCREMENT\b/gi, '').trim();
    }
    t = t
      .replace(/\bNOT\s+NULL\b/gi, '')
      .replace(/\bUNIQUE\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    const m = t.match(/^([a-zA-Z\s]+)\s*\(([^)]+)\)$/);
    if (m) {
      out.type = m[1].trim().toUpperCase();
      out.size = m[2].trim();
    } else if (t) {
      out.type = t.toUpperCase();
    }
  }

  if (out.size === undefined) {
    if (rawSize === null || rawSize === '') {
      out.size = undefined;
    } else if (typeof rawSize === 'number') {
      out.size = String(rawSize);
    } else if (typeof rawSize === 'string' && rawSize.trim()) {
      out.size = rawSize.trim();
    }
  }

  if (out.type && !SIZED_SET.has(out.type)) {
    out.size = undefined;
  }

  return out;
}

function findTableByName(tables: Table[], name: string): Table | undefined {
  const clean = (name || '').trim().toLowerCase();
  if (!clean) return undefined;
  return tables.find((t) => t.name.trim().toLowerCase() === clean || t.id === name);
}

function findColumnByName(table: Table, name: string): Column | undefined {
  const clean = (name || '').trim().toLowerCase();
  if (!clean) return undefined;
  return table.columns.find((c) => c.name.trim().toLowerCase() === clean || c.id === name);
}

export function executeAiActions(actions: AiAction[]): string[] {
  const executed: string[] = [];
  if (!Array.isArray(actions) || actions.length === 0) return executed;

  for (const action of actions) {
    if (!action || typeof action !== 'object') continue;
    const store = useDiagramStore.getState();

    switch (action.type) {
      case 'add_table': {
        const cleanName = (action.name || '').trim();
        if (!cleanName) break;
        const existing = findTableByName(store.schema.tables, cleanName);
        if (existing) break;

        const newId = store.addTable();
        const dialect = useDiagramStore.getState().schema.dialect;
        const cols: Column[] | undefined =
          Array.isArray(action.columns) && action.columns.length > 0
            ? action.columns.map((c, idx) => ({
                id: `col_${uid()}`,
                name: (c.name || `col_${idx + 1}`).trim(),
                type: (c.type || (dialect === 'sqlite' ? 'TEXT' : 'VARCHAR')).toUpperCase(),
                size: c.size,
                primary: Boolean(c.primary),
                nullable: c.primary ? false : c.nullable !== false,
                unique: Boolean(c.unique || c.primary),
                autoIncrement: Boolean(c.autoIncrement),
                defaultValue: c.defaultValue,
                comment: c.comment,
              }))
            : undefined;

        useDiagramStore.getState().updateTable(newId, {
          name: cleanName,
          ...(action.color ? { color: action.color } : {}),
          ...(action.comment ? { comment: action.comment } : {}),
          ...(cols ? { columns: cols } : {}),
        });
        executed.push(`+ Tabla "${cleanName}"`);
        break;
      }

      case 'update_table': {
        const tbl = findTableByName(store.schema.tables, action.tableName);
        if (!tbl) break;
        store.updateTable(tbl.id, {
          ...(action.newName ? { name: action.newName.trim() } : {}),
          ...(action.color ? { color: action.color } : {}),
          ...(action.comment !== undefined ? { comment: action.comment } : {}),
        });
        executed.push(
          action.newName
            ? `~ Tabla "${tbl.name}" → "${action.newName.trim()}"`
            : `~ Tabla "${tbl.name}" actualizada`
        );
        break;
      }

      case 'delete_table': {
        const tbl = findTableByName(store.schema.tables, action.tableName);
        if (!tbl) break;
        store.deleteTable(tbl.id);
        executed.push(`− Tabla "${tbl.name}" eliminada`);
        break;
      }

      case 'add_column': {
        const tbl = findTableByName(store.schema.tables, action.tableName);
        if (!tbl || !action.column?.name) break;
        const dialect = store.schema.dialect;
        const newCol: Column = {
          id: `col_${uid()}`,
          name: action.column.name.trim(),
          type: (action.column.type || (dialect === 'sqlite' ? 'TEXT' : 'VARCHAR')).toUpperCase(),
          size: action.column.size,
          primary: Boolean(action.column.primary),
          nullable: action.column.primary ? false : action.column.nullable !== false,
          unique: Boolean(action.column.unique),
          autoIncrement: Boolean(action.column.autoIncrement),
          defaultValue: action.column.defaultValue,
          comment: action.column.comment,
        };
        store.updateTable(tbl.id, { columns: [...tbl.columns, newCol] });
        executed.push(`+ Atributo "${newCol.name}" en "${tbl.name}"`);
        break;
      }

      case 'update_column': {
        const tbl = findTableByName(store.schema.tables, action.tableName);
        if (!tbl) break;
        const col = findColumnByName(tbl, action.columnName);
        if (!col) break;

        // Aceptar tanto { patch: { type, size, ... } } como campos directos devueltos por el modelo
        const rawPatch: Partial<Column> = {
          ...(action.patch && typeof action.patch === 'object' ? action.patch : {}),
        };
        if (!rawPatch.type && (action.newType || action.dataType)) {
          rawPatch.type = action.newType || action.dataType;
        }
        if (!rawPatch.name && action.newName) rawPatch.name = action.newName;
        if (rawPatch.size === undefined && action.size !== undefined) rawPatch.size = action.size;
        if (rawPatch.nullable === undefined && action.nullable !== undefined)
          rawPatch.nullable = action.nullable;
        if (rawPatch.primary === undefined && action.primary !== undefined)
          rawPatch.primary = action.primary;
        if (rawPatch.unique === undefined && action.unique !== undefined)
          rawPatch.unique = action.unique;
        if (rawPatch.autoIncrement === undefined && action.autoIncrement !== undefined)
          rawPatch.autoIncrement = action.autoIncrement;
        if (rawPatch.defaultValue === undefined && action.defaultValue !== undefined)
          rawPatch.defaultValue = action.defaultValue;

        if (rawPatch.type !== undefined || rawPatch.size !== undefined) {
          const cleaned = sanitizeSqlTypeAndSize(rawPatch.type, rawPatch.size);
          if (cleaned.type) rawPatch.type = cleaned.type;
          rawPatch.size = cleaned.size;
          if (cleaned.primary && rawPatch.primary === undefined) rawPatch.primary = true;
          if (cleaned.autoIncrement && rawPatch.autoIncrement === undefined) {
            rawPatch.autoIncrement = true;
          }
        }

        const beforeSnapshot = JSON.stringify(col);
        store.updateColumn(tbl.id, col.id, rawPatch);

        const afterTbl = useDiagramStore.getState().schema.tables.find((t) => t.id === tbl.id);
        const afterCol = afterTbl?.columns.find((c) => c.id === col.id);
        if (!afterCol || JSON.stringify(afterCol) === beforeSnapshot) break;

        const changes: string[] = [];
        if (afterCol.name !== col.name) {
          changes.push(`${col.name} → ${afterCol.name}`);
        }
        if (afterCol.type !== col.type || afterCol.size !== col.size) {
          const oldDisplay = col.size ? `${col.type}(${col.size})` : col.type;
          const newDisplay = afterCol.size ? `${afterCol.type}(${afterCol.size})` : afterCol.type;
          changes.push(`${oldDisplay} → ${newDisplay}`);
        }
        if (afterCol.primary !== col.primary) {
          changes.push(afterCol.primary ? '+PK' : '-PK');
        }
        if (afterCol.nullable !== col.nullable) {
          changes.push(afterCol.nullable ? 'NULL' : 'NOT NULL');
        }
        if (afterCol.unique !== col.unique) {
          changes.push(afterCol.unique ? '+UNIQUE' : '-UNIQUE');
        }

        executed.push(
          changes.length > 0
            ? `~ ${tbl.name}.${afterCol.name}: ${changes.join(', ')}`
            : `~ ${tbl.name}.${afterCol.name} actualizado`
        );
        break;
      }

      case 'delete_column': {
        const tbl = findTableByName(store.schema.tables, action.tableName);
        if (!tbl) break;
        const col = findColumnByName(tbl, action.columnName);
        if (!col) break;
        store.deleteColumn(tbl.id, col.id);
        executed.push(`− Atributo "${col.name}" de "${tbl.name}"`);
        break;
      }

      case 'add_relationship': {
        const fromT = findTableByName(store.schema.tables, action.fromTable);
        const toT = findTableByName(store.schema.tables, action.toTable);
        if (!fromT || !toT) break;
        const fromCol =
          (action.fromColumn ? findColumnByName(fromT, action.fromColumn) : undefined) ||
          fromT.columns.find((c) => c.primary) ||
          fromT.columns[0];
        if (!fromCol) break;

        const card: Cardinality = action.cardinality || 'one_to_many';

        if (card === 'many_to_many') {
          const toCol =
            (action.toColumn ? findColumnByName(toT, action.toColumn) : undefined) ||
            toT.columns.find((c) => c.primary) ||
            toT.columns[0];
          if (!toCol) break;
          store.createManyToManyRelationship(fromT.id, fromCol.id, toT.id, toCol.id, {
            onDelete: action.onDelete || 'CASCADE',
            onUpdate: action.onUpdate || 'CASCADE',
          });
          executed.push(`+ Relación N:N "${fromT.name}" ↔ "${toT.name}"`);
        } else if (card === 'one_to_one') {
          const toCol =
            (action.toColumn ? findColumnByName(toT, action.toColumn) : undefined) ||
            toT.columns.find((c) => c.primary) ||
            toT.columns[0];
          if (!toCol) break;
          store.addRelationship(fromT.id, fromCol.id, toT.id, toCol.id, {
            cardinality: 'one_to_one',
            onDelete: action.onDelete || 'CASCADE',
            onUpdate: action.onUpdate || 'CASCADE',
          });
          executed.push(`+ Relación 1:1 "${fromT.name}" — "${toT.name}"`);
        } else {
          const existingToCol = action.toColumn
            ? findColumnByName(toT, action.toColumn)
            : undefined;
          const isSelf = fromT.id === toT.id;
          const fkName =
            action.newForeignColName ||
            (isSelf
              ? `parent_${fromCol.name}`
              : fromCol.name.toLowerCase() === 'id'
                ? `${fromT.name.replace(/s$/i, '')}_id`
                : fromCol.name);

          if (existingToCol && !(isSelf && existingToCol.id === fromCol.id)) {
            store.addRelationship(fromT.id, fromCol.id, toT.id, existingToCol.id, {
              cardinality: card,
              makePrimary: action.makePrimary,
              onDelete: action.onDelete || 'CASCADE',
              onUpdate: action.onUpdate || 'CASCADE',
            });
          } else {
            store.addRelationship(fromT.id, fromCol.id, toT.id, '', {
              cardinality: card,
              newForeignColName: fkName,
              makePrimary: action.makePrimary,
              onDelete: action.onDelete || 'CASCADE',
              onUpdate: action.onUpdate || 'CASCADE',
            });
          }
          executed.push(`+ Relación ${card === 'one_to_many' ? '1:N' : 'N:1'} "${fromT.name}" → "${toT.name}"`);
        }
        break;
      }

      case 'update_relationship': {
        const fromT = findTableByName(store.schema.tables, action.fromTable);
        const toT = findTableByName(store.schema.tables, action.toTable);
        if (!fromT || !toT) break;
        const rel = store.schema.relationships.find(
          (r) =>
            (r.primaryTableId === fromT.id && r.foreignTableId === toT.id) ||
            (r.primaryTableId === toT.id && r.foreignTableId === fromT.id)
        );
        if (!rel) break;
        store.updateRelationship(rel.id, {
          ...(action.cardinality ? { cardinality: action.cardinality } : {}),
          ...(action.onDelete ? { onDelete: action.onDelete } : {}),
          ...(action.onUpdate ? { onUpdate: action.onUpdate } : {}),
          ...(action.name ? { name: action.name } : {}),
        });
        executed.push(`~ Relación "${fromT.name}" — "${toT.name}"`);
        break;
      }

      case 'delete_relationship': {
        const fromT = findTableByName(store.schema.tables, action.fromTable);
        const toT = findTableByName(store.schema.tables, action.toTable);
        if (!fromT || !toT) break;
        const rel = store.schema.relationships.find(
          (r) =>
            (r.primaryTableId === fromT.id && r.foreignTableId === toT.id) ||
            (r.primaryTableId === toT.id && r.foreignTableId === fromT.id)
        );
        if (!rel) break;
        store.deleteRelationship(rel.id);
        executed.push(`− Relación "${fromT.name}" — "${toT.name}"`);
        break;
      }

      case 'add_note': {
        store.addNote();
        const notes = useDiagramStore.getState().schema.notes;
        const last = notes[notes.length - 1];
        if (last) {
          useDiagramStore.getState().updateNote(last.id, {
            title: action.title || 'Nota IA',
            content: action.content || '',
            ...(action.color ? { color: action.color } : {}),
          });
        }
        executed.push(`+ Nota "${action.title || 'Nota IA'}"`);
        break;
      }

      case 'add_enum': {
        if (!action.name) break;
        store.addEnum();
        const enums = useDiagramStore.getState().schema.enums;
        const last = enums[enums.length - 1];
        if (last) {
          useDiagramStore.getState().updateEnum(last.id, {
            name: action.name.trim(),
            values: Array.isArray(action.values) ? action.values : [],
          });
        }
        executed.push(`+ Enum "${action.name}"`);
        break;
      }

      case 'set_dialect': {
        if (action.dialect) {
          store.setDialect(action.dialect);
          executed.push(`~ Dialecto → ${action.dialect.toUpperCase()}`);
        }
        break;
      }

      case 'set_diagram_name': {
        if (action.name) {
          store.setDiagramName(action.name.trim());
          executed.push(`~ Nombre del diagrama → "${action.name.trim()}"`);
        }
        break;
      }

      case 'auto_arrange': {
        store.autoArrange();
        executed.push('✨ Diagrama auto-ordenado');
        break;
      }
    }
  }

  // Forzar broadcast atómico completo en tiempo real (0-delay) + guardado inmediato en Supabase
  // para que TODOS los usuarios conectados vean los cambios de la IA al instante sin recargar la página.
  if (executed.length > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sql-online:sync-now'));
  }

  return executed;
}
