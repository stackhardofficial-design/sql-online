import React, { useState } from 'react';
import { useDiagramStore } from '../store/useDiagramStore';
import { findDuplicateColumnName } from '../utils/sqlGenerator';

interface ColumnNameInputProps {
  tableId: string;
  colId: string;
  value: string;
  onCommit: (nextName: string) => void;
  className?: string;
  placeholder?: string;
}

export const ColumnNameInput: React.FC<ColumnNameInputProps> = ({
  tableId,
  colId,
  value,
  onCommit,
  className = '',
  placeholder = 'columna',
}) => {
  const schema = useDiagramStore((s) => s.schema);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  const displayed = editing ? draft : value;
  const duplicate = editing ? findDuplicateColumnName(schema, tableId, colId, draft) : null;

  return (
    <div className="relative flex flex-col min-w-0">
      <input
        value={displayed}
        placeholder={placeholder}
        onFocus={() => {
          setDraft(value);
          setEditing(true);
        }}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          setEditing(true);
          const dup = findDuplicateColumnName(schema, tableId, colId, next);
          if (!dup) {
            onCommit(next);
          }
        }}
        onBlur={() => {
          if (duplicate) {
            // Revertir al último nombre válido si el usuario deja un nombre duplicado
            setDraft(value);
          }
          setEditing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setDraft(value);
            setEditing(false);
            (e.target as HTMLInputElement).blur();
          } else if (e.key === 'Enter' && !duplicate) {
            setEditing(false);
            (e.target as HTMLInputElement).blur();
          }
        }}
        title={
          duplicate
            ? `Nombre duplicado: ya existe en ${
                duplicate.isSameTable ? 'esta misma tabla' : `la tabla "${duplicate.tableName}"`
              }`
            : undefined
        }
        className={`${className} ${
          duplicate
            ? '!border-red-500 !bg-red-50 dark:!bg-red-950/60 !text-red-700 dark:!text-red-300 ring-1 ring-red-500/60'
            : ''
        }`}
      />
      {duplicate && (
        <span className="text-[9px] font-semibold text-red-600 dark:text-red-400 leading-tight mt-0.5 truncate">
          Duplicado en {duplicate.isSameTable ? 'esta tabla' : duplicate.tableName}
        </span>
      )}
    </div>
  );
};
