import { SvelteSet } from 'svelte/reactivity';
import type { ID } from '#lib/domain/types.ts';

export type ThemeChoice = 'system' | 'light' | 'dark';
export type CalendarMode = 'month' | 'week';

/** Claves de preferencias del navegador (también las lee el script de `app.html` antes de pintar). */
const THEME_KEY = 'tasktracker-theme';
const CALENDAR_KEY = 'tasktracker-calendar';
const CALENDAR_DONE_KEY = 'tasktracker-calendar-done';
const CALENDAR_PENDING_KEY = 'tasktracker-calendar-pending';
const COLLAPSED_KEY = 'tasktracker-collapsed-areas';

/** Grupo «Sin área» del menú lateral (para recordar si está plegado). */
export const NO_AREA = 'sin-area';

function readPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
	try {
		const value = localStorage.getItem(key);
		return allowed.includes(value as T) ? (value as T) : fallback;
	} catch {
		return fallback;
	}
}

function readList(key: string): string[] {
	try {
		const value = JSON.parse(localStorage.getItem(key) ?? '[]');
		return Array.isArray(value) ? value.filter((v) => typeof v === 'string') : [];
	} catch {
		return [];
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

/** Estado de interfaz. El tema, la vista del calendario y las áreas plegadas se recuerdan (en este navegador). */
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
	/** El calendario muestra las tareas completadas (botón «Completadas»). */
	calendarShowDone = $state(readPref(CALENDAR_DONE_KEY, ['shown', 'hidden'], 'shown') === 'shown');
	/**
	 * Las pendientes (sin iniciar) siempre están en la lista «Pendientes»; esto decide si además
	 * se dibujan en el calendario en su fecha (botón «Pendientes»). Empieza encendido.
	 */
	calendarShowPending = $state(readPref(CALENDAR_PENDING_KEY, ['shown', 'hidden'], 'shown') === 'shown');
	/** Áreas plegadas en el menú lateral (ids, o `NO_AREA`). */
	collapsedAreas = new SvelteSet<string>(typeof localStorage === 'undefined' ? [] : readList(COLLAPSED_KEY));

	setTheme(theme: ThemeChoice) {
		this.theme = theme;
		applyTheme(theme);
		writePref(THEME_KEY, theme);
	}

	setCalendarMode(mode: CalendarMode) {
		this.calendarMode = mode;
		writePref(CALENDAR_KEY, mode);
	}

	toggleCalendarDone() {
		this.calendarShowDone = !this.calendarShowDone;
		writePref(CALENDAR_DONE_KEY, this.calendarShowDone ? 'shown' : 'hidden');
	}

	toggleCalendarPending() {
		this.calendarShowPending = !this.calendarShowPending;
		writePref(CALENDAR_PENDING_KEY, this.calendarShowPending ? 'shown' : 'hidden');
	}

	toggleArea(key: string) {
		if (this.collapsedAreas.has(key)) this.collapsedAreas.delete(key);
		else this.collapsedAreas.add(key);
		writePref(COLLAPSED_KEY, JSON.stringify([...this.collapsedAreas]));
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
