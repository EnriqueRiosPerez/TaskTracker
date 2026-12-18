import { browser } from '$app/env';
import { SvelteMap } from 'svelte/reactivity';
import type { AuthError } from '@supabase/supabase-js';
import { hasLocalDatabase, IndexedDbRepository } from '#lib/data/indexeddb.ts';
import { isUploaded } from '#lib/data/migrate.ts';
import type { DataRepository } from '#lib/data/repository.ts';
import { CURRENT_USER_KEY, seedWorkspace } from '#lib/data/seed.ts';
import { SupabaseRepository } from '#lib/data/supabase.ts';
import { supabase } from '#lib/data/supabaseClient.ts';
import { addDays, todayKey } from '#lib/utils/dates.ts';
import { prepareImage } from '#lib/utils/imageFile.ts';
import {
	areaProgress,
	buildChildrenIndex,
	effectiveStatus,
	hasChildren,
	isComplete,
	isWork,
	leafUnits,
	projectProgress,
	taskProgress,
	type Progress
} from '#lib/domain/progress.ts';
import { completedAtError, parentCompletedAt } from '#lib/domain/completion.ts';
import { initialDoc, orphanImages, plainText } from '#lib/domain/notes.ts';
import {
	DEFAULT_DURATION,
	fromMinutes,
	nextHour,
	normalizeWhen,
	placementOf
} from '#lib/domain/schedule.ts';
import {
	TAG_COLORS,
	type Area,
	type ID,
	type ItemKind,
	type Note,
	type NoteDoc,
	type NoteImage,
	type NoteOwner,
	type Project,
	type Tag,
	type Task,
	type TaskStatus,
	type User
} from '#lib/domain/types.ts';

const now = () => new Date().toISOString();
const newId = () => crypto.randomUUID();
const EMPTY_PROGRESS: Progress = { done: 0, total: 0, percent: 0 };
/** Colores para áreas nuevas, de más a menos vistosos (el café y el gris quedan al final). */
const AREA_COLORS = ['blue', 'green', 'purple', 'orange', 'pink', 'red', 'yellow', 'brown', 'gray'] as const;

export type TaskPatch = Partial<
	Pick<
		Task,
		'title' | 'description' | 'tagIds' | 'assigneeId' | 'startDate' | 'dueDate' | 'startTime' | 'endTime'
	>
>;

export type TaskInit = Partial<
	Pick<Task, 'kind' | 'status' | 'startDate' | 'dueDate' | 'startTime' | 'endTime'>
>;

const WHEN_FIELDS = ['startDate', 'dueDate', 'startTime', 'endTime'] as const;

/** Horario de un evento nuevo: hoy a la siguiente hora en punto (otro día, a las 9:00), 1 hora. */
export function newEventWhen(day = todayKey()) {
	const start = day === todayKey() ? nextHour() : 9 * 60;
	return {
		startDate: null,
		dueDate: day,
		startTime: fromMinutes(start),
		endTime: fromMinutes(start + DEFAULT_DURATION)
	};
}

function bySortOrder(a: Task, b: Task) {
	return a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt);
}

function errorMessage(error: unknown) {
	return error instanceof Error ? error.message : String(error);
}

/** Resultado de entrar o crear cuenta: `null` si ya entró; si no, qué decirle a la persona. */
export type AuthResult = null | { error: string } | { info: string };

/** Mensajes de Supabase Auth en español (los más comunes; el resto, tal cual). */
function authMessage(error: AuthError): string {
	switch (error.code) {
		case 'invalid_credentials':
			return 'Correo o contraseña incorrectos.';
		case 'email_not_confirmed':
			return 'Falta confirmar tu correo: abre el enlace que te mandó Supabase y vuelve a entrar.';
		case 'user_already_exists':
		case 'email_exists':
			return 'Ya hay una cuenta con ese correo: entra con tu contraseña.';
		case 'weak_password':
			return 'La contraseña es muy débil: usa una más larga.';
		case 'signup_disabled':
		case 'email_provider_disabled':
			return 'Este proyecto no acepta cuentas nuevas.';
		case 'over_request_rate_limit':
		case 'over_email_send_rate_limit':
			return 'Demasiados intentos. Espera un momento y vuelve a probar.';
		case 'validation_failed':
		case 'email_address_invalid':
			return 'Revisa el correo: no parece válido.';
	}
	if (error.name === 'AuthRetryableFetchError') return 'No hay conexión con Supabase. Revisa tu internet.';
	return error.message;
}

/**
 * Estado de la app. Todo se carga en memoria al iniciar; cada cambio se aplica
 * primero aquí (la UI responde al instante) y luego se persiste en el repositorio.
 *
 * Con Supabase configurado (`.env`) los datos viven en la nube y hay que iniciar sesión;
 * si no, todo se guarda solo en este navegador (IndexedDB), como antes.
 */
class AppStore {
	#repo: DataRepository = new IndexedDbRepository();
	#initializing: Promise<void> | null = null;

	/** Dónde se guarda: `cloud` = Supabase; `local` = solo este navegador. */
	readonly storage: 'cloud' | 'local' = supabase ? 'cloud' : 'local';
	status = $state<'loading' | 'signed-out' | 'ready' | 'error'>('loading');
	error = $state<string | null>(null);
	/** Aviso que no es un error (p. ej. «se subieron tus datos»). */
	notice = $state<string | null>(null);
	/** Lo que dice la pantalla de carga. */
	loadingMessage = $state('Cargando…');
	/** Correo de la cuenta de Supabase con la que se entró. */
	account = $state<string | null>(null);

	users = $state<User[]>([]);
	areas = $state<Area[]>([]);
	projects = $state<Project[]>([]);
	tasks = $state<Task[]>([]);
	tags = $state<Tag[]>([]);
	currentUserId = $state<ID | null>(null);
	/** id del dueño (área, proyecto o tarea) → cuántas imágenes tienen sus notas. El base64 se pide al abrirlas. */
	imageCounts = new SvelteMap<ID, number>();

	currentUser = $derived(this.users.find((u) => u.id === this.currentUserId) ?? null);

	sortedProjects = $derived(
		[...this.projects].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
	);

	sortedAreas = $derived(
		[...this.areas].sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt))
	);

	/** areaId → sus proyectos en orden. La clave `null` agrupa los proyectos sin área. */
	#projectsByArea = $derived.by(() => {
		const known = new Set(this.areas.map((a) => a.id));
		const index = new Map<ID | null, Project[]>();
		for (const project of this.sortedProjects) {
			// Un área que ya no existe cuenta como «sin área».
			const key = project.areaId && known.has(project.areaId) ? project.areaId : null;
			const list = index.get(key);
			if (list) list.push(project);
			else index.set(key, [project]);
		}
		return index;
	});

	/** parentId → hijos ordenados. La clave `null` contiene las tareas raíz de todos los proyectos. */
	#children = $derived.by(() => {
		const index = buildChildrenIndex(this.tasks);
		for (const list of index.values()) list.sort(bySortOrder);
		return index;
	});

	#tagsById = $derived(new Map(this.tags.map((t) => [t.id, t])));
	#usersById = $derived(new Map(this.users.map((u) => [u.id, u])));

	#progressByProject = $derived.by(() => {
		const byProject = new Map<ID | null, Task[]>();
		for (const task of this.tasks) {
			const list = byProject.get(task.projectId);
			if (list) list.push(task);
			else byProject.set(task.projectId, [task]);
		}
		return new Map(this.projects.map((p) => [p.id, projectProgress(byProject.get(p.id) ?? [])]));
	});

	/** Avance de cada área (y de «sin área», clave `null`): suma de unidades de sus proyectos. */
	#progressByArea = $derived.by(() => {
		const result = new Map<ID | null, Progress>();
		for (const [areaId, projects] of this.#projectsByArea) {
			result.set(areaId, areaProgress(projects.map((p) => this.progressOfProject(p.id))));
		}
		return result;
	});

	/** Lo que me toca hacer: unidades de trabajo (hojas) asignadas a mí y no completadas. Sin eventos. */
	myOpenWork = $derived(
		this.tasks
			.filter(
				(t) =>
					t.kind === 'task' &&
					t.assigneeId === this.currentUserId &&
					t.status !== 'done' &&
					!hasChildren(t, this.#children)
			)
			.sort(
				(a, b) =>
					(a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') ||
					a.createdAt.localeCompare(b.createdAt)
			)
	);

	/** Eventos de hoy y los próximos 7 días que aún no terminan, en orden. */
	upcomingEvents = $derived.by(() => {
		const today = todayKey();
		const limit = addDays(today, 7);
		return this.tasks
			.filter((t) => t.kind === 'event')
			.map((task) => ({ task, p: placementOf(task) }))
			.filter(({ p }) => p && p.end >= today && p.start <= limit)
			.sort(
				(a, b) =>
					a.p!.start.localeCompare(b.p!.start) ||
					(a.p!.startMin ?? -1) - (b.p!.startMin ?? -1) ||
					a.task.createdAt.localeCompare(b.task.createdAt)
			)
			.map(({ task }) => task);
	});

	// ───────────────────────────── carga ─────────────────────────────

	init(): Promise<void> {
		if (!browser) return Promise.resolve();
		this.#initializing ??= this.#start();
		return this.#initializing;
	}

	async #start() {
		if (!supabase) return this.#load(this.#repo);
		// Sesión cerrada (aquí o en otra pestaña) o vencida sin poder renovarse: a la pantalla de entrada.
		supabase.auth.onAuthStateChange((event) => {
			if (event === 'SIGNED_OUT' && this.status !== 'signed-out') location.reload();
		});
		const { data } = await supabase.auth.getSession();
		if (!data.session) {
			this.status = 'signed-out';
			return;
		}
		this.account = data.session.user.email ?? null;
		await this.#load(new SupabaseRepository(supabase));
	}

	async signIn(email: string, password: string): Promise<AuthResult> {
		if (!supabase) return null;
		const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
		if (error) return { error: authMessage(error) };
		this.account = data.user.email ?? email.trim();
		this.status = 'loading';
		await this.#load(new SupabaseRepository(supabase));
		return null;
	}

	async signUp(email: string, password: string): Promise<AuthResult> {
		if (!supabase) return null;
		const { data, error } = await supabase.auth.signUp({
			email: email.trim(),
			password,
			options: { emailRedirectTo: location.origin }
		});
		if (error) return { error: authMessage(error) };
		// Supabase pide confirmar el correo (lo normal): no hay sesión hasta abrir el enlace.
		if (!data.session) {
			return { info: `Te mandamos un correo a ${email.trim()}. Abre el enlace para confirmar tu cuenta y luego entra.` };
		}
		this.account = data.user?.email ?? email.trim();
		this.status = 'loading';
		await this.#load(new SupabaseRepository(supabase));
		return null;
	}

	/** Cierra la sesión y vuelve a la pantalla de entrada (la página se recarga sin datos en memoria). */
	async signOut() {
		await supabase?.auth.signOut();
		location.reload();
	}

	async #load(repo: DataRepository) {
		this.#repo = repo;
		try {
			let data = await repo.loadAll();
			if (data.users.length === 0) {
				const uploaded = repo instanceof SupabaseRepository && (await this.#uploadLocal(repo));
				if (!uploaded) await seedWorkspace(repo);
				data = await repo.loadAll();
			}
			let currentUserId = await repo.getSetting<ID>(CURRENT_USER_KEY);
			if (!currentUserId || !data.users.some((u) => u.id === currentUserId)) {
				currentUserId = data.users[0].id;
				await repo.setSetting(CURRENT_USER_KEY, currentUserId);
			}
			this.users = data.users;
			this.areas = data.areas ?? [];
			// Proyectos guardados antes de existir las áreas: quedan sin área.
			this.projects = data.projects.map((p) => ({ ...p, areaId: p.areaId ?? null }));
			// Registros guardados antes de existir la fecha de inicio, las horas y los eventos.
			this.tasks = data.tasks.map((t) => ({
				...t,
				kind: t.kind ?? 'task',
				startDate: t.startDate ?? null,
				startTime: t.startTime ?? null,
				endTime: t.endTime ?? null,
				completedAtEdited: t.completedAtEdited ?? false
			}));
			this.tags = data.tags;
			for (const [taskId, count] of Object.entries(data.imageCounts ?? {})) this.imageCounts.set(taskId, count);
			this.currentUserId = currentUserId;
			this.status = 'ready';
			if (repo instanceof SupabaseRepository) void this.#forgetLocal(data.users);
		} catch (error) {
			console.error(error);
			const where = this.storage === 'cloud' ? 'cargar tus datos de Supabase' : 'abrir la base de datos local';
			this.error = `No se pudo ${where}: ${errorMessage(error)}`;
			this.status = 'error';
		}
	}

	/**
	 * Primera vez con una cuenta de Supabase vacía: sube lo que haya en este navegador (IndexedDB)
	 * y, ya subido, lo borra de aquí. Devuelve `false` si aquí no había nada.
	 * Si falla a medias, la cuenta sigue «vacía» (las personas se suben al final), la copia local no
	 * se toca y se reintenta al recargar.
	 */
	async #uploadLocal(repo: SupabaseRepository): Promise<boolean> {
		if (!(await hasLocalDatabase())) return false;
		const local = new IndexedDbRepository();
		const dump = await local.dump();
		if (dump.users.length === 0) {
			await local.destroy();
			return false;
		}
		this.loadingMessage = 'Subiendo a Supabase lo que tenías en este navegador…';
		await repo.importDump(dump, (done, total) => {
			this.loadingMessage = `Subiendo imágenes de tus notas… ${done + 1} de ${total}`;
		});
		await local.destroy();
		const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
		this.notice =
			`Listo: se subieron a Supabase ${count(dump.projects.length, 'proyecto', 'proyectos')} y ` +
			`${count(dump.tasks.length, 'tarea', 'tareas')} de este navegador.`;
		return true;
	}

	/**
	 * Con Supabase la copia de este navegador (IndexedDB) ya no se usa: si ya está en la cuenta
	 * (ver `isUploaded`), se borra. Si tiene algo que nunca se subió, no se toca: borrarlo sería perderlo.
	 */
	async #forgetLocal(cloudUsers: User[]) {
		try {
			if (!(await hasLocalDatabase())) return;
			const local = new IndexedDbRepository();
			const { users } = await local.loadAll();
			if (isUploaded(users, cloudUsers)) {
				await local.destroy();
			} else {
				await local.close();
				console.warn('Este navegador tiene datos de TaskTracker que no están en Supabase: no se borran.');
			}
		} catch (error) {
			console.warn('No se pudo revisar la copia local (IndexedDB):', error);
		}
	}

	async #persist(operation: () => Promise<void>) {
		try {
			await operation();
		} catch (error) {
			console.error(error);
			this.error = `No se pudo guardar el cambio: ${errorMessage(error)}`;
		}
	}

	// ─────────────────────────── consultas ───────────────────────────

	project(id: ID | null | undefined) {
		return this.projects.find((p) => p.id === id);
	}

	area(id: ID | null | undefined) {
		return id ? this.areas.find((a) => a.id === id) : undefined;
	}

	/** Área de un proyecto (o de la tarea que pertenece a ese proyecto). */
	areaOfProject(projectId: ID | null | undefined) {
		return this.area(this.project(projectId)?.areaId);
	}

	/** Proyectos de un área en orden; `null` = los que no tienen área. */
	projectsOf(areaId: ID | null): Project[] {
		return this.#projectsByArea.get(areaId) ?? [];
	}

	progressOfArea(areaId: ID | null): Progress {
		return this.#progressByArea.get(areaId) ?? EMPTY_PROGRESS;
	}

	/** Cuántos proyectos tiene el área y cuántos están completos (con trabajo y todo cerrado). */
	areaStats(areaId: ID | null) {
		const projects = this.projectsOf(areaId);
		const completed = projects.filter((p) => isComplete(this.progressOfProject(p.id))).length;
		return { projects: projects.length, completed };
	}

	task(id: ID | null | undefined) {
		return this.tasks.find((t) => t.id === id);
	}

	user(id: ID | null | undefined) {
		return id ? this.#usersById.get(id) : undefined;
	}

	tagsOf(task: Task): Tag[] {
		return task.tagIds.map((id) => this.#tagsById.get(id)).filter((t): t is Tag => !!t);
	}

	/** Tareas y eventos raíz de un proyecto (`null` = personales), en el orden de la tabla. */
	rootTasks(projectId: ID | null): Task[] {
		return (this.#children.get(null) ?? []).filter((t) => t.projectId === projectId);
	}

	subtasks(taskId: ID): readonly Task[] {
		return this.#children.get(taskId) ?? [];
	}

	hasSubtasks(task: Task): boolean {
		return hasChildren(task, this.#children);
	}

	statusOf(task: Task): TaskStatus {
		return effectiveStatus(task, this.#children);
	}

	progressOfTask(task: Task): Progress {
		return taskProgress(task, this.#children);
	}

	progressOfProject(projectId: ID): Progress {
		return this.#progressByProject.get(projectId) ?? EMPTY_PROGRESS;
	}

	/** Todas las tareas del proyecto en el orden de la tabla: tarea, sus subtareas, siguiente tarea… */
	projectTasks(projectId: ID | null): Task[] {
		return this.rootTasks(projectId).flatMap((root) => [root, ...this.subtasks(root.id)]);
	}

	/** Lo que muestra un calendario: el de un proyecto, o todo (proyectos + personales) si es `null`. */
	calendarItems(projectId: ID | null): Task[] {
		return projectId === null ? this.tasks : this.projectTasks(projectId);
	}

	/** Tareas y eventos de todos los proyectos de un área, proyecto por proyecto. Sin personales. */
	areaTasks(areaId: ID): Task[] {
		return this.projectsOf(areaId).flatMap((p) => this.projectTasks(p.id));
	}

	/** Tareas raíz de todos los proyectos de un área, proyecto por proyecto. */
	areaRootTasks(areaId: ID): Task[] {
		return this.projectsOf(areaId).flatMap((p) => this.rootTasks(p.id));
	}

	/** Unidades de trabajo de todos los proyectos de un área (lo que suma a su %). */
	areaWorkUnits(areaId: ID): Task[] {
		return this.projectsOf(areaId).flatMap((p) => this.workUnits(p.id));
	}

	/** Unidades de trabajo (lo que suma al %): subtareas y tareas sin subtareas. Sin eventos. */
	workUnits(projectId: ID): Task[] {
		return this.rootTasks(projectId)
			.filter(isWork)
			.flatMap((root) => leafUnits(root, this.#children));
	}

	countTasks(projectId: ID) {
		let tasks = 0;
		let subtasks = 0;
		let events = 0;
		for (const t of this.tasks) {
			if (t.projectId !== projectId) continue;
			if (t.kind === 'event') events++;
			else if (t.parentId) subtasks++;
			else tasks++;
		}
		return { tasks, subtasks, events };
	}

	/** Solo una tarea raíz sin subtareas puede volverse evento. */
	canBeEvent(task: Task): boolean {
		return !task.parentId && !this.hasSubtasks(task);
	}

	// ───────────────────────────── áreas ──────────────────────────────

	async createArea(name = ''): Promise<Area> {
		const ts = now();
		const used = new Set(this.areas.map((a) => a.color));
		const color = AREA_COLORS.find((c) => !used.has(c)) ?? AREA_COLORS[this.areas.length % AREA_COLORS.length];
		const area: Area = {
			id: newId(),
			name,
			description: '',
			color,
			sortOrder: (this.sortedAreas.at(-1)?.sortOrder ?? 0) + 1,
			createdAt: ts,
			updatedAt: ts
		};
		this.areas.push(area);
		await this.#persist(() => this.#repo.saveArea(area));
		return area;
	}

	async updateArea(id: ID, patch: Partial<Pick<Area, 'name' | 'description' | 'color'>>) {
		const area = this.area(id);
		if (!area) return;
		Object.assign(area, patch, { updatedAt: now() });
		await this.#persist(() => this.#repo.saveArea($state.snapshot(area)));
	}

	/** Borra el área; sus proyectos (y sus tareas) se conservan y quedan sin área. */
	async deleteArea(id: ID) {
		for (const project of this.projects) {
			if (project.areaId === id) project.areaId = null;
		}
		this.areas = this.areas.filter((a) => a.id !== id);
		this.imageCounts.delete(id);
		await this.#persist(() => this.#repo.deleteArea(id));
	}

	// ─────────────────────────── proyectos ───────────────────────────

	async createProject(name = '', areaId: ID | null = null): Promise<Project> {
		const ts = now();
		const project: Project = {
			id: newId(),
			areaId: this.area(areaId) ? areaId : null,
			name,
			description: '',
			ownerId: this.currentUserId!,
			createdAt: ts,
			updatedAt: ts
		};
		this.projects.push(project);
		await this.#persist(() => this.#repo.saveProject(project));
		return project;
	}

	/** `areaId` mueve el proyecto (con todo su trabajo) a otra área, o a «sin área» con `null`. */
	async updateProject(id: ID, patch: Partial<Pick<Project, 'name' | 'description' | 'areaId'>>) {
		const project = this.project(id);
		if (!project) return;
		Object.assign(project, patch, { updatedAt: now() });
		await this.#persist(() => this.#repo.saveProject($state.snapshot(project)));
	}

	async deleteProject(id: ID) {
		for (const task of this.tasks) if (task.projectId === id) this.imageCounts.delete(task.id);
		this.imageCounts.delete(id);
		this.tasks = this.tasks.filter((t) => t.projectId !== id);
		this.projects = this.projects.filter((p) => p.id !== id);
		await this.#persist(() => this.#repo.deleteProject(id));
	}

	// ──────────────────────────── tareas ─────────────────────────────

	async createTask(
		projectId: ID | null,
		parentId: ID | null = null,
		title = '',
		init: TaskInit = {}
	): Promise<Task> {
		const parent = this.task(parentId);
		if (parent?.kind === 'event') throw new Error('Un evento no puede tener subtareas');
		const siblings = parentId ? this.subtasks(parentId) : this.rootTasks(projectId);
		const ts = now();
		const status = init.status ?? 'pending';
		const task: Task = {
			id: newId(),
			projectId,
			parentId,
			kind: parentId ? 'task' : (init.kind ?? 'task'),
			title,
			description: '',
			status,
			tagIds: [],
			assigneeId: parent?.assigneeId ?? this.currentUserId,
			...normalizeWhen({
				startDate: init.startDate ?? null,
				dueDate: init.dueDate ?? null,
				startTime: init.startTime ?? null,
				endTime: init.endTime ?? null
			}),
			sortOrder: (siblings.at(-1)?.sortOrder ?? 0) + 1,
			createdById: this.currentUserId!,
			createdAt: ts,
			updatedAt: ts,
			completedAt: status === 'done' ? ts : null,
			completedAtEdited: false
		};
		this.tasks.push(task);
		// Una subtarea nueva (pendiente) cambia el estado del padre.
		const changed = this.#syncAncestors(parentId);
		await this.#persist(() => this.#repo.saveTasks([task, ...changed]));
		return task;
	}

	async updateTask(id: ID, patch: TaskPatch) {
		const task = this.task(id);
		if (!task) return;
		Object.assign(task, patch, { updatedAt: now() });
		// Fechas y horas siempre coherentes (inicio ≤ fin, horas en pareja…).
		if (WHEN_FIELDS.some((field) => field in patch)) Object.assign(task, normalizeWhen(task));
		await this.#persist(() => this.#repo.saveTasks([$state.snapshot(task)]));
	}

	/**
	 * Tarea ↔ evento. Un evento no tiene estado ni subtareas y no cuenta para el avance.
	 * Si un evento no tiene fecha, queda hoy a la siguiente hora.
	 */
	async setKind(id: ID, kind: ItemKind) {
		const task = this.task(id);
		if (!task || task.kind === kind) return;
		if (kind === 'event' && !this.canBeEvent(task)) return;
		task.kind = kind;
		task.updatedAt = now();
		if (kind === 'event' && !task.startDate && !task.dueDate) Object.assign(task, newEventWhen());
		await this.#persist(() => this.#repo.saveTasks([$state.snapshot(task)]));
	}

	/** Mueve una tarea (con sus subtareas) o un evento a otro proyecto, o a personal (`null`). */
	async moveToProject(id: ID, projectId: ID | null) {
		const task = this.task(id);
		if (!task || task.parentId || task.projectId === projectId) return;
		const moved = [task, ...this.#descendantIds(id).map((d) => this.task(d)!)];
		task.sortOrder = (this.rootTasks(projectId).at(-1)?.sortOrder ?? 0) + 1;
		for (const t of moved) {
			t.projectId = projectId;
			t.updatedAt = now();
		}
		await this.#persist(() => this.#repo.saveTasks(moved.map((t) => $state.snapshot(t))));
	}

	/** Cambia el estado de una tarea SIN subtareas (las que tienen subtareas se calculan solas). */
	async setStatus(id: ID, status: TaskStatus) {
		const task = this.task(id);
		if (!task || task.kind === 'event' || this.hasSubtasks(task) || task.status === status) return;
		this.#applyStatus(task, status);
		const changed = this.#syncAncestors(task.parentId);
		await this.#persist(() => this.#repo.saveTasks([$state.snapshot(task), ...changed]));
	}

	/**
	 * Checkbox:
	 *  - Tarea sin subtareas: alterna Completada ↔ Pendiente.
	 *  - Tarea con subtareas: completa todas sus subtareas (o las reabre si ya estaban todas cerradas).
	 */
	async toggleDone(id: ID) {
		const task = this.task(id);
		if (!task || task.kind === 'event') return;
		if (!this.hasSubtasks(task)) {
			await this.setStatus(id, task.status === 'done' ? 'pending' : 'done');
			return;
		}
		await this.#setLeavesStatus(task, this.statusOf(task) === 'done' ? 'pending' : 'done');
	}

	/**
	 * Mover a una columna del Kanban.
	 *  - Sin subtareas: cambia su estado.
	 *  - Con subtareas: «Completada» cierra todas, «Pendiente» las reabre todas.
	 *    «En progreso» no se puede forzar: depende de qué subtareas estén cerradas.
	 * Devuelve `false` si el movimiento no está permitido.
	 */
	async moveToStatus(id: ID, status: TaskStatus): Promise<boolean> {
		const task = this.task(id);
		if (!task) return false;
		if (!this.hasSubtasks(task)) {
			await this.setStatus(id, status);
			return true;
		}
		if (status === 'in_progress') return false;
		await this.#setLeavesStatus(task, status);
		return true;
	}

	canMoveToStatus(task: Task, status: TaskStatus): boolean {
		return !this.hasSubtasks(task) || status !== 'in_progress';
	}

	async #setLeavesStatus(task: Task, target: TaskStatus) {
		const units = leafUnits(task, this.#children).filter((u) => u.status !== target);
		for (const unit of units) this.#applyStatus(unit, target);
		const changed = this.#syncAncestors(task.id);
		await this.#persist(() =>
			this.#repo.saveTasks([...units.map((u) => $state.snapshot(u)), ...changed])
		);
	}

	async deleteTask(id: ID) {
		const task = this.task(id);
		if (!task) return;
		const doomed = new Set([id, ...this.#descendantIds(id)]);
		for (const taskId of doomed) this.imageCounts.delete(taskId);
		this.tasks = this.tasks.filter((t) => !doomed.has(t.id));
		// Al borrar una subtarea, el estado del padre puede cambiar (p. ej. quedaban solo completadas).
		const changed = this.#syncAncestors(task.parentId);
		await this.#persist(async () => {
			await this.#repo.deleteTask(id);
			if (changed.length > 0) await this.#repo.saveTasks(changed);
		});
	}

	#descendantIds(id: ID): ID[] {
		return (this.#children.get(id) ?? []).flatMap((c) => [c.id, ...this.#descendantIds(c.id)]);
	}

	/** Cambiar de estado registra (o borra) la fecha de cierre automática. */
	#applyStatus(task: Task, status: TaskStatus) {
		const closing = status === 'done' && task.status !== 'done';
		task.status = status;
		if (status !== 'done') task.completedAt = null;
		else if (closing || !task.completedAt) task.completedAt = now();
		if (closing || status !== 'done') task.completedAtEdited = false;
		task.updatedAt = now();
	}

	/**
	 * Recalcula y guarda el estado de los padres a partir de sus subtareas, y su fecha de cierre
	 * (la de su última subtarea cerrada). Esto es justo lo que Notion no hace: cerrar subtareas
	 * cierra la tarea principal.
	 */
	#syncAncestors(startId: ID | null): Task[] {
		const changed: Task[] = [];
		let id = startId;
		while (id) {
			const task = this.task(id);
			if (!task) break;
			const status = effectiveStatus(task, this.#children);
			const completedAt =
				status === 'done'
					? (parentCompletedAt(leafUnits(task, this.#children)) ?? task.completedAt ?? now())
					: null;
			if (status !== task.status || completedAt !== task.completedAt) {
				task.status = status;
				task.completedAt = completedAt;
				task.completedAtEdited = false;
				task.updatedAt = now();
				changed.push($state.snapshot(task));
			}
			id = task.parentId;
		}
		return changed;
	}

	/** ¿Se puede corregir a mano su fecha de cierre? Solo tareas completadas sin subtareas. */
	canEditCompletedAt(task: Task): boolean {
		return task.kind === 'task' && task.status === 'done' && !this.hasSubtasks(task);
	}

	/**
	 * Corrige la fecha de cierre (p. ej. la terminaste antes de marcarla) y recalcula la del padre.
	 * Devuelve un mensaje si no se puede; `null` si se guardó.
	 */
	async setCompletedAt(id: ID, iso: string): Promise<string | null> {
		const task = this.task(id);
		if (!task || !this.canEditCompletedAt(task)) return 'Solo se corrige en tareas completadas sin subtareas.';
		const error = completedAtError(iso, task);
		if (error) return error;
		task.completedAt = new Date(iso).toISOString();
		task.completedAtEdited = true;
		task.updatedAt = now();
		const changed = this.#syncAncestors(task.parentId);
		await this.#persist(() => this.#repo.saveTasks([$state.snapshot(task), ...changed]));
		return null;
	}

	// ───────────────────────── notas e imágenes ──────────────────────

	/** ¿Sigue existiendo el área, proyecto o tarea? */
	ownerExists(owner: NoteOwner): boolean {
		if (owner.type === 'task') return !!this.task(owner.id);
		if (owner.type === 'project') return !!this.project(owner.id);
		return !!this.area(owner.id);
	}

	/**
	 * Documento de las notas para abrirlo en el editor. Si aún no tiene, lo arma con lo de antes
	 * (la descripción de la tarea y las imágenes de su galería) para no perder nada.
	 * Lanza el error si no se pudo leer: así el editor no arranca vacío y no se borra nada.
	 */
	async openNote(owner: NoteOwner): Promise<NoteDoc> {
		const note = await this.#repo.getNote(owner.id);
		if (note) return note.content;
		const images = (await this.#repo.listImages(owner.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
		const description = owner.type === 'task' ? (this.task(owner.id)?.description ?? '') : '';
		return initialDoc(description, images);
	}

	/** Guarda las notas. En una tarea, su texto también queda como `description`. */
	async saveNote(owner: NoteOwner, content: NoteDoc) {
		if (!this.ownerExists(owner)) return; // se borró mientras se editaba
		const ts = now();
		const note: Note = {
			ownerId: owner.id,
			ownerType: owner.type,
			content,
			text: plainText(content),
			updatedById: this.currentUserId!,
			updatedAt: ts
		};
		const task = owner.type === 'task' ? this.task(owner.id) : undefined;
		const descriptionChanged = !!task && task.description !== note.text;
		if (task && descriptionChanged) Object.assign(task, { description: note.text, updatedAt: ts });
		await this.#persist(async () => {
			await this.#repo.saveNote(note);
			if (task && descriptionChanged) await this.#repo.saveTasks([$state.snapshot(task)]);
		});
	}

	imageCount(ownerId: ID): number {
		return this.imageCounts.get(ownerId) ?? 0;
	}

	/** Una imagen con su contenido en base64 (`undefined` si ya no existe). */
	async getImage(id: ID): Promise<NoteImage | undefined> {
		try {
			return await this.#repo.getImage(id);
		} catch (error) {
			console.error(error);
			return undefined;
		}
	}

	/**
	 * Procesa (reduce/convierte si hace falta), pasa a base64 y guarda las imágenes una por una.
	 * Devuelve las que se guardaron y un mensaje por cada una que no se pudo.
	 */
	async addImages(
		owner: NoteOwner,
		files: readonly File[],
		onSaved?: (image: NoteImage) => void
	): Promise<{ added: NoteImage[]; errors: string[] }> {
		const added: NoteImage[] = [];
		const errors: string[] = [];
		for (const file of files) {
			if (!this.ownerExists(owner)) break; // se borró mientras tanto
			try {
				const prepared = await prepareImage(file);
				const image: NoteImage = {
					...prepared,
					id: newId(),
					ownerType: owner.type,
					ownerId: owner.id,
					createdById: this.currentUserId!,
					createdAt: now()
				};
				await this.#repo.saveImage(image);
				this.imageCounts.set(owner.id, this.imageCount(owner.id) + 1);
				added.push(image);
				onSaved?.(image);
			} catch (error) {
				console.error(error);
				errors.push(errorMessage(error));
			}
		}
		return { added, errors };
	}

	/**
	 * Borra las imágenes del dueño que ya no están en sus notas (se quitaron del documento).
	 * Se llama al cerrar el editor, cuando ya no hay «deshacer» que las pueda traer de vuelta.
	 * Devuelve los ids borrados.
	 */
	async collectImages(owner: NoteOwner, doc: NoteDoc, alsoKeep: Iterable<ID> = []): Promise<ID[]> {
		try {
			const owned = await this.#repo.imageIdsOf(owner.id);
			const doomed = orphanImages(owned, doc, alsoKeep);
			if (doomed.length > 0) await this.#repo.deleteImages(doomed);
			const count = owned.length - doomed.length;
			if (count > 0) this.imageCounts.set(owner.id, count);
			else this.imageCounts.delete(owner.id);
			return doomed;
		} catch (error) {
			console.error(error);
			return [];
		}
	}

	// ─────────────────────────── etiquetas ───────────────────────────

	findTagByName(name: string) {
		const key = name.trim().toLowerCase();
		return this.tags.find((t) => t.name.toLowerCase() === key);
	}

	async createTag(name: string): Promise<Tag> {
		const existing = this.findTagByName(name);
		if (existing) return existing;
		const used = new Set(this.tags.map((t) => t.color));
		const color =
			TAG_COLORS.find((c) => c !== 'gray' && !used.has(c)) ??
			TAG_COLORS[this.tags.length % TAG_COLORS.length];
		const tag: Tag = { id: newId(), name: name.trim(), color, createdAt: now() };
		this.tags.push(tag);
		await this.#persist(() => this.#repo.saveTag(tag));
		return tag;
	}

	async deleteTag(id: ID) {
		this.tags = this.tags.filter((t) => t.id !== id);
		for (const task of this.tasks) {
			if (task.tagIds.includes(id)) task.tagIds = task.tagIds.filter((t) => t !== id);
		}
		await this.#persist(() => this.#repo.deleteTag(id));
	}

	async toggleTaskTag(taskId: ID, tagId: ID) {
		const task = this.task(taskId);
		if (!task) return;
		const tagIds = task.tagIds.includes(tagId)
			? task.tagIds.filter((t) => t !== tagId)
			: [...task.tagIds, tagId];
		await this.updateTask(taskId, { tagIds });
	}

	// ──────────────────────────── usuarios ───────────────────────────

	async createUser(name: string): Promise<User> {
		const user: User = { id: newId(), name: name.trim(), email: null, createdAt: now() };
		this.users.push(user);
		await this.#persist(() => this.#repo.saveUser(user));
		return user;
	}

	async updateUser(id: ID, patch: Partial<Pick<User, 'name' | 'email'>>) {
		const user = this.user(id);
		if (!user) return;
		Object.assign(user, patch);
		await this.#persist(() => this.#repo.saveUser($state.snapshot(user)));
	}
}

export const store = new AppStore();
