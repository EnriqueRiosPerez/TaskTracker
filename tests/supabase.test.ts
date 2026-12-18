/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { isUploaded, parentsFirst, prepareImport, type WorkspaceDump } from '../src/lib/data/migrate.ts';
import {
	areaFromRow,
	areaToRow,
	imageFromRow,
	imageToRow,
	isoFromDb,
	noteFromRow,
	noteToRow,
	projectFromRow,
	projectToRow,
	tagFromRow,
	tagToRow,
	taskFromRow,
	taskToRow,
	userFromRow,
	userToRow
} from '../src/lib/data/supabaseRows.ts';
import type { Area, Note, NoteImage, Project, Tag, Task, User } from '../src/lib/domain/types.ts';

const TS = '2026-12-18T10:00:00.000Z';

const task = (over: Partial<Task> = {}): Task => ({
	id: 't1',
	projectId: 'p1',
	parentId: null,
	kind: 'task',
	title: 'Generar backend',
	description: '',
	status: 'done',
	tagIds: ['g1'],
	assigneeId: 'u1',
	startDate: '2026-12-07',
	dueDate: '2026-12-10',
	startTime: '09:00',
	endTime: '10:30',
	sortOrder: 1,
	createdById: 'u1',
	createdAt: TS,
	updatedAt: TS,
	completedAt: '2026-12-16T18:32:42.093Z',
	completedAtEdited: true,
	...over
});

/** Lo que devolvería Postgres al leer la fila guardada: fechas y horas en su propio formato. */
function asPostgres(row: Record<string, unknown>): Record<string, unknown> {
	const out: Record<string, unknown> = { account_id: 'cuenta-1', ...row };
	for (const key of ['created_at', 'updated_at', 'completed_at']) {
		if (typeof out[key] === 'string') out[key] = (out[key] as string).replace('.000Z', '+00:00').replace('Z', '+00:00');
	}
	for (const key of ['start_time', 'end_time']) {
		if (typeof out[key] === 'string') out[key] = `${out[key]}:00`;
	}
	return out;
}

describe('filas de Supabase', () => {
	test('timestamptz de Postgres vuelve al formato de la app', () => {
		expect(isoFromDb('2026-12-18T10:00:00+00:00')).toBe('2026-12-18T10:00:00.000Z');
		expect(isoFromDb('2026-12-18T10:00:00.5+00:00')).toBe('2026-12-18T10:00:00.500Z');
		expect(isoFromDb('2026-12-18T04:00:00-06:00')).toBe('2026-12-18T10:00:00.000Z');
	});

	test('una tarea va y vuelve igual (horas «10:30:00» → «10:30»)', () => {
		const original = task();
		const row = taskToRow(original);
		expect(row).not.toHaveProperty('account_id'); // lo pone Postgres con la sesión
		expect(row.tag_ids).toEqual(['g1']);
		expect(taskFromRow(asPostgres(row))).toEqual(original);
	});

	test('una tarea vieja de IndexedDB (sin campos nuevos) se manda con sus valores por omisión', () => {
		const old = task() as Partial<Task>;
		delete old.kind;
		delete old.startDate;
		delete old.startTime;
		delete old.endTime;
		delete old.completedAtEdited;
		const row = taskToRow(old as Task);
		expect(row.kind).toBe('task');
		expect(row.start_date).toBeNull();
		expect(row.start_time).toBeNull();
		expect(row.end_time).toBeNull();
		expect(row.completed_at_edited).toBe(false);
	});

	test('un evento de todo el día y abierto', () => {
		const event = task({ kind: 'event', status: 'pending', startTime: null, endTime: null, completedAt: null, completedAtEdited: false });
		expect(taskFromRow(asPostgres(taskToRow(event)))).toEqual(event);
	});

	test('usuarios, áreas, proyectos y etiquetas van y vuelven igual', () => {
		const user: User = { id: 'u1', name: 'Enrique', email: null, createdAt: TS };
		const area: Area = { id: 'a1', name: 'Trabajo', description: 'x', color: 'green', sortOrder: 2, createdAt: TS, updatedAt: TS };
		const project: Project = { id: 'p1', areaId: null, name: 'P', description: '', ownerId: 'u1', createdAt: TS, updatedAt: TS };
		const tag: Tag = { id: 'g1', name: 'backend', color: 'blue', createdAt: TS };
		expect(userFromRow(asPostgres(userToRow(user)))).toEqual(user);
		expect(areaFromRow(asPostgres(areaToRow(area)))).toEqual(area);
		expect(projectFromRow(asPostgres(projectToRow(project)))).toEqual(project);
		expect(tagFromRow(asPostgres(tagToRow(tag)))).toEqual(tag);
	});

	test('notas e imágenes van y vuelven igual', () => {
		const note: Note = {
			ownerId: 't1',
			ownerType: 'task',
			content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hola' }] }] },
			text: 'Hola',
			updatedById: 'u1',
			updatedAt: TS
		};
		const image: NoteImage = {
			id: 'i1',
			ownerType: 'area',
			ownerId: 'a1',
			name: 'captura.png',
			mimeType: 'image/png',
			size: 1234,
			width: 640,
			height: 480,
			data: 'iVBORw0KGgo=',
			createdById: 'u1',
			createdAt: TS
		};
		expect(noteFromRow(asPostgres(noteToRow(note)))).toEqual(note);
		expect(imageFromRow(asPostgres(imageToRow(image)))).toEqual(image);
	});
});

const dump = (over: Partial<WorkspaceDump> = {}): WorkspaceDump => ({
	users: [{ id: 'u1', name: 'Usuario', email: null, createdAt: TS }],
	areas: [{ id: 'a1', name: 'Área', description: '', color: 'blue', sortOrder: 1, createdAt: TS, updatedAt: TS }],
	projects: [],
	tasks: [],
	tags: [],
	notes: [],
	images: [],
	settings: [{ key: 'currentUserId', value: 'u1' }],
	...over
});

const project = (id: string, areaId: string | null): Project => ({
	id,
	areaId,
	name: id,
	description: '',
	ownerId: 'u1',
	createdAt: TS,
	updatedAt: TS
});

describe('subir lo de IndexedDB a Supabase', () => {
	test('las subtareas van después de su tarea padre, aunque estén antes', () => {
		const tasks = [
			task({ id: 'nieta', parentId: 'hija' }),
			task({ id: 'hija', parentId: 'raiz' }),
			task({ id: 'suelta' }),
			task({ id: 'raiz' })
		];
		const order = parentsFirst(tasks).map((t) => t.id);
		expect(order.indexOf('raiz')).toBeLessThan(order.indexOf('hija'));
		expect(order.indexOf('hija')).toBeLessThan(order.indexOf('nieta'));
		expect(order).toHaveLength(4);
	});

	test('un ciclo (no debería haber) se corta sin perder tareas', () => {
		const order = parentsFirst([task({ id: 'a', parentId: 'b' }), task({ id: 'b', parentId: 'a' })]);
		expect(order.map((t) => t.id).sort()).toEqual(['a', 'b']);
		expect(order[0].parentId).toBeNull();
		expect(order[1].parentId).toBe(order[0].id);
	});

	test('referencias a cosas que ya no existen se sueltan; nada se pierde', () => {
		const prepared = prepareImport(
			dump({
				projects: [project('p1', 'a1'), project('p2', 'area-borrada')],
				tasks: [
					task({ id: 't1', projectId: 'p1' }),
					task({ id: 't2', projectId: 'proyecto-borrado' }),
					task({ id: 't3', projectId: 'p1', parentId: 'tarea-borrada' })
				]
			})
		);
		expect(prepared.projects.map((p) => p.areaId)).toEqual(['a1', null]);
		const byId = new Map(prepared.tasks.map((t) => [t.id, t]));
		expect(byId.get('t1')?.projectId).toBe('p1');
		expect(byId.get('t2')?.projectId).toBeNull(); // queda personal
		expect(byId.get('t3')?.parentId).toBeNull();
		expect(prepared.tasks).toHaveLength(3);
	});

	test('la copia local se da por subida solo si todas sus personas están en la cuenta', () => {
		const cloud = [{ id: 'u-enrique' }];
		expect(isUploaded([{ id: 'u-enrique' }], cloud)).toBe(true); // la de 5050: ya se subió
		expect(isUploaded([{ id: 'u-otro-navegador' }], cloud)).toBe(false); // la de 5174: nunca se subió
		expect(isUploaded([], cloud)).toBe(true); // vacía: nada que perder
	});

	test('las notas e imágenes de algo borrado no se suben', () => {
		const note = (ownerId: string): Note => ({
			ownerId,
			ownerType: 'area',
			content: { type: 'doc' },
			text: '',
			updatedById: 'u1',
			updatedAt: TS
		});
		const prepared = prepareImport(dump({ notes: [note('a1'), note('ya-no-existe')] }));
		expect(prepared.notes.map((n) => n.ownerId)).toEqual(['a1']);
		expect(prepared.users).toHaveLength(1);
		expect(prepared.settings).toEqual([{ key: 'currentUserId', value: 'u1' }]);
	});
});
