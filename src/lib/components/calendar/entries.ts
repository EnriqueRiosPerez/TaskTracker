import type { Placement } from '#lib/domain/schedule.ts';
import type { Task } from '#lib/domain/types.ts';
import type { SpanItem } from '#lib/utils/calendarLayout.ts';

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
