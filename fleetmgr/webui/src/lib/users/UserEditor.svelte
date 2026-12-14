<script lang="ts">
  import { untrack } from 'svelte';
  import { goto } from '$app/navigation';

  import { NACM, USERS, access, may, setAccessNode } from '#lib/core/access.svelte.ts';
  import { errorText } from '#lib/core/errors.ts';
  import { leaveNotice } from '#lib/core/notice.ts';
  import AccessButton from '#lib/core/ui/AccessButton.svelte';
  import ConfirmDialog from '#lib/core/ui/ConfirmDialog.svelte';
  import FieldSelect from '#lib/core/ui/FieldSelect.svelte';
  import FieldText from '#lib/core/ui/FieldText.svelte';
  import Section from '#lib/core/ui/Section.svelte';
  import {
    type Group,
    createUser,
    deleteUser,
    nameError,
    passwordError,
    rolesOf,
    setPassword,
    setRole
  } from '#lib/users/users.ts';

  // user is null for a new user. names are the users there are.
  let { user, names, groups }: { user: string | null; names: string[]; groups: Group[] } = $props();

  setAccessNode(USERS);

  const isNew = untrack(() => user === null);
  const op = isNew ? 'create' : 'update';
  const loadedRole = untrack(() => (user ? (rolesOf(user, groups)[0] ?? '') : ''));
  let name = $state('');
  let role = $state(loadedRole);
  let password = $state('');
  let repeat = $state('');
  // Errors show from the first save on.
  let tried = $state(false);
  let saving = $state(false);
  let deleting = $state(false);
  let confirmDelete = $state(false);
  let statusMessage = $state('');

  // Not for the logged-in user: it could lock itself out.
  let self = $derived(!isNew && user === access.user);
  let roleOptions = $derived([
    { value: '', label: 'No role' },
    ...groups.map((g) => ({ value: g.name, label: g.name }))
  ]);
  let errors = $derived({
    name: isNew ? nameError(name.trim(), names) : '',
    password: passwordError(password, isNew),
    repeat: repeat !== password ? 'The passwords differ.' : ''
  });
  let dirty = $derived(isNew || role !== loadedRole || password !== '');

  async function save(): Promise<void> {
    tried = true;
    const problems = Object.values(errors).filter(Boolean);
    if (problems.length > 0) {
      statusMessage = `Not saved: ${problems.join(' ')}`;
      return;
    }
    try {
      saving = true;
      statusMessage = '';
      if (user === null) {
        await createUser(name.trim(), password, role);
        leaveNotice(`Added user ${name.trim()}.`);
      } else {
        if (password) await setPassword(user, password);
        if (role !== loadedRole) await setRole(user, role, groups);
        leaveNotice(`Saved user ${user}.`);
      }
      await goto('/users', { refreshAll: true });
    } catch (saveError) {
      statusMessage = errorText(saveError, 'Failed to save the user.');
    } finally {
      saving = false;
    }
  }

  async function handleDelete(): Promise<void> {
    confirmDelete = false;
    if (user === null) return;
    try {
      deleting = true;
      statusMessage = '';
      await deleteUser(user, groups);
      leaveNotice(`Deleted user ${user}.`);
      await goto('/users', { refreshAll: true });
    } catch (deleteError) {
      statusMessage = errorText(deleteError, 'Failed to delete the user.');
    } finally {
      deleting = false;
    }
  }
</script>

<div class="page-header">
  <div>
    <h1>{user ?? 'Add user'}</h1>
  </div>
  <div class="page-actions">
    {#if !isNew && !self}
      <AccessButton
        op="delete"
        class="btn btn-secondary btn-danger-ghost"
        disabled={saving || deleting}
        onclick={() => (confirmDelete = true)}
      >
        Delete
      </AccessButton>
    {/if}
    <a class="btn btn-secondary" href="/users">Cancel</a>
    <AccessButton {op} class="btn btn-primary" disabled={saving || deleting || !dirty} onclick={save}>
      {saving ? 'Saving…' : isNew ? 'Add user' : 'Save user'}
    </AccessButton>
  </div>
</div>

<!-- In place before any message, so that a screen reader reads each one. -->
<div role="alert">
  {#if statusMessage}
    <div class="error-state status">{statusMessage}</div>
  {/if}
</div>

<form
  class="editor"
  onsubmit={(event) => {
    event.preventDefault();
    void save();
  }}
>
  <fieldset class="card form-card" disabled={!may(USERS, op)}>
    <Section title="User">
      {#if isNew}
        <FieldText
          label="Name"
          required={true}
          value={name}
          error={tried ? errors.name : ''}
          mono={true}
          placeholder="e.g. alice"
          autocomplete="off"
          onchange={(v) => (name = v)}
        />
      {/if}
      <FieldSelect
        label="Role"
        value={role}
        options={roleOptions}
        disabled={self || !may(NACM, 'update')}
        help={self ? 'You cannot change your own role.' : ''}
        onchange={(v) => (role = v)}
      />
      <FieldText
        label={isNew ? 'Password' : 'New password'}
        required={isNew}
        password={true}
        value={password}
        error={tried ? errors.password : ''}
        help={isNew ? '' : 'Leave empty to keep the password.'}
        autocomplete="new-password"
        onchange={(v) => (password = v)}
      />
      <FieldText
        label="Repeat password"
        password={true}
        value={repeat}
        error={tried ? errors.repeat : ''}
        autocomplete="new-password"
        onchange={(v) => (repeat = v)}
      />
    </Section>
  </fieldset>
</form>

<ConfirmDialog
  open={confirmDelete}
  title="Delete user"
  message={`Delete user ${user}?`}
  confirmLabel="Delete"
  confirmClass="btn-danger"
  oncancel={() => (confirmDelete = false)}
  onconfirm={handleDelete}
/>

<style>
  .editor {
    max-width: 440px;
  }
</style>
