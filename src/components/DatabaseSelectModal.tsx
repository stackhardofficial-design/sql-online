import React, { useState } from 'react';
import { Sparkles, FilePlus, Layers, Check } from 'lucide-react';
import type { DatabaseDialect } from '../types/schema';

interface DatabaseSelectModalProps {
  initialDialect?: DatabaseDialect;
  onSelect: (dialect: DatabaseDialect, mode: 'blank' | 'sample', projectName: string) => void;
  onClose?: () => void;
}

const ENGINES: {
  id: DatabaseDialect;
  name: string;
  subtitle: string;
  badge: string;
  accent: string;
  logo: React.ReactNode;
}[] = [
  {
    id: 'postgresql',
    name: 'PostgreSQL',
    subtitle: 'JSONB, UUID, SERIAL, Arrays y tipos avanzados',
    badge: 'Recomendado',
    accent: 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/30',
    logo: (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none">
        <rect width="48" height="48" rx="12" fill="#336791" />
        <path
          d="M31.5 16.5C29.6 13.8 26.2 13 24 13C20.5 13 17 15.2 16 19.2C15.1 22.8 16.4 27.5 19.2 29.8C20.5 30.8 21.5 31.3 21.8 33.2C22 34.4 22.8 35.5 24.2 35.5C25.6 35.5 26.3 34.2 26.5 32.8C26.7 31.3 27.8 30.6 29.1 29.7C32.4 27.4 33.9 20 31.5 16.5Z"
          fill="#FFFFFF"
          fillOpacity="0.92"
        />
        <circle cx="21" cy="20.5" r="1.5" fill="#336791" />
        <circle cx="27" cy="20.5" r="1.5" fill="#336791" />
        <path
          d="M24 25V33"
          stroke="#336791"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    id: 'mysql',
    name: 'MySQL',
    subtitle: 'INT, VARCHAR, DATETIME, ENUM, AUTO_INCREMENT',
    badge: 'Popular',
    accent: 'border-teal-500 bg-teal-50/60 dark:bg-teal-950/30',
    logo: (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none">
        <rect width="48" height="48" rx="12" fill="#00618A" />
        <path
          d="M14 30C16 22 22 16 30 16C33 16 35 17.5 36 20C32.5 19.5 29.5 21 28 24C29.5 25.5 31.5 27.5 34 29C30 31 25.5 30.5 23 27.5C21 29.5 18 30.5 14 30Z"
          fill="#F29111"
        />
        <circle cx="30.5" cy="18.5" r="1.3" fill="#FFFFFF" />
      </svg>
    ),
  },
  {
    id: 'sqlite',
    name: 'SQLite',
    subtitle: 'Ligero, local, INTEGER, TEXT, REAL, BLOB',
    badge: 'Embebido',
    accent: 'border-sky-500 bg-sky-50/60 dark:bg-sky-950/30',
    logo: (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none">
        <rect width="48" height="48" rx="12" fill="#0F80CC" />
        <ellipse cx="24" cy="16" rx="10" ry="4" fill="#FFFFFF" fillOpacity="0.95" />
        <path
          d="M14 16V24C14 26.2 18.5 28 24 28C29.5 28 34 26.2 34 24V16"
          stroke="#FFFFFF"
          strokeWidth="2.2"
        />
        <path
          d="M14 24V32C14 34.2 18.5 36 24 36C29.5 36 34 34.2 34 32V24"
          stroke="#FFFFFF"
          strokeWidth="2.2"
        />
      </svg>
    ),
  },
  {
    id: 'generic',
    name: 'Otro / Genérico',
    subtitle: 'Muestra todos los tipos de datos de todos los motores',
    badge: 'Todos',
    accent: 'border-violet-500 bg-violet-50/60 dark:bg-violet-950/30',
    logo: (
      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-xs">
        <Layers className="w-5 h-5" />
      </div>
    ),
  },
];

export const DatabaseSelectModal: React.FC<DatabaseSelectModalProps> = ({
  initialDialect = 'postgresql',
  onSelect,
  onClose,
}) => {
  const [selected, setSelected] = useState<DatabaseDialect>(initialDialect);
  const [projectName, setProjectName] = useState('Mi Startup DB');

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 z-50"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* Cabecera */}
        <div className="px-6 py-4 bg-gradient-to-r from-[#2b579a] to-blue-700 text-white">
          <h2 className="text-base font-bold">Nuevo Proyecto de Base de Datos</h2>
          <p className="text-xs text-blue-100 mt-0.5">
            Elige el motor de base de datos para adaptar los tipos de datos y el SQL generado.
          </p>
        </div>

        <div className="p-6 space-y-5">
          {/* Nombre del proyecto */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Nombre del modelo / proyecto
            </label>
            <input
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="Ej. Sistema Facturación MVP"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 font-medium"
            />
          </div>

          {/* Grid de motores con logos */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
              Motor de Base de Datos
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ENGINES.map((eng) => {
                const isSelected = selected === eng.id;
                return (
                  <button
                    key={eng.id}
                    type="button"
                    onClick={() => setSelected(eng.id)}
                    className={`relative text-left p-3.5 rounded-xl border-2 transition-all flex items-start gap-3 cursor-pointer ${
                      isSelected
                        ? `${eng.accent} shadow-sm`
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="shrink-0">{eng.logo}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {eng.name}
                        </span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {eng.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                        {eng.subtitle}
                      </p>
                    </div>
                    {isSelected && (
                      <span className="absolute top-2.5 right-2.5 w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer de acciones */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-2">
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 cursor-pointer"
            >
              Cancelar
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">
              Luego puedes cambiar el motor cuando quieras.
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSelect(selected, 'sample', projectName.trim() || 'Mi Startup DB')}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-violet-600" />
              Iniciar con ejemplo
            </button>
            <button
              type="button"
              onClick={() => onSelect(selected, 'blank', projectName.trim() || 'Mi Startup DB')}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#2b579a] hover:bg-blue-700 text-white flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <FilePlus className="w-3.5 h-3.5" />
              Crear lienzo en blanco
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
