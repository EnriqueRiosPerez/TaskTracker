/** Fechas "de calendario" como texto `YYYY-MM-DD` en hora local (igual que Task.dueDate). */

const pad = (n: number) => String(n).padStart(2, '0');

export const toKey = (date: Date) =>
	`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const todayKey = () => toKey(new Date());

export function fromKey(key: string): Date {
	const [year, month, day] = key.split('-').map(Number);
	return new Date(year, month - 1, day);
}

export function addDays(key: string, days: number): string {
	const date = fromKey(key);
	date.setDate(date.getDate() + days);
	return toKey(date);
}

/** Días de `from` a `to` (positivo si `to` es posterior). Redondea por cambios de horario. */
export function diffDays(from: string, to: string): number {
	return Math.round((fromKey(to).getTime() - fromKey(from).getTime()) / 86_400_000);
}

const shortFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });
const longFormat = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' });

export const formatShort = (key: string) => shortFormat.format(fromKey(key));
export const formatLong = (key: string) => longFormat.format(fromKey(key));

/** «25 nov», «25–28 nov», «28 nov – 2 dic». */
export function formatRange(start: string, end: string): string {
	return start === end ? formatShort(start) : shortFormat.formatRange(fromKey(start), fromKey(end));
}

export interface Span {
	start: string;
	end: string;
}

/**
 * Rango de días que ocupa una tarea en el calendario (inclusive).
 *  - inicio y fin → del inicio al fin
 *  - solo fin (fecha límite) o solo inicio → ese único día
 *  - ninguna → no aparece en el calendario
 */
export function spanOf(task: { startDate: string | null; dueDate: string | null }): Span | null {
	const start = task.startDate ?? task.dueDate;
	const end = task.dueDate ?? task.startDate;
	if (!start || !end) return null;
	return start <= end ? { start, end } : { start: end, end: start };
}

export interface CalendarDay {
	key: string;
	day: number;
	inMonth: boolean;
	weekend: boolean;
}

/** Semanas (lunes a domingo) que cubren el mes `month` (0–11) de `year`. */
export function monthGrid(year: number, month: number): CalendarDay[][] {
	const first = new Date(year, month, 1);
	const offset = (first.getDay() + 6) % 7; // lunes = 0
	const daysInMonth = new Date(year, month + 1, 0).getDate();
	const weekCount = Math.ceil((offset + daysInMonth) / 7);

	const weeks: CalendarDay[][] = [];
	for (let w = 0; w < weekCount; w++) {
		const week: CalendarDay[] = [];
		for (let d = 0; d < 7; d++) {
			const date = new Date(year, month, 1 - offset + w * 7 + d);
			week.push({
				key: toKey(date),
				day: date.getDate(),
				inMonth: date.getMonth() === month,
				weekend: d >= 5
			});
		}
		weeks.push(week);
	}
	return weeks;
}

/** Las 6 (o 5) semanas del mes al que pertenece `key`. */
export function monthGridOf(key: string): CalendarDay[][] {
	const date = fromKey(key);
	return monthGrid(date.getFullYear(), date.getMonth());
}

/** Lunes de la semana de `key`. */
export function startOfWeek(key: string): string {
	return addDays(key, -((fromKey(key).getDay() + 6) % 7));
}

/** Los 7 días (lunes a domingo) de la semana de `key`. */
export function weekOf(key: string): CalendarDay[] {
	const monday = startOfWeek(key);
	return Array.from({ length: 7 }, (_, i) => {
		const dayKey = addDays(monday, i);
		return { key: dayKey, day: fromKey(dayKey).getDate(), inMonth: true, weekend: i >= 5 };
	});
}

const titleFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });

/** «23–29 nov 2026», «30 nov – 6 dic 2026». */
export const formatWeekTitle = (start: string, end: string) =>
	titleFormat.formatRange(fromKey(start), fromKey(end));

/** lun, mar, mié… (5 de enero de 2026 fue lunes). */
export const WEEKDAYS = Array.from({ length: 7 }, (_, i) =>
	new Intl.DateTimeFormat('es', { weekday: 'short' }).format(new Date(2026, 0, 5 + i)).replace('.', '')
);
