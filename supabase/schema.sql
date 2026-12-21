-- =============================================================================
-- SQL ONLINE ARCHITECT - ESQUEMA COMPLETO PARA SUPABASE (PostgreSQL)
-- Ejecuta este script completo en el SQL Editor de tu proyecto Supabase.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. FUNCIÓN UTILITARIA PARA updated_at AUTOMÁTICO
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. TABLA: profiles (Perfiles de usuarios / colaboradores)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  client_uid TEXT UNIQUE,
  display_name TEXT NOT NULL DEFAULT 'Invitado' CHECK (char_length(display_name) <= 64),
  avatar_color TEXT NOT NULL DEFAULT '#2563eb' CHECK (char_length(avatar_color) <= 16),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_client_uid ON public.profiles(client_uid);
CREATE INDEX IF NOT EXISTS idx_profiles_auth_user_id ON public.profiles(auth_user_id);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 3. TABLA PRINCIPAL: diagrams (Salas / Proyectos colaborativos en tiempo real)
-- Guarda tanto el snapshot CRDT binario de Yjs (yjs_state en Base64) para
-- sincronización libre de conflictos con 0 delay, como el schema_json estructurado.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.diagrams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_slug TEXT NOT NULL UNIQUE CHECK (char_length(room_slug) BETWEEN 1 AND 80),
  name TEXT NOT NULL DEFAULT 'Untitled Diagram' CHECK (char_length(name) <= 160),
  dialect TEXT NOT NULL DEFAULT 'postgresql'
    CHECK (dialect IN ('postgresql', 'mysql', 'sqlite', 'generic')),
  sql_header TEXT NOT NULL DEFAULT '',
  yjs_state TEXT,
  schema_json JSONB NOT NULL DEFAULT '{
    "id": "diagram",
    "name": "Untitled Diagram",
    "dialect": "postgresql",
    "sqlHeader": "",
    "tables": [],
    "relationships": [],
    "notes": [],
    "areas": [],
    "enums": []
  }'::jsonb CHECK (jsonb_typeof(schema_json) = 'object'),
  owner_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_public BOOLEAN NOT NULL DEFAULT true,
  version BIGINT NOT NULL DEFAULT 1,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_diagrams_room_slug ON public.diagrams(room_slug);
CREATE INDEX IF NOT EXISTS idx_diagrams_owner ON public.diagrams(owner_profile_id);
CREATE INDEX IF NOT EXISTS idx_diagrams_updated_at ON public.diagrams(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_diagrams_schema_gin ON public.diagrams USING GIN (schema_json);

DROP TRIGGER IF EXISTS trg_diagrams_updated_at ON public.diagrams;
CREATE TRIGGER trg_diagrams_updated_at
  BEFORE UPDATE ON public.diagrams
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 4. TABLA: diagram_members (Permisos y colaboradores por sala)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.diagram_members (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  diagram_id UUID NOT NULL REFERENCES public.diagrams(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  client_uid TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT 'Invitado',
  color TEXT NOT NULL DEFAULT '#2563eb',
  role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('owner', 'editor', 'viewer')),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (diagram_id, client_uid)
);

CREATE INDEX IF NOT EXISTS idx_diagram_members_diagram_id ON public.diagram_members(diagram_id);
CREATE INDEX IF NOT EXISTS idx_diagram_members_profile_id ON public.diagram_members(profile_id);

-- -----------------------------------------------------------------------------
-- 5. TABLAS NORMALIZADAS DEL MODELO ER (Espejo relacional para consultas SQL,
-- auditoría, búsqueda de tablas/columnas y analítica en Supabase)
-- -----------------------------------------------------------------------------

-- 5.1 Tablas del diagrama
CREATE TABLE IF NOT EXISTS public.diagram_tables (
  diagram_id UUID NOT NULL REFERENCES public.diagrams(id) ON DELETE CASCADE,
  table_uid TEXT NOT NULL,
  name TEXT NOT NULL,
  pos_x DOUBLE PRECISION NOT NULL DEFAULT 100,
  pos_y DOUBLE PRECISION NOT NULL DEFAULT 100,
  color TEXT NOT NULL DEFAULT '#3b82f6',
  comment TEXT,
  is_locked BOOLEAN NOT NULL DEFAULT false,
  is_collapsed BOOLEAN NOT NULL DEFAULT false,
  is_visible BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (diagram_id, table_uid)
);

CREATE INDEX IF NOT EXISTS idx_diagram_tables_name ON public.diagram_tables(diagram_id, name);

-- 5.2 Columnas de cada tabla del diagrama
CREATE TABLE IF NOT EXISTS public.diagram_columns (
  diagram_id UUID NOT NULL,
  table_uid TEXT NOT NULL,
  column_uid TEXT NOT NULL,
  name TEXT NOT NULL,
  data_type TEXT NOT NULL,
  type_size TEXT,
  is_nullable BOOLEAN NOT NULL DEFAULT true,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  is_unique BOOLEAN NOT NULL DEFAULT false,
  is_auto_increment BOOLEAN NOT NULL DEFAULT false,
  default_value TEXT,
  check_expr TEXT,
  comment TEXT,
  ordinal_position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (diagram_id, column_uid),
  FOREIGN KEY (diagram_id, table_uid)
    REFERENCES public.diagram_tables(diagram_id, table_uid)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_diagram_columns_table ON public.diagram_columns(diagram_id, table_uid);

-- 5.3 Relaciones (Foreign Keys) del diagrama
CREATE TABLE IF NOT EXISTS public.diagram_relationships (
  diagram_id UUID NOT NULL REFERENCES public.diagrams(id) ON DELETE CASCADE,
  rel_uid TEXT NOT NULL,
  name TEXT NOT NULL,
  primary_table_uid TEXT NOT NULL,
  primary_column_uid TEXT NOT NULL,
  foreign_table_uid TEXT NOT NULL,
  foreign_column_uid TEXT NOT NULL,
  cardinality TEXT NOT NULL DEFAULT 'one_to_many'
    CHECK (cardinality IN ('one_to_one', 'one_to_many', 'many_to_one', 'many_to_many')),
  on_update TEXT NOT NULL DEFAULT 'CASCADE'
    CHECK (on_update IN ('NO ACTION', 'RESTRICT', 'CASCADE', 'SET NULL', 'SET DEFAULT')),
  on_delete TEXT NOT NULL DEFAULT 'CASCADE'
    CHECK (on_delete IN ('NO ACTION', 'RESTRICT', 'CASCADE', 'SET NULL', 'SET DEFAULT')),
  color TEXT,
  control_offset JSONB,
  start_anchor JSONB,
  end_anchor JSONB,
  PRIMARY KEY (diagram_id, rel_uid)
);

CREATE INDEX IF NOT EXISTS idx_diagram_rels_diagram ON public.diagram_relationships(diagram_id);

-- 5.4 Notas adhesivas del diagrama
CREATE TABLE IF NOT EXISTS public.diagram_notes (
  diagram_id UUID NOT NULL REFERENCES public.diagrams(id) ON DELETE CASCADE,
  note_uid TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  pos_x DOUBLE PRECISION NOT NULL DEFAULT 100,
  pos_y DOUBLE PRECISION NOT NULL DEFAULT 100,
  color TEXT NOT NULL DEFAULT '#fef08a',
  PRIMARY KEY (diagram_id, note_uid)
);

-- 5.5 Áreas de dominio (Subject Areas)
CREATE TABLE IF NOT EXISTS public.diagram_areas (
  diagram_id UUID NOT NULL REFERENCES public.diagrams(id) ON DELETE CASCADE,
  area_uid TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  pos_x DOUBLE PRECISION NOT NULL DEFAULT 60,
  pos_y DOUBLE PRECISION NOT NULL DEFAULT 60,
  width DOUBLE PRECISION NOT NULL DEFAULT 400,
  height DOUBLE PRECISION NOT NULL DEFAULT 300,
  color TEXT NOT NULL DEFAULT '#3b82f6',
  is_visible BOOLEAN NOT NULL DEFAULT true,
  PRIMARY KEY (diagram_id, area_uid)
);

-- 5.6 Tipos ENUM definidos en el diagrama
CREATE TABLE IF NOT EXISTS public.diagram_enums (
  diagram_id UUID NOT NULL REFERENCES public.diagrams(id) ON DELETE CASCADE,
  enum_uid TEXT NOT NULL,
  name TEXT NOT NULL,
  enum_values TEXT[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (diagram_id, enum_uid)
);

-- -----------------------------------------------------------------------------
-- 6. TABLA: diagram_snapshots (Historial de versiones / puntos de restauración)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.diagram_snapshots (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  diagram_id UUID NOT NULL REFERENCES public.diagrams(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'Auto-snapshot',
  yjs_state TEXT,
  schema_json JSONB NOT NULL,
  created_by_uid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_diagram_snapshots_diagram
  ON public.diagram_snapshots(diagram_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 7. FUNCIÓN RPC ATÓMICA: upsert_diagram_state
-- Guarda en una sola llamada el estado Yjs + JSON + entidades relacionales.
-- Esto garantiza escrituras rápidas y consistentes desde Vercel / Frontend / Node.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upsert_diagram_state(
  p_room_slug TEXT,
  p_name TEXT,
  p_dialect TEXT,
  p_sql_header TEXT,
  p_yjs_state TEXT,
  p_schema_json JSONB,
  p_client_uid TEXT DEFAULT NULL,
  p_client_name TEXT DEFAULT 'Invitado',
  p_client_color TEXT DEFAULT '#2563eb'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_diagram_id UUID;
BEGIN
  -- 1. Upsert cabecera del diagrama
  INSERT INTO public.diagrams (
    room_slug, name, dialect, sql_header, yjs_state, schema_json, last_synced_at, version
  )
  VALUES (
    p_room_slug,
    COALESCE(NULLIF(p_name, ''), 'Untitled Diagram'),
    COALESCE(p_dialect, 'postgresql'),
    COALESCE(p_sql_header, ''),
    p_yjs_state,
    COALESCE(p_schema_json, '{}'::jsonb),
    now(),
    1
  )
  ON CONFLICT (room_slug) DO UPDATE SET
    name = EXCLUDED.name,
    dialect = EXCLUDED.dialect,
    sql_header = EXCLUDED.sql_header,
    yjs_state = COALESCE(EXCLUDED.yjs_state, public.diagrams.yjs_state),
    schema_json = EXCLUDED.schema_json,
    last_synced_at = now(),
    version = public.diagrams.version + 1
  RETURNING id INTO v_diagram_id;

  -- 2. Registrar presencia/membresía del colaborador si viene client_uid
  IF p_client_uid IS NOT NULL AND char_length(p_client_uid) > 0 THEN
    INSERT INTO public.diagram_members (diagram_id, client_uid, display_name, color, last_seen_at)
    VALUES (v_diagram_id, p_client_uid, COALESCE(p_client_name, 'Invitado'), COALESCE(p_client_color, '#2563eb'), now())
    ON CONFLICT (diagram_id, client_uid) DO UPDATE SET
      display_name = EXCLUDED.display_name,
      color = EXCLUDED.color,
      last_seen_at = now();
  END IF;

  -- 3. Sincronizar tablas normalizadas a partir de p_schema_json
  DELETE FROM public.diagram_tables WHERE diagram_id = v_diagram_id;
  IF jsonb_typeof(p_schema_json->'tables') = 'array' THEN
    INSERT INTO public.diagram_tables (
      diagram_id, table_uid, name, pos_x, pos_y, color, comment,
      is_locked, is_collapsed, is_visible, sort_order
    )
    SELECT
      v_diagram_id,
      t.val->>'id',
      COALESCE(t.val->>'name', 'table'),
      COALESCE((t.val->>'x')::double precision, 100),
      COALESCE((t.val->>'y')::double precision, 100),
      COALESCE(t.val->>'color', '#3b82f6'),
      t.val->>'comment',
      COALESCE((t.val->>'locked')::boolean, false),
      COALESCE((t.val->>'collapsed')::boolean, false),
      COALESCE((t.val->>'visible')::boolean, true),
      (t.ord - 1)::integer
    FROM jsonb_array_elements(p_schema_json->'tables') WITH ORDINALITY AS t(val, ord)
    WHERE t.val->>'id' IS NOT NULL;

    -- Columnas de cada tabla
    INSERT INTO public.diagram_columns (
      diagram_id, table_uid, column_uid, name, data_type, type_size,
      is_nullable, is_primary, is_unique, is_auto_increment,
      default_value, check_expr, comment, ordinal_position
    )
    SELECT
      v_diagram_id,
      t.val->>'id',
      c.val->>'id',
      COALESCE(c.val->>'name', 'col'),
      COALESCE(c.val->>'type', 'TEXT'),
      c.val->>'size',
      COALESCE((c.val->>'nullable')::boolean, true),
      COALESCE((c.val->>'primary')::boolean, false),
      COALESCE((c.val->>'unique')::boolean, false),
      COALESCE((c.val->>'autoIncrement')::boolean, false),
      c.val->>'defaultValue',
      c.val->>'check',
      c.val->>'comment',
      (c.ord - 1)::integer
    FROM jsonb_array_elements(p_schema_json->'tables') AS t(val),
         LATERAL jsonb_array_elements(COALESCE(t.val->'columns', '[]'::jsonb)) WITH ORDINALITY AS c(val, ord)
    WHERE t.val->>'id' IS NOT NULL AND c.val->>'id' IS NOT NULL;
  END IF;

  -- 4. Relaciones
  DELETE FROM public.diagram_relationships WHERE diagram_id = v_diagram_id;
  IF jsonb_typeof(p_schema_json->'relationships') = 'array' THEN
    INSERT INTO public.diagram_relationships (
      diagram_id, rel_uid, name,
      primary_table_uid, primary_column_uid,
      foreign_table_uid, foreign_column_uid,
      cardinality, on_update, on_delete,
      color, control_offset, start_anchor, end_anchor
    )
    SELECT
      v_diagram_id,
      r.val->>'id',
      COALESCE(r.val->>'name', 'fk_rel'),
      COALESCE(r.val->>'primaryTableId', ''),
      COALESCE(r.val->>'primaryColumnId', ''),
      COALESCE(r.val->>'foreignTableId', ''),
      COALESCE(r.val->>'foreignColumnId', ''),
      COALESCE(r.val->>'cardinality', 'one_to_many'),
      COALESCE(r.val->>'onUpdate', 'CASCADE'),
      COALESCE(r.val->>'onDelete', 'CASCADE'),
      r.val->>'color',
      r.val->'controlOffset',
      r.val->'startAnchor',
      r.val->'endAnchor'
    FROM jsonb_array_elements(p_schema_json->'relationships') AS r(val)
    WHERE r.val->>'id' IS NOT NULL;
  END IF;

  -- 5. Notas
  DELETE FROM public.diagram_notes WHERE diagram_id = v_diagram_id;
  IF jsonb_typeof(p_schema_json->'notes') = 'array' THEN
    INSERT INTO public.diagram_notes (
      diagram_id, note_uid, title, content, pos_x, pos_y, color
    )
    SELECT
      v_diagram_id,
      n.val->>'id',
      COALESCE(n.val->>'title', ''),
      COALESCE(n.val->>'content', ''),
      COALESCE((n.val->>'x')::double precision, 100),
      COALESCE((n.val->>'y')::double precision, 100),
      COALESCE(n.val->>'color', '#fef08a')
    FROM jsonb_array_elements(p_schema_json->'notes') AS n(val)
    WHERE n.val->>'id' IS NOT NULL;
  END IF;

  -- 6. Áreas
  DELETE FROM public.diagram_areas WHERE diagram_id = v_diagram_id;
  IF jsonb_typeof(p_schema_json->'areas') = 'array' THEN
    INSERT INTO public.diagram_areas (
      diagram_id, area_uid, name, pos_x, pos_y, width, height, color, is_visible
    )
    SELECT
      v_diagram_id,
      a.val->>'id',
      COALESCE(a.val->>'name', ''),
      COALESCE((a.val->>'x')::double precision, 60),
      COALESCE((a.val->>'y')::double precision, 60),
      COALESCE((a.val->>'width')::double precision, 400),
      COALESCE((a.val->>'height')::double precision, 300),
      COALESCE(a.val->>'color', '#3b82f6'),
      COALESCE((a.val->>'visible')::boolean, true)
    FROM jsonb_array_elements(p_schema_json->'areas') AS a(val)
    WHERE a.val->>'id' IS NOT NULL;
  END IF;

  -- 7. Enums
  DELETE FROM public.diagram_enums WHERE diagram_id = v_diagram_id;
  IF jsonb_typeof(p_schema_json->'enums') = 'array' THEN
    INSERT INTO public.diagram_enums (
      diagram_id, enum_uid, name, enum_values
    )
    SELECT
      v_diagram_id,
      e.val->>'id',
      COALESCE(e.val->>'name', 'enum_type'),
      ARRAY(
        SELECT jsonb_array_elements_text(COALESCE(e.val->'values', '[]'::jsonb))
      )
    FROM jsonb_array_elements(p_schema_json->'enums') AS e(val)
    WHERE e.val->>'id' IS NOT NULL;
  END IF;

  RETURN v_diagram_id;
END;
$$;

-- -----------------------------------------------------------------------------
-- 8. ROW LEVEL SECURITY (RLS) Y PERMISOS PARA COLABORACIÓN POR ENLACE (?room=...)
-- Permite colaborar instantáneamente mediante enlace compartido usando la anon key
-- de Supabase tanto en Vercel como en desarrollo local.
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diagrams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diagram_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diagram_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diagram_columns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diagram_relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diagram_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diagram_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diagram_enums ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diagram_snapshots ENABLE ROW LEVEL SECURITY;

-- Políticas para salas públicas por enlace (is_public = true)
DROP POLICY IF EXISTS "public_profiles_access" ON public.profiles;
CREATE POLICY "public_profiles_access" ON public.profiles
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_diagrams_access" ON public.diagrams;
CREATE POLICY "public_diagrams_access" ON public.diagrams
  FOR ALL TO anon, authenticated USING (is_public = true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_members_access" ON public.diagram_members;
CREATE POLICY "public_members_access" ON public.diagram_members
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_tables_access" ON public.diagram_tables;
CREATE POLICY "public_tables_access" ON public.diagram_tables
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_columns_access" ON public.diagram_columns;
CREATE POLICY "public_columns_access" ON public.diagram_columns
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_relationships_access" ON public.diagram_relationships;
CREATE POLICY "public_relationships_access" ON public.diagram_relationships
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_notes_access" ON public.diagram_notes;
CREATE POLICY "public_notes_access" ON public.diagram_notes
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_areas_access" ON public.diagram_areas;
CREATE POLICY "public_areas_access" ON public.diagram_areas
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_enums_access" ON public.diagram_enums;
CREATE POLICY "public_enums_access" ON public.diagram_enums
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_snapshots_access" ON public.diagram_snapshots;
CREATE POLICY "public_snapshots_access" ON public.diagram_snapshots
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

GRANT EXECUTE ON FUNCTION public.upsert_diagram_state(
  TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, TEXT, TEXT
) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 9. HABILITAR SUPABASE REALTIME EN diagrams
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'diagrams'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.diagrams;
  END IF;
END
$$;
