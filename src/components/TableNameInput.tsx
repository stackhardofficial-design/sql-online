import React, { useState } from 'react';
import { useDiagramStore } from '../store/useDiagramStore';
import { findDuplicateTableName } from '../utils/sqlGenerator';

interface TableNameInputProps {
  tableId: string;
  value: string;
  onCommit: (nextName: string) => void;
  onFocus?: () => void;
  className?: string;
  placeholder?: string;
}

export const TableNameInput: React.FC<TableNameInputProps> = ({
  tableId,
  value,
  onCommit,
  onFocus,
  className = '',
  placeholder = 'nombre_tabla',
}) => {
  const schema = useDiagramStore((s) => s.schema);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  const displayed = editing ? draft : value;
  const duplicate = editing ? findDuplicateTableName(schema, tableId, draft) : false;

  return (
    <div className="flex flex-col min-w-0 flex-1">
      <input
        value={displayed}
        placeholder={placeholder}
        onFocus={() => {
          setDraft(value);
          setEditing(true);
          onFocus?.();
        }}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          setEditing(true);
          if (!findDuplicateTableName(schema, tableId, next)) {
            onCommit(next);
          }
        }}
        onBlur={() => {
          if (duplicate) {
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
        title={duplicate ? 'Ya existe otra tabla con este nombre' : undefined}
        className={`${className} ${
          duplicate
            ? '!border-red-500 !bg-red-50 dark:!bg-red-950/60 !text-red-700 dark:!text-red-300 ring-1 ring-red-500/60 rounded px-1'
            : ''
        }`}
      />
      {duplicate && (
        <span className="text-[9px] font-semibold text-red-600 dark:text-red-400 leading-tight mt-0.5 truncate">
          Nombre de tabla duplicado
        </span>
      )}
    </div>
  );
};
