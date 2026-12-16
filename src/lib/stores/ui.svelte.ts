import type { ID } from '#lib/domain/types.ts';

export type ThemeChoice = 'system' | 'light' | 'dark';
export type CalendarMode = 'month' | 'week';

/** Claves de preferencias del navegador (también las lee el script de `app.html` antes de pintar). */
const THEME_KEY = 'tasktracker-theme';
const CALENDAR_KEY = 'tasktracker-calendar';

function readPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
	try {
		const value = localStorage.getItem(key);
		return allowed.includes(value as T) ? (value as T) : fallback;
	} catch {
		return fallback;
	}
}

function writePref(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	} catch {
		// Sin almacenamiento (modo privado, bloqueado…): la preferencia dura solo esta sesión.
	}
}

/** `system` sigue al sistema operativo; claro/oscuro lo fuerzan con `<html data-theme>`. */
function applyTheme(theme: ThemeChoice) {
	if (typeof document === 'undefined') return;
	if (theme === 'system') delete document.documentElement.dataset.theme;
	else document.documentElement.dataset.theme = theme;
}

/** Estado de interfaz. Solo el tema y la vista del calendario se recuerdan (en este navegador). */
class UiState {
	/** Tarea abierta en el panel lateral de detalle. */
	openTaskId = $state<ID | null>(null);
	/** Elemento recién creado al que hay que poner el foco (título editable). */
	focusId = $state<ID | null>(null);
	/** Creado desde el calendario: si se cierra el panel sin escribir nada, se descarta. */
	draftId = $state<ID | null>(null);
	/** Menú lateral en pantallas angostas. */
	sidebarOpen = $state(false);

	theme = $state<ThemeChoice>(readPref(THEME_KEY, ['system', 'light', 'dark'], 'system'));
	calendarMode = $state<CalendarMode>(readPref(CALENDAR_KEY, ['month', 'week'], 'month'));

	setTheme(theme: ThemeChoice) {
		this.theme = theme;
		applyTheme(theme);
		writePref(THEME_KEY, theme);
	}

	setCalendarMode(mode: CalendarMode) {
		this.calendarMode = mode;
		writePref(CALENDAR_KEY, mode);
	}

	/** Abre un elemento recién creado con el foco en su título. */
	openNew(id: ID, { draft = false } = {}) {
		this.focusId = id;
		this.openTaskId = id;
		this.draftId = draft ? id : null;
	}

	closePanel() {
		// Guarda el campo que se estaba editando antes de que el panel salga de pantalla.
		if (typeof document !== 'undefined') (document.activeElement as HTMLElement | null)?.blur();
		this.openTaskId = null;
	}
}

export const ui = new UiState();
