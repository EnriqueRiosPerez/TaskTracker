/**
 * Fecha de cierre (cuándo se completó una tarea) y lo que se mide con ella.
 *
 *   - Se registra sola al pasar a «Completada» y se borra al reabrir.
 *   - En una tarea SIN subtareas se puede corregir a mano (queda marcada como `completedAtEdited`):
 *     p. ej. la terminaste el martes y la marcaste el jueves. No puede ser en el futuro ni antes
 *     de la fecha de inicio de la tarea (sí puede ser antes de que se creó: registrar algo ya hecho).
 *   - En una tarea CON subtareas no se edita: es la de su última subtarea cerrada (como el estado AUTO).
 *
 * «Tardó» se mide desde la fecha de inicio (si tiene) o desde que se creó.
 * «A tiempo / tarde» compara con la fecha límite: con hora de fin, a esa hora; sin hora, al final del día.
 *
 * Funciones puras, para probarlas y portarlas a C#.
 */
import type { TaskStatus } from './types.ts';

export interface CompletionTask {
	status: TaskStatus;
	completedAt: string | null;
	createdAt: string;
	startDate: string | null;
	startTime: string | null;
	dueDate: string | null;
	endTime: string | null;
}

/** `YYYY-MM-DD` + `HH:MM` (opcional) en hora local. */
export function localDateTime(date: string, time: string | null = null): Date {
	const [year, month, day] = date.split('-').map(Number);
	const [hours, minutes] = (time ?? '00:00').split(':').map(Number);
	return new Date(year, month - 1, day, hours, minutes);
}

/** Cierre de una tarea padre: el de su última unidad cerrada, solo si todas están cerradas. */
export function parentCompletedAt(units: readonly { status: TaskStatus; completedAt: string | null }[]): string | null {
	if (units.length === 0 || units.some((u) => u.status !== 'done')) return null;
	let latest: string | null = null;
	for (const unit of units) {
		if (unit.completedAt && (!latest || new Date(unit.completedAt) > new Date(latest))) latest = unit.completedAt;
	}
	return latest;
}

/** Mensaje si `iso` no sirve como fecha de cierre de `task`; `null` si está bien. */
export function completedAtError(
	iso: string,
	task: Pick<CompletionTask, 'startDate' | 'startTime'>,
	now = new Date()
): string | null {
	const at = new Date(iso);
	if (Number.isNaN(at.getTime())) return 'Fecha no válida.';
	if (at.getTime() > now.getTime() + 60_000) return 'No puede ser en el futuro.';
	if (task.startDate && at < localDateTime(task.startDate, task.startTime)) {
		return 'No puede ser antes del inicio de la tarea.';
	}
	return null;
}

/**
 * Minutos desde el inicio (o desde que se creó) hasta el cierre. `null` si no está cerrada, o si
 * se cerró antes de crearse (se registró algo ya hecho): ahí no se sabe cuánto tardó.
 */
export function elapsedMinutes(task: CompletionTask): number | null {
	if (task.status !== 'done' || !task.completedAt) return null;
	const from = task.startDate ? localDateTime(task.startDate, task.startTime) : new Date(task.createdAt);
	const minutes = Math.round((new Date(task.completedAt).getTime() - from.getTime()) / 60_000);
	return minutes < 0 ? null : minutes;
}

/** «< 1 min», «45 min», «3 h», «1 día», «12 días». */
export function formatElapsed(minutes: number): string {
	if (minutes < 1) return '< 1 min';
	if (minutes < 60) return `${minutes} min`;
	if (minutes < 24 * 60) return `${Math.round(minutes / 60)} h`;
	const days = Math.round(minutes / (24 * 60));
	return days === 1 ? '1 día' : `${days} días`;
}

export type Timeliness = { kind: 'on_time' } | { kind: 'late'; by: string };

const dayNumber = (date: Date) => Math.round(new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / 86_400_000);

/** ¿Se cerró antes de la fecha límite? `null` si no está cerrada o no tiene fecha límite. */
export function timeliness(task: CompletionTask): Timeliness | null {
	if (task.status !== 'done' || !task.completedAt || !task.dueDate) return null;
	const closed = new Date(task.completedAt);
	if (task.endTime) {
		const late = Math.ceil((closed.getTime() - localDateTime(task.dueDate, task.endTime).getTime()) / 60_000);
		return late > 0 ? { kind: 'late', by: formatElapsed(late) } : { kind: 'on_time' };
	}
	// Sin hora: vence al final del día; el retraso se cuenta en días.
	const days = dayNumber(closed) - dayNumber(localDateTime(task.dueDate));
	if (days <= 0) return { kind: 'on_time' };
	return { kind: 'late', by: days === 1 ? '1 día' : `${days} días` };
}

const closedFormat = new Intl.DateTimeFormat('es', {
	day: 'numeric',
	month: 'short',
	hour: '2-digit',
	minute: '2-digit'
});
const closedFormatWithYear = new Intl.DateTimeFormat('es', {
	day: 'numeric',
	month: 'short',
	year: 'numeric',
	hour: '2-digit',
	minute: '2-digit'
});

/** «16 dic, 10:32» (con año si no es el actual). */
export function formatClosed(iso: string, now = new Date()): string {
	const date = new Date(iso);
	return (date.getFullYear() === now.getFullYear() ? closedFormat : closedFormatWithYear).format(date);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** ISO → valor de `<input type="datetime-local">` («YYYY-MM-DDTHH:MM», hora local). */
export function toLocalInput(iso: string): string {
	const d = new Date(iso);
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Valor de `datetime-local` (hora local) → ISO. `null` si está vacío o no es válido. */
export function fromLocalInput(value: string): string | null {
	const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
	if (!match) return null;
	const [, y, m, d, h, min] = match.map(Number);
	const date = new Date(y, m - 1, d, h, min);
	return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
