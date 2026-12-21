import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Navbar } from './components/Navbar';
import { Sidebar } from './components/Sidebar';
import { Canvas } from './components/Canvas';
import { PropertiesPanel } from './components/PropertiesPanel';
import { AiAssistantPanel } from './components/AiAssistantPanel';
import { ExportModal } from './components/ExportModal';
import { DatabaseSelectModal } from './components/DatabaseSelectModal';
import { createSampleSchema, useDiagramStore } from './store/useDiagramStore';
import { generateMermaid, generateSQL } from './utils/sqlGenerator';
import { useCollaboration } from './hooks/useCollaboration';
import type { DatabaseDialect, DiagramSchema } from './types/schema';

export function App() {
  const {
    schema,
    theme,
    zoom,
    selectedTableId,
    sidebarOpen,
    setSidebarOpen,
    propertiesOpen,
    setPropertiesOpen,
    undo,
    redo,
    addTable,
    loadSchema,
    createBlank,
    setDiagramName,
  } = useDiagramStore();
  const {
    roomId,
    identity,
    connected,
    transport,
    peers,
    cursors,
    ensureRoomUrl,
    updateName,
    sendCursor,
  } = useCollaboration();
  const [exportModal, setExportModal] = useState<'sql' | 'mermaid' | null>(null);
  const [aiOpen, setAiOpen] = useState(false);

  const anyPanelOpen = sidebarOpen || propertiesOpen || aiOpen;
  const handleToggleAllPanels = () => {
    if (anyPanelOpen) {
      setSidebarOpen(false);
      setPropertiesOpen(false);
      setAiOpen(false);
    } else {
      setSidebarOpen(true);
      setPropertiesOpen(true);
    }
  };
  const [newProjectModal, setNewProjectModal] = useState<boolean>(() => {
    const hasRoom = new URLSearchParams(window.location.search).has('room');
    const hasSaved = Boolean(localStorage.getItem('sql-online-diagram-v1'));
    return !hasRoom && !hasSaved;
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleCreateProject = (
    dialect: DatabaseDialect,
    mode: 'blank' | 'sample',
    projectName: string
  ) => {
    if (mode === 'blank') {
      createBlank(dialect);
      setDiagramName(projectName);
    } else {
      const sample = createSampleSchema(dialect);
      sample.name = projectName;
      loadSchema(sample);
    }
    setNewProjectModal(false);
  };

  const handleShareLink = async () => {
    const shareUrl = ensureRoomUrl();
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // ignore clipboard errors
    }
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInput =
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT';

      const key = e.key.toLowerCase();

      // Ctrl+T (cuando el navegador lo permite, ej. PWA / pantalla completa) y Alt+T (siempre funciona en Chrome)
      if ((e.ctrlKey || e.metaKey) && key === 't' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        addTable();
        return;
      }
      if (e.altKey && key === 't' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        addTable();
        return;
      }

      if (isInput) return;

      if ((e.ctrlKey || e.metaKey) && key === 'z') {
        e.preventDefault();
        undo();
      } else if ((e.ctrlKey || e.metaKey) && key === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [undo, redo, addTable]);

  const sqlCode = useMemo(() => generateSQL(schema), [schema]);
  const mermaidCode = useMemo(() => generateMermaid(schema), [schema]);

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(schema, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${schema.name.toLowerCase().replace(/\s+/g, '_') || 'diagram'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as DiagramSchema;
        if (parsed && Array.isArray(parsed.tables)) {
          loadSchema(parsed);
        }
      } catch {
        alert('El archivo JSON no tiene un formato válido.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Navbar
        onOpenExportSql={() => setExportModal('sql')}
        onOpenExportMermaid={() => setExportModal('mermaid')}
        onOpenNewProject={() => setNewProjectModal(true)}
        onImportJson={() => fileInputRef.current?.click()}
        onExportJson={handleExportJson}
        roomId={roomId}
        connected={connected}
        transport={transport}
        peers={peers}
        myName={identity.name}
        onUpdateName={updateName}
        onShareLink={handleShareLink}
        aiOpen={aiOpen}
        onToggleAi={() => setAiOpen((v) => !v)}
      />

      <div className="flex-1 flex overflow-hidden relative">
        <Sidebar />
        <Canvas
          onOpenExportSql={() => setExportModal('sql')}
          remoteCursors={cursors}
          remotePeers={peers}
          myUserId={identity.userId}
          onCursorMove={(x, y) => sendCursor(x, y, selectedTableId)}
          anyPanelOpen={anyPanelOpen}
          onToggleAllPanels={handleToggleAllPanels}
        />
        <PropertiesPanel />
      </div>

      <AiAssistantPanel
        open={aiOpen}
        onToggle={() => setAiOpen((v) => !v)}
        onClose={() => setAiOpen(false)}
      />

      {/* Barra de estado inferior estilo Enterprise Architect */}
      <footer className="h-6 shrink-0 border-t border-slate-300 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 px-3 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 select-none">
        <span>
          Model: <strong>{schema.name}</strong> · Dialect:{' '}
          <strong>{schema.dialect.toUpperCase()}</strong>
        </span>
        <span className="font-mono">
          {schema.tables.length} tablas · {schema.relationships.length} relaciones ·{' '}
          {Math.round(zoom * 100)}%
        </span>
      </footer>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        onChange={handleImportJsonFile}
        className="hidden"
      />

      {exportModal === 'sql' && (
        <ExportModal
          title={`Exportar SQL (${schema.dialect.toUpperCase()})`}
          code={sqlCode}
          filename={`${schema.name.toLowerCase().replace(/\s+/g, '_') || 'schema'}.sql`}
          onClose={() => setExportModal(null)}
        />
      )}

      {exportModal === 'mermaid' && (
        <ExportModal
          title="Exportar Mermaid (erDiagram)"
          code={mermaidCode}
          filename={`${schema.name.toLowerCase().replace(/\s+/g, '_') || 'schema'}.mmd`}
          onClose={() => setExportModal(null)}
        />
      )}

      {newProjectModal && (
        <DatabaseSelectModal
          initialDialect={schema.dialect}
          onSelect={handleCreateProject}
          onClose={() => setNewProjectModal(false)}
        />
      )}
    </div>
  );
}

export default App;
