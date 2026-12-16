<script lang="ts">
  import { access } from '#lib/core/access.svelte.ts';
  import { errorText } from '#lib/core/errors.ts';
  import FieldText from '#lib/core/ui/FieldText.svelte';
  import Section from '#lib/core/ui/Section.svelte';
  import { changeOwnPassword, passwordError } from '#lib/users/users.ts';

  // The user who is logged in. Changing its own password needs no role: the
  // top checks the current password instead.
  let current = $state('');
  let password = $state('');
  let repeat = $state('');
  // Errors show from the first try on.
  let tried = $state(false);
  let saving = $state(false);
  let statusMessage = $state<{ type: 'success' | 'error'; text: string } | null>(null);

  let errors = $derived({
    current: current ? '' : 'Enter your current password.',
    password: passwordError(password, true),
    repeat: repeat !== password ? 'The passwords differ.' : ''
  });

  async function save(): Promise<void> {
    tried = true;
    const problems = Object.values(errors).filter(Boolean);
    if (problems.length > 0) {
      statusMessage = { type: 'error', text: `Not changed: ${problems.join(' ')}` };
      return;
    }
    try {
      saving = true;
      statusMessage = null;
      await changeOwnPassword(current, password);
      current = '';
      password = '';
      repeat = '';
      tried = false;
      statusMessage = { type: 'success', text: 'Your password is changed.' };
    } catch (saveError) {
      statusMessage = { type: 'error', text: errorText(saveError, 'Failed to change the password.') };
    } finally {
      saving = false;
    }
  }
</script>

<div class="page-header">
  <div>
    <h1>Account</h1>
    <p>Logged in as {access.user}.</p>
  </div>
  <div class="page-actions">
    <button class="btn btn-primary" type="button" disabled={saving} onclick={save}>
      {saving ? 'Saving…' : 'Change password'}
    </button>
  </div>
</div>

<!-- In place before any message, so that a screen reader reads each one. -->
<div role="alert">
  {#if statusMessage?.type === 'error'}
    <div class="error-state status">{statusMessage.text}</div>
  {/if}
</div>
<div role="status">
  {#if statusMessage?.type === 'success'}
    <div class="success-banner status">{statusMessage.text}</div>
  {/if}
</div>

<form
  class="editor"
  onsubmit={(event) => {
    event.preventDefault();
    void save();
  }}
>
  <!-- For password managers: the user that the passwords belong to. -->
  <input type="text" autocomplete="username" value={access.user} readonly hidden />
  <fieldset class="card form-card" disabled={saving}>
    <Section title="Change password">
      <FieldText
        label="Current password"
        password={true}
        value={current}
        error={tried ? errors.current : ''}
        autocomplete="current-password"
        onchange={(v) => (current = v)}
      />
      <FieldText
        label="New password"
        password={true}
        value={password}
        error={tried ? errors.password : ''}
        autocomplete="new-password"
        onchange={(v) => (password = v)}
      />
      <FieldText
        label="Repeat new password"
        password={true}
        value={repeat}
        error={tried ? errors.repeat : ''}
        autocomplete="new-password"
        onchange={(v) => (repeat = v)}
      />
    </Section>
  </fieldset>
</form>

<style>
  .editor {
    max-width: 440px;
  }
</style>
