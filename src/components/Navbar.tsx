import React, { useState } from 'react';
import {
  Database,
  FileCode2,
  Sun,
  Moon,
  Undo2,
  Redo2,
  Sparkles,
  Download,
  Upload,
  FilePlus,
  LayoutGrid,
  Link2,
  Table2,
  SquareDashed,
  StickyNote,
  PanelLeft,
  SlidersHorizontal,
  Share2,
  Check,
  Users,
} from 'lucide-react';
import { createSampleSchema, useDiagramStore } from '../store/useDiagramStore';
import type { DatabaseDialect } from '../types/schema';
import type { PeerInfo, SyncTransport } from '../hooks/useCollaboration';

interface NavbarProps {
  onOpenExportSql: () => void;
  onOpenExportMermaid: () => void;
  onOpenNewProject: () => void;
  onImportJson: () => void;
  onExportJson: () => void;
  roomId: string | null;
  connected: boolean;
  transport: SyncTransport;
  peers: PeerInfo[];
  myName: string;
  onUpdateName: (name: string) => void;
  onShareLink: () => Promise<void>;
  aiOpen: boolean;
  onToggleAi: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  onOpenExportSql,
  onOpenExportMermaid,
  onOpenNewProject,
  onImportJson,
  onExportJson,
  roomId,
  connected,
  transport,
  peers,
  myName,
  onUpdateName,
  onShareLink,
  aiOpen,
  onToggleAi,
}) => {
  const {
    schema,
    theme,
    toggleTheme,
    setDiagramName,
    setDialect,
    loadSchema,
    undo,
    redo,
    past,
    future,
    autoArrange,
    autoConnectForeignKeys,
    addTable,
    addArea,
    addNote,
    sidebarOpen,
    setSidebarOpen,
    propertiesOpen,
    setPropertiesOpen,
  } = useDiagramStore();

  const [ribbonTab, setRibbonTab] = useState<'design' | 'file' | 'view'>('design');
  const [toast, setToast] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleShareClick = async () => {
    await onShareLink();
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2200);
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  };

  return (
    <header className="shrink-0 border-b border-slate-300 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 select-none z-30">
      {/* Barra superior de título + pestañas Ribbon estilo Enterprise Architect */}
      <div className="h-8 bg-[#2b579a] dark:bg-slate-950 text-white px-3 flex items-center justify-between text-xs">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5 font-bold">
            <Database className="w-3.5 h-3.5" />
            <span>SQL Online Architect</span>
          </div>

          <div className="flex items-center gap-0.5 h-8 pt-1">
            {[
              { id: 'design' as const, label: 'Diseño' },
              { id: 'file' as const, label: 'Archivo & Exportar' },
              { id: 'view' as const, label: 'Vista & Layout' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setRibbonTab(t.id)}
                className={`px-3 h-full text-[11px] font-medium rounded-t transition-colors cursor-pointer ${
                  ribbonTab === t.id
                    ? 'bg-slate-100 dark:bg-slate-900 text-slate-900 dark:text-white font-semibold'
                    : 'text-white/85 hover:bg-white/10'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {toast && (
            <span className="text-[11px] bg-slate-900/90 text-white px-2 py-0.5 rounded">
              {toast}
            </span>
          )}

          {/* Presencia en vivo */}
          {roomId && (
            <div
              title={
                connected
                  ? `Sincronización en vivo activa (${transport === 'supabase' ? 'Supabase Realtime 0-delay' : 'WebSocket 0-delay'})`
                  : 'Reconectando a la sala en vivo...'
              }
              className="hidden sm:flex items-center gap-1.5 bg-white/10 px-2 py-0.5 rounded text-[11px]"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  connected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              <span className="text-[10px] font-semibold uppercase tracking-wide text-white/90">
                {connected ? (transport === 'supabase' ? 'Live · DB' : 'Live') : 'Sync...'}
              </span>
              <Users className="w-3 h-3 ml-0.5" />
              <span>{peers.length || 1}</span>
              <div className="flex -space-x-1 ml-1">
                {peers.slice(0, 4).map((p) => (
                  <span
                    key={p.userId}
                    style={{ backgroundColor: p.color }}
                    title={p.name}
                    className="w-4 h-4 rounded-full border border-white/80 text-[9px] font-bold flex items-center justify-center uppercase"
                  >
                    {p.name.slice(0, 1)}
                  </span>
                ))}
              </div>
            </div>
          )}

          <input
            value={myName}
            onChange={(e) => onUpdateName(e.target.value)}
            title="Tu nombre visible para tus amigos"
            className="hidden md:block w-24 text-[11px] px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-white placeholder-white/60 border border-white/20 outline-none"
            placeholder="Tu nombre"
          />

          <button
            onClick={onToggleAi}
            className={`px-2.5 py-0.5 rounded text-[11px] font-semibold flex items-center gap-1 shadow-xs cursor-pointer transition-colors ${
              aiOpen
                ? 'bg-violet-500 hover:bg-violet-600 text-white ring-1 ring-white/40'
                : 'bg-white/15 hover:bg-white/25 text-white border border-white/20'
            }`}
            title="Abrir/cerrar Asistente IA para tu MER"
          >
            <Sparkles className="w-3 h-3" />
            IA
          </button>

          <button
            onClick={handleShareClick}
            className="px-2.5 py-0.5 rounded bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-semibold flex items-center gap-1 shadow-xs cursor-pointer"
            title="Generar y copiar enlace permanente de la sala"
          >
            {copiedLink ? <Check className="w-3 h-3" /> : <Share2 className="w-3 h-3" />}
            {copiedLink ? 'Enlace copiado' : roomId ? 'Copiar enlace' : 'Compartir enlace'}
          </button>
          <select
            value={schema.dialect}
            onChange={(e) => setDialect(e.target.value as DatabaseDialect)}
            className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-white border border-white/20 outline-none cursor-pointer"
          >
            <option value="postgresql" className="text-slate-900">
              PostgreSQL
            </option>
            <option value="mysql" className="text-slate-900">
              MySQL
            </option>
            <option value="sqlite" className="text-slate-900">
              SQLite
            </option>
            <option value="generic" className="text-slate-900">
              Otro (Todos)
            </option>
          </select>
          <button
            onClick={toggleTheme}
            className="p-1 rounded hover:bg-white/15 cursor-pointer"
            title={theme === 'light' ? 'Modo oscuro' : 'Modo claro'}
          >
            {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Cinta de herramientas Ribbon */}
      <div className="h-12 px-3 flex items-center justify-between bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        <div className="flex items-center gap-1.5">
          {ribbonTab === 'design' && (
            <>
              <button
                onClick={() => addTable()}
                className="px-2.5 py-1 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 flex items-center gap-1.5 text-xs font-medium cursor-pointer"
              >
                <Table2 className="w-4 h-4 text-blue-600" /> + Tabla
              </button>
              <button
                onClick={addArea}
                className="px-2.5 py-1 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 text-xs cursor-pointer"
              >
                <SquareDashed className="w-4 h-4 text-indigo-600" /> + Área
              </button>
              <button
                onClick={() => addNote()}
                className="px-2.5 py-1 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 text-xs cursor-pointer"
              >
                <StickyNote className="w-4 h-4 text-amber-500" /> + Nota
              </button>

              <div className="w-px h-6 bg-slate-300 dark:bg-slate-700 mx-1" />

              <button
                disabled={past.length === 0}
                onClick={undo}
                className="px-2 py-1 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 disabled:opacity-40 text-slate-700 dark:text-slate-200 flex items-center gap-1 text-xs cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" /> Deshacer
              </button>
              <button
                disabled={future.length === 0}
                onClick={redo}
                className="px-2 py-1 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 disabled:opacity-40 text-slate-700 dark:text-slate-200 flex items-center gap-1 text-xs cursor-pointer"
              >
                <Redo2 className="w-3.5 h-3.5" /> Rehacer
              </button>

              <div className="w-px h-6 bg-slate-300 dark:bg-slate-700 mx-1" />

              <button
                onClick={() => {
                  const n = autoConnectForeignKeys();
                  showToast(
                    n > 0
                      ? `Se conectaron ${n} FKs automáticamente.`
                      : 'No hay nuevas columnas *_id para conectar.'
                  );
                }}
                className="px-2.5 py-1 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 text-xs cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5 text-emerald-600" /> Auto-conectar FKs
              </button>
              <button
                onClick={autoArrange}
                className="px-2.5 py-1 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 text-xs cursor-pointer"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-slate-600" /> Auto-ordenar
              </button>
            </>
          )}

          {ribbonTab === 'file' && (
            <>
              <button
                onClick={onOpenNewProject}
                className="px-2.5 py-1 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 text-xs font-medium cursor-pointer"
              >
                <FilePlus className="w-3.5 h-3.5 text-blue-600" /> Nuevo proyecto
              </button>
              <button
                onClick={() => loadSchema(createSampleSchema(schema.dialect))}
                className="px-2.5 py-1 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 text-xs cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-violet-600" /> Ejemplo Startup
              </button>
              <div className="w-px h-6 bg-slate-300 dark:bg-slate-700 mx-1" />
              <button
                onClick={onImportJson}
                className="px-2.5 py-1 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 text-xs cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" /> Importar JSON
              </button>
              <button
                onClick={onExportJson}
                className="px-2.5 py-1 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 text-xs cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Exportar JSON
              </button>
              <button
                onClick={onOpenExportMermaid}
                className="px-2.5 py-1 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 text-xs cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5" /> Exportar Mermaid
              </button>
            </>
          )}

          {ribbonTab === 'view' && (
            <>
              <button
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="px-2.5 py-1 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 text-xs cursor-pointer"
              >
                <PanelLeft className="w-3.5 h-3.5" />{' '}
                {sidebarOpen ? 'Ocultar Browser' : 'Mostrar Browser'}
              </button>
              <button
                onClick={() => setPropertiesOpen(!propertiesOpen)}
                className="px-2.5 py-1 rounded hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 text-xs cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />{' '}
                {propertiesOpen ? 'Ocultar Properties' : 'Mostrar Properties'}
              </button>
            </>
          )}
        </div>

        {/* Derecha del Ribbon: Nombre + Exportar SQL */}
        <div className="flex items-center gap-2 shrink-0">
          <input
            value={schema.name}
            onChange={(e) => setDiagramName(e.target.value)}
            className="text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500 w-44"
            title="Nombre del diagrama"
          />
          <button
            onClick={onOpenExportSql}
            className="px-3 py-1 text-xs font-semibold rounded bg-[#2b579a] hover:bg-blue-700 text-white flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            Exportar SQL
          </button>
        </div>
      </div>
    </header>
  );
};
