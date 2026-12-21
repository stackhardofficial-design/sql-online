import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface TypeComboboxProps {
  value: string;
  options: string[];
  enums?: string[];
  onChange: (val: string) => void;
  className?: string;
}

export const TypeCombobox: React.FC<TypeComboboxProps> = ({
  value,
  options,
  enums = [],
  onChange,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [draft, setDraft] = useState(value);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const displayValue = isTyping ? draft : value;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
        if (isTyping) {
          const clean = draft.trim();
          if (clean) {
            onChange(clean);
          }
          setIsTyping(false);
        }
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, [isTyping, draft, onChange]);

  const allOptions = [
    ...options.map((o) => ({ label: o, isEnum: false })),
    ...enums.map((e) => ({ label: e, isEnum: true })),
  ];

  // Filtrar en vivo a medida que el usuario escribe (priorizando prefijos); al abrir mostrar todos con los más usados primero
  const q = isTyping ? draft.trim().toLowerCase() : '';
  const filtered = q
    ? [
        ...allOptions.filter((o) => o.label.toLowerCase().startsWith(q)),
        ...allOptions.filter(
          (o) => !o.label.toLowerCase().startsWith(q) && o.label.toLowerCase().includes(q)
        ),
      ]
    : allOptions;

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <input
          value={displayValue}
          onFocus={(e) => {
            setDraft(value);
            setIsTyping(false);
            setOpen(true);
            e.target.select();
          }}
          onChange={(e) => {
            const next = e.target.value;
            setDraft(next);
            setIsTyping(true);
            onChange(next);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (filtered.length > 0 && q) {
                const exact = filtered.find((f) => f.label.toLowerCase() === q);
                const pick = exact ? exact.label : filtered[0].label;
                onChange(pick);
              }
              setIsTyping(false);
              setOpen(false);
            } else if (e.key === 'Escape') {
              setIsTyping(false);
              setOpen(false);
            }
          }}
          placeholder="Tipo..."
          className="w-full pr-5 px-1.5 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500 font-mono"
        />
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => {
            e.preventDefault();
            setIsTyping(false);
            setOpen((prev) => !prev);
          }}
          title="Ver todos los tipos del lenguaje SQL"
          className="absolute right-1 text-slate-400 hover:text-slate-600 cursor-pointer"
        >
          <ChevronDown className="w-3 h-3" />
        </button>
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1 max-h-56 overflow-y-auto rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl z-50 py-1">
          {filtered.length === 0 ? (
            <div className="px-2 py-1.5 text-[10px] text-slate-400">
              Tipo personalizado: <strong className="font-mono">{displayValue}</strong>
            </div>
          ) : (
            filtered.map((opt) => (
              <button
                key={opt.label}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(opt.label);
                  setIsTyping(false);
                  setOpen(false);
                }}
                className={`w-full px-2 py-1 text-left text-[11px] font-mono hover:bg-blue-50 dark:hover:bg-slate-800 flex items-center justify-between cursor-pointer ${
                  opt.label.toUpperCase() === value.toUpperCase()
                    ? 'bg-blue-50/80 dark:bg-slate-800 text-blue-600 dark:text-blue-400 font-semibold'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                <span>{opt.label}</span>
                {opt.isEnum && (
                  <span className="text-[9px] font-sans px-1 rounded bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                    enum
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};
