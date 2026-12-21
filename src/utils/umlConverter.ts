import type {
  Column,
  DatabaseDialect,
  DiagramSchema,
  Relationship,
  Table,
  UmlMethod,
  UmlRelationType,
  UmlStereotype,
} from '../types/schema';

export const UML_TYPES: string[] = [
  'int',
  'long',
  'double',
  'float',
  'Decimal',
  'boolean',
  'String',
  'char',
  'LocalDate',
  'LocalTime',
  'LocalDateTime',
  'UUID',
  'Json',
  'byte[]',
  'Object',
  'void',
  'List<String>',
  'List<int>',
];

export const UML_RELATION_LABELS: Record<UmlRelationType, string> = {
  association: 'Asociación',
  aggregation: 'Agregación ◇',
  composition: 'Composición ◆',
  inheritance: 'Herencia ▷',
  implementation: 'Implementación ┄▷',
  dependency: 'Dependencia ┄>',
};

export const UML_STEREOTYPE_LABELS: Record<UmlStereotype, string> = {
  class: '«class»',
  abstract: '«abstract»',
  interface: '«interface»',
  enum: '«enum»',
};

function splitWords(input: string): string[] {
  return input
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_\-\s]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

export function toPascalCase(input: string): string {
  const words = splitWords(input);
  if (words.length === 0) return 'Clase';
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('');
}

export function toCamelCase(input: string): string {
  const pascal = toPascalCase(input);
  if (!pascal) return 'campo';
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

export function toSnakeCase(input: string): string {
  const words = splitWords(input);
  if (words.length === 0) return 'tabla';
  return words.map((w) => w.toLowerCase()).join('_');
}

function singularizeWord(word: string): string {
  const lower = word.toLowerCase();
  if (lower.length <= 3) return word;
  if (lower.endsWith('ies') && lower.length > 4) return word.slice(0, -3) + 'y';
  if (lower.endsWith('es') && /(ches|shes|xes|zes|sses)$/.test(lower)) {
    return word.slice(0, -2);
  }
  if (lower.endsWith('s') && !lower.endsWith('ss') && !lower.endsWith('us') && !lower.endsWith('is')) {
    return word.slice(0, -1);
  }
  return word;
}

export function tableNameToClassName(tableName: string): string {
  const words = splitWords(tableName);
  if (words.length === 0) return 'Clase';
  const last = singularizeWord(words[words.length - 1]);
  return [...words.slice(0, -1), last]
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join('');
}

export function sqlTypeToUmlType(sqlType: string): string {
  const upper = sqlType.trim().toUpperCase().replace(/\(.*\)$/, '');
  switch (upper) {
    case 'SMALLINT':
    case 'SMALLSERIAL':
    case 'TINYINT':
    case 'MEDIUMINT':
    case 'INT':
    case 'INTEGER':
    case 'SERIAL':
    case 'YEAR':
      return 'int';
    case 'BIGINT':
    case 'BIGSERIAL':
      return 'long';
    case 'FLOAT':
    case 'REAL':
      return 'float';
    case 'DOUBLE':
    case 'DOUBLE PRECISION':
      return 'double';
    case 'DECIMAL':
    case 'NUMERIC':
    case 'MONEY':
      return 'Decimal';
    case 'BOOLEAN':
    case 'BOOL':
    case 'BIT':
      return 'boolean';
    case 'CHAR':
      return 'char';
    case 'VARCHAR':
    case 'TEXT':
    case 'TINYTEXT':
    case 'MEDIUMTEXT':
    case 'LONGTEXT':
    case 'STRING':
    case 'XML':
    case 'INET':
    case 'CIDR':
    case 'MACADDR':
      return 'String';
    case 'DATE':
      return 'LocalDate';
    case 'TIME':
    case 'TIMETZ':
      return 'LocalTime';
    case 'TIMESTAMP':
    case 'TIMESTAMPTZ':
    case 'DATETIME':
      return 'LocalDateTime';
    case 'UUID':
      return 'UUID';
    case 'JSON':
    case 'JSONB':
      return 'Json';
    case 'BYTEA':
    case 'BLOB':
    case 'TINYBLOB':
    case 'MEDIUMBLOB':
    case 'LONGBLOB':
    case 'BINARY':
    case 'VARBINARY':
      return 'byte[]';
    default:
      if (upper.endsWith('[]')) {
        return `List<${sqlTypeToUmlType(upper.slice(0, -2))}>`;
      }
      return sqlType || 'String';
  }
}

export function umlTypeToSqlType(
  umlType: string,
  dialect: DatabaseDialect
): { type: string; size?: string } {
  const clean = umlType.trim();
  const lower = clean.toLowerCase();
  if (lower.startsWith('list<') || lower.endsWith('[]')) {
    if (dialect === 'postgresql') return { type: 'JSONB' };
    if (dialect === 'mysql') return { type: 'JSON' };
    return { type: 'TEXT' };
  }
  switch (lower) {
    case 'int':
    case 'integer':
    case 'short':
    case 'byte':
      return { type: dialect === 'mysql' ? 'INT' : 'INTEGER' };
    case 'long':
      return { type: 'BIGINT' };
    case 'float':
      return { type: dialect === 'sqlite' ? 'REAL' : dialect === 'postgresql' ? 'REAL' : 'FLOAT' };
    case 'double':
      return {
        type:
          dialect === 'sqlite'
            ? 'REAL'
            : dialect === 'postgresql'
              ? 'DOUBLE PRECISION'
              : 'DOUBLE',
      };
    case 'decimal':
    case 'bigdecimal':
    case 'number':
      return dialect === 'sqlite' ? { type: 'REAL' } : { type: 'DECIMAL', size: '10,2' };
    case 'boolean':
    case 'bool':
      return { type: 'BOOLEAN' };
    case 'char':
      return { type: 'CHAR', size: '1' };
    case 'string':
    case 'str':
    case 'text':
      return dialect === 'sqlite' ? { type: 'TEXT' } : { type: 'VARCHAR', size: '255' };
    case 'localdate':
    case 'date':
      return { type: 'DATE' };
    case 'localtime':
    case 'time':
      return { type: dialect === 'sqlite' ? 'TEXT' : 'TIME' };
    case 'localdatetime':
    case 'datetime':
    case 'timestamp':
    case 'instant':
      return {
        type: dialect === 'sqlite' ? 'TEXT' : dialect === 'mysql' ? 'DATETIME' : 'TIMESTAMP',
      };
    case 'uuid':
      return dialect === 'postgresql' ? { type: 'UUID' } : { type: 'VARCHAR', size: '36' };
    case 'json':
    case 'object':
    case 'map':
      return { type: dialect === 'postgresql' ? 'JSONB' : dialect === 'mysql' ? 'JSON' : 'TEXT' };
    case 'byte[]':
    case 'bytes':
      return { type: dialect === 'postgresql' ? 'BYTEA' : 'BLOB' };
    default:
      // Si ya parece un tipo SQL en mayúsculas, respetarlo
      if (/^[A-Z0-9_ ]+$/.test(clean) && clean.length >= 3) {
        return { type: clean };
      }
      return dialect === 'sqlite' ? { type: 'TEXT' } : { type: 'VARCHAR', size: '255' };
  }
}

function makeMethodId(): string {
  return `mth_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Convierte un Diagrama MER en un Diagrama de Clases UML preservando metadatos
 * para poder volver al MER exacto (round-trip sin pérdida de información).
 */
export function convertSchemaToUml(schema: DiagramSchema): DiagramSchema {
  if (schema.diagramType === 'uml_class') return schema;

  const tables: Table[] = schema.tables.map((t) => {
    const className = tableNameToClassName(t.name);
    const columns: Column[] = t.columns.map((c) => {
      const camelName = toCamelCase(c.name);
      return {
        ...c,
        sqlName: c.sqlName ?? c.name,
        sqlType: c.sqlType ?? c.type,
        sqlSize: c.sqlSize ?? c.size,
        name: camelName,
        type: sqlTypeToUmlType(c.type),
        visibility: c.visibility ?? '-',
      };
    });

    const methods: UmlMethod[] =
      t.methods && t.methods.length > 0
        ? t.methods
        : [];

    return {
      ...t,
      merName: t.merName ?? t.name,
      name: className,
      stereotype: t.stereotype ?? 'class',
      columns,
      methods,
    };
  });

  const relationships: Relationship[] = schema.relationships.map((r) => ({
    ...r,
    umlType: r.umlType ?? 'association',
  }));

  return {
    ...schema,
    diagramType: 'uml_class',
    tables,
    relationships,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Convierte un Diagrama de Clases UML de vuelta a un Diagrama MER relacional,
 * restaurando nombres/tipos SQL previos cuando existen o infiriéndolos del tipo UML.
 */
export function convertSchemaToMer(schema: DiagramSchema): DiagramSchema {
  if ((schema.diagramType ?? 'mer') === 'mer') return schema;

  const dialect = schema.dialect;

  const tables: Table[] = schema.tables.map((t) => {
    const restoredTableName = t.merName ?? toSnakeCase(t.name);
    const columns: Column[] = t.columns.map((c) => {
      const restoredName = c.sqlName ?? toSnakeCase(c.name);
      const mappedSql = c.sqlType
        ? { type: c.sqlType, size: c.sqlSize }
        : umlTypeToSqlType(c.type, dialect);

      return {
        ...c,
        name: restoredName,
        type: mappedSql.type,
        size: mappedSql.size,
        sqlName: undefined,
        sqlType: undefined,
        sqlSize: undefined,
      };
    });

    // Asegurar que toda clase normal convertida a tabla tenga PK
    if (t.stereotype !== 'interface' && t.stereotype !== 'enum' && !columns.some((c) => c.primary)) {
      columns.unshift({
        id: `col_${Math.random().toString(36).slice(2, 10)}`,
        name: 'id',
        type: dialect === 'mysql' ? 'INT' : 'INTEGER',
        nullable: false,
        primary: true,
        unique: true,
        autoIncrement: true,
      });
    }

    return {
      ...t,
      name: restoredTableName,
      merName: undefined,
      columns,
    };
  });

  return {
    ...schema,
    diagramType: 'mer',
    tables,
    updatedAt: new Date().toISOString(),
  };
}

export function createSampleUmlMethods(className: string): UmlMethod[] {
  return [
    {
      id: makeMethodId(),
      name: `save`,
      params: '',
      returnType: 'boolean',
      visibility: '+',
    },
    {
      id: makeMethodId(),
      name: `findById`,
      params: 'id: int',
      returnType: className,
      visibility: '+',
      isStatic: true,
    },
  ];
}
