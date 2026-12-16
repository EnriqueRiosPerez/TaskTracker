import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// App 100% cliente (SPA). El build genera archivos estáticos en /build que
			// más adelante se pueden servir desde la API en C# (wwwroot + MapFallbackToFile).
			adapter: adapter({ fallback: 'index.html' })
		})
	]
});
