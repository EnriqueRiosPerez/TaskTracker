/**
 * Cuándo ocurre una tarea o un evento.
 *
 * Se guardan fechas `YYYY-MM-DD` (inicio y fin) y, opcionalmente, horas `HH:MM`:
 *   - sin horas → «todo el día»: en el calendario es una barra de día(s) completo(s);
 *   - con horas → la hora de inicio va en el día de inicio y la de fin en el día de fin.
 *     Si además empieza y termina el mismo día, la vista Semana lo dibuja en su horario.
 *
 * Funciones puras (sin Svelte ni IndexedDB) para probarlas y portarlas tal cual a C#.
 */
import { addDays, diffDays, formatRange, formatShort, spanOf, toKey } from '../utils/dates.ts';
import type { ItemKind, TaskStatus } from './types.ts';

/** Los campos de fecha y hora de una tarea/evento, tal como se guardan. */
export interface When {
	startDate: string | null;
	dueDate: string | null;
	startTime: string | null;
	endTime: string | null;
}

/** Dónde se dibuja en el calendario: días (inclusive) y, si tiene hora, minutos desde la medianoche. */
export interface Placement {
	start: string;
	end: string;
	/** `null` = todo el día. */
	startMin: number | null;
	endMin: number | null;
}

export const DAY_MINUTES = 24 * 60;
export const LAST_MINUTE = DAY_MINUTES - 1;
/** Al arrastrar, las horas se ajustan a cuartos de hora. */
export const SNAP = 15;
/** Duración de un evento nuevo o de uno que pasa de «todo el día» a tener hora. */
export const DEFAULT_DURATION = 60;

const NO_DATES: When = { startDate: null, dueDate: null, startTime: null, endTime: null };

const pad = (n: number) => String(n).padStart(2, '0');
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function toMinutes(time: string): number {
	const [hours, minutes] = time.split(':').map(Number);
	return hours * 60 + minutes;
}

/** Minutos → `HH:MM`. El día termina en 23:59 (un `<input type="time">` no acepta 24:00). */
export function fromMinutes(minutes: number): string {
	const m = clamp(Math.round(minutes), 0, LAST_MINUTE);
	return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

export const snapDown = (minutes: number, step = SNAP) => Math.floor(minutes / step) * step;
export const snapNearest = (minutes: number, step = SNAP) => Math.round(minutes / step) * step;

/** Inicio de la siguiente hora en punto (como máximo 23:00), para eventos nuevos. */
export function nextHour(now = new Date()): number {
	return Math.min(23 * 60, (now.getHours() + 1) * 60);
}

export function placementOf(when: When): Placement | null {
	const span = spanOf(when);
	if (!span) return null;
	if (when.startTime === null || when.endTime === null) return { ...span, startMin: null, endMin: null };
	return { ...span, startMin: toMinutes(when.startTime), endMin: toMinutes(when.endTime) };
}

/** Tiene hora y empieza y termina el mismo día → va en la rejilla de horas de la vista Semana. */
export const inTimeGrid = (p: Placement) => p.startMin !== null && p.endMin !== null && p.start === p.end;

/** Duración total en minutos (los de «todo el día» cuentan días completos). */
export function durationMinutes(p: Placement): number {
	const days = diffDays(p.start, p.end);
	if (p.startMin === null || p.endMin === null) return (days + 1) * DAY_MINUTES;
	return days * DAY_MINUTES + p.endMin - p.startMin;
}

/**
 * Para guardar. Un solo día se guarda como fecha límite (`dueDate`),
 * salvo que la tarea solo tuviera fecha de inicio (`keepStartOnly`).
 */
export function toWhen(p: Placement | null, keepStartOnly = false): When {
	if (!p) return { ...NO_DATES };
	const startTime = p.startMin === null ? null : fromMinutes(p.startMin);
	const endTime = p.endMin === null ? null : fromMinutes(p.endMin);
	if (p.start !== p.end) return { startDate: p.start, dueDate: p.end, startTime, endTime };
	return keepStartOnly
		? { startDate: p.start, dueDate: null, startTime, endTime }
		: { startDate: null, dueDate: p.end, startTime, endTime };
}

/**
 * Mover a otro día conservando cuántos días dura.
 * `keepTime`: conserva las horas (vista Mes); si no, queda de todo el día (fila «Todo el día» de la vista Semana).
 */
export function moveToDay(p: Placement | null, start: string, keepTime: boolean): Placement {
	if (!p) return { start, end: start, startMin: null, endMin: null };
	const end = addDays(start, diffDays(p.start, p.end));
	return keepTime ? { ...p, start, end } : { start, end, startMin: null, endMin: null };
}

/**
 * Mover a una hora de un día (vista Semana).
 * Si ya tenía hora en un solo día conserva su duración; si no, queda de 1 hora.
 * Nunca se sale del día.
 */
export function moveToTime(p: Placement | null, day: string, startMin: number): Placement {
	const duration =
		p && inTimeGrid(p) && p.endMin! > p.startMin! ? p.endMin! - p.startMin! : DEFAULT_DURATION;
	const start = clamp(startMin, 0, DAY_MINUTES - duration);
	return { start: day, end: day, startMin: start, endMin: Math.min(start + duration, LAST_MINUTE) };
}

/**
 * Reglas al guardar fechas y horas:
 *   - sin fechas no hay horas;
 *   - inicio ≤ fin;
 *   - las horas van en pareja (si falta una, se completa con 1 hora de duración);
 *   - en un solo día, la hora de fin es posterior a la de inicio.
 */
export function normalizeWhen(when: When): When {
	let { startDate, dueDate } = when;
	if (!startDate && !dueDate) return { ...NO_DATES };
	if (startDate && dueDate && startDate > dueDate) [startDate, dueDate] = [dueDate, startDate];
	if (when.startTime === null && when.endTime === null) {
		return { startDate, dueDate, startTime: null, endTime: null };
	}

	let start =
		when.startTime === null
			? Math.max(0, toMinutes(when.endTime!) - DEFAULT_DURATION)
			: toMinutes(when.startTime);
	let end =
		when.endTime === null ? Math.min(LAST_MINUTE, start + DEFAULT_DURATION) : toMinutes(when.endTime);

	const singleDay = !startDate || !dueDate || startDate === dueDate;
	if (singleDay && end <= start) {
		end = Math.min(LAST_MINUTE, start + DEFAULT_DURATION);
		if (end <= start) start = end - SNAP;
	}
	return { startDate, dueDate, startTime: fromMinutes(start), endTime: fromMinutes(end) };
}

// ───────────────────── lo real: cuánto duró una tarea completada ─────────────────────

/** Lo que hace falta para saber cuánto duró realmente. */
export interface ActualInput extends When {
	kind: ItemKind;
	/** El estado efectivo (en una tarea con subtareas, el calculado). */
	status: TaskStatus;
	completedAt: string | null;
}

export interface Actual {
	/** Del inicio al cierre: lo que realmente duró. */
	p: Placement;
	/** Se cerró después de su fecha límite: desde este día el tramo es retraso. */
	lateFrom: string | null;
}

/**
 * Lo que realmente duró una tarea completada, para dibujarla así en el calendario.
 * Las fechas planeadas NO se tocan (se siguen usando para «a tiempo / tarde»).
 *   - Con fecha de inicio: del inicio al día del cierre. Si no tenía fin, el fin es el cierre;
 *     si lo tenía, la barra se acorta (cerró antes) o se alarga con el retraso (cerró tarde).
 *   - Solo fecha límite (todo el día): se queda en su día si cerró a tiempo; si cerró tarde, del límite al cierre.
 *     Con hora sí tiene inicio (su hora), así que se trata como la anterior.
 *   - Cerrada antes de su fecha de inicio: el día en que se cerró.
 *   - Con hora: de la hora de inicio a la del cierre (en un solo día, un bloque en la vista Semana).
 * `null` si no aplica (no está completada, es un evento o no tiene fechas): se dibuja lo planeado.
 */
export function actualPlacement(task: ActualInput): Actual | null {
	if (task.kind === 'event' || task.status !== 'done' || !task.completedAt) return null;
	const anchor = task.startDate ?? task.dueDate;
	if (!anchor) return null;
	const closed = new Date(task.completedAt);
	if (Number.isNaN(closed.getTime())) return null;
	const closeDay = toKey(closed);
	const late = !!task.dueDate && closeDay > task.dueDate;
	if (!task.startDate && task.startTime === null && !late) return null;
	if (closeDay < anchor) return { p: { start: closeDay, end: closeDay, startMin: null, endMin: null }, lateFrom: null };

	const lateFrom = late ? addDays(task.dueDate!, 1) : null;
	if (task.startTime === null) return { p: { start: anchor, end: closeDay, startMin: null, endMin: null }, lateFrom };
	const startMin = toMinutes(task.startTime);
	const closeMin = closed.getHours() * 60 + closed.getMinutes();
	const endMin = anchor === closeDay ? Math.min(LAST_MINUTE, Math.max(closeMin, startMin + SNAP)) : closeMin;
	return { p: { start: anchor, end: closeDay, startMin, endMin }, lateFrom };
}

/**
 * En curso: una tarea «En progreso» con solo fecha de inicio (sin fin planeado) y ya empezada
 * va del inicio a hoy, y crece un día cada día hasta que se complete. El fin queda abierto.
 * Si empezó hoy, se queda en su lugar (con su hora, si tiene). `null` si no aplica.
 */
export function ongoingPlacement(task: ActualInput, today: string): Placement | null {
	if (task.kind !== 'task' || task.status !== 'in_progress') return null;
	if (!task.startDate || task.dueDate || task.startDate > today) return null;
	if (task.startDate === today) return placementOf(task);
	return { start: task.startDate, end: today, startMin: null, endMin: null };
}

/**
 * Para la lista «Pendientes» del calendario (lo que no se ha iniciado): qué tan urgente es.
 *   - «Venció el 10 dic» / «Debía iniciar el 7 dic» → `late` (ya debía estar en marcha);
 *   - «Inicia hoy» / «Vence hoy» → `today`;
 *   - «Inicia el 22 dic» / «Vence el 22 dic» → `later`.
 * `null` si no tiene fechas.
 */
export function pendingNote(when: When, today: string): { text: string; tone: 'late' | 'today' | 'later' } | null {
	const { startDate: start, dueDate: due } = when;
	if (due && due < today) return { text: `Venció el ${formatShort(due)}`, tone: 'late' };
	if (start && start < today) return { text: `Debía iniciar el ${formatShort(start)}`, tone: 'late' };
	if (start === today) return { text: 'Inicia hoy', tone: 'today' };
	if (due === today) return { text: 'Vence hoy', tone: 'today' };
	if (start) return { text: `Inicia el ${formatShort(start)}`, tone: 'later' };
	if (due) return { text: `Vence el ${formatShort(due)}`, tone: 'later' };
	return null;
}

/** Dónde se dibuja: lo real si se completó, hasta hoy si está en curso, y si no, lo planeado. */
export function shownPlacement(task: ActualInput, today: string): Placement | null {
	return actualPlacement(task)?.p ?? ongoingPlacement(task, today) ?? placementOf(task);
}

/**
 * Las fechas en la tabla y el panel: las planeadas. Si no tenía fecha de fin y ya se completó,
 * el fin que se muestra es el cierre (`fromClose`), sin guardarlo como fecha de fin.
 */
export function whenWithClose(task: ActualInput): { text: string; fromClose: boolean } {
	const actual = actualPlacement(task);
	if (actual && task.startDate && !task.dueDate && actual.p.start === task.startDate) {
		return { text: formatPlacement(actual.p), fromClose: true };
	}
	return { text: formatWhen(task), fromClose: false };
}

/** «10:00–11:30». Vacío si es de todo el día. */
export function formatTimes(p: Placement): string {
	if (p.startMin === null || p.endMin === null) return '';
	return `${fromMinutes(p.startMin)}–${fromMinutes(p.endMin)}`;
}

/** «26 nov», «26–29 nov», «26 nov, 10:00–11:00», «26 nov 22:00 – 27 nov 02:00». */
export function formatPlacement(p: Placement): string {
	if (p.startMin === null || p.endMin === null) return formatRange(p.start, p.end);
	if (p.start === p.end) return `${formatShort(p.start)}, ${formatTimes(p)}`;
	return `${formatShort(p.start)} ${fromMinutes(p.startMin)} – ${formatShort(p.end)} ${fromMinutes(p.endMin)}`;
}

export function formatWhen(when: When): string {
	const p = placementOf(when);
	return p ? formatPlacement(p) : '';
}

/** «45 min», «1 h», «1 h 30 min», «26 h». */
export function formatDuration(minutes: number): string {
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	if (hours === 0) return `${rest} min`;
	return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** Ya terminó (para atenuar eventos pasados). */
export function hasEnded(p: Placement, today: string, nowMinutes: number): boolean {
	if (p.end !== today) return p.end < today;
	return p.endMin !== null && p.endMin <= nowMinutes;
}
