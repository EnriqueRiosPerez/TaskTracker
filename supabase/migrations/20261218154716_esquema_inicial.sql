-- TaskTracker · esquema inicial en Supabase (Postgres).
--
-- Mismas entidades que src/lib/domain/types.ts, en snake_case. Los ids los genera la app
-- (crypto.randomUUID()), así un registro se crea al instante en la pantalla y después se guarda.
--
-- Seguridad: cada fila pertenece a la cuenta que la creó (`account_id`, que Postgres llena solo
-- con auth.uid()). Row Level Security deja leer y cambiar únicamente lo de tu cuenta, así que la
-- llave publicable (la que va en el navegador) no da acceso a nada sin iniciar sesión.

-- ───────────────────────────── tablas ─────────────────────────────

-- Personas a las que se asignan tareas. No son cuentas de acceso: esas viven en auth.users.
create table public.users (
	id uuid primary key,
	account_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	name text not null,
	email text,
	created_at timestamptz not null default now()
);

-- Áreas de trabajo (como los Spaces de ClickUp): agrupan proyectos.
create table public.areas (
	id uuid primary key,
	account_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	name text not null default '',
	description text not null default '',
	color text not null default 'blue'
		check (color in ('gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red')),
	sort_order double precision not null default 0,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

create table public.projects (
	id uuid primary key,
	account_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	-- Borrar un área deja sus proyectos «sin área»: no los borra.
	area_id uuid references public.areas (id) on delete set null,
	name text not null default '',
	description text not null default '',
	-- Persona (public.users) dueña del proyecto.
	owner_id uuid not null,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

-- Etiquetas globales, como las opciones de un multi-select de Notion.
create table public.tags (
	id uuid primary key,
	account_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	name text not null,
	color text not null default 'gray'
		check (color in ('gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red')),
	created_at timestamptz not null default now()
);

-- Tareas, subtareas (parent_id) y eventos (kind = 'event') en la misma tabla.
create table public.tasks (
	id uuid primary key,
	account_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	-- NULL = personal (no pertenece a ningún proyecto). Borrar el proyecto borra sus tareas.
	project_id uuid references public.projects (id) on delete cascade,
	-- Borrar una tarea borra sus subtareas.
	parent_id uuid references public.tasks (id) on delete cascade,
	kind text not null default 'task' check (kind in ('task', 'event')),
	title text not null default '',
	description text not null default '',
	status text not null default 'pending' check (status in ('pending', 'in_progress', 'done')),
	-- Ids de public.tags. Al borrar una etiqueta se quita de aquí (trigger más abajo).
	tag_ids uuid[] not null default '{}',
	assignee_id uuid,
	start_date date,
	due_date date,
	-- NULL = todo el día.
	start_time time,
	end_time time,
	sort_order double precision not null default 0,
	created_by_id uuid not null,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	completed_at timestamptz,
	completed_at_edited boolean not null default false
);

-- Notas estilo Notion de un área, proyecto o tarea: el JSON del editor (TipTap/ProseMirror).
create table public.notes (
	owner_id uuid primary key,
	account_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	owner_type text not null check (owner_type in ('area', 'project', 'task')),
	content jsonb not null,
	-- Texto plano, para buscar.
	text text not null default '',
	updated_by_id uuid not null,
	updated_at timestamptz not null default now()
);

-- Imágenes de las notas, en base64 sin el prefijo «data:» (ver src/lib/domain/images.ts).
create table public.note_images (
	id uuid primary key,
	account_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	owner_type text not null check (owner_type in ('area', 'project', 'task')),
	owner_id uuid not null,
	name text not null default '',
	mime_type text not null,
	size integer not null,
	width integer not null,
	height integer not null,
	data text not null,
	created_by_id uuid not null,
	created_at timestamptz not null default now()
);

-- Preferencias de la cuenta (p. ej. quién eres entre las personas: `currentUserId`).
create table public.settings (
	account_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
	key text not null,
	value jsonb,
	primary key (account_id, key)
);

-- ───────────────────────────── índices ────────────────────────────
-- account_id: lo usa cada política de RLS. El resto: llaves foráneas y búsquedas de la app.

create index users_account_id_idx on public.users (account_id);
create index areas_account_id_idx on public.areas (account_id);
create index projects_account_id_idx on public.projects (account_id);
create index projects_area_id_idx on public.projects (area_id);
create index tags_account_id_idx on public.tags (account_id);
create index tasks_account_id_idx on public.tasks (account_id);
create index tasks_project_id_idx on public.tasks (project_id);
create index tasks_parent_id_idx on public.tasks (parent_id);
create index tasks_tag_ids_idx on public.tasks using gin (tag_ids);
create index notes_account_id_idx on public.notes (account_id);
create index note_images_account_id_idx on public.note_images (account_id);
create index note_images_owner_id_idx on public.note_images (owner_id);

-- ───────────────────────────── triggers ───────────────────────────

-- Al borrar un área, proyecto o tarea (también las que se borran en cascada) se borran sus notas
-- e imágenes: no tienen llave foránea porque su dueño puede estar en tres tablas distintas.
create function public.delete_notes_of_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
	delete from public.notes where owner_id = old.id;
	delete from public.note_images where owner_id = old.id;
	return old;
end;
$$;

create trigger areas_delete_notes after delete on public.areas
	for each row execute function public.delete_notes_of_owner();
create trigger projects_delete_notes after delete on public.projects
	for each row execute function public.delete_notes_of_owner();
create trigger tasks_delete_notes after delete on public.tasks
	for each row execute function public.delete_notes_of_owner();

-- Al borrar una etiqueta se quita de las tareas que la usan.
create function public.remove_tag_from_tasks()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
	update public.tasks set tag_ids = array_remove(tag_ids, old.id) where tag_ids @> array[old.id];
	return old;
end;
$$;

create trigger tags_remove_from_tasks before delete on public.tags
	for each row execute function public.remove_tag_from_tasks();

-- ───────────────────────── permisos y RLS ─────────────────────────
-- Sin sesión (rol anon) no se ve nada. Con sesión (rol authenticated) solo lo de tu cuenta.

do $$
declare
	t text;
begin
	foreach t in array array['users', 'areas', 'projects', 'tags', 'tasks', 'notes', 'note_images', 'settings'] loop
		execute format('alter table public.%I enable row level security', t);
		execute format('revoke all on table public.%I from anon, authenticated', t);
		execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
		execute format(
			'create policy "Leer lo de mi cuenta" on public.%I for select to authenticated
				using ((select auth.uid()) = account_id)', t);
		execute format(
			'create policy "Crear en mi cuenta" on public.%I for insert to authenticated
				with check ((select auth.uid()) = account_id)', t);
		execute format(
			'create policy "Cambiar lo de mi cuenta" on public.%I for update to authenticated
				using ((select auth.uid()) = account_id) with check ((select auth.uid()) = account_id)', t);
		execute format(
			'create policy "Borrar lo de mi cuenta" on public.%I for delete to authenticated
				using ((select auth.uid()) = account_id)', t);
	end loop;
end;
$$;
