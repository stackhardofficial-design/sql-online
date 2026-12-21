import React, { useState } from 'react';
import { X, Link2, Check } from 'lucide-react';
import { useDiagramStore } from '../store/useDiagramStore';
import type { Cardinality, ReferentialAction } from '../types/schema';

interface BatchRelationshipModalProps {
  onClose: () => void;
}

interface TargetConfig {
  selected: boolean;
  cardinality: Cardinality;
  onDelete: ReferentialAction;
}

const ACTIONS: ReferentialAction[] = [
  'CASCADE',
  'RESTRICT',
  'SET NULL',
  'NO ACTION',
  'SET DEFAULT',
];

export const BatchRelationshipModal: React.FC<BatchRelationshipModalProps> = ({
  onClose,
}) => {
  const { schema, addRelationship, createManyToManyRelationship } = useDiagramStore();

  const [sourceTableId, setSourceTableId] = useState<string>(
    schema.tables[0]?.id || ''
  );
  const [targets, setTargets] = useState<Record<string, TargetConfig>>({});

  const sourceTable = schema.tables.find((t) => t.id === sourceTableId);
  // Incluir la propia tabla para permitir relaciones recursivas
  const targetTables = schema.tables;

  const toggleTarget = (tableId: string) => {
    setTargets((prev) => {
      const current = prev[tableId];
      if (current?.selected) {
        return { ...prev, [tableId]: { ...current, selected: false } };
      }
      return {
        ...prev,
        [tableId]: {
          selected: true,
          cardinality: current?.cardinality || 'one_to_many',
          onDelete: current?.onDelete || 'CASCADE',
        },
      };
    });
  };

  const updateTarget = (tableId: string, patch: Partial<TargetConfig>) => {
    setTargets((prev) => ({
      ...prev,
      [tableId]: {
        selected: true,
        cardinality: prev[tableId]?.cardinality || 'one_to_many',
        onDelete: prev[tableId]?.onDelete || 'CASCADE',
        ...patch,
      },
    }));
  };

  const selectedList = targetTables.filter((t) => targets[t.id]?.selected);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceTable || selectedList.length === 0) return;

    const sourcePkCol =
      sourceTable.columns.find((c) => c.primary) || sourceTable.columns[0];
    if (!sourcePkCol) return;

    const suggestedFkName = `${sourceTable.name.replace(/s$/i, '')}_id`;

    for (const targetTable of selectedList) {
      const cfg = targets[targetTable.id];
      if (!cfg) continue;

      const isSelf = targetTable.id === sourceTable.id;
      const targetFkName = isSelf
        ? `parent_${sourceTable.name.replace(/s$/i, '')}_id`
        : suggestedFkName;

      if (cfg.cardinality === 'many_to_many') {
        const targetPkCol =
          targetTable.columns.find((c) => c.primary) || targetTable.columns[0];
        if (targetPkCol) {
          createManyToManyRelationship(
            sourceTable.id,
            sourcePkCol.id,
            targetTable.id,
            targetPkCol.id,
            { onDelete: cfg.onDelete, onUpdate: 'CASCADE' }
          );
        }
      } else if (cfg.cardinality === 'one_to_one') {
        const targetPkCol =
          targetTable.columns.find((c) => c.primary && !(isSelf && c.id === sourcePkCol.id)) ||
          targetTable.columns.find((c) => !(isSelf && c.id === sourcePkCol.id));
        if (targetPkCol) {
          addRelationship(
            sourceTable.id,
            sourcePkCol.id,
            targetTable.id,
            targetPkCol.id,
            {
              cardinality: 'one_to_one',
              onDelete: cfg.onDelete,
              onUpdate: 'CASCADE',
            }
          );
        }
      } else {
        const existingFk = targetTable.columns.find(
          (c) =>
            c.name.toLowerCase() === targetFkName.toLowerCase() &&
            !(isSelf && c.id === sourcePkCol.id)
        );
        if (existingFk) {
          addRelationship(
            sourceTable.id,
            sourcePkCol.id,
            targetTable.id,
            existingFk.id,
            {
              cardinality: cfg.cardinality,
              onDelete: cfg.onDelete,
              onUpdate: 'CASCADE',
            }
          );
        } else {
          addRelationship(sourceTable.id, sourcePkCol.id, targetTable.id, '', {
            cardinality: cfg.cardinality,
            onDelete: cfg.onDelete,
            onUpdate: 'CASCADE',
            newForeignColName: targetFkName,
          });
        }
      }
    }

    onClose();
  };

  return (
    <div
      onClick={onClose}
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed inset-0 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 z-50"
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/60">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
            <Link2 className="w-4 h-4 text-blue-600" />
            Agregar Relaciones desde una Clase
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto text-xs">
          {/* Paso 1: Clase origen */}
          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
              1. Selecciona la tabla / clase principal:
            </label>
            <select
              value={sourceTableId}
              onChange={(e) => {
                setSourceTableId(e.target.value);
                setTargets({});
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold outline-none focus:border-blue-500"
            >
              {schema.tables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.columns.length} columnas)
                </option>
              ))}
            </select>
          </div>

          {/* Paso 2: Clases destino + cardinalidad */}
          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              2. Selecciona las tablas con las que se relaciona y su cardinalidad:
            </label>

            {targetTables.length === 0 ? (
              <p className="text-slate-400 py-4 text-center">
                Necesitas al menos 1 tabla en el diagrama.
              </p>
            ) : (
              <div className="space-y-2">
                {targetTables.map((t) => {
                  const isSelf = t.id === sourceTableId;
                  const cfg = targets[t.id];
                  const isSel = Boolean(cfg?.selected);
                  return (
                    <div
                      key={t.id}
                      className={`p-2.5 rounded-lg border transition-colors flex flex-wrap items-center justify-between gap-2 ${
                        isSel
                          ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleTarget(t.id)}
                        className="flex items-center gap-2 text-left cursor-pointer min-w-[140px]"
                      >
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            isSel
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {isSel && <Check className="w-3 h-3" />}
                        </span>
                        <span
                          style={{ backgroundColor: t.color }}
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                        />
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          {t.name}
                        </span>
                        {isSelf && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                            Recursiva
                          </span>
                        )}
                      </button>

                      {isSel && (
                        <div className="flex items-center gap-2">
                          <select
                            value={cfg.cardinality}
                            onChange={(e) =>
                              updateTarget(t.id, {
                                cardinality: e.target.value as Cardinality,
                              })
                            }
                            className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold outline-none"
                          >
                            <option value="one_to_many">1 : N</option>
                            <option value="one_to_one">1 : 1</option>
                            <option value="many_to_one">N : 1</option>
                            <option value="many_to_many">N : N (crea intermedia)</option>
                          </select>

                          <select
                            value={cfg.onDelete}
                            onChange={(e) =>
                              updateTarget(t.id, {
                                onDelete: e.target.value as ReferentialAction,
                              })
                            }
                            title="On Delete"
                            className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 outline-none"
                          >
                            {ACTIONS.map((a) => (
                              <option key={a} value={a}>
                                Del: {a}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 flex items-center justify-between">
          <span className="text-[11px] text-slate-500">
            {selectedList.length} tabla(s) seleccionada(s)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={selectedList.length === 0}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white cursor-pointer"
            >
              Crear {selectedList.length > 0 ? `${selectedList.length} ` : ''}relaciones
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
