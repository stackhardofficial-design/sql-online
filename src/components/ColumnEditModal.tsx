import React, { useState } from 'react';
import { X, Key, Trash2 } from 'lucide-react';
import { useDiagramStore } from '../store/useDiagramStore';
import {
  DIALECT_TYPES,
  SIZED_TYPES,
  findDuplicateColumnName,
  findForeignKeyInfo,
} from '../utils/sqlGenerator';
import { TypeCombobox } from './TypeCombobox';

interface ColumnEditModalProps {
  tableId: string;
  colId: string;
  onClose: () => void;
}

export const ColumnEditModal: React.FC<ColumnEditModalProps> = ({
  tableId,
  colId,
  onClose,
}) => {
  const { schema, updateColumn, deleteColumn } = useDiagramStore();
  const table = schema.tables.find((t) => t.id === tableId);
  const col = table?.columns.find((c) => c.id === colId);

  const [name, setName] = useState(col?.name || '');
  const [type, setType] = useState(col?.type || 'TEXT');
  const [size, setSize] = useState(col?.size || '');
  const [primary, setPrimary] = useState(col?.primary ?? false);
  const [nullable, setNullable] = useState(col?.nullable ?? true);
  const [unique, setUnique] = useState(col?.unique ?? false);
  const [autoIncrement, setAutoIncrement] = useState(col?.autoIncrement ?? false);
  const [defaultValue, setDefaultValue] = useState(col?.defaultValue || '');
  const [check, setCheck] = useState(col?.check || '');
  const [comment, setComment] = useState(col?.comment || '');

  if (!table || !col) return null;

  const fkInfo = findForeignKeyInfo(schema.relationships, table.id, col.id);
  const fkRel = fkInfo?.rel;
  const fkTargetTable = fkInfo
    ? schema.tables.find((t) => t.id === fkInfo.refTableId)
    : undefined;
  const fkTargetCol = fkTargetTable?.columns.find((c) => c.id === fkInfo?.refColumnId);

  const availableTypes = DIALECT_TYPES[schema.dialect];
  const showSize = SIZED_TYPES.has(type.toUpperCase());
  const duplicate = findDuplicateColumnName(schema, table.id, col.id, name);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (duplicate) return;
    updateColumn(table.id, col.id, {
      name: name.trim() || col.name,
      type,
      size: showSize ? size : undefined,
      primary,
      nullable,
      unique,
      autoIncrement,
      defaultValue: defaultValue || undefined,
      check: check || undefined,
      comment: comment || undefined,
    });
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
        onSubmit={handleSave}
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/50">
          <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
            Editar atributo en <span className="text-blue-600">{table.name}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          {duplicate && (
            <div className="px-2.5 py-2 rounded-md bg-red-50 dark:bg-red-950/70 border border-red-400 dark:border-red-800 text-[11px] font-semibold text-red-700 dark:text-red-300">
              Nombre duplicado: el atributo "{name.trim()}" ya existe en{' '}
              {duplicate.isSameTable ? 'esta misma tabla' : `la tabla "${duplicate.tableName}"`}. Elige otro nombre para poder guardar.
            </div>
          )}
          {fkRel && (
            <div className="px-2.5 py-1.5 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-[11px] flex items-center justify-between">
              <span className="font-semibold text-blue-800 dark:text-blue-200">
                {primary ? 'Clave Foránea + Primaria (FKPK)' : 'Clave Foránea (FK)'}
              </span>
              <span className="font-mono text-blue-600 dark:text-blue-400">
                → {fkTargetTable?.name}.{fkTargetCol?.name}
              </span>
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                Nombre
              </label>
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={`w-full px-2.5 py-1.5 rounded-md border outline-none font-semibold ${
                  duplicate
                    ? 'border-red-500 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 ring-1 ring-red-500/60'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 focus:border-blue-500'
                }`}
              />
              {duplicate && (
                <p className="mt-1 text-[10px] font-semibold text-red-600 dark:text-red-400">
                  No permitido: el atributo "{name.trim()}" ya existe en{' '}
                  {duplicate.isSameTable ? 'esta misma tabla' : `la tabla "${duplicate.tableName}"`}.
                </p>
              )}
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                Tipo
              </label>
              <TypeCombobox
                value={type}
                options={availableTypes}
                enums={schema.enums.map((e) => e.name)}
                onChange={(val) => setType(val)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {showSize && (
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Tamaño / Precisión
                </label>
                <input
                  value={size}
                  onChange={(e) => setSize(e.target.value)}
                  placeholder="ej. 255 o 10,2"
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 outline-none"
                />
              </div>
            )}
            <div className={showSize ? '' : 'col-span-2'}>
              <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                Valor por defecto (Default)
              </label>
              <input
                value={defaultValue}
                onChange={(e) => setDefaultValue(e.target.value)}
                placeholder="ej. 0, NOW(), 'pending'"
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <label className="flex items-center gap-1.5 cursor-pointer font-medium">
              <input
                type="checkbox"
                checked={primary}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setPrimary(checked);
                  if (checked) setNullable(false);
                }}
              />
              <Key className="w-3.5 h-3.5 text-amber-500" />{' '}
              {fkRel ? 'Primary Key (FKPK)' : 'Primary Key'}
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={nullable}
                onChange={(e) => setNullable(e.target.checked)}
              />
              Nullable (?)
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={unique}
                onChange={(e) => setUnique(e.target.checked)}
              />
              Unique
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={autoIncrement}
                onChange={(e) => setAutoIncrement(e.target.checked)}
              />
              AutoInc
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                Check
              </label>
              <input
                value={check}
                onChange={(e) => setCheck(e.target.value)}
                placeholder="ej. price >= 0"
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 outline-none"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                Comentario
              </label>
              <input
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Descripción..."
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 outline-none"
              />
            </div>
          </div>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              deleteColumn(table.id, col.id);
              onClose();
            }}
            className="px-2.5 py-1.5 text-xs font-medium rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Eliminar
          </button>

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
              disabled={Boolean(duplicate) || !name.trim()}
              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed text-white cursor-pointer"
            >
              Guardar
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
