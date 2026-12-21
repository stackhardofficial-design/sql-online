import type { DiagramSchema, Table } from '../types/schema';
import {
  generateDBML,
  generateMermaid,
  generateSQL,
  getRelationshipFkInfo,
} from './sqlGenerator';
import {
  sqlTypeToUmlType,
  tableNameToClassName,
  toCamelCase,
  toPascalCase,
  toSnakeCase,
} from './umlConverter';

export type ExportLanguage =
  | 'sql'
  | 'java'
  | 'python'
  | 'typescript'
  | 'csharp'
  | 'go'
  | 'php'
  | 'kotlin'
  | 'rust'
  | 'mermaid'
  | 'dbml';

export interface ExportLanguageOption {
  id: ExportLanguage;
  label: string;
  ext: string;
  group: 'Datos' | 'POO & Backend' | 'Diagrama';
}

export const EXPORT_LANGUAGES: ExportLanguageOption[] = [
  { id: 'sql', label: 'SQL', ext: 'sql', group: 'Datos' },
  { id: 'dbml', label: 'DBML', ext: 'dbml', group: 'Datos' },
  { id: 'java', label: 'Java', ext: 'java', group: 'POO & Backend' },
  { id: 'python', label: 'Python', ext: 'py', group: 'POO & Backend' },
  { id: 'typescript', label: 'TypeScript', ext: 'ts', group: 'POO & Backend' },
  { id: 'csharp', label: 'C#', ext: 'cs', group: 'POO & Backend' },
  { id: 'go', label: 'Go', ext: 'go', group: 'POO & Backend' },
  { id: 'php', label: 'PHP', ext: 'php', group: 'POO & Backend' },
  { id: 'kotlin', label: 'Kotlin', ext: 'kt', group: 'POO & Backend' },
  { id: 'rust', label: 'Rust', ext: 'rs', group: 'POO & Backend' },
  { id: 'mermaid', label: 'Mermaid', ext: 'mmd', group: 'Diagrama' },
];

function getClassName(table: Table, schema: DiagramSchema): string {
  return schema.diagramType === 'uml_class'
    ? toPascalCase(table.name)
    : tableNameToClassName(table.name);
}

function getFieldName(name: string, schema: DiagramSchema): string {
  return schema.diagramType === 'uml_class' ? name : toCamelCase(name);
}

function getCanonicalType(rawType: string, schema: DiagramSchema): string {
  return schema.diagramType === 'uml_class' ? rawType : sqlTypeToUmlType(rawType);
}

function getInheritanceParent(table: Table, schema: DiagramSchema): string | null {
  const rel = schema.relationships.find(
    (r) =>
      r.umlType === 'inheritance' &&
      (r.foreignTableId === table.id || r.primaryTableId === table.id)
  );
  if (!rel) return null;
  if (rel.foreignTableId === table.id) {
    const parent = schema.tables.find((t) => t.id === rel.primaryTableId);
    return parent ? getClassName(parent, schema) : null;
  }
  return null;
}

function getRelationFields(table: Table, schema: DiagramSchema): Array<{
  name: string;
  targetClass: string;
  isList: boolean;
}> {
  const out: Array<{ name: string; targetClass: string; isList: boolean }> = [];
  for (const rel of schema.relationships) {
    if (rel.umlType === 'inheritance' || rel.umlType === 'implementation' || rel.umlType === 'dependency') {
      continue;
    }
    const fk = getRelationshipFkInfo(rel);
    if (fk) {
      if (fk.refTableId === table.id && fk.fkTableId !== table.id) {
        const target = schema.tables.find((t) => t.id === fk.fkTableId);
        if (target) {
          const targetClass = getClassName(target, schema);
          out.push({
            name: toCamelCase(target.name),
            targetClass,
            isList: true,
          });
        }
      } else if (fk.fkTableId === table.id && fk.refTableId !== table.id) {
        const target = schema.tables.find((t) => t.id === fk.refTableId);
        if (target) {
          const targetClass = getClassName(target, schema);
          out.push({
            name: toCamelCase(targetClass),
            targetClass,
            isList: false,
          });
        }
      }
    }
  }
  return out;
}

function javaType(canonical: string): string {
  const lower = canonical.toLowerCase();
  if (lower.startsWith('list<')) return `List<${javaType(canonical.slice(5, -1))}>`;
  switch (lower) {
    case 'int':
    case 'integer':
      return 'Integer';
    case 'long':
      return 'Long';
    case 'float':
      return 'Float';
    case 'double':
      return 'Double';
    case 'decimal':
      return 'BigDecimal';
    case 'boolean':
    case 'bool':
      return 'Boolean';
    case 'char':
      return 'Character';
    case 'localdate':
    case 'date':
      return 'LocalDate';
    case 'localtime':
    case 'time':
      return 'LocalTime';
    case 'localdatetime':
    case 'datetime':
    case 'timestamp':
      return 'LocalDateTime';
    case 'uuid':
      return 'UUID';
    case 'byte[]':
      return 'byte[]';
    case 'json':
    case 'object':
      return 'Object';
    case 'void':
      return 'void';
    default:
      return canonical === 'String' ? 'String' : canonical;
  }
}

function javaVisibility(v?: string): string {
  if (v === '+') return 'public';
  if (v === '#') return 'protected';
  if (v === '~') return '';
  return 'private';
}

function generateJava(schema: DiagramSchema): string {
  const lines: string[] = [
    `// Generado por SQL Online Architect — ${schema.name}`,
    'import java.math.BigDecimal;',
    'import java.time.*;',
    'import java.util.*;',
    '',
  ];

  for (const en of schema.enums) {
    if (!en.name.trim()) continue;
    lines.push(`public enum ${toPascalCase(en.name)} {`);
    lines.push(`    ${en.values.map((v) => v.toUpperCase().replace(/[^A-Z0-9_]/g, '_')).join(', ')}`);
    lines.push('}', '');
  }

  for (const t of schema.tables) {
    const className = getClassName(t, schema);
    const parent = getInheritanceParent(t, schema);
    const keyword =
      t.stereotype === 'interface'
        ? 'public interface'
        : t.stereotype === 'abstract'
          ? 'public abstract class'
          : t.stereotype === 'enum'
            ? 'public enum'
            : 'public class';
    const ext = parent ? ` extends ${parent}` : '';

    if (t.comment?.trim()) lines.push(`/** ${t.comment.trim()} */`);
    lines.push(`${keyword} ${className}${ext} {`);

    const fields: Array<{ name: string; type: string; vis: string; isStatic?: boolean }> = [];
    for (const c of t.columns) {
      const fName = getFieldName(c.name, schema);
      const fType = javaType(getCanonicalType(c.type, schema));
      const vis = javaVisibility(c.visibility);
      fields.push({ name: fName, type: fType, vis, isStatic: c.isStatic });
      const mod = [vis, c.isStatic ? 'static' : ''].filter(Boolean).join(' ');
      lines.push(`    ${mod} ${fType} ${fName};`);
    }

    for (const rf of getRelationFields(t, schema)) {
      const fType = rf.isList ? `List<${rf.targetClass}>` : rf.targetClass;
      if (!fields.some((f) => f.name === rf.name)) {
        lines.push(`    private ${fType} ${rf.name}${rf.isList ? ' = new ArrayList<>()' : ''};`);
      }
    }

    if (t.stereotype !== 'interface' && fields.length > 0) {
      lines.push('');
      lines.push(`    public ${className}() {}`);
      lines.push('');
      for (const f of fields) {
        const cap = f.name.charAt(0).toUpperCase() + f.name.slice(1);
        lines.push(`    public ${f.type} get${cap}() { return ${f.name}; }`);
        lines.push(`    public void set${cap}(${f.type} ${f.name}) { this.${f.name} = ${f.name}; }`);
      }
    }

    if (t.methods && t.methods.length > 0) {
      lines.push('');
      for (const m of t.methods) {
        const vis = javaVisibility(m.visibility);
        const mod = [
          vis,
          m.isStatic ? 'static' : '',
          m.isAbstract && t.stereotype !== 'interface' ? 'abstract' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const ret = javaType(m.returnType || 'void');
        const params = m.params || '';
        if (t.stereotype === 'interface' || m.isAbstract) {
          lines.push(`    ${mod} ${ret} ${m.name}(${params});`);
        } else {
          lines.push(`    ${mod} ${ret} ${m.name}(${params}) {`);
          lines.push(`        // TODO: implementar ${m.name}`);
          if (ret !== 'void') lines.push(`        throw new UnsupportedOperationException();`);
          lines.push('    }');
        }
      }
    }

    lines.push('}', '');
  }

  return lines.join('\n').trim() + '\n';
}

function pythonType(canonical: string): string {
  const lower = canonical.toLowerCase();
  if (lower.startsWith('list<')) return `list[${pythonType(canonical.slice(5, -1))}]`;
  switch (lower) {
    case 'int':
    case 'integer':
    case 'long':
      return 'int';
    case 'float':
    case 'double':
      return 'float';
    case 'decimal':
      return 'Decimal';
    case 'boolean':
    case 'bool':
      return 'bool';
    case 'localdate':
    case 'date':
      return 'date';
    case 'localtime':
    case 'time':
      return 'time';
    case 'localdatetime':
    case 'datetime':
    case 'timestamp':
      return 'datetime';
    case 'uuid':
      return 'UUID';
    case 'byte[]':
      return 'bytes';
    case 'json':
    case 'object':
      return 'dict';
    case 'void':
      return 'None';
    default:
      return lower === 'string' || lower === 'char' ? 'str' : canonical;
  }
}

function generatePython(schema: DiagramSchema): string {
  const lines: string[] = [
    `# Generado por SQL Online Architect — ${schema.name}`,
    'from __future__ import annotations',
    'from dataclasses import dataclass, field',
    'from datetime import date, datetime, time',
    'from decimal import Decimal',
    'from enum import Enum',
    'from typing import Optional',
    'from uuid import UUID',
    '',
  ];

  for (const en of schema.enums) {
    if (!en.name.trim()) continue;
    lines.push(`class ${toPascalCase(en.name)}(Enum):`);
    for (const v of en.values) {
      const key = v.toUpperCase().replace(/[^A-Z0-9_]/g, '_') || 'VALUE';
      lines.push(`    ${key} = "${v}"`);
    }
    lines.push('');
  }

  for (const t of schema.tables) {
    const className = getClassName(t, schema);
    const parent = getInheritanceParent(t, schema);
    const base = parent ? `(${parent})` : '';

    if (t.stereotype !== 'interface') lines.push('@dataclass');
    lines.push(`class ${className}${base}:`);
    if (t.comment?.trim()) lines.push(`    """${t.comment.trim()}"""`);

    const required: string[] = [];
    const optional: string[] = [];

    for (const c of t.columns) {
      const name = toSnakeCase(c.name);
      const pyT = pythonType(getCanonicalType(c.type, schema));
      if (c.nullable) {
        optional.push(`    ${name}: Optional[${pyT}] = None`);
      } else {
        required.push(`    ${name}: ${pyT}`);
      }
    }

    for (const rf of getRelationFields(t, schema)) {
      const name = toSnakeCase(rf.name);
      if (rf.isList) {
        optional.push(`    ${name}: list[${rf.targetClass}] = field(default_factory=list)`);
      } else {
        optional.push(`    ${name}: Optional[${rf.targetClass}] = None`);
      }
    }

    if (required.length === 0 && optional.length === 0 && (!t.methods || t.methods.length === 0)) {
      lines.push('    pass');
    } else {
      lines.push(...required, ...optional);
    }

    if (t.methods && t.methods.length > 0) {
      lines.push('');
      for (const m of t.methods) {
        const ret = pythonType(m.returnType || 'void');
        const params = m.params?.trim() ? `self, ${m.params.trim()}` : 'self';
        if (m.isStatic) lines.push('    @staticmethod');
        const sigParams = m.isStatic ? (m.params?.trim() || '') : params;
        lines.push(`    def ${toSnakeCase(m.name)}(${sigParams}) -> ${ret}:`);
        lines.push('        raise NotImplementedError');
      }
    }

    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}

function tsType(canonical: string): string {
  const lower = canonical.toLowerCase();
  if (lower.startsWith('list<')) return `${tsType(canonical.slice(5, -1))}[]`;
  switch (lower) {
    case 'int':
    case 'integer':
    case 'long':
    case 'float':
    case 'double':
    case 'decimal':
      return 'number';
    case 'boolean':
    case 'bool':
      return 'boolean';
    case 'localdate':
    case 'localtime':
    case 'localdatetime':
    case 'date':
    case 'time':
    case 'datetime':
    case 'timestamp':
      return 'Date';
    case 'json':
    case 'object':
      return 'Record<string, unknown>';
    case 'byte[]':
      return 'Uint8Array';
    case 'void':
      return 'void';
    default:
      return lower === 'string' || lower === 'char' || lower === 'uuid' ? 'string' : canonical;
  }
}

function generateTypeScript(schema: DiagramSchema): string {
  const lines: string[] = [`// Generado por SQL Online Architect — ${schema.name}`, ''];

  for (const en of schema.enums) {
    if (!en.name.trim()) continue;
    const vals = en.values.map((v) => `'${v}'`).join(' | ');
    lines.push(`export type ${toPascalCase(en.name)} = ${vals};`, '');
  }

  for (const t of schema.tables) {
    const className = getClassName(t, schema);
    const parent = getInheritanceParent(t, schema);
    const hasMethods = (t.methods?.length ?? 0) > 0;
    const useClass = hasMethods || t.stereotype === 'abstract';
    const ext = parent ? ` extends ${parent}` : '';

    if (t.comment?.trim()) lines.push(`/** ${t.comment.trim()} */`);
    lines.push(
      useClass
        ? `export ${t.stereotype === 'abstract' ? 'abstract ' : ''}class ${className}${ext} {`
        : `export interface ${className}${ext} {`
    );

    for (const c of t.columns) {
      const fName = getFieldName(c.name, schema);
      const tStr = tsType(getCanonicalType(c.type, schema));
      const vis = useClass ? (c.visibility === '+' ? 'public ' : c.visibility === '#' ? 'protected ' : 'private ') : '';
      lines.push(`  ${vis}${fName}${c.nullable ? '?' : ''}: ${tStr};`);
    }

    for (const rf of getRelationFields(t, schema)) {
      const fType = rf.isList ? `${rf.targetClass}[]` : rf.targetClass;
      lines.push(`  ${rf.name}?: ${fType};`);
    }

    if (t.methods && t.methods.length > 0) {
      lines.push('');
      for (const m of t.methods) {
        const ret = tsType(m.returnType || 'void');
        const vis = m.visibility === '-' ? 'private ' : m.visibility === '#' ? 'protected ' : 'public ';
        const abs = m.isAbstract ? 'abstract ' : '';
        if (m.isAbstract || !useClass) {
          lines.push(`  ${abs}${m.name}(${m.params || ''}): ${ret};`);
        } else {
          lines.push(`  ${vis}${m.isStatic ? 'static ' : ''}${m.name}(${m.params || ''}): ${ret} {`);
          lines.push(`    throw new Error('Not implemented: ${m.name}');`);
          lines.push('  }');
        }
      }
    }

    lines.push('}', '');
  }

  return lines.join('\n').trim() + '\n';
}

function csType(canonical: string): string {
  const lower = canonical.toLowerCase();
  if (lower.startsWith('list<')) return `List<${csType(canonical.slice(5, -1))}>`;
  switch (lower) {
    case 'int':
    case 'integer':
      return 'int';
    case 'long':
      return 'long';
    case 'float':
      return 'float';
    case 'double':
      return 'double';
    case 'decimal':
      return 'decimal';
    case 'boolean':
    case 'bool':
      return 'bool';
    case 'string':
      return 'string';
    case 'char':
      return 'char';
    case 'localdate':
    case 'date':
      return 'DateOnly';
    case 'localtime':
    case 'time':
      return 'TimeOnly';
    case 'localdatetime':
    case 'datetime':
    case 'timestamp':
      return 'DateTime';
    case 'uuid':
      return 'Guid';
    case 'byte[]':
      return 'byte[]';
    case 'json':
    case 'object':
      return 'object';
    case 'void':
      return 'void';
    default:
      return canonical;
  }
}

function generateCSharp(schema: DiagramSchema): string {
  const ns = toPascalCase(schema.name) || 'AppModels';
  const lines: string[] = [
    `// Generado por SQL Online Architect — ${schema.name}`,
    'using System;',
    'using System.Collections.Generic;',
    '',
    `namespace ${ns};`,
    '',
  ];

  for (const en of schema.enums) {
    if (!en.name.trim()) continue;
    lines.push(`public enum ${toPascalCase(en.name)}`);
    lines.push('{');
    lines.push(`    ${en.values.map((v) => toPascalCase(v)).join(', ')}`);
    lines.push('}', '');
  }

  for (const t of schema.tables) {
    const className = getClassName(t, schema);
    const parent = getInheritanceParent(t, schema);
    const kw = t.stereotype === 'interface' ? 'interface' : t.stereotype === 'abstract' ? 'abstract class' : 'class';
    lines.push(`public ${kw} ${className}${parent ? ` : ${parent}` : ''}`);
    lines.push('{');

    for (const c of t.columns) {
      const prop = toPascalCase(c.name);
      const tStr = csType(getCanonicalType(c.type, schema));
      lines.push(`    public ${tStr}${c.nullable ? '?' : ''} ${prop} { get; set; }`);
    }

    for (const rf of getRelationFields(t, schema)) {
      const prop = toPascalCase(rf.name);
      const tStr = rf.isList ? `List<${rf.targetClass}>` : `${rf.targetClass}?`;
      lines.push(`    public ${tStr} ${prop} { get; set; }${rf.isList ? ' = new();' : ''}`);
    }

    if (t.methods && t.methods.length > 0) {
      lines.push('');
      for (const m of t.methods) {
        const ret = csType(m.returnType || 'void');
        const vis = m.visibility === '-' ? 'private' : m.visibility === '#' ? 'protected' : 'public';
        lines.push(`    ${vis} ${ret} ${toPascalCase(m.name)}(${m.params || ''})`);
        lines.push('    {');
        lines.push('        throw new NotImplementedException();');
        lines.push('    }');
      }
    }

    lines.push('}', '');
  }

  return lines.join('\n').trim() + '\n';
}

function goType(canonical: string, nullable: boolean): string {
  const lower = canonical.toLowerCase();
  if (lower.startsWith('list<')) return `[]${goType(canonical.slice(5, -1), false)}`;
  let base: string;
  switch (lower) {
    case 'int':
    case 'integer':
      base = 'int';
      break;
    case 'long':
      base = 'int64';
      break;
    case 'float':
      base = 'float32';
      break;
    case 'double':
    case 'decimal':
      base = 'float64';
      break;
    case 'boolean':
    case 'bool':
      base = 'bool';
      break;
    case 'localdate':
    case 'localtime':
    case 'localdatetime':
    case 'date':
    case 'time':
    case 'datetime':
    case 'timestamp':
      base = 'time.Time';
      break;
    case 'byte[]':
      base = '[]byte';
      break;
    case 'json':
    case 'object':
      base = 'map[string]any';
      break;
    default:
      base = 'string';
  }
  return nullable && !base.startsWith('[]') ? `*${base}` : base;
}

function generateGo(schema: DiagramSchema): string {
  const lines: string[] = [
    `// Generado por SQL Online Architect — ${schema.name}`,
    'package models',
    '',
    'import "time"',
    '',
  ];

  for (const t of schema.tables) {
    const structName = getClassName(t, schema);
    if (t.comment?.trim()) lines.push(`// ${structName}: ${t.comment.trim()}`);
    lines.push(`type ${structName} struct {`);
    for (const c of t.columns) {
      const fName = toPascalCase(c.name);
      const snake = toSnakeCase(c.name);
      const gType = goType(getCanonicalType(c.type, schema), c.nullable);
      lines.push(`\t${fName} ${gType} \`json:"${snake}${c.nullable ? ',omitempty' : ''}" db:"${snake}"\``);
    }
    for (const rf of getRelationFields(t, schema)) {
      const fName = toPascalCase(rf.name);
      const snake = toSnakeCase(rf.name);
      const gType = rf.isList ? `[]${rf.targetClass}` : `*${rf.targetClass}`;
      lines.push(`\t${fName} ${gType} \`json:"${snake},omitempty"\``);
    }
    lines.push('}', '');
  }

  return lines.join('\n').trim() + '\n';
}

function phpType(canonical: string): string {
  const lower = canonical.toLowerCase();
  if (lower.startsWith('list<')) return 'array';
  switch (lower) {
    case 'int':
    case 'integer':
    case 'long':
      return 'int';
    case 'float':
    case 'double':
    case 'decimal':
      return 'float';
    case 'boolean':
    case 'bool':
      return 'bool';
    case 'localdate':
    case 'localtime':
    case 'localdatetime':
    case 'date':
    case 'time':
    case 'datetime':
    case 'timestamp':
      return '\\DateTimeInterface';
    case 'json':
    case 'object':
      return 'array';
    case 'void':
      return 'void';
    default:
      return 'string';
  }
}

function generatePhp(schema: DiagramSchema): string {
  const lines: string[] = [
    '<?php',
    `// Generado por SQL Online Architect — ${schema.name}`,
    'declare(strict_types=1);',
    '',
  ];

  for (const en of schema.enums) {
    if (!en.name.trim()) continue;
    lines.push(`enum ${toPascalCase(en.name)}: string {`);
    for (const v of en.values) {
      const key = toPascalCase(v) || 'Value';
      lines.push(`    case ${key} = '${v}';`);
    }
    lines.push('}', '');
  }

  for (const t of schema.tables) {
    const className = getClassName(t, schema);
    const parent = getInheritanceParent(t, schema);
    const kw = t.stereotype === 'interface' ? 'interface' : t.stereotype === 'abstract' ? 'abstract class' : 'class';
    lines.push(`${kw} ${className}${parent ? ` extends ${parent}` : ''} {`);

    for (const c of t.columns) {
      const fName = getFieldName(c.name, schema);
      const tStr = `${c.nullable ? '?' : ''}${phpType(getCanonicalType(c.type, schema))}`;
      const vis = c.visibility === '-' ? 'private' : c.visibility === '#' ? 'protected' : 'public';
      lines.push(`    ${vis} ${tStr} $${fName};`);
    }

    for (const rf of getRelationFields(t, schema)) {
      const tStr = rf.isList ? 'array' : `?${rf.targetClass}`;
      lines.push(`    public ${tStr} $${rf.name}${rf.isList ? ' = []' : ' = null'};`);
    }

    if (t.methods && t.methods.length > 0) {
      lines.push('');
      for (const m of t.methods) {
        const ret = phpType(m.returnType || 'void');
        const vis = m.visibility === '-' ? 'private' : m.visibility === '#' ? 'protected' : 'public';
        lines.push(`    ${vis} function ${m.name}(${m.params || ''}): ${ret} {`);
        lines.push(`        throw new \\RuntimeException('Not implemented');`);
        lines.push('    }');
      }
    }

    lines.push('}', '');
  }

  return lines.join('\n').trim() + '\n';
}

function kotlinType(canonical: string): string {
  const lower = canonical.toLowerCase();
  if (lower.startsWith('list<')) return `List<${kotlinType(canonical.slice(5, -1))}>`;
  switch (lower) {
    case 'int':
    case 'integer':
      return 'Int';
    case 'long':
      return 'Long';
    case 'float':
      return 'Float';
    case 'double':
      return 'Double';
    case 'decimal':
      return 'BigDecimal';
    case 'boolean':
    case 'bool':
      return 'Boolean';
    case 'localdate':
    case 'date':
      return 'LocalDate';
    case 'localtime':
    case 'time':
      return 'LocalTime';
    case 'localdatetime':
    case 'datetime':
    case 'timestamp':
      return 'LocalDateTime';
    case 'uuid':
      return 'UUID';
    case 'byte[]':
      return 'ByteArray';
    case 'void':
      return 'Unit';
    default:
      return lower === 'string' ? 'String' : canonical;
  }
}

function generateKotlin(schema: DiagramSchema): string {
  const lines: string[] = [
    `// Generado por SQL Online Architect — ${schema.name}`,
    'import java.math.BigDecimal',
    'import java.time.*',
    'import java.util.UUID',
    '',
  ];

  for (const en of schema.enums) {
    if (!en.name.trim()) continue;
    lines.push(`enum class ${toPascalCase(en.name)} {`);
    lines.push(`    ${en.values.map((v) => v.toUpperCase().replace(/[^A-Z0-9_]/g, '_')).join(', ')}`);
    lines.push('}', '');
  }

  for (const t of schema.tables) {
    const className = getClassName(t, schema);
    const props = t.columns.map((c) => {
      const fName = getFieldName(c.name, schema);
      const tStr = kotlinType(getCanonicalType(c.type, schema));
      return `    val ${fName}: ${tStr}${c.nullable ? '? = null' : ''}`;
    });
    for (const rf of getRelationFields(t, schema)) {
      props.push(
        rf.isList
          ? `    val ${rf.name}: List<${rf.targetClass}> = emptyList()`
          : `    val ${rf.name}: ${rf.targetClass}? = null`
      );
    }

    lines.push(`data class ${className}(`);
    lines.push(props.join(',\n'));
    lines.push(')', '');
  }

  return lines.join('\n').trim() + '\n';
}

function rustType(canonical: string, nullable: boolean): string {
  const lower = canonical.toLowerCase();
  if (lower.startsWith('list<')) return `Vec<${rustType(canonical.slice(5, -1), false)}>`;
  let base: string;
  switch (lower) {
    case 'int':
    case 'integer':
      base = 'i32';
      break;
    case 'long':
      base = 'i64';
      break;
    case 'float':
      base = 'f32';
      break;
    case 'double':
    case 'decimal':
      base = 'f64';
      break;
    case 'boolean':
    case 'bool':
      base = 'bool';
      break;
    case 'byte[]':
      base = 'Vec<u8>';
      break;
    case 'json':
    case 'object':
      base = 'serde_json::Value';
      break;
    default:
      base = 'String';
  }
  return nullable ? `Option<${base}>` : base;
}

function generateRust(schema: DiagramSchema): string {
  const lines: string[] = [
    `// Generado por SQL Online Architect — ${schema.name}`,
    'use serde::{Deserialize, Serialize};',
    '',
  ];

  for (const en of schema.enums) {
    if (!en.name.trim()) continue;
    lines.push('#[derive(Debug, Clone, Serialize, Deserialize)]');
    lines.push(`pub enum ${toPascalCase(en.name)} {`);
    for (const v of en.values) {
      lines.push(`    ${toPascalCase(v)},`);
    }
    lines.push('}', '');
  }

  for (const t of schema.tables) {
    const structName = getClassName(t, schema);
    lines.push('#[derive(Debug, Clone, Serialize, Deserialize)]');
    lines.push(`pub struct ${structName} {`);
    for (const c of t.columns) {
      lines.push(`    pub ${toSnakeCase(c.name)}: ${rustType(getCanonicalType(c.type, schema), c.nullable)},`);
    }
    for (const rf of getRelationFields(t, schema)) {
      const rType = rf.isList ? `Vec<${rf.targetClass}>` : `Option<Box<${rf.targetClass}>>`;
      lines.push(`    pub ${toSnakeCase(rf.name)}: ${rType},`);
    }
    lines.push('}', '');
  }

  return lines.join('\n').trim() + '\n';
}

export function generateCodeByLanguage(schema: DiagramSchema, lang: ExportLanguage): string {
  switch (lang) {
    case 'sql':
      return generateSQL(schema);
    case 'dbml':
      return generateDBML(schema);
    case 'mermaid':
      return generateMermaid(schema);
    case 'java':
      return generateJava(schema);
    case 'python':
      return generatePython(schema);
    case 'typescript':
      return generateTypeScript(schema);
    case 'csharp':
      return generateCSharp(schema);
    case 'go':
      return generateGo(schema);
    case 'php':
      return generatePhp(schema);
    case 'kotlin':
      return generateKotlin(schema);
    case 'rust':
      return generateRust(schema);
  }
}
