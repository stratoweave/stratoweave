<script lang="ts">
  import { onMount } from 'svelte';

  import { LOGIN_REFUSED, login, logIn } from '#lib/core/login.svelte.ts';
  import { reload } from '#lib/core/reload.ts';
  import logoUrl from '#lib/assets/stratoweave-logo.svg';

  let name = $state(login.name);
  let password = $state('');
  let error = $state('');
  let busy = $state(false);
  let dialog: HTMLDialogElement | null = $state(null);
  let nameInput: HTMLInputElement | null = $state(null);
  let passwordInput: HTMLInputElement | null = $state(null);

  let message = $derived(error || (login.refused ? LOGIN_REFUSED : ''));

  // A modal dialog: it covers the page that a refused login left open,
  // that page's own dialogs too, and nothing under it takes input. It opens
  // again if the browser closes it, as on Escape.
  function open(): void {
    if (dialog?.isConnected && !dialog.open) dialog.showModal();
  }

  onMount(() => {
    open();
    (name ? passwordInput : nameInput)?.focus();
  });

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (busy) return;
    busy = true;
    error = await logIn(name.trim(), password, reload);
    busy = false;
    if (error) {
      passwordInput?.focus();
      passwordInput?.select();
    }
  }
</script>

<dialog
  bind:this={dialog}
  class="login-page"
  aria-labelledby="login-title"
  oncancel={(event) => event.preventDefault()}
  onclose={open}
>
  <form class="card login-card" method="post" onsubmit={submit}>
    <img class="login-logo" src={logoUrl} alt="StratoWeave fleetmgr" width="1732" height="397" />
    <h1 id="login-title">Log in</h1>
    <div class="field">
      <label class="field__label" for="login-name">User name</label>
      <input
        bind:this={nameInput}
        bind:value={name}
        id="login-name"
        class="input"
        name="username"
        autocomplete="username"
        autocapitalize="none"
        spellcheck="false"
        required
      />
    </div>
    <div class="field">
      <label class="field__label" for="login-password">Password</label>
      <input
        bind:this={passwordInput}
        bind:value={password}
        id="login-password"
        class="input"
        type="password"
        name="password"
        autocomplete="current-password"
        required
      />
    </div>
    {#if message}
      <p class="login-error" role="alert">{message}</p>
    {/if}
    <button class="btn btn-primary" type="submit" aria-disabled={busy}>
      {busy ? 'Logging in…' : 'Log in'}
    </button>
  </form>
</dialog>

<style>
  /* The dialog takes the whole window. The card's auto margins center it,
     and on a short screen it scrolls without losing its top. */
  .login-page {
    width: 100%;
    max-width: none;
    height: 100%;
    max-height: none;
    margin: 0;
    padding: var(--sw-space-4);
    border: 0;
    background: var(--sw-bg-deep);
    color: inherit;
    overflow-y: auto;
  }

  .login-page[open] {
    display: flex;
  }

  .login-page::backdrop {
    background: var(--sw-bg-deep);
  }

  .login-card {
    display: grid;
    gap: var(--sw-space-4);
    width: 100%;
    max-width: 360px;
    margin: auto;
    padding: var(--sw-space-8) var(--sw-space-6);
  }

  .login-logo {
    display: block;
    width: 180px;
    height: auto;
    margin: 0 auto var(--sw-space-2);
  }

  h1 {
    font-size: var(--sw-text-xl);
  }

  .login-error {
    font-size: var(--sw-text-sm);
    color: var(--sw-danger-text);
  }
</style>
