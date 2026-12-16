import { browser } from '$app/env';
import { IndexedDbRepository } from '#lib/data/indexeddb.ts';
import type { DataRepository } from '#lib/data/repository.ts';
import { CURRENT_USER_KEY, seedWorkspace } from '#lib/data/seed.ts';
import { addDays, todayKey } from '#lib/utils/dates.ts';
import {
	buildChildrenIndex,
	effectiveStatus,
	hasChildren,
	isWork,
	leafUnits,
	projectProgress,
	taskProgress,
	type Progress
} from '#lib/domain/progress.ts';
import {
	DEFAULT_DURATION,
	fromMinutes,
	nextHour,
	normalizeWhen,
	placementOf
} from '#lib/domain/schedule.ts';
import {
	TAG_COLORS,
	type ID,
	type ItemKind,
	type Project,
	type Tag,
	type Task,
	type TaskStatus,
	type User
} from '#lib/domain/types.ts';

const now = () => new Date().toISOString();
const newId = () => crypto.randomUUID();
const EMPTY_PROGRESS: Progress = { done: 0, total: 0, percent: 0 };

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

/**
 * Estado de la app. Todo se carga en memoria al iniciar; cada cambio se aplica
 * primero aquí (la UI responde al instante) y luego se persiste en el repositorio.
 */
class AppStore {
	#repo: DataRepository = new IndexedDbRepository();
	#initializing: Promise<void> | null = null;

	status = $state<'loading' | 'ready' | 'error'>('loading');
	error = $state<string | null>(null);

	users = $state<User[]>([]);
	projects = $state<Project[]>([]);
	tasks = $state<Task[]>([]);
	tags = $state<Tag[]>([]);
	currentUserId = $state<ID | null>(null);

	currentUser = $derived(this.users.find((u) => u.id === this.currentUserId) ?? null);

	sortedProjects = $derived(
		[...this.projects].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
	);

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
		this.#initializing ??= this.#load();
		return this.#initializing;
	}

	async #load() {
		try {
			let data = await this.#repo.loadAll();
			if (data.users.length === 0) {
				await seedWorkspace(this.#repo);
				data = await this.#repo.loadAll();
			}
			let currentUserId = await this.#repo.getSetting<ID>(CURRENT_USER_KEY);
			if (!currentUserId || !data.users.some((u) => u.id === currentUserId)) {
				currentUserId = data.users[0].id;
				await this.#repo.setSetting(CURRENT_USER_KEY, currentUserId);
			}
			this.users = data.users;
			this.projects = data.projects;
			// Registros guardados antes de existir la fecha de inicio, las horas y los eventos.
			this.tasks = data.tasks.map((t) => ({
				...t,
				kind: t.kind ?? 'task',
				startDate: t.startDate ?? null,
				startTime: t.startTime ?? null,
				endTime: t.endTime ?? null
			}));
			this.tags = data.tags;
			this.currentUserId = currentUserId;
			this.status = 'ready';
		} catch (error) {
			console.error(error);
			this.error = `No se pudo abrir la base de datos local: ${errorMessage(error)}`;
			this.status = 'error';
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

	// ─────────────────────────── proyectos ───────────────────────────

	async createProject(name = ''): Promise<Project> {
		const ts = now();
		const project: Project = {
			id: newId(),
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

	async updateProject(id: ID, patch: Partial<Pick<Project, 'name' | 'description'>>) {
		const project = this.project(id);
		if (!project) return;
		Object.assign(project, patch, { updatedAt: now() });
		await this.#persist(() => this.#repo.saveProject($state.snapshot(project)));
	}

	async deleteProject(id: ID) {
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
			completedAt: status === 'done' ? ts : null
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

	#applyStatus(task: Task, status: TaskStatus) {
		task.status = status;
		task.completedAt = status === 'done' ? (task.completedAt ?? now()) : null;
		task.updatedAt = now();
	}

	/**
	 * Recalcula y guarda el estado de los padres a partir de sus subtareas.
	 * Esto es justo lo que Notion no hace: cerrar subtareas cierra la tarea principal.
	 */
	#syncAncestors(startId: ID | null): Task[] {
		const changed: Task[] = [];
		let id = startId;
		while (id) {
			const task = this.task(id);
			if (!task) break;
			const status = effectiveStatus(task, this.#children);
			if (status !== task.status) {
				this.#applyStatus(task, status);
				changed.push($state.snapshot(task));
			}
			id = task.parentId;
		}
		return changed;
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
