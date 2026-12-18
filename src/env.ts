import { defineEnvVars } from '@sveltejs/kit/env';

/** Vacío o sin definir = `undefined`: la app sigue funcionando sola en el navegador (IndexedDB). */
const optional = (value: string | undefined) => value?.trim() || undefined;

/**
 * Variables de entorno (se leen de `.env`; ver `.env.example`).
 * Son públicas y se meten en el bundle al compilar: la llave publicable de Supabase está hecha
 * para ir en el navegador; lo que protege los datos es Row Level Security (ver `supabase/migrations`).
 */
export const variables = defineEnvVars({
	PUBLIC_SUPABASE_URL: {
		public: true,
		static: true,
		schema: optional,
		description: 'URL del proyecto de Supabase, p. ej. https://xxxx.supabase.co'
	},
	PUBLIC_SUPABASE_PUBLISHABLE_KEY: {
		public: true,
		static: true,
		schema: optional,
		description: 'Llave publicable de Supabase (sb_publishable_…). Nunca la secreta (sb_secret_…).'
	}
});
