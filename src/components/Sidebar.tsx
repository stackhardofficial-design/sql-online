import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  ChevronDown,
  ChevronRight,
  Trash2,
  Key,
  MoreHorizontal,
  AlertTriangle,
  Copy,
  Check,
  ArrowLeftRight,
  Eye,
  EyeOff,
  X,
} from 'lucide-react';
import { type SidebarTab, useDiagramStore } from '../store/useDiagramStore';
import { TypeCombobox } from './TypeCombobox';
import { ColumnNameInput } from './ColumnNameInput';
import { TableNameInput } from './TableNameInput';
import { BatchRelationshipModal } from './BatchRelationshipModal';
import {
  DIALECT_TYPES,
  SIZED_TYPES,
  findForeignKeyInfo,
  generateDBML,
  validateSchema,
} from '../utils/sqlGenerator';
import type { Cardinality, ReferentialAction } from '../types/schema';

const ACTIONS: ReferentialAction[] = [
  'NO ACTION',
  'RESTRICT',
  'CASCADE',
  'SET NULL',
  'SET DEFAULT',
];

export const Sidebar: React.FC = () => {
  const {
    schema,
    sidebarOpen,
    setSidebarOpen,
    sidebarTab,
    setSidebarTab,
    sidebarMode,
    setSidebarMode,
    problemsOpen,
    setProblemsOpen,
    selectedTableId,
    setSelectedTableId,
    selectedRelId,
    setSelectedRelId,
    addTable,
    updateTable,
    deleteTable,
    addColumn,
    updateColumn,
    deleteColumn,
    updateRelationship,
    deleteRelationship,
    swapRelationship,
    addArea,
    updateArea,
    deleteArea,
    addNote,
    updateNote,
    deleteNote,
    addEnum,
    updateEnum,
    deleteEnum,
    setSqlHeader,
  } = useDiagramStore();

  const [search, setSearch] = useState('');
  const [expandedColMore, setExpandedColMore] = useState<string | null>(null);
  const [copiedDbml, setCopiedDbml] = useState(false);
  const [batchRelOpen, setBatchRelOpen] = useState(false);
  const [panelWidth, setPanelWidth] = useState(360);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = panelWidth;
    const onMove = (ev: MouseEvent) => {
      setPanelWidth(Math.min(540, Math.max(260, startW + (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const problems = useMemo(() => validateSchema(schema), [schema]);
  const dbmlCode = useMemo(() => generateDBML(schema), [schema]);
  const availableTypes = DIALECT_TYPES[schema.dialect];

  if (!sidebarOpen) return null;

  const tabs: { id: SidebarTab; label: string; count?: number }[] = [
    { id: 'tables', label: 'Tablas', count: schema.tables.length },
    { id: 'relationships', label: 'Relaciones', count: schema.relationships.length },
    { id: 'areas', label: 'Áreas', count: schema.areas.length },
    { id: 'notes', label: 'Notas', count: schema.notes.length },
    { id: 'enums', label: 'Enums', count: schema.enums.length },
    { id: 'sqlHeader', label: 'SQL Header' },
  ];

  const filteredTables = schema.tables.filter((t) =>
    t.name.toLowerCase().includes(search.toLowerCase())
  );

  const handleCopyDbml = async () => {
    await navigator.clipboard.writeText(dbmlCode);
    setCopiedDbml(true);
    setTimeout(() => setCopiedDbml(false), 1800);
  };

  return (
    <aside
      style={{ width: panelWidth }}
      className="relative shrink-0 border-r border-slate-300 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900 flex flex-col h-full select-none z-20"
    >
      {/* Tirador para redimensionar cómodamente el panel izquierdo */}
      <div
        onMouseDown={startResize}
        title="Arrastra para redimensionar el panel"
        className="absolute top-0 right-0 bottom-0 w-1.5 cursor-col-resize hover:bg-blue-500/40 transition-colors z-30"
      />
      <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-950/60 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
        <span>Project Browser</span>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[10px] font-normal text-slate-400">
            {schema.dialect.toUpperCase()}
          </span>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            title="Cerrar Project Browser"
            className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      {/* Pestañas superiores */}
      <div className="flex items-center overflow-x-auto border-b border-slate-200 dark:border-slate-800 px-2 pt-1.5 gap-1 shrink-0">
        {tabs.map((tab) => {
          const active = sidebarTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setSidebarTab(tab.id);
                setSidebarMode('structure');
              }}
              className={`px-2.5 py-1.5 text-xs font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                active && sidebarMode === 'structure'
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
              {tab.count !== undefined && (
                <span className="ml-1 text-[10px] opacity-70">({tab.count})</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Contenido principal */}
      {sidebarMode === 'code' ? (
        <div className="flex-1 flex flex-col overflow-hidden p-3 gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Vista DBML en vivo
            </span>
            <button
              onClick={handleCopyDbml}
              className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {copiedDbml ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              {copiedDbml ? 'Copiado' : 'Copiar'}
            </button>
          </div>
          <pre className="flex-1 overflow-auto rounded-lg bg-slate-950 text-slate-100 p-3 text-xs font-mono leading-relaxed">
            {dbmlCode}
          </pre>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {/* TAB: TABLAS */}
          {sidebarTab === 'tables' && (
            <>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar tabla..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                  />
                </div>
                <button
                  onClick={() => addTable()}
                  className="px-2.5 py-1.5 text-xs font-semibold rounded-md bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Tabla
                </button>
              </div>

              {filteredTables.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-8">
                  No hay tablas. Haz clic en "+ Tabla" para crear una.
                </p>
              )}

              <div className="space-y-2">
                {filteredTables.map((table) => {
                  const isOpen = selectedTableId === table.id;
                  return (
                    <div
                      key={table.id}
                      className={`rounded-lg border transition-colors ${
                        isOpen
                          ? 'border-blue-500/60 bg-slate-50/70 dark:bg-slate-800/50'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                      }`}
                    >
                      {/* Cabecera de Tabla */}
                      <div className="flex items-center gap-1.5 px-2.5 py-2">
                        <button
                          onClick={() => setSelectedTableId(isOpen ? null : table.id)}
                          className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {isOpen ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </button>
                        <input
                          type="color"
                          value={table.color}
                          onChange={(e) => updateTable(table.id, { color: e.target.value })}
                          className="w-4 h-4 rounded border-0 cursor-pointer bg-transparent p-0"
                          title="Color de tabla"
                        />
                        <TableNameInput
                          tableId={table.id}
                          value={table.name}
                          onCommit={(nextName) => updateTable(table.id, { name: nextName })}
                          onFocus={() => setSelectedTableId(table.id)}
                          className="w-full text-xs font-semibold bg-transparent border border-transparent outline-none text-slate-800 dark:text-slate-100"
                          placeholder="nombre_tabla"
                        />
                        <button
                          onClick={() =>
                            updateTable(table.id, { visible: table.visible === false ? true : false })
                          }
                          className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          title="Mostrar/ocultar en canvas"
                        >
                          {table.visible === false ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          onClick={() => deleteTable(table.id)}
                          className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                          title="Eliminar tabla"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Columnas */}
                      {isOpen && (
                        <div className="px-2.5 pb-2.5 pt-1 space-y-1.5 border-t border-slate-200/70 dark:border-slate-700/60">
                          {table.columns.map((col) => {
                            const moreOpen = expandedColMore === col.id;
                            const isFk = Boolean(
                              findForeignKeyInfo(schema.relationships, table.id, col.id)
                            );
                            const isFkPk = col.primary && isFk;
                            return (
                              <div key={col.id} className="space-y-1">
                                <div className="flex items-center gap-1">
                                  <ColumnNameInput
                                    tableId={table.id}
                                    colId={col.id}
                                    value={col.name}
                                    onCommit={(nextName) =>
                                      updateColumn(table.id, col.id, { name: nextName })
                                    }
                                    className="w-28 text-xs px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                                    placeholder="columna"
                                  />
                                  <TypeCombobox
                                    value={col.type}
                                    options={availableTypes}
                                    enums={schema.enums.map((e) => e.name)}
                                    onChange={(val) =>
                                      updateColumn(table.id, col.id, { type: val })
                                    }
                                    className="flex-1 min-w-0"
                                  />

                                  {/* Nullable */}
                                  <button
                                    onClick={() =>
                                      updateColumn(table.id, col.id, { nullable: !col.nullable })
                                    }
                                    className={`w-6 h-6 text-[11px] font-bold rounded border cursor-pointer ${
                                      col.nullable
                                        ? 'border-blue-500 bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400'
                                        : 'border-slate-200 dark:border-slate-700 text-slate-400'
                                    }`}
                                    title="Nullable (?)"
                                  >
                                    ?
                                  </button>

                                  {/* Primary Key / FKPK */}
                                  <button
                                    onClick={() =>
                                      updateColumn(table.id, col.id, {
                                        primary: !col.primary,
                                        ...(!col.primary ? { nullable: false } : {}),
                                      })
                                    }
                                    className={`h-6 px-1 flex items-center justify-center gap-0.5 rounded border text-[9px] font-bold cursor-pointer ${
                                      isFkPk
                                        ? 'border-violet-500 bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300'
                                        : col.primary
                                          ? 'border-amber-500 bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400'
                                          : isFk
                                            ? 'border-blue-400 bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400'
                                            : 'border-slate-200 dark:border-slate-700 text-slate-400'
                                    }`}
                                    title={
                                      isFkPk
                                        ? 'FKPK (Primary + Foreign Key — clic para quitar PK)'
                                        : isFk
                                          ? 'Foreign Key (clic para marcar como FKPK)'
                                          : 'Primary Key (PK)'
                                    }
                                  >
                                    <Key className="w-3 h-3" />
                                    {isFkPk ? 'FKPK' : isFk ? 'FK' : ''}
                                  </button>

                                  {/* More */}
                                  <button
                                    onClick={() => setExpandedColMore(moreOpen ? null : col.id)}
                                    className={`w-6 h-6 flex items-center justify-center rounded border cursor-pointer ${
                                      moreOpen
                                        ? 'border-blue-500 text-blue-600'
                                        : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-700'
                                    }`}
                                    title="Más opciones"
                                  >
                                    <MoreHorizontal className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                {/* Subpanel More */}
                                {moreOpen && (
                                  <div className="p-2 rounded bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2 text-[11px]">
                                    <div className="grid grid-cols-2 gap-2">
                                      {SIZED_TYPES.has(col.type.toUpperCase()) && (
                                        <div>
                                          <label className="text-slate-500 block mb-0.5">
                                            Tamaño
                                          </label>
                                          <input
                                            value={col.size || ''}
                                            onChange={(e) =>
                                              updateColumn(table.id, col.id, {
                                                size: e.target.value,
                                              })
                                            }
                                            placeholder="255"
                                            className="w-full px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                                          />
                                        </div>
                                      )}
                                      <div>
                                        <label className="text-slate-500 block mb-0.5">
                                          Default
                                        </label>
                                        <input
                                          value={col.defaultValue || ''}
                                          onChange={(e) =>
                                            updateColumn(table.id, col.id, {
                                              defaultValue: e.target.value,
                                            })
                                          }
                                          placeholder="ej. 0, NOW()"
                                          className="w-full px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                                        />
                                      </div>
                                    </div>
                                    <div>
                                      <label className="text-slate-500 block mb-0.5">
                                        Check expression
                                      </label>
                                      <input
                                        value={col.check || ''}
                                        onChange={(e) =>
                                          updateColumn(table.id, col.id, { check: e.target.value })
                                        }
                                        placeholder="ej. price >= 0"
                                        className="w-full px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                                      />
                                    </div>
                                    <div>
                                      <label className="text-slate-500 block mb-0.5">
                                        Comentario
                                      </label>
                                      <input
                                        value={col.comment || ''}
                                        onChange={(e) =>
                                          updateColumn(table.id, col.id, {
                                            comment: e.target.value,
                                          })
                                        }
                                        placeholder="Descripción..."
                                        className="w-full px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                                      />
                                    </div>
                                    <div className="flex items-center justify-between pt-1">
                                      <div className="flex items-center gap-3">
                                        <label className="flex items-center gap-1 cursor-pointer">
                                          <input
                                            type="checkbox"
                                            checked={col.unique}
                                            onChange={(e) =>
                                              updateColumn(table.id, col.id, {
                                                unique: e.target.checked,
                                              })
                                            }
                                          />
                                          Unique
                                        </label>
                                        <label className="flex items-center gap-1 cursor-pointer">
                                          <input
                                            type="checkbox"
                                            checked={col.autoIncrement}
                                            onChange={(e) =>
                                              updateColumn(table.id, col.id, {
                                                autoIncrement: e.target.checked,
                                              })
                                            }
                                          />
                                          AutoInc
                                        </label>
                                      </div>
                                      <button
                                        onClick={() => deleteColumn(table.id, col.id)}
                                        className="text-red-500 hover:underline flex items-center gap-1 cursor-pointer"
                                      >
                                        <Trash2 className="w-3 h-3" /> Eliminar
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          <div className="pt-1 flex items-center justify-between gap-2">
                            <button
                              onClick={() => addColumn(table.id)}
                              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" /> Agregar columna
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* TAB: RELACIONES */}
          {sidebarTab === 'relationships' && (
            <div className="space-y-2.5">
              <button
                onClick={() => setBatchRelOpen(true)}
                disabled={schema.tables.length < 1}
                className="w-full py-1.5 text-xs font-semibold rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Gestionar / Agregar relaciones
              </button>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                También puedes arrastrar el botón <strong>+</strong> de una tabla hacia otra en
                el canvas.
              </p>
              {schema.relationships.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-6">
                  Sin relaciones todavía.
                </p>
              )}
              {schema.relationships.map((rel) => {
                const pTable = schema.tables.find((t) => t.id === rel.primaryTableId);
                const fTable = schema.tables.find((t) => t.id === rel.foreignTableId);
                const pCol = pTable?.columns.find((c) => c.id === rel.primaryColumnId);
                const fCol = fTable?.columns.find((c) => c.id === rel.foreignColumnId);
                return (
                  <div
                    key={rel.id}
                    onClick={() => setSelectedRelId(rel.id)}
                    className={`p-2.5 rounded-lg border space-y-2 text-xs cursor-pointer transition-colors ${
                      selectedRelId === rel.id
                        ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <input
                        value={rel.name && !/^fk_/i.test(rel.name.trim()) ? rel.name : ''}
                        onChange={(e) =>
                          updateRelationship(rel.id, {
                            name: e.target.value.trim() ? e.target.value : undefined,
                          })
                        }
                        placeholder="Nombre de relación (opcional)"
                        className="flex-1 font-semibold bg-transparent outline-none text-slate-800 dark:text-slate-100 placeholder:font-normal placeholder:text-slate-400"
                      />
                      <button
                        onClick={() => swapRelationship(rel.id)}
                        className="p-1 text-slate-400 hover:text-blue-500 cursor-pointer"
                        title="Invertir dirección"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => deleteRelationship(rel.id)}
                        className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                        title="Eliminar relación"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 flex-wrap">
                      <span className="font-mono bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                        {pTable?.name}.{pCol?.name}
                      </span>
                      <span>→</span>
                      <span className="font-mono bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                        {fTable?.name}.{fCol?.name}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                      <div>
                        <label className="text-slate-400 block">Cardinalidad</label>
                        <select
                          value={rel.cardinality}
                          onChange={(e) =>
                            updateRelationship(rel.id, {
                              cardinality: e.target.value as Cardinality,
                            })
                          }
                          className="w-full px-1 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          <option value="one_to_one">1 : 1</option>
                          <option value="one_to_many">1 : N</option>
                          <option value="many_to_one">N : 1</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-slate-400 block">On update</label>
                        <select
                          value={rel.onUpdate}
                          onChange={(e) =>
                            updateRelationship(rel.id, {
                              onUpdate: e.target.value as ReferentialAction,
                            })
                          }
                          className="w-full px-1 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          {ACTIONS.map((a) => (
                            <option key={a} value={a}>
                              {a}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-slate-400 block">On delete</label>
                        <select
                          value={rel.onDelete}
                          onChange={(e) =>
                            updateRelationship(rel.id, {
                              onDelete: e.target.value as ReferentialAction,
                            })
                          }
                          className="w-full px-1 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          {ACTIONS.map((a) => (
                            <option key={a} value={a}>
                              {a}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      <div>
                        <label className="text-slate-400 block">Etiqueta origen</label>
                        <input
                          value={rel.startLabel || ''}
                          onChange={(e) =>
                            updateRelationship(rel.id, {
                              startLabel: e.target.value.trim() ? e.target.value : undefined,
                            })
                          }
                          placeholder={rel.cardinality === 'many_to_one' ? '0..*' : '1'}
                          className="w-full px-1.5 py-0.5 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 outline-none focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="text-slate-400 block">Etiqueta destino</label>
                        <input
                          value={rel.endLabel || ''}
                          onChange={(e) =>
                            updateRelationship(rel.id, {
                              endLabel: e.target.value.trim() ? e.target.value : undefined,
                            })
                          }
                          placeholder={
                            rel.cardinality === 'one_to_one'
                              ? '1'
                              : rel.cardinality === 'one_to_many'
                                ? '0..*'
                                : '1'
                          }
                          className="w-full px-1.5 py-0.5 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB: ÁREAS */}
          {sidebarTab === 'areas' && (
            <div className="space-y-2">
              <button
                onClick={addArea}
                className="w-full py-1.5 text-xs font-semibold rounded-md bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Nueva área de dominio
              </button>
              {schema.areas.map((area) => (
                <div
                  key={area.id}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs"
                >
                  <input
                    type="color"
                    value={area.color}
                    onChange={(e) => updateArea(area.id, { color: e.target.value })}
                    className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
                  />
                  <input
                    value={area.name}
                    onChange={(e) => updateArea(area.id, { name: e.target.value })}
                    className="flex-1 bg-transparent outline-none font-medium"
                  />
                  <button
                    onClick={() => deleteArea(area.id)}
                    className="text-slate-400 hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* TAB: NOTAS */}
          {sidebarTab === 'notes' && (
            <div className="space-y-2">
              <button
                onClick={() => addNote()}
                className="w-full py-1.5 text-xs font-semibold rounded-md bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Nueva nota
              </button>
              {schema.notes.map((note) => (
                <div
                  key={note.id}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <input
                      value={note.title}
                      onChange={(e) => updateNote(note.id, { title: e.target.value })}
                      className="flex-1 font-semibold bg-transparent outline-none"
                    />
                    <button
                      onClick={() => deleteNote(note.id)}
                      className="text-slate-400 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <textarea
                    value={note.content}
                    onChange={(e) => updateNote(note.id, { content: e.target.value })}
                    rows={2}
                    className="w-full text-[11px] bg-slate-50 dark:bg-slate-800 rounded p-1.5 outline-none resize-none"
                  />
                </div>
              ))}
            </div>
          )}

          {/* TAB: ENUMS */}
          {sidebarTab === 'enums' && (
            <div className="space-y-2">
              <button
                onClick={addEnum}
                className="w-full py-1.5 text-xs font-semibold rounded-md bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Nuevo Enum
              </button>
              {schema.enums.map((en) => (
                <div
                  key={en.id}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <input
                      value={en.name}
                      onChange={(e) => updateEnum(en.id, { name: e.target.value })}
                      className="flex-1 font-semibold bg-transparent outline-none"
                      placeholder="nombre_enum"
                    />
                    <button
                      onClick={() => deleteEnum(en.id)}
                      className="text-slate-400 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    value={en.values.join(', ')}
                    onChange={(e) =>
                      updateEnum(en.id, {
                        values: e.target.value
                          .split(',')
                          .map((v) => v.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="valor1, valor2, valor3"
                    className="w-full text-[11px] px-2 py-1 rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none"
                  />
                </div>
              ))}
            </div>
          )}

          {/* TAB: SQL HEADER */}
          {sidebarTab === 'sqlHeader' && (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Sentencias SQL que se incluirán al inicio de cada exportación (ej. extensiones o
                comentarios).
              </p>
              <textarea
                value={schema.sqlHeader}
                onChange={(e) => setSqlHeader(e.target.value)}
                rows={10}
                className="w-full font-mono text-xs p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-950 text-slate-100 outline-none"
                placeholder='-- CREATE EXTENSION IF NOT EXISTS "uuid-ossp";'
              />
            </div>
          )}
        </div>
      )}

      {/* Drawer de Problemas */}
      <div className="border-t border-slate-200 dark:border-slate-800 shrink-0">
        <button
          onClick={() => setProblemsOpen(!problemsOpen)}
          className="w-full px-3 py-1.5 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <AlertTriangle
              className={`w-3.5 h-3.5 ${
                problems.length > 0 ? 'text-amber-500' : 'text-emerald-500'
              }`}
            />
            Problemas ({problems.length})
          </span>
          {problemsOpen ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
        </button>
        {problemsOpen && (
          <div className="max-h-32 overflow-y-auto px-3 pb-2 space-y-1">
            {problems.length === 0 ? (
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                Sin errores ni advertencias en el esquema.
              </p>
            ) : (
              problems.map((p) => (
                <div
                  key={p.id}
                  onClick={() => {
                    if (p.entityId) {
                      setSelectedTableId(p.entityId);
                      setSidebarTab('tables');
                    }
                  }}
                  className={`text-[11px] px-2 py-1 rounded cursor-pointer ${
                    p.severity === 'error'
                      ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                      : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                  }`}
                >
                  {p.message}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Footer del Sidebar */}
      <div className="border-t border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
        <span>
          {schema.tables.length} tablas · {schema.relationships.length} relaciones
        </span>
        <div className="flex items-center rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden">
          <button
            onClick={() => setSidebarMode('structure')}
            className={`px-2 py-0.5 font-medium cursor-pointer ${
              sidebarMode === 'structure'
                ? 'bg-blue-600 text-white'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Estructura
          </button>
          <button
            onClick={() => setSidebarMode('code')}
            className={`px-2 py-0.5 font-medium cursor-pointer ${
              sidebarMode === 'code'
                ? 'bg-blue-600 text-white'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            DBML
          </button>
        </div>
      </div>
      {batchRelOpen && (
        <BatchRelationshipModal onClose={() => setBatchRelOpen(false)} />
      )}
    </aside>
  );
};
