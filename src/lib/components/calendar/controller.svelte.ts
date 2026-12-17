/**
 * Arrastrar en el calendario (estilo Google Calendar), compartido por las vistas Mes y Semana.
 *
 * Las vistas registran "zonas" (filas de días, rejilla de horas, lista «Sin fecha») con
 * `{@attach ctl.zone(...)}`; el controlador averigua bajo qué día/hora está el cursor,
 * calcula la vista previa mientras se arrastra y guarda el resultado al soltar.
 */
import {
	DEFAULT_DURATION,
	DAY_MINUTES,
	SNAP,
	fromMinutes,
	moveToDay,
	moveToTime,
	actualPlacement,
	ongoingPlacement,
	placementOf,
	snapDown,
	snapNearest,
	toWhen,
	type Actual,
	type Placement
} from '#lib/domain/schedule.ts';
import type { ID, ItemKind, Task } from '#lib/domain/types.ts';
import { store, type TaskInit } from '#lib/stores/app.svelte.ts';
import { ui } from '#lib/stores/ui.svelte.ts';
import { addDays, diffDays, todayKey } from '#lib/utils/dates.ts';

/** Una fila de 7 días (semana del mes, o la fila «Todo el día» de la vista Semana). */
interface DaysZone {
	kind: 'days';
	keys: readonly string[];
	/** Vista Mes: mover conserva la hora. Fila «Todo el día»: lo vuelve de todo el día. */
	keepTime: boolean;
}
/** Columnas de horas de la vista Semana (las 24 h; se recorta a su contenedor `[data-scroll-clip]`). */
interface TimeZone {
	kind: 'time';
	keys: readonly string[];
}
interface UndatedZone {
	kind: 'undated';
}
export type ZoneConfig = DaysZone | TimeZone | UndatedZone;
type Zone = ZoneConfig & { el: HTMLElement };

type Target =
	| { kind: 'days'; key: string; keepTime: boolean }
	| { kind: 'time'; key: string; minutes: number }
	| { kind: 'undated' };

/** De dónde se arrastra: el calendario, la lista «Sin fecha» o la lista «Pendientes». */
type Source = 'days' | 'time' | 'undated' | 'pending';

type Interaction =
	| {
			kind: 'move';
			id: ID;
			from: Source;
			origin: Placement | null;
			/** En curso: mover cambia cuándo empezó y el final sigue en hoy. */
			ongoing: boolean;
			/** Qué día / cuántos minutos después del inicio se agarró: se conserva bajo el cursor. */
			grabDays: number;
			grabMinutes: number;
			target: Target | null;
			moved: boolean;
			x: number;
			y: number;
	  }
	| {
			kind: 'resize-days';
			id: ID;
			edge: 'start' | 'end';
			origin: Placement;
			start: string;
			end: string;
			/** En curso: el borde inicial solo cambia el inicio; el final le pone fecha de fin. */
			ongoing: boolean;
	  }
	| { kind: 'resize-time'; id: ID; origin: Placement; endMin: number }
	| { kind: 'select-days'; anchor: string; current: string }
	| { kind: 'select-time'; day: string; anchor: number; current: number; moved: boolean; closeOnly: boolean };

const inside = (r: DOMRect, x: number, y: number) =>
	x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
const columnAt = (r: DOMRect, x: number, count: number) =>
	Math.min(count - 1, Math.max(0, Math.floor(((x - r.left) / r.width) * count)));
const ordered = <T>(a: T, b: T): [T, T] => (a <= b ? [a, b] : [b, a]);

export interface CalendarOptions {
	/** Proyecto donde se crean los elementos nuevos (`null` = personales). */
	projectId: () => ID | null;
	/** Qué se crea al seleccionar días (en la rejilla de horas siempre es un evento). */
	dayKind: () => ItemKind;
}

export class CalendarController {
	interaction = $state<Interaction | null>(null);
	active = $derived(this.interaction !== null);

	#zones = new Set<Zone>();
	#suppressClick = false;
	#options: CalendarOptions;

	constructor(options: CalendarOptions) {
		this.#options = options;
	}

	/** Para el cursor de toda la vista. */
	get mode(): 'moving' | 'resizing-x' | 'resizing-y' | 'selecting' | null {
		const i = this.interaction;
		if (!i) return null;
		if (i.kind === 'move') return i.moved ? 'moving' : null;
		if (i.kind === 'resize-days') return 'resizing-x';
		if (i.kind === 'resize-time') return 'resizing-y';
		return 'selecting';
	}

	/** Se está arrastrando una tarea sobre «Sin fecha» (soltar ahí le quita las fechas). */
	get overUndated(): boolean {
		const i = this.interaction;
		return i?.kind === 'move' && i.moved && i.from !== 'undated' && i.target?.kind === 'undated';
	}

	zone(config: ZoneConfig) {
		return (el: HTMLElement) => {
			const zone: Zone = { ...config, el };
			this.#zones.add(zone);
			return () => {
				this.#zones.delete(zone);
			};
		};
	}

	// ─────────────────────────── vista previa ───────────────────────────

	/**
	 * Dónde dibujar una tarea: lo que realmente duró si ya se completó, lo planeado si no,
	 * o la vista previa si se está arrastrando.
	 */
	placementFor(task: Task): Placement | null {
		const i = this.interaction;
		if (i && 'id' in i && i.id === task.id) {
			if (i.kind === 'resize-days') return { ...i.origin, start: i.start, end: i.end };
			if (i.kind === 'resize-time') return { ...i.origin, endMin: i.endMin };
			if (i.kind === 'move' && i.moved) {
				const result = this.#moveResult(i);
				// En curso: la vista previa también va del nuevo inicio a hoy.
				if (!i.ongoing || !result) return result;
				return ongoingPlacement({ ...task, ...toWhen(result, true), status: 'in_progress' }, todayKey()) ?? result;
			}
		}
		return this.actual(task)?.p ?? this.#ongoing(task) ?? placementOf(task);
	}

	/** En curso: «En progreso» con solo fecha de inicio; se dibuja del inicio a hoy. */
	#ongoing(task: Task): Placement | null {
		return ongoingPlacement({ ...task, status: store.statusOf(task) }, todayKey());
	}

	/**
	 * Se dibuja con el final abierto (en curso). Mientras se arrastra: no si se le estira el final
	 * (se le está poniendo fecha de fin) ni si se mueve a un inicio futuro.
	 */
	openEnded(task: Task): boolean {
		const i = this.interaction;
		if (i && 'id' in i && i.id === task.id) {
			if (i.kind === 'resize-days') return i.ongoing && i.edge === 'start';
			if (i.kind === 'move' && i.moved) {
				const p = this.placementFor(task);
				return i.ongoing && !!p && p.startMin === null && p.start <= todayKey();
			}
		}
		const p = this.#ongoing(task);
		return p !== null && p.startMin === null;
	}

	/** Lo real de una tarea completada (del inicio al cierre, y desde cuándo fue retraso). */
	actual(task: Task): Actual | null {
		return actualPlacement({ ...task, status: store.statusOf(task) });
	}

	/**
	 * Las tareas completadas no se arrastran: su barra es lo que ya pasó (del inicio al cierre).
	 * Sus fechas se cambian en el detalle.
	 */
	locked(task: Task): boolean {
		return task.kind === 'task' && store.statusOf(task) === 'done';
	}

	isDragging(id: ID): boolean {
		const i = this.interaction;
		if (!i || !('id' in i) || i.id !== id) return false;
		return i.kind !== 'move' || i.moved;
	}

	/** Días seleccionados (arrastrando sobre días vacíos) dentro de una fila. */
	daySelection(keys: readonly string[]): { from: number; to: number } | null {
		const i = this.interaction;
		if (i?.kind !== 'select-days') return null;
		const [a, b] = ordered(i.anchor, i.current);
		const first = keys[0];
		const last = keys[keys.length - 1];
		if (b < first || a > last) return null;
		return { from: a < first ? 0 : keys.indexOf(a), to: b > last ? keys.length - 1 : keys.indexOf(b) };
	}

	/** Horario seleccionado (arrastrando en la rejilla de horas) en un día. */
	timeSelection(day: string): { startMin: number; endMin: number } | null {
		const i = this.interaction;
		if (i?.kind !== 'select-time' || i.day !== day || !i.moved) return null;
		const [a, b] = ordered(i.anchor, i.current);
		return { startMin: a, endMin: b + SNAP };
	}

	/** Después de arrastrar, el navegador dispara un clic: no debe abrir el detalle. */
	get clickBlocked() {
		return this.#suppressClick;
	}

	// ─────────────────────────── empezar ───────────────────────────

	startMove(event: PointerEvent, task: Task, from: Source) {
		if (event.button !== 0) return;
		if (this.locked(task)) {
			event.stopPropagation(); // un clic la abre, pero no empieza una selección debajo
			return;
		}
		event.preventDefault(); // evita seleccionar texto
		event.stopPropagation(); // no empezar una selección en la celda de abajo
		const origin = placementOf(task);
		// Se agarra donde se ve (en curso, la barra va del inicio a hoy).
		const shown = this.placementFor(task);
		const ongoing = !!this.#ongoing(task);
		const hit = this.#hit(event.clientX, event.clientY);
		let grabDays = 0;
		let grabMinutes = 0;
		if (shown && from === 'days' && hit?.kind === 'days') {
			grabDays = Math.min(diffDays(shown.start, shown.end), Math.max(0, diffDays(shown.start, hit.key)));
		}
		if (origin && from === 'time' && hit?.kind === 'time' && origin.startMin !== null) {
			grabMinutes = hit.minutes - origin.startMin;
		}
		this.interaction = {
			kind: 'move',
			id: task.id,
			from,
			origin,
			ongoing,
			grabDays,
			grabMinutes,
			target: hit,
			moved: false,
			x: event.clientX,
			y: event.clientY
		};
	}

	startResizeDays(event: PointerEvent, task: Task, edge: 'start' | 'end') {
		if (event.button !== 0 || this.locked(task)) return;
		event.preventDefault();
		event.stopPropagation();
		const ongoing = this.#ongoing(task);
		const origin = ongoing ?? placementOf(task);
		if (origin) {
			this.interaction = {
				kind: 'resize-days',
				id: task.id,
				edge,
				origin,
				start: origin.start,
				end: origin.end,
				ongoing: !!ongoing
			};
		}
	}

	startResizeTime(event: PointerEvent, task: Task) {
		if (event.button !== 0 || this.locked(task)) return;
		event.preventDefault();
		event.stopPropagation();
		const origin = placementOf(task);
		if (origin?.endMin != null) this.interaction = { kind: 'resize-time', id: task.id, origin, endMin: origin.endMin };
	}

	startSelectDays(event: PointerEvent, key: string) {
		if (!this.#canSelect(event)) return;
		event.preventDefault();
		this.interaction = { kind: 'select-days', anchor: key, current: key };
	}

	startSelectTime(event: PointerEvent, day: string) {
		if (!this.#canSelect(event)) return;
		const minutes = this.#minutesAt(event.clientY);
		if (minutes === null) return;
		event.preventDefault();
		const slot = snapDown(minutes);
		this.interaction = {
			kind: 'select-time',
			day,
			anchor: slot,
			current: slot,
			moved: false,
			// Con el detalle abierto, un clic en un hueco solo lo cierra (no crea otro evento).
			closeOnly: ui.openTaskId !== null
		};
	}

	#canSelect(event: PointerEvent) {
		if (event.button !== 0 || event.pointerType === 'touch') return false;
		return !(event.target as HTMLElement).closest('button');
	}

	// ─────────────────────────── mover / soltar ───────────────────────────

	/** Engancha los eventos de ventana mientras dura la interacción. Devuelve la limpieza. */
	listen(): () => void {
		const move = (event: PointerEvent) => this.#onMove(event);
		const up = () => void this.#onUp();
		const cancel = () => (this.interaction = null);
		const key = (event: KeyboardEvent) => {
			if (event.key === 'Escape') cancel();
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
		window.addEventListener('pointercancel', cancel);
		window.addEventListener('keydown', key);
		return () => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			window.removeEventListener('pointercancel', cancel);
			window.removeEventListener('keydown', key);
		};
	}

	#onMove(event: PointerEvent) {
		const i = this.interaction;
		if (!i) return;
		const { clientX: x, clientY: y } = event;

		if (i.kind === 'move') {
			if (!i.moved && Math.hypot(x - i.x, y - i.y) < 4) return;
			i.moved = true;
			i.target = this.#hit(x, y);
			return;
		}
		if (i.kind === 'resize-time') {
			const minutes = this.#minutesAt(y);
			if (minutes !== null) {
				i.endMin = Math.min(DAY_MINUTES, Math.max(i.origin.startMin! + SNAP, snapNearest(minutes)));
			}
			return;
		}
		if (i.kind === 'select-time') {
			const minutes = this.#minutesAt(y);
			if (minutes === null) return;
			const slot = Math.min(DAY_MINUTES - SNAP, Math.max(0, snapDown(minutes)));
			if (slot !== i.anchor) i.moved = true;
			i.current = slot;
			return;
		}

		const hit = this.#hit(x, y);
		if (hit?.kind !== 'days') return;
		if (i.kind === 'select-days') i.current = hit.key;
		else if (i.edge === 'end') i.end = hit.key < i.start ? i.start : hit.key;
		else i.start = hit.key > i.end ? i.end : hit.key;
	}

	async #onUp() {
		const i = this.interaction;
		this.interaction = null;
		if (!i) return;

		switch (i.kind) {
			case 'move': {
				if (!i.moved) return; // fue un clic: lo maneja onclick
				this.#blockClick();
				const task = store.task(i.id);
				if (!task || !i.target) return;
				if (i.target.kind === 'undated') {
					if (i.from !== 'undated') await store.updateTask(task.id, toWhen(null));
					return;
				}
				await store.updateTask(task.id, toWhen(this.#moveResult(i), !!task.startDate && !task.dueDate));
				return;
			}
			case 'resize-days':
				this.#blockClick();
				if (i.start === i.origin.start && i.end === i.origin.end) return; // no cambió
				if (i.ongoing) {
					// En curso: el inicio se mueve solo; estirar el final le pone fecha de fin.
					await store.updateTask(i.id, i.edge === 'start' ? { startDate: i.start } : { dueDate: i.end });
					return;
				}
				await store.updateTask(i.id, toWhen({ ...i.origin, start: i.start, end: i.end }));
				return;
			case 'resize-time':
				this.#blockClick();
				await store.updateTask(i.id, { endTime: fromMinutes(i.endMin) });
				return;
			case 'select-days': {
				this.#blockClick();
				const [start, end] = ordered(i.anchor, i.current);
				if (start !== end) await this.create({ kind: this.#options.dayKind(), startDate: start, dueDate: end });
				return;
			}
			case 'select-time': {
				if (!i.moved && i.closeOnly) {
					ui.closePanel();
					return;
				}
				// Clic sin arrastrar → 1 hora desde esa media hora; arrastrando → el rango marcado.
				const [a, b] = ordered(i.anchor, i.current);
				const start = i.moved ? a : snapDown(i.anchor, 30);
				const end = i.moved ? b + SNAP : start + DEFAULT_DURATION;
				await this.create({ kind: 'event', dueDate: i.day, startTime: fromMinutes(start), endTime: fromMinutes(end) });
				return;
			}
		}
	}

	/** Crea un elemento (tarea o evento) y abre su detalle; si se cierra sin título, se descarta. */
	async create(init: TaskInit) {
		const task = await store.createTask(this.#options.projectId(), null, '', init);
		ui.openNew(task.id, { draft: true });
	}

	#moveResult(i: Extract<Interaction, { kind: 'move' }>): Placement | null {
		const target = i.target;
		if (!target) return i.origin; // fuera del calendario: vuelve a su lugar
		if (target.kind === 'undated') return null;
		if (target.kind === 'days') return moveToDay(i.origin, addDays(target.key, -i.grabDays), target.keepTime);
		const start = i.from === 'time' ? snapNearest(target.minutes - i.grabMinutes) : snapDown(target.minutes);
		return moveToTime(i.origin, target.key, start);
	}

	#blockClick() {
		this.#suppressClick = true;
		setTimeout(() => (this.#suppressClick = false), 0);
	}

	// ─────────────────────────── qué hay bajo el cursor ───────────────────────────

	#hit(x: number, y: number): Target | null {
		// Primero días y «Sin fecha»: al hacer scroll, la rejilla de horas queda "debajo" de la fila «Todo el día».
		for (const zone of this.#zones) {
			if (zone.kind === 'time') continue;
			const rect = zone.el.getBoundingClientRect();
			if (!inside(rect, x, y)) continue;
			if (zone.kind === 'undated') return { kind: 'undated' };
			return { kind: 'days', key: zone.keys[columnAt(rect, x, zone.keys.length)], keepTime: zone.keepTime };
		}
		for (const zone of this.#zones) {
			if (zone.kind !== 'time') continue;
			const rect = zone.el.getBoundingClientRect();
			const clip = zone.el.closest('[data-scroll-clip]')?.getBoundingClientRect() ?? rect;
			if (!inside(rect, x, y) || !inside(clip, x, y)) continue;
			return {
				kind: 'time',
				key: zone.keys[columnAt(rect, x, zone.keys.length)],
				minutes: ((y - rect.top) / rect.height) * DAY_MINUTES
			};
		}
		return null;
	}

	/** Minutos del día a la altura `y` de la rejilla de horas (aunque el cursor se salga de la columna). */
	#minutesAt(y: number): number | null {
		for (const zone of this.#zones) {
			if (zone.kind !== 'time') continue;
			const rect = zone.el.getBoundingClientRect();
			return Math.min(DAY_MINUTES, Math.max(0, ((y - rect.top) / rect.height) * DAY_MINUTES));
		}
		return null;
	}
}
