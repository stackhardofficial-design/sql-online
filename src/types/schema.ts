export type DatabaseDialect = 'postgresql' | 'mysql' | 'sqlite' | 'generic';

export type Cardinality = 'one_to_one' | 'one_to_many' | 'many_to_one' | 'many_to_many';

export type ReferentialAction =
  | 'NO ACTION'
  | 'RESTRICT'
  | 'CASCADE'
  | 'SET NULL'
  | 'SET DEFAULT';

export interface Column {
  id: string;
  name: string;
  type: string;
  size?: string;
  nullable: boolean;
  primary: boolean;
  unique: boolean;
  autoIncrement: boolean;
  defaultValue?: string;
  check?: string;
  comment?: string;
}

export interface Table {
  id: string;
  name: string;
  x: number;
  y: number;
  color: string;
  comment?: string;
  locked?: boolean;
  collapsed?: boolean;
  visible?: boolean;
  columns: Column[];
}

export type AnchorSide = 'left' | 'right' | 'top' | 'bottom';

export interface AnchorPoint {
  side: AnchorSide;
  offset: number; // 0..1 a lo largo del borde
}

export interface Relationship {
  id: string;
  name?: string;
  primaryTableId: string;
  primaryColumnId: string;
  foreignTableId: string;
  foreignColumnId: string;
  cardinality: Cardinality;
  startLabel?: string;
  endLabel?: string;
  onUpdate: ReferentialAction;
  onDelete: ReferentialAction;
  color?: string;
  controlOffset?: { x: number; y: number };
  startAnchor?: AnchorPoint;
  endAnchor?: AnchorPoint;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  x: number;
  y: number;
  color: string;
}

export interface SubjectArea {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  visible?: boolean;
}

export interface EnumItem {
  id: string;
  name: string;
  values: string[];
}

export interface DiagramSchema {
  id: string;
  name: string;
  dialect: DatabaseDialect;
  sqlHeader: string;
  tables: Table[];
  relationships: Relationship[];
  notes: NoteItem[];
  areas: SubjectArea[];
  enums: EnumItem[];
  updatedAt: string;
}

export interface SchemaProblem {
  id: string;
  severity: 'error' | 'warning';
  message: string;
  entityId?: string;
}
