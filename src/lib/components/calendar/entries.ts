import { timeliness } from '#lib/domain/completion.ts';
import { formatPlacement, formatWhen, type Placement } from '#lib/domain/schedule.ts';
import type { Task } from '#lib/domain/types.ts';
import type { SpanItem } from '#lib/utils/calendarLayout.ts';
import { diffDays } from '#lib/utils/dates.ts';

/** Una tarea/evento con el lugar donde se dibuja (real o vista previa al arrastrar). */
export interface Entry {
	task: Task;
	p: Placement;
}

export type SpanEntry = SpanItem<Entry>;

/** Por día; el mismo día, primero los de todo el día y luego por hora; a igual inicio, los más largos. */
export function sortEntries(list: SpanEntry[]): SpanEntry[] {
	return list.sort(
		(a, b) =>
			a.start.localeCompare(b.start) ||
			(a.item.p.startMin ?? -1) - (b.item.p.startMin ?? -1) ||
			b.end.localeCompare(a.end)
	);
}

export const label = (task: Task) => task.title || 'Sin título';

/**
 * Cuándo, para el título emergente.
 *   - Completada: lo real, si fue tarde y lo planeado («7–16 dic · completada · plan: 7 dic, sin fecha de fin»).
 *   - En curso: desde cuándo y cuántos días lleva («7–17 dic · en curso · lleva 11 días, sin fecha de fin»).
 */
export function describeEntry(task: Task, p: Placement, state: { done: boolean; ongoing: boolean }): string {
	const when = formatPlacement(p);
	if (state.ongoing) {
		const days = diffDays(p.start, p.end) + 1;
		return `${when} · en curso · lleva ${days} ${days === 1 ? 'día' : 'días'}, sin fecha de fin`;
	}
	const done = state.done;
	if (!done || task.kind !== 'task') return when;
	const parts = [when, 'completada'];
	const onTime = timeliness({ ...task, status: 'done' });
	if (onTime?.kind === 'late') parts.push(`${onTime.by} tarde`);
	const plan = formatWhen(task);
	if (plan !== when) parts.push(`plan: ${plan}${task.startDate && !task.dueDate ? ', sin fecha de fin' : ''}`);
	return parts.join(' · ');
}
