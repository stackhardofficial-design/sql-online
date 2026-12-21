import React, { useState } from 'react';
import { X, Link2, Sparkles, Trash2 } from 'lucide-react';
import { useDiagramStore } from '../store/useDiagramStore';
import { findForeignKeyInfo } from '../utils/sqlGenerator';
import type { Cardinality, ReferentialAction } from '../types/schema';

interface RelationshipModalProps {
  fromTableId: string;
  toTableId: string;
  editingRelId?: string;
  onClose: () => void;
}

const ACTIONS: ReferentialAction[] = [
  'CASCADE',
  'RESTRICT',
  'SET NULL',
  'NO ACTION',
  'SET DEFAULT',
];

export const RelationshipModal: React.FC<RelationshipModalProps> = ({
  fromTableId,
  toTableId,
  editingRelId,
  onClose,
}) => {
  const {
    schema,
    addRelationship,
    updateRelationship,
    deleteRelationship,
    updateColumn,
    createManyToManyRelationship,
    convertRelationshipToManyToMany,
  } = useDiagramStore();

  const existingRel = editingRelId
    ? schema.relationships.find((r) => r.id === editingRelId)
    : undefined;

  const fromTable = schema.tables.find(
    (t) => t.id === (existingRel ? existingRel.primaryTableId : fromTableId)
  );
  const toTable = schema.tables.find(
    (t) => t.id === (existingRel ? existingRel.foreignTableId : toTableId)
  );

  const defaultPrimaryCol =
    existingRel?.primaryColumnId ||
    fromTable?.columns.find((c) => c.primary)?.id ||
    fromTable?.columns[0]?.id ||
    '';
  const defaultTargetPkCol =
    toTable?.columns.find((c) => c.primary)?.id || toTable?.columns[0]?.id || '';

  const isRecursive = Boolean(fromTable && toTable && fromTable.id === toTable.id);
  const suggestedFkName = isRecursive
    ? `parent_${(fromTable?.name || 'ref').replace(/s$/i, '')}_id`
    : `${(fromTable?.name || 'ref').replace(/s$/i, '')}_id`;
  const existingFkCol = toTable?.columns.find(
    (c) => c.name.toLowerCase() === suggestedFkName.toLowerCase() && c.id !== defaultPrimaryCol
  );

  const initialFkColObj = existingRel
    ? toTable?.columns.find((c) => c.id === existingRel.foreignColumnId)
    : existingFkCol;

  const [relName, setRelName] = useState(
    existingRel?.name && !/^fk_/i.test(existingRel.name.trim()) ? existingRel.name : ''
  );
  const [startLabel, setStartLabel] = useState(existingRel?.startLabel || '');
  const [endLabel, setEndLabel] = useState(existingRel?.endLabel || '');
  const [primaryColId, setPrimaryColId] = useState(defaultPrimaryCol);
  const [targetPkColId, setTargetPkColId] = useState(defaultTargetPkCol);
  const [foreignMode, setForeignMode] = useState<'new' | string>(
    existingRel
      ? existingRel.foreignColumnId
      : existingFkCol
        ? existingFkCol.id
        : 'new'
  );
  const [newColName, setNewColName] = useState(suggestedFkName);
  const [makePrimary, setMakePrimary] = useState<boolean>(
    Boolean(initialFkColObj?.primary)
  );
  const [cardinality, setCardinality] = useState<Cardinality>(
    existingRel?.cardinality || 'one_to_many'
  );
  const [onDelete, setOnDelete] = useState<ReferentialAction>(
    existingRel?.onDelete || 'CASCADE'
  );
  const [onUpdate, setOnUpdate] = useState<ReferentialAction>(
    existingRel?.onUpdate || 'CASCADE'
  );

  if (!fromTable || !toTable) return null;

  const isColFk = (tableId: string, colId: string) =>
    Boolean(findForeignKeyInfo(schema.relationships, tableId, colId));

  const formatColLabel = (tableId: string, col: (typeof fromTable.columns)[number]) => {
    const fk = isColFk(tableId, col.id);
    const tag = col.primary && fk ? ' — FKPK' : col.primary ? ' — PK' : fk ? ' — FK' : '';
    return `${col.name} (${col.type})${tag}`;
  };

  const isManyToMany = cardinality === 'many_to_many';
  const isOneToOne = cardinality === 'one_to_one';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!primaryColId) return;

    if (existingRel) {
      if (isManyToMany) {
        convertRelationshipToManyToMany(
          existingRel.id,
          primaryColId,
          targetPkColId,
          { onDelete, onUpdate }
        );
      } else if (isOneToOne) {
        updateRelationship(existingRel.id, {
          name: relName.trim() || undefined,
          startLabel: startLabel.trim() || undefined,
          endLabel: endLabel.trim() || undefined,
          primaryColumnId: primaryColId,
          cardinality: 'one_to_one',
          onDelete,
          onUpdate,
        });
      } else {
        const resolvedForeignColId =
          foreignMode === 'new' ? existingRel.foreignColumnId : foreignMode;
        updateRelationship(existingRel.id, {
          name: relName.trim() || undefined,
          startLabel: startLabel.trim() || undefined,
          endLabel: endLabel.trim() || undefined,
          primaryColumnId: primaryColId,
          foreignColumnId: resolvedForeignColId,
          cardinality,
          onDelete,
          onUpdate,
        });
        updateColumn(toTable.id, resolvedForeignColId, {
          primary: makePrimary,
          ...(makePrimary ? { nullable: false } : {}),
        });
      }
      onClose();
      return;
    }

    if (isManyToMany) {
      if (!targetPkColId) return;
      createManyToManyRelationship(fromTable.id, primaryColId, toTable.id, targetPkColId, {
        onDelete,
        onUpdate,
      });
      onClose();
      return;
    }

    if (isOneToOne) {
      const targetCol = targetPkColId || toTable.columns[0]?.id || '';
      if (!targetCol) return;
      addRelationship(fromTable.id, primaryColId, toTable.id, targetCol, {
        name: relName.trim() || undefined,
        startLabel: startLabel.trim() || undefined,
        endLabel: endLabel.trim() || undefined,
        cardinality: 'one_to_one',
        onDelete,
        onUpdate,
      });
      onClose();
      return;
    }

    if (foreignMode === 'new') {
      const cleanName = newColName.trim() || suggestedFkName;
      addRelationship(fromTable.id, primaryColId, toTable.id, '', {
        name: relName.trim() || undefined,
        startLabel: startLabel.trim() || undefined,
        endLabel: endLabel.trim() || undefined,
        cardinality,
        onDelete,
        onUpdate,
        newForeignColName: cleanName,
        makePrimary,
      });
    } else {
      addRelationship(fromTable.id, primaryColId, toTable.id, foreignMode, {
        name: relName.trim() || undefined,
        startLabel: startLabel.trim() || undefined,
        endLabel: endLabel.trim() || undefined,
        cardinality,
        onDelete,
        onUpdate,
        makePrimary,
      });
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
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
            <Link2 className="w-4 h-4 text-blue-600" />
            {existingRel
              ? isRecursive
                ? 'Editar Relación Recursiva'
                : 'Editar Relación'
              : isRecursive
                ? 'Nueva Relación Recursiva'
                : 'Nueva Relación'}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          {/* Resumen visual */}
          <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700">
            <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
              {fromTable.name}
            </span>
            <span className="text-blue-600 dark:text-blue-400 font-mono font-bold shrink-0">
              {cardinality === 'one_to_one'
                ? '1 ── 1'
                : cardinality === 'one_to_many'
                  ? '1 ── N'
                  : cardinality === 'many_to_many'
                    ? 'N ── N'
                    : 'N ── 1'}
            </span>
            <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
              {toTable.name}
            </span>
          </div>

          {!isManyToMany && (
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                Nombre de la relación (opcional)
              </label>
              <input
                value={relName}
                onChange={(e) => setRelName(e.target.value)}
                placeholder="Vacío por defecto (ej. contiene, pertenece_a)"
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 outline-none focus:border-blue-500 font-mono"
              />
            </div>
          )}

          {/* Columna origen */}
          <div>
            <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
              Columna en <span className="font-bold">{fromTable.name}</span>
            </label>
            <select
              value={primaryColId}
              onChange={(e) => setPrimaryColId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
            >
              {fromTable.columns.map((c) => (
                <option key={c.id} value={c.id}>
                  {formatColLabel(fromTable.id, c)}
                </option>
              ))}
            </select>
          </div>

          {/* Columna destino (cambia si es N:N o 1:1) */}
          {isManyToMany ? (
            <>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Columna en <span className="font-bold">{toTable.name}</span>
                </label>
                <select
                  value={targetPkColId}
                  onChange={(e) => setTargetPkColId(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                >
                  {toTable.columns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {formatColLabel(toTable.id, c)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-start gap-2 p-2.5 rounded-lg bg-violet-50 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-800 text-violet-800 dark:text-violet-200">
                <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-violet-600 dark:text-violet-400" />
                <div className="text-[11px] leading-snug">
                  Se creará en automático la tabla intermedia{' '}
                  <span className="font-mono font-bold">
                    {fromTable.name}_{toTable.name}
                  </span>{' '}
                  en medio con sus dos Foreign Keys como PK compuesta (FKPK).
                </div>
              </div>
            </>
          ) : isOneToOne ? (
            <>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Columna en <span className="font-bold">{toTable.name}</span>
                </label>
                <select
                  value={targetPkColId}
                  onChange={(e) => setTargetPkColId(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                >
                  {toTable.columns
                    .filter((c) => !(isRecursive && c.id === primaryColId))
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {formatColLabel(toTable.id, c)}
                      </option>
                    ))}
                </select>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
                Relación <strong>1 : 1</strong>: no se genera columna FK adicional (y si existía una FK de una relación anterior, se eliminará automáticamente).
              </div>
            </>
          ) : (
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                Columna FK en <span className="font-bold">{toTable.name}</span> (Destino)
              </label>
              <select
                value={foreignMode}
                onChange={(e) => {
                  const val = e.target.value;
                  setForeignMode(val);
                  if (val !== 'new') {
                    const picked = toTable.columns.find((c) => c.id === val);
                    if (picked) setMakePrimary(Boolean(picked.primary));
                  }
                }}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
              >
                {!existingRel && (
                  <option value="new">+ Crear nueva columna FK automáticamente</option>
                )}
                {toTable.columns
                  .filter((c) => !(isRecursive && c.id === primaryColId))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {existingRel
                        ? formatColLabel(toTable.id, c)
                        : `Usar existente: ${formatColLabel(toTable.id, c)}`}
                    </option>
                  ))}
              </select>

              {!existingRel && foreignMode === 'new' && (
                <input
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  placeholder="Nombre de la nueva columna FK"
                  className="mt-1.5 w-full px-2.5 py-1.5 rounded-md border border-blue-400 dark:border-blue-600 bg-blue-50/40 dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none"
                />
              )}

              <label className="mt-2 flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-violet-50/70 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/80 cursor-pointer">
                <input
                  type="checkbox"
                  checked={makePrimary}
                  onChange={(e) => setMakePrimary(e.target.checked)}
                />
                <span className="text-[11px] font-semibold text-violet-800 dark:text-violet-200">
                  Marcar esta clave foránea también como Primary Key (FKPK)
                </span>
              </label>
            </div>
          )}

          {/* Cardinalidad + Acciones */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                Cardinalidad
              </label>
              <select
                value={cardinality}
                onChange={(e) => setCardinality(e.target.value as Cardinality)}
                className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="one_to_many">1 : N</option>
                <option value="one_to_one">1 : 1</option>
                <option value="many_to_one">N : 1</option>
                <option value="many_to_many">N : N</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                On Delete
              </label>
              <select
                value={onDelete}
                onChange={(e) => setOnDelete(e.target.value as ReferentialAction)}
                className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                {ACTIONS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                On Update
              </label>
              <select
                value={onUpdate}
                onChange={(e) => setOnUpdate(e.target.value as ReferentialAction)}
                className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                {ACTIONS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Etiquetas de cardinalidad personalizadas (ej. 1 - 1..* o 1 - 1..3) */}
          {!isManyToMany && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Cardinalidad en <span className="font-bold">{fromTable.name}</span>
                </label>
                <input
                  list="card-presets"
                  value={startLabel}
                  onChange={(e) => setStartLabel(e.target.value)}
                  placeholder={cardinality === 'many_to_one' ? '0..*' : '1'}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 outline-none focus:border-blue-500 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Cardinalidad en <span className="font-bold">{toTable.name}</span>
                </label>
                <input
                  list="card-presets"
                  value={endLabel}
                  onChange={(e) => setEndLabel(e.target.value)}
                  placeholder={
                    cardinality === 'one_to_one'
                      ? '1'
                      : cardinality === 'one_to_many'
                        ? '0..*'
                        : '1'
                  }
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 outline-none focus:border-blue-500 font-mono"
                />
              </div>
              <datalist id="card-presets">
                <option value="1" />
                <option value="0..1" />
                <option value="0..*" />
                <option value="1..*" />
                <option value="1..3" />
                <option value="0..N" />
                <option value="1..N" />
                <option value="*" />
              </datalist>
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
          {existingRel ? (
            <button
              type="button"
              onClick={() => {
                deleteRelationship(existingRel.id);
                onClose();
              }}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Eliminar
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!primaryColId || (isManyToMany && !targetPkColId)}
              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white cursor-pointer"
            >
              {isManyToMany
                ? 'Crear tabla intermedia'
                : existingRel
                  ? 'Guardar cambios'
                  : 'Crear relación'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
