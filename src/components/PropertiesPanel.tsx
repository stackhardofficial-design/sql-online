import React, { useState } from 'react';
import {
  Trash2,
  ArrowLeftRight,
  RotateCcw,
  Plus,
  Key,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useDiagramStore } from '../store/useDiagramStore';
import { DIALECT_TYPES, findForeignKeyInfo } from '../utils/sqlGenerator';
import { TypeCombobox } from './TypeCombobox';
import { ColumnNameInput } from './ColumnNameInput';
import { TableNameInput } from './TableNameInput';
import type { Cardinality, DatabaseDialect, ReferentialAction } from '../types/schema';

const ACTIONS: ReferentialAction[] = [
  'NO ACTION',
  'RESTRICT',
  'CASCADE',
  'SET NULL',
  'SET DEFAULT',
];

export const PropertiesPanel: React.FC = () => {
  const {
    schema,
    propertiesOpen,
    setPropertiesOpen,
    selectedTableId,
    selectedRelId,
    updateTable,
    deleteTable,
    addColumn,
    updateColumn,
    deleteColumn,
    updateRelationship,
    deleteRelationship,
    swapRelationship,
    setDiagramName,
    setDialect,
  } = useDiagramStore();

  const [panelWidth, setPanelWidth] = useState(288);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = panelWidth;
    const onMove = (ev: MouseEvent) => {
      setPanelWidth(Math.min(480, Math.max(220, startW - (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  if (!propertiesOpen) return null;

  const selectedRel = schema.relationships.find((r) => r.id === selectedRelId);
  const selectedTable = !selectedRel
    ? schema.tables.find((t) => t.id === selectedTableId)
    : undefined;

  return (
    <aside
      style={{ width: panelWidth }}
      className="relative shrink-0 border-l border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full select-none z-20"
    >
      {/* Tirador para redimensionar cómodamente el panel de propiedades */}
      <div
        onMouseDown={startResize}
        title="Arrastra para redimensionar Properties"
        className="absolute top-0 left-0 bottom-0 w-1.5 cursor-col-resize hover:bg-blue-500/40 transition-colors z-30"
      />
      {/* Cabecera estilo EA Properties */}
      <div className="px-3 py-1.5 border-b border-slate-300 dark:border-slate-800 bg-slate-100 dark:bg-slate-950/60 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
        <span className="flex items-center gap-1.5">
          <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
          Properties
        </span>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-normal text-slate-500">
            {selectedRel ? 'Connector' : selectedTable ? 'Table' : 'Diagram'}
          </span>
          <button
            type="button"
            onClick={() => setPropertiesOpen(false)}
            title="Cerrar Properties"
            className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto text-xs">
        {/* PROPIEDADES DE RELACIÓN */}
        {selectedRel && (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/60 font-semibold text-[11px] text-slate-600 dark:text-slate-300">
              General
            </div>
            <div className="grid grid-cols-5 items-center px-3 py-1.5 gap-2">
              <span className="col-span-2 text-[11px] text-slate-500">Name</span>
              <input
                value={
                  selectedRel.name && !/^fk_/i.test(selectedRel.name.trim())
                    ? selectedRel.name
                    : ''
                }
                onChange={(e) =>
                  updateRelationship(selectedRel.id, {
                    name: e.target.value.trim() ? e.target.value : undefined,
                  })
                }
                placeholder="(sin nombre)"
                className="col-span-3 px-1.5 py-0.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 outline-none focus:border-blue-500"
              />
            </div>
            <div className="grid grid-cols-5 items-center px-3 py-1.5 gap-2">
              <span className="col-span-2 text-[11px] text-slate-500">Cardinality</span>
              <select
                value={selectedRel.cardinality}
                onChange={(e) =>
                  updateRelationship(selectedRel.id, {
                    cardinality: e.target.value as Cardinality,
                  })
                }
                className="col-span-3 px-1.5 py-0.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 outline-none"
              >
                <option value="one_to_many">1 : N (0..*)</option>
                <option value="one_to_one">1 : 1</option>
                <option value="many_to_one">N : 1</option>
              </select>
            </div>
            <div className="grid grid-cols-5 items-center px-3 py-1.5 gap-2">
              <span className="col-span-2 text-[11px] text-slate-500">Etiquetas</span>
              <div className="col-span-3 flex items-center gap-1">
                <input
                  value={selectedRel.startLabel || ''}
                  onChange={(e) =>
                    updateRelationship(selectedRel.id, {
                      startLabel: e.target.value.trim() ? e.target.value : undefined,
                    })
                  }
                  placeholder={selectedRel.cardinality === 'many_to_one' ? '0..*' : '1'}
                  title="Etiqueta origen (ej. 1, 0..1, 1..*)"
                  className="w-1/2 px-1.5 py-0.5 text-[11px] font-mono text-center border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 outline-none focus:border-blue-500"
                />
                <span className="text-slate-400">—</span>
                <input
                  value={selectedRel.endLabel || ''}
                  onChange={(e) =>
                    updateRelationship(selectedRel.id, {
                      endLabel: e.target.value.trim() ? e.target.value : undefined,
                    })
                  }
                  placeholder={
                    selectedRel.cardinality === 'one_to_one'
                      ? '1'
                      : selectedRel.cardinality === 'one_to_many'
                        ? '0..*'
                        : '1'
                  }
                  title="Etiqueta destino (ej. 1..*, 1..3, 0..*)"
                  className="w-1/2 px-1.5 py-0.5 text-[11px] font-mono text-center border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 outline-none focus:border-blue-500"
                />
              </div>
            </div>
            <div className="grid grid-cols-5 items-center px-3 py-1.5 gap-2">
              <span className="col-span-2 text-[11px] text-slate-500">On Delete</span>
              <select
                value={selectedRel.onDelete}
                onChange={(e) =>
                  updateRelationship(selectedRel.id, {
                    onDelete: e.target.value as ReferentialAction,
                  })
                }
                className="col-span-3 px-1.5 py-0.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 outline-none"
              >
                {ACTIONS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-5 items-center px-3 py-1.5 gap-2">
              <span className="col-span-2 text-[11px] text-slate-500">On Update</span>
              <select
                value={selectedRel.onUpdate}
                onChange={(e) =>
                  updateRelationship(selectedRel.id, {
                    onUpdate: e.target.value as ReferentialAction,
                  })
                }
                className="col-span-3 px-1.5 py-0.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 outline-none"
              >
                {ACTIONS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>

            <div className="p-3 space-y-1.5">
              <button
                onClick={() => swapRelationship(selectedRel.id)}
                className="w-full py-1.5 px-2 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" /> Invertir dirección
              </button>
              <button
                onClick={() =>
                  updateRelationship(selectedRel.id, {
                    startAnchor: undefined,
                    endAnchor: undefined,
                    controlOffset: { x: 0, y: 0 },
                  })
                }
                className="w-full py-1.5 px-2 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Resetear trazado
              </button>
              <button
                onClick={() => deleteRelationship(selectedRel.id)}
                className="w-full py-1.5 px-2 text-[11px] font-medium rounded border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Eliminar relación
              </button>
            </div>
          </div>
        )}

        {/* PROPIEDADES DE TABLA */}
        {selectedTable && (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/60 font-semibold text-[11px] text-slate-600 dark:text-slate-300">
              General
            </div>
            <div className="grid grid-cols-5 items-center px-3 py-1.5 gap-2">
              <span className="col-span-2 text-[11px] text-slate-500">Name</span>
              <div className="col-span-3">
                <TableNameInput
                  tableId={selectedTable.id}
                  value={selectedTable.name}
                  onCommit={(nextName) => updateTable(selectedTable.id, { name: nextName })}
                  className="w-full px-1.5 py-0.5 text-[11px] font-semibold border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 outline-none focus:border-blue-500"
                />
              </div>
            </div>
            <div className="grid grid-cols-5 items-center px-3 py-1.5 gap-2">
              <span className="col-span-2 text-[11px] text-slate-500">Stereotype</span>
              <span className="col-span-3 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                «table»
              </span>
            </div>
            <div className="grid grid-cols-5 items-center px-3 py-1.5 gap-2">
              <span className="col-span-2 text-[11px] text-slate-500">Accent Color</span>
              <input
                type="color"
                value={selectedTable.color}
                onChange={(e) => updateTable(selectedTable.id, { color: e.target.value })}
                className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
              />
            </div>
            <div className="grid grid-cols-5 items-center px-3 py-1.5 gap-2">
              <span className="col-span-2 text-[11px] text-slate-500">Locked</span>
              <input
                type="checkbox"
                checked={!!selectedTable.locked}
                onChange={(e) => updateTable(selectedTable.id, { locked: e.target.checked })}
                className="cursor-pointer"
              />
            </div>
            <div className="px-3 py-2 space-y-1">
              <span className="text-[11px] text-slate-500 block">Notes / Comment</span>
              <textarea
                value={selectedTable.comment || ''}
                onChange={(e) => updateTable(selectedTable.id, { comment: e.target.value })}
                rows={2}
                placeholder="Descripción de la tabla..."
                className="w-full px-1.5 py-1 text-[11px] border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 outline-none resize-none"
              />
            </div>

            {/* Columnas rápidas */}
            <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/60 font-semibold text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between">
              <span>Attributes ({selectedTable.columns.length})</span>
              <button
                onClick={() => addColumn(selectedTable.id)}
                className="text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5 cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Add
              </button>
            </div>
            <div className="p-2 space-y-1.5">
              {selectedTable.columns.map((col) => {
                const isFk = Boolean(
                  findForeignKeyInfo(schema.relationships, selectedTable.id, col.id)
                );
                const isFkPk = col.primary && isFk;
                return (
                  <div
                    key={col.id}
                    className="flex items-center gap-1 text-[11px] bg-slate-50 dark:bg-slate-800/40 p-1 rounded border border-slate-200 dark:border-slate-800"
                  >
                    <button
                      onClick={() =>
                        updateColumn(selectedTable.id, col.id, {
                          primary: !col.primary,
                          ...(!col.primary ? { nullable: false } : {}),
                        })
                      }
                      className={`px-1 py-0.5 rounded cursor-pointer text-[9px] font-bold flex items-center gap-0.5 shrink-0 ${
                        isFkPk
                          ? 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300'
                          : col.primary
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                            : isFk
                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                              : 'text-slate-400 hover:text-slate-600'
                      }`}
                      title={
                        isFkPk
                          ? 'FKPK (clic para quitar PK y dejar solo FK)'
                          : isFk
                            ? 'FK (clic para convertir en FKPK)'
                            : 'Primary Key'
                      }
                    >
                      <Key className="w-2.5 h-2.5" />
                      {isFkPk ? 'FKPK' : col.primary ? 'PK' : isFk ? 'FK' : ''}
                    </button>
                    <ColumnNameInput
                      tableId={selectedTable.id}
                      colId={col.id}
                      value={col.name}
                      onCommit={(nextName) =>
                        updateColumn(selectedTable.id, col.id, { name: nextName })
                      }
                      className="w-20 px-1 py-0.5 bg-transparent border border-transparent border-b-transparent focus:border-blue-500 rounded outline-none truncate"
                    />
                    <TypeCombobox
                      value={col.type}
                      options={DIALECT_TYPES[schema.dialect]}
                      enums={schema.enums.map((e) => e.name)}
                      onChange={(val) =>
                        updateColumn(selectedTable.id, col.id, { type: val })
                      }
                      className="flex-1 min-w-0"
                    />
                    <button
                      onClick={() => deleteColumn(selectedTable.id, col.id)}
                      className="p-0.5 text-slate-400 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="p-3">
              <button
                onClick={() => deleteTable(selectedTable.id)}
                className="w-full py-1.5 px-2 text-[11px] font-medium rounded border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Eliminar tabla
              </button>
            </div>
          </div>
        )}

        {/* PROPIEDADES DEL DIAGRAMA */}
        {!selectedRel && !selectedTable && (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/60 font-semibold text-[11px] text-slate-600 dark:text-slate-300">
              Diagram
            </div>
            <div className="grid grid-cols-5 items-center px-3 py-1.5 gap-2">
              <span className="col-span-2 text-[11px] text-slate-500">Name</span>
              <input
                value={schema.name}
                onChange={(e) => setDiagramName(e.target.value)}
                className="col-span-3 px-1.5 py-0.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 outline-none"
              />
            </div>
            <div className="grid grid-cols-5 items-center px-3 py-1.5 gap-2">
              <span className="col-span-2 text-[11px] text-slate-500">Dialect</span>
              <select
                value={schema.dialect}
                onChange={(e) => setDialect(e.target.value as DatabaseDialect)}
                className="col-span-3 px-1.5 py-0.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 outline-none"
              >
                <option value="postgresql">PostgreSQL</option>
                <option value="mysql">MySQL</option>
                <option value="sqlite">SQLite</option>
                <option value="generic">Otro (Todos)</option>
              </select>
            </div>
            <div className="p-3 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Haz clic en una <strong>tabla</strong> o en una <strong>relación</strong> en el
              diagrama para inspeccionar y editar sus propiedades aquí.
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
