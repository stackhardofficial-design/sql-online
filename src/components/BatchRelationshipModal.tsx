import React, { useMemo, useState } from 'react';
import { X, Link2, Check } from 'lucide-react';
import { useDiagramStore } from '../store/useDiagramStore';
import type { Cardinality, DiagramSchema, ReferentialAction } from '../types/schema';

interface BatchRelationshipModalProps {
  onClose: () => void;
}

interface TargetConfig {
  selected: boolean;
  cardinality: Cardinality;
  onDelete: ReferentialAction;
  existingRelId?: string;
  existingReversed?: boolean;
  existingJunctionId?: string;
  existingJunctionName?: string;
}

const ACTIONS: ReferentialAction[] = [
  'CASCADE',
  'RESTRICT',
  'SET NULL',
  'NO ACTION',
  'SET DEFAULT',
];

function invertCardinality(c: Cardinality): Cardinality {
  if (c === 'one_to_many') return 'many_to_one';
  if (c === 'many_to_one') return 'one_to_many';
  return c;
}

function buildInitialTargetsForSource(
  schema: DiagramSchema,
  sourceTableId: string
): Record<string, TargetConfig> {
  const map: Record<string, TargetConfig> = {};
  if (!sourceTableId) return map;

  // 1. Relaciones directas donde sourceTable es origen o destino
  for (const rel of schema.relationships) {
    if (rel.primaryTableId === sourceTableId) {
      const targetId = rel.foreignTableId;
      if (!map[targetId]) {
        map[targetId] = {
          selected: true,
          cardinality: rel.cardinality,
          onDelete: rel.onDelete,
          existingRelId: rel.id,
          existingReversed: false,
        };
      }
    } else if (rel.foreignTableId === sourceTableId && rel.primaryTableId !== sourceTableId) {
      const targetId = rel.primaryTableId;
      if (!map[targetId]) {
        map[targetId] = {
          selected: true,
          cardinality: invertCardinality(rel.cardinality),
          onDelete: rel.onDelete,
          existingRelId: rel.id,
          existingReversed: true,
        };
      }
    }
  }

  // 2. Detectar relaciones N:N existentes a través de una tabla intermedia (2 FKPKs)
  for (const candidate of schema.tables) {
    if (candidate.id === sourceTableId) continue;
    const incoming = schema.relationships.filter(
      (r) => r.foreignTableId === candidate.id && r.cardinality === 'one_to_many'
    );
    if (incoming.length !== 2) continue;

    const fkPkCount = incoming.filter((r) => {
      const col = candidate.columns.find((c) => c.id === r.foreignColumnId);
      return Boolean(col?.primary);
    }).length;
    if (fkPkCount < 2) continue;

    const [r1, r2] = incoming;
    let otherTableId: string | null = null;
    if (r1.primaryTableId === sourceTableId && r2.primaryTableId === sourceTableId) {
      otherTableId = sourceTableId; // N:N recursiva
    } else if (r1.primaryTableId === sourceTableId) {
      otherTableId = r2.primaryTableId;
    } else if (r2.primaryTableId === sourceTableId) {
      otherTableId = r1.primaryTableId;
    }

    if (otherTableId && !map[otherTableId]) {
      map[otherTableId] = {
        selected: true,
        cardinality: 'many_to_many',
        onDelete: r1.onDelete,
        existingJunctionId: candidate.id,
        existingJunctionName: candidate.name,
      };
    }
  }

  return map;
}

export const BatchRelationshipModal: React.FC<BatchRelationshipModalProps> = ({
  onClose,
}) => {
  const {
    schema,
    selectedTableId,
    addRelationship,
    updateRelationship,
    deleteRelationship,
    deleteTable,
    createManyToManyRelationship,
    convertRelationshipToManyToMany,
  } = useDiagramStore();

  const initialSourceId =
    (selectedTableId && schema.tables.some((t) => t.id === selectedTableId)
      ? selectedTableId
      : schema.tables[0]?.id) || '';

  const [sourceTableId, setSourceTableId] = useState<string>(initialSourceId);
  const [targets, setTargets] = useState<Record<string, TargetConfig>>(() =>
    buildInitialTargetsForSource(schema, initialSourceId)
  );

  const sourceTable = schema.tables.find((t) => t.id === sourceTableId);
  const targetTables = schema.tables;

  const existingCount = useMemo(
    () =>
      Object.values(targets).filter((t) => t.existingRelId || t.existingJunctionId).length,
    [targets]
  );

  const handleSourceChange = (nextSourceId: string) => {
    setSourceTableId(nextSourceId);
    setTargets(buildInitialTargetsForSource(schema, nextSourceId));
  };

  const toggleTarget = (tableId: string) => {
    setTargets((prev) => {
      const current = prev[tableId];
      if (current?.selected) {
        return { ...prev, [tableId]: { ...current, selected: false } };
      }
      return {
        ...prev,
        [tableId]: {
          ...current,
          selected: true,
          cardinality: current?.cardinality || 'one_to_many',
          onDelete: current?.onDelete || 'CASCADE',
        },
      };
    });
  };

  const updateTarget = (tableId: string, patch: Partial<TargetConfig>) => {
    setTargets((prev) => {
      const current = prev[tableId];
      return {
        ...prev,
        [tableId]: {
          ...current,
          selected: true,
          cardinality: current?.cardinality || 'one_to_many',
          onDelete: current?.onDelete || 'CASCADE',
          ...patch,
        },
      };
    });
  };

  const selectedList = targetTables.filter((t) => targets[t.id]?.selected);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceTable) return;

    const sourcePkCol =
      sourceTable.columns.find((c) => c.primary) || sourceTable.columns[0];
    if (!sourcePkCol) return;

    const suggestedFkName = `${sourceTable.name.replace(/s$/i, '')}_id`;

    for (const targetTable of targetTables) {
      const cfg = targets[targetTable.id];
      if (!cfg) continue;

      const isSelf = targetTable.id === sourceTable.id;
      const targetFkName = isSelf
        ? `parent_${sourceTable.name.replace(/s$/i, '')}_id`
        : suggestedFkName;

      // Caso A: Ya existía relación directa
      if (cfg.existingRelId) {
        if (!cfg.selected) {
          deleteRelationship(cfg.existingRelId);
          continue;
        }
        if (cfg.cardinality === 'many_to_many') {
          const targetPkCol =
            targetTable.columns.find((c) => c.primary) || targetTable.columns[0];
          convertRelationshipToManyToMany(
            cfg.existingRelId,
            sourcePkCol.id,
            targetPkCol?.id,
            { onDelete: cfg.onDelete, onUpdate: 'CASCADE' }
          );
        } else {
          const storedCardinality = cfg.existingReversed
            ? invertCardinality(cfg.cardinality)
            : cfg.cardinality;
          updateRelationship(cfg.existingRelId, {
            cardinality: storedCardinality,
            onDelete: cfg.onDelete,
          });
        }
        continue;
      }

      // Caso B: Ya existía N:N vía tabla intermedia
      if (cfg.existingJunctionId) {
        if (!cfg.selected) {
          deleteTable(cfg.existingJunctionId);
        } else if (cfg.cardinality !== 'many_to_many') {
          // Reemplazar intermedia por relación directa
          deleteTable(cfg.existingJunctionId);
          if (cfg.cardinality === 'one_to_one') {
            const targetPkCol =
              targetTable.columns.find((c) => c.primary && !(isSelf && c.id === sourcePkCol.id)) ||
              targetTable.columns.find((c) => !(isSelf && c.id === sourcePkCol.id));
            if (targetPkCol) {
              addRelationship(sourceTable.id, sourcePkCol.id, targetTable.id, targetPkCol.id, {
                cardinality: 'one_to_one',
                onDelete: cfg.onDelete,
                onUpdate: 'CASCADE',
              });
            }
          } else {
            addRelationship(sourceTable.id, sourcePkCol.id, targetTable.id, '', {
              cardinality: cfg.cardinality,
              onDelete: cfg.onDelete,
              onUpdate: 'CASCADE',
              newForeignColName: targetFkName,
            });
          }
        }
        continue;
      }

      // Caso C: Relación nueva
      if (!cfg.selected) continue;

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
            Gestionar Relaciones de una Clase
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
              onChange={(e) => handleSourceChange(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold outline-none focus:border-blue-500"
            >
              {schema.tables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.columns.length} columnas)
                </option>
              ))}
            </select>
          </div>

          {/* Paso 2: Clases destino + cardinalidad (precargadas según relaciones actuales) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="font-semibold text-slate-700 dark:text-slate-200">
                2. Relaciones activas y disponibles para{' '}
                <span className="text-blue-600">{sourceTable?.name}</span>:
              </label>
              {existingCount > 0 && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                  {existingCount} existente(s)
                </span>
              )}
            </div>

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
                  const isExisting = Boolean(cfg?.existingRelId || cfg?.existingJunctionId);
                  return (
                    <div
                      key={t.id}
                      className={`p-2.5 rounded-lg border transition-colors flex flex-wrap items-center justify-between gap-2 ${
                        isSel
                          ? isExisting
                            ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20'
                            : 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30'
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
                              ? isExisting
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-blue-600 border-blue-600 text-white'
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
                        {isExisting && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                            {cfg?.existingJunctionName
                              ? `N:N (${cfg.existingJunctionName})`
                              : 'Existente'}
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
            {selectedList.length} relación(es) activa(s)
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
              className="px-3.5 py-1.5 text-xs font-semibold rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
            >
              Guardar relaciones
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
