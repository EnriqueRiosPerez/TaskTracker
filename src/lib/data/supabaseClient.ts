import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from '$app/env/public';

/**
 * Cliente de Supabase, o `null` si no está configurado en `.env` (entonces todo se guarda
 * solo en este navegador, con IndexedDB). La sesión se guarda en `localStorage` y se renueva sola.
 */
export const supabase: SupabaseClient | null =
	PUBLIC_SUPABASE_URL && PUBLIC_SUPABASE_PUBLISHABLE_KEY
		? createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY)
		: null;
