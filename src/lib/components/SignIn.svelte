<script lang="ts">
	import { store, type AuthResult } from '#lib/stores/app.svelte.ts';
	import Icon from './Icon.svelte';

	let mode = $state<'signin' | 'signup'>('signin');
	let email = $state('');
	let password = $state('');
	let busy = $state(false);
	let result = $state<AuthResult>(null);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		busy = true;
		result = null;
		try {
			result = mode === 'signin' ? await store.signIn(email, password) : await store.signUp(email, password);
		} finally {
			busy = false;
		}
	}

	function switchMode() {
		mode = mode === 'signin' ? 'signup' : 'signin';
		result = null;
	}
</script>

<div class="screen">
	<form class="card" onsubmit={submit}>
		<div class="brand">
			<span class="logo"><Icon name="cloud" size={18} /></span>
			<h1>TaskTracker</h1>
		</div>
		<p class="lead">
			{mode === 'signin' ? 'Entra para ver tus actividades.' : 'Crea tu cuenta para guardar tus actividades en Supabase.'}
		</p>

		<label class="field">
			<span>Correo</span>
			<input type="email" bind:value={email} autocomplete="email" required disabled={busy} />
		</label>
		<label class="field">
			<span>Contraseña</span>
			<input
				type="password"
				bind:value={password}
				autocomplete={mode === 'signin' ? 'current-password' : 'new-password'}
				minlength={mode === 'signup' ? 8 : undefined}
				required
				disabled={busy}
			/>
		</label>

		{#if result && 'error' in result}
			<p class="message error" role="alert">{result.error}</p>
		{:else if result && 'info' in result}
			<p class="message info" role="status">{result.info}</p>
		{/if}

		<button type="submit" class="primary" disabled={busy}>
			{#if busy}
				{mode === 'signin' ? 'Entrando…' : 'Creando cuenta…'}
			{:else}
				{mode === 'signin' ? 'Entrar' : 'Crear cuenta'}
			{/if}
		</button>

		<p class="switch">
			{mode === 'signin' ? '¿Aún no tienes cuenta?' : '¿Ya tienes cuenta?'}
			<button type="button" class="link" onclick={switchMode} disabled={busy}>
				{mode === 'signin' ? 'Crear una' : 'Entrar'}
			</button>
		</p>
	</form>
</div>

<style>
	.screen {
		display: grid;
		place-items: center;
		min-height: 100dvh;
		padding: 24px 16px;
		background: var(--bg-sidebar);
	}

	.card {
		display: flex;
		flex-direction: column;
		gap: 14px;
		width: min(100%, 360px);
		padding: 28px 28px 22px;
		border: 1px solid var(--border);
		border-radius: 12px;
		background: var(--bg-elevated);
		box-shadow: var(--shadow-pop);
	}

	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.logo {
		display: grid;
		place-items: center;
		width: 30px;
		height: 30px;
		border-radius: 8px;
		background: var(--accent-soft);
		color: var(--accent);
	}

	h1 {
		margin: 0;
		font-size: 18px;
		font-weight: 650;
		letter-spacing: -0.01em;
	}

	.lead {
		margin: -4px 0 4px;
		color: var(--text-muted);
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 5px;
		font-size: 12px;
		font-weight: 500;
		color: var(--text-muted);
	}

	.field input {
		padding: 7px 10px;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--bg);
		font-size: 14px;
	}

	.field input:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -1px;
		border-color: transparent;
	}

	.message {
		margin: 0;
		padding: 8px 10px;
		border-radius: 6px;
		font-size: 13px;
	}

	.error {
		background: var(--danger-soft);
		color: var(--danger);
	}

	.info {
		background: var(--accent-soft);
		color: var(--text);
	}

	.primary {
		padding: 8px 12px;
		border: 0;
		border-radius: 6px;
		background: var(--accent);
		color: #fff;
		font-weight: 550;
	}

	.primary:hover:not(:disabled) {
		filter: brightness(1.06);
	}

	.primary:disabled {
		opacity: 0.65;
		cursor: default;
	}

	.switch {
		margin: 2px 0 0;
		font-size: 13px;
		color: var(--text-muted);
		text-align: center;
	}

	.link {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font-size: inherit;
	}

	.link:hover:not(:disabled) {
		text-decoration: underline;
	}
</style>
