import type {
  DatabaseDialect,
  DiagramSchema,
  Relationship,
  SchemaProblem,
} from '../types/schema';

/**
 * Determina si una relación requiere FK y devuelve qué tabla/columna es la FK y cuál la referenciada.
 * - one_to_many (1:N): FK en el lado N (foreignTableId / foreignColumnId)
 * - many_to_one (N:1): FK en el lado N (primaryTableId / primaryColumnId)
 * - one_to_one (1:1): no genera FK
 */
export function getRelationshipFkInfo(rel: Relationship): {
  fkTableId: string;
  fkColumnId: string;
  refTableId: string;
  refColumnId: string;
} | null {
  if (rel.cardinality === 'one_to_many') {
    return {
      fkTableId: rel.foreignTableId,
      fkColumnId: rel.foreignColumnId,
      refTableId: rel.primaryTableId,
      refColumnId: rel.primaryColumnId,
    };
  }
  if (rel.cardinality === 'many_to_one') {
    return {
      fkTableId: rel.primaryTableId,
      fkColumnId: rel.primaryColumnId,
      refTableId: rel.foreignTableId,
      refColumnId: rel.foreignColumnId,
    };
  }
  return null;
}

export function findForeignKeyInfo(
  relationships: Relationship[],
  tableId: string,
  colId: string
): {
  rel: Relationship;
  refTableId: string;
  refColumnId: string;
} | null {
  for (const rel of relationships) {
    const info = getRelationshipFkInfo(rel);
    if (info && info.fkTableId === tableId && info.fkColumnId === colId) {
      return {
        rel,
        refTableId: info.refTableId,
        refColumnId: info.refColumnId,
      };
    }
  }
  return null;
}

/**
 * Comprueba si `candidateName` ya existe como atributo en cualquier tabla del diagrama,
 * permitiendo compartir el nombre únicamente entre columnas enlazadas por la misma cadena FK/FKPK.
 */
export function findDuplicateColumnName(
  schema: DiagramSchema,
  tableId: string,
  colId: string,
  candidateName: string
): { tableName: string; isSameTable: boolean } | null {
  const clean = candidateName.trim().toLowerCase();
  if (!clean) return null;

  // Recolectar todas las columnas conectadas por cadena FK/FKPK a (tableId, colId)
  const connected = new Set<string>([`${tableId}:${colId}`]);
  const queue: Array<{ tId: string; cId: string }> = [{ tId: tableId, cId: colId }];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const rel of schema.relationships) {
      const fk = getRelationshipFkInfo(rel);
      if (!fk) continue;
      if (fk.refTableId === curr.tId && fk.refColumnId === curr.cId) {
        const key = `${fk.fkTableId}:${fk.fkColumnId}`;
        if (!connected.has(key)) {
          connected.add(key);
          queue.push({ tId: fk.fkTableId, cId: fk.fkColumnId });
        }
      } else if (fk.fkTableId === curr.tId && fk.fkColumnId === curr.cId) {
        const key = `${fk.refTableId}:${fk.refColumnId}`;
        if (!connected.has(key)) {
          connected.add(key);
          queue.push({ tId: fk.refTableId, cId: fk.refColumnId });
        }
      }
    }
  }

  for (const t of schema.tables) {
    for (const c of t.columns) {
      if (t.id === tableId && c.id === colId) continue;
      if (connected.has(`${t.id}:${c.id}`)) continue;
      if (c.name.trim().toLowerCase() === clean) {
        return { tableName: t.name || 'sin_nombre', isSameTable: t.id === tableId };
      }
    }
  }

  return null;
}

/**
 * Comprueba si `candidateName` ya existe como nombre de otra tabla en el diagrama.
 */
export function findDuplicateTableName(
  schema: DiagramSchema,
  tableId: string,
  candidateName: string
): boolean {
  const clean = candidateName.trim().toLowerCase();
  if (!clean) return false;
  return schema.tables.some(
    (t) => t.id !== tableId && t.name.trim().toLowerCase() === clean
  );
}

function buildOrderedTypes(common: string[], all: string[]): string[] {
  const commonSet = new Set(common);
  const rest = all.filter((t) => !commonSet.has(t)).sort((a, b) => a.localeCompare(b));
  return [...common, ...rest];
}

const PG_COMMON = [
  'INTEGER',
  'BIGINT',
  'VARCHAR',
  'TEXT',
  'BOOLEAN',
  'DECIMAL',
  'NUMERIC',
  'DATE',
  'TIMESTAMPTZ',
  'TIMESTAMP',
  'UUID',
  'JSONB',
  'SERIAL',
  'BIGSERIAL',
  'SMALLINT',
  'CHAR',
  'REAL',
  'DOUBLE PRECISION',
  'TIME',
  'TIMETZ',
  'INTERVAL',
  'JSON',
  'BYTEA',
  'SMALLSERIAL',
  'MONEY',
];

const PG_ALL = [
  // 1. Numéricos
  'SMALLINT',
  'INTEGER',
  'BIGINT',
  'DECIMAL',
  'NUMERIC',
  'REAL',
  'DOUBLE PRECISION',
  'SMALLSERIAL',
  'SERIAL',
  'BIGSERIAL',
  // 2. Monetarios
  'MONEY',
  // 3. Caracteres (Texto)
  'VARCHAR',
  'CHAR',
  'TEXT',
  // 4. Fecha y Hora
  'DATE',
  'TIME',
  'TIMETZ',
  'TIMESTAMP',
  'TIMESTAMPTZ',
  'INTERVAL',
  // 5. Booleanos
  'BOOLEAN',
  // 6. JSON y XML
  'JSON',
  'JSONB',
  'XML',
  // 7. Identificadores y Binarios
  'UUID',
  'BYTEA',
  // 8. Direcciones de Red
  'INET',
  'CIDR',
  'MACADDR',
  'MACADDR8',
  // 9. Geométricos (2D)
  'POINT',
  'LINE',
  'LSEG',
  'BOX',
  'PATH',
  'POLYGON',
  'CIRCLE',
  // 10. Cadenas de Bits
  'BIT',
  'BIT VARYING',
  'VARBIT',
  // 11. Búsqueda de Texto Completo (Full-Text Search)
  'TSVECTOR',
  'TSQUERY',
  // 12. Rangos y Multiranges
  'INT4RANGE',
  'INT8RANGE',
  'NUMRANGE',
  'TSRANGE',
  'TSTZRANGE',
  'DATERANGE',
  'INT4MULTIRANGE',
  'INT8MULTIRANGE',
  'NUMMULTIRANGE',
  'TSMULTIRANGE',
  'TSTZMULTIRANGE',
  'DATEMULTIRANGE',
  // 13. Estructurados y Personalizados
  'TEXT[]',
  'INTEGER[]',
  'BIGINT[]',
  'VARCHAR[]',
  'UUID[]',
  'JSONB[]',
  'ENUM',
  'COMPOSITE',
  'DOMAIN',
  // 14. Tipos Internos y de Sistema
  'OID',
  'REGCLASS',
  'REGTYPE',
  'PG_LSN',
  'PG_SNAPSHOT',
];

const PG_TYPES = buildOrderedTypes(PG_COMMON, PG_ALL);

const MYSQL_COMMON = [
  'INT',
  'BIGINT',
  'VARCHAR',
  'TEXT',
  'BOOLEAN',
  'DECIMAL',
  'FLOAT',
  'DOUBLE',
  'DATE',
  'DATETIME',
  'TIMESTAMP',
  'TIME',
  'JSON',
  'CHAR',
  'TINYINT',
  'SMALLINT',
  'ENUM',
  'BLOB',
];

const MYSQL_ALL = [
  'BIGINT',
  'BINARY',
  'BIT',
  'BLOB',
  'BOOLEAN',
  'CHAR',
  'DATE',
  'DATETIME',
  'DECIMAL',
  'DOUBLE',
  'ENUM',
  'FLOAT',
  'INT',
  'JSON',
  'LONGBLOB',
  'LONGTEXT',
  'MEDIUMBLOB',
  'MEDIUMINT',
  'MEDIUMTEXT',
  'SET',
  'SMALLINT',
  'STRING',
  'TEXT',
  'TIME',
  'TIMESTAMP',
  'TINYINT',
  'TINYTEXT',
  'VARBINARY',
  'VARCHAR',
  'YEAR',
];

const MYSQL_TYPES = buildOrderedTypes(MYSQL_COMMON, MYSQL_ALL);

const SQLITE_COMMON = [
  'INTEGER',
  'TEXT',
  'REAL',
  'NUMERIC',
  'BOOLEAN',
  'DATE',
  'DATETIME',
  'BLOB',
  'VARCHAR',
  'INT',
];

const SQLITE_ALL = [
  'BLOB',
  'BOOLEAN',
  'DATE',
  'DATETIME',
  'INT',
  'INTEGER',
  'NUMERIC',
  'REAL',
  'STRING',
  'TEXT',
  'VARCHAR',
];

const SQLITE_TYPES = buildOrderedTypes(SQLITE_COMMON, SQLITE_ALL);

const GENERIC_COMMON = [
  'INTEGER',
  'INT',
  'BIGINT',
  'VARCHAR',
  'TEXT',
  'BOOLEAN',
  'DECIMAL',
  'NUMERIC',
  'FLOAT',
  'DOUBLE',
  'DATE',
  'DATETIME',
  'TIMESTAMP',
  'TIME',
  'UUID',
  'JSON',
  'JSONB',
  'CHAR',
  'BLOB',
];

const ALL_GENERIC_TYPES = buildOrderedTypes(
  GENERIC_COMMON,
  Array.from(new Set([...PG_ALL, ...MYSQL_ALL, ...SQLITE_ALL]))
);

export const DIALECT_TYPES: Record<DatabaseDialect, string[]> = {
  postgresql: PG_TYPES,
  mysql: MYSQL_TYPES,
  sqlite: SQLITE_TYPES,
  generic: ALL_GENERIC_TYPES,
};

export const SIZED_TYPES = new Set([
  'STRING',
  'VARCHAR',
  'CHAR',
  'DECIMAL',
  'NUMERIC',
  'BIT',
  'BIT VARYING',
  'VARBIT',
  'BINARY',
  'VARBINARY',
]);

function quoteId(name: string, dialect: DatabaseDialect): string {
  const clean = name.trim() || 'unnamed';
  if (dialect === 'mysql') return `\`${clean}\``;
  return `"${clean}"`;
}

function formatColumnType(
  type: string,
  size: string | undefined,
  autoIncrement: boolean,
  dialect: DatabaseDialect
): string {
  const upper = type.trim().toUpperCase();
  if (upper === 'STRING') {
    if (dialect === 'sqlite') return 'TEXT';
    return size ? `VARCHAR(${size})` : 'VARCHAR(255)';
  }
  if (dialect === 'postgresql' && autoIncrement) {
    if (upper === 'BIGINT' || upper === 'BIGSERIAL') return 'BIGSERIAL';
    if (upper === 'SMALLINT' || upper === 'SMALLSERIAL') return 'SMALLSERIAL';
    return 'SERIAL';
  }
  if (size && SIZED_TYPES.has(upper)) {
    return `${type}(${size})`;
  }
  return type;
}

export function generateSQL(schema: DiagramSchema): string {
  const { dialect, sqlHeader, enums, tables, relationships } = schema;
  const lines: string[] = [];

  lines.push(`-- Generado por SQL Online (${dialect.toUpperCase()})`);
  lines.push(`-- Diagrama: ${schema.name}`);
  lines.push('');

  if (sqlHeader.trim()) {
    lines.push(sqlHeader.trim());
    lines.push('');
  }

  // Enums en PostgreSQL
  if (dialect === 'postgresql' && enums.length > 0) {
    for (const en of enums) {
      if (!en.name.trim() || en.values.length === 0) continue;
      const vals = en.values.map((v) => `'${v.replace(/'/g, "''")}'`).join(', ');
      lines.push(`CREATE TYPE ${quoteId(en.name, dialect)} AS ENUM (${vals});`);
    }
    lines.push('');
  }

  // Tablas
  for (const table of tables) {
    const tName = quoteId(table.name, dialect);
    if (table.comment?.trim()) {
      lines.push(`-- ${table.comment.trim()}`);
    }
    lines.push(`CREATE TABLE ${tName} (`);

    const colDefs: string[] = [];
    const pkCols = table.columns.filter((c) => c.primary).map((c) => quoteId(c.name, dialect));

    for (const col of table.columns) {
      const cName = quoteId(col.name, dialect);
      const cType = formatColumnType(col.type, col.size, col.autoIncrement, dialect);
      const parts = [`  ${cName} ${cType}`];

      if (!col.nullable && !col.primary) parts.push('NOT NULL');
      if (col.primary && pkCols.length === 1 && dialect === 'sqlite' && col.autoIncrement) {
        parts.push('PRIMARY KEY AUTOINCREMENT');
      } else if (dialect === 'mysql' && col.autoIncrement) {
        parts.push('AUTO_INCREMENT');
      }
      if (col.unique && !col.primary) parts.push('UNIQUE');
      if (col.defaultValue?.trim()) parts.push(`DEFAULT ${col.defaultValue.trim()}`);
      if (col.check?.trim()) parts.push(`CHECK (${col.check.trim()})`);

      colDefs.push(parts.join(' '));
    }

    if (pkCols.length > 0 && !(pkCols.length === 1 && dialect === 'sqlite' && table.columns.find((c) => c.primary)?.autoIncrement)) {
      colDefs.push(`  PRIMARY KEY (${pkCols.join(', ')})`);
    }

    // En SQLite las FK van inline en CREATE TABLE (solo relaciones con condición de FK)
    if (dialect === 'sqlite') {
      for (const rel of relationships) {
        const fkInfo = getRelationshipFkInfo(rel);
        if (!fkInfo || fkInfo.fkTableId !== table.id) continue;
        const pTable = tables.find((t) => t.id === fkInfo.refTableId);
        const pCol = pTable?.columns.find((c) => c.id === fkInfo.refColumnId);
        const fCol = table.columns.find((c) => c.id === fkInfo.fkColumnId);
        if (pTable && pCol && fCol) {
          colDefs.push(
            `  FOREIGN KEY (${quoteId(fCol.name, dialect)}) REFERENCES ${quoteId(pTable.name, dialect)}(${quoteId(pCol.name, dialect)}) ON UPDATE ${rel.onUpdate} ON DELETE ${rel.onDelete}`
          );
        }
      }
    }

    lines.push(colDefs.join(',\n'));
    lines.push(');');

    if (dialect === 'postgresql') {
      if (table.comment?.trim()) {
        lines.push(
          `COMMENT ON TABLE ${tName} IS '${table.comment.trim().replace(/'/g, "''")}';`
        );
      }
      for (const col of table.columns) {
        if (col.comment?.trim()) {
          lines.push(
            `COMMENT ON COLUMN ${tName}.${quoteId(col.name, dialect)} IS '${col.comment.trim().replace(/'/g, "''")}';`
          );
        }
      }
    }

    lines.push('');
  }

  // Foreign Keys con ALTER TABLE para PostgreSQL / MySQL (solo relaciones que llevan FK)
  const fkRels = relationships
    .map((rel) => ({ rel, fkInfo: getRelationshipFkInfo(rel) }))
    .filter(
      (item): item is { rel: Relationship; fkInfo: NonNullable<ReturnType<typeof getRelationshipFkInfo>> } =>
        item.fkInfo !== null
    );

  if (dialect !== 'sqlite' && fkRels.length > 0) {
    lines.push('-- Relaciones (Foreign Keys)');
    for (const { rel, fkInfo } of fkRels) {
      const pTable = tables.find((t) => t.id === fkInfo.refTableId);
      const fTable = tables.find((t) => t.id === fkInfo.fkTableId);
      const pCol = pTable?.columns.find((c) => c.id === fkInfo.refColumnId);
      const fCol = fTable?.columns.find((c) => c.id === fkInfo.fkColumnId);
      if (!pTable || !fTable || !pCol || !fCol) continue;

      const customName = rel.name?.trim();
      const cName = quoteId(
        customName || `fk_${fTable.name}_${fCol.name}_${pTable.name}`,
        dialect
      );
      lines.push(
        `ALTER TABLE ${quoteId(fTable.name, dialect)} ADD CONSTRAINT ${cName} FOREIGN KEY (${quoteId(fCol.name, dialect)}) REFERENCES ${quoteId(pTable.name, dialect)} (${quoteId(pCol.name, dialect)}) ON UPDATE ${rel.onUpdate} ON DELETE ${rel.onDelete};`
      );
    }
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}

export function generateDBML(schema: DiagramSchema): string {
  const lines: string[] = [];

  for (const en of schema.enums) {
    if (!en.name.trim()) continue;
    lines.push(`Enum ${en.name} {`);
    for (const v of en.values) {
      lines.push(`  ${v}`);
    }
    lines.push('}');
    lines.push('');
  }

  for (const table of schema.tables) {
    lines.push(`Table ${table.name} {`);
    for (const col of table.columns) {
      const typeStr =
        col.size && SIZED_TYPES.has(col.type.toUpperCase())
          ? `${col.type.toLowerCase()}(${col.size})`
          : col.type.toLowerCase();
      const attrs: string[] = [];
      if (col.primary) attrs.push('pk');
      if (col.autoIncrement) attrs.push('increment');
      if (col.unique && !col.primary) attrs.push('unique');
      if (!col.nullable && !col.primary) attrs.push('not null');
      if (col.defaultValue?.trim()) attrs.push(`default: '${col.defaultValue.trim()}'`);
      if (col.comment?.trim()) attrs.push(`note: '${col.comment.trim()}'`);

      const attrBlock = attrs.length > 0 ? ` [${attrs.join(', ')}]` : '';
      lines.push(`  ${col.name} ${typeStr}${attrBlock}`);
    }
    if (table.comment?.trim()) {
      lines.push(`  Note: '${table.comment.trim()}'`);
    }
    lines.push('}');
    lines.push('');
  }

  for (const rel of schema.relationships) {
    const pTable = schema.tables.find((t) => t.id === rel.primaryTableId);
    const fTable = schema.tables.find((t) => t.id === rel.foreignTableId);
    const pCol = pTable?.columns.find((c) => c.id === rel.primaryColumnId);
    const fCol = fTable?.columns.find((c) => c.id === rel.foreignColumnId);
    if (!pTable || !fTable || !pCol || !fCol) continue;

    const op =
      rel.cardinality === 'one_to_one'
        ? '-'
        : rel.cardinality === 'one_to_many'
          ? '<'
          : '>';
    lines.push(
      `Ref: ${pTable.name}.${pCol.name} ${op} ${fTable.name}.${fCol.name} [delete: ${rel.onDelete.toLowerCase()}, update: ${rel.onUpdate.toLowerCase()}]`
    );
  }

  return lines.join('\n').trim() + '\n';
}

export function generateMermaid(schema: DiagramSchema): string {
  const lines: string[] = ['erDiagram'];
  for (const table of schema.tables) {
    lines.push(`  ${table.name || 'unnamed'} {`);
    for (const col of table.columns) {
      const keys: string[] = [];
      if (col.primary) keys.push('PK');
      const isFk = Boolean(findForeignKeyInfo(schema.relationships, table.id, col.id));
      if (isFk) keys.push('FK');
      const keyStr = keys.length > 0 ? ` ${keys.join(',')}` : '';
      lines.push(`    ${col.type} ${col.name || 'col'}${keyStr}`);
    }
    lines.push('  }');
  }
  for (const rel of schema.relationships) {
    const pTable = schema.tables.find((t) => t.id === rel.primaryTableId);
    const fTable = schema.tables.find((t) => t.id === rel.foreignTableId);
    if (!pTable || !fTable) continue;
    const sym =
      rel.cardinality === 'one_to_one'
        ? '||--||'
        : rel.cardinality === 'one_to_many'
          ? '||--o{'
          : rel.cardinality === 'many_to_many'
            ? '}o--o{'
            : '}o--||';
    const relLabel =
      rel.name?.trim() ||
      (rel.startLabel || rel.endLabel
        ? `${rel.startLabel || '1'}..${rel.endLabel || '0..*'}`
        : '');
    lines.push(`  ${pTable.name} ${sym} ${fTable.name} : "${relLabel}"`);
  }
  return lines.join('\n');
}

export function validateSchema(schema: DiagramSchema): SchemaProblem[] {
  const problems: SchemaProblem[] = [];
  const tableNames = new Map<string, number>();

  for (const table of schema.tables) {
    const tName = table.name.trim();
    if (!tName) {
      problems.push({
        id: `t-empty-${table.id}`,
        severity: 'error',
        message: 'Hay una tabla sin nombre.',
        entityId: table.id,
      });
    } else {
      tableNames.set(tName.toLowerCase(), (tableNames.get(tName.toLowerCase()) || 0) + 1);
    }

    if (table.columns.length === 0) {
      problems.push({
        id: `t-nocols-${table.id}`,
        severity: 'warning',
        message: `La tabla "${tName || 'sin nombre'}" no tiene columnas.`,
        entityId: table.id,
      });
    } else if (!table.columns.some((c) => c.primary)) {
      problems.push({
        id: `t-nopk-${table.id}`,
        severity: 'warning',
        message: `La tabla "${tName || 'sin nombre'}" no tiene Primary Key (PK).`,
        entityId: table.id,
      });
    }

    const colNames = new Set<string>();
    for (const col of table.columns) {
      const cName = col.name.trim();
      if (!cName) {
        problems.push({
          id: `c-empty-${col.id}`,
          severity: 'error',
          message: `Columna sin nombre en la tabla "${tName || 'sin nombre'}".`,
          entityId: table.id,
        });
      } else if (colNames.has(cName.toLowerCase())) {
        problems.push({
          id: `c-dup-${col.id}`,
          severity: 'error',
          message: `Columna duplicada "${cName}" en la tabla "${tName}".`,
          entityId: table.id,
        });
      } else {
        colNames.add(cName.toLowerCase());
      }
    }
  }

  for (const [name, count] of tableNames.entries()) {
    if (count > 1) {
      problems.push({
        id: `t-dup-${name}`,
        severity: 'error',
        message: `Nombre de tabla duplicado: "${name}".`,
      });
    }
  }

  return problems;
}
