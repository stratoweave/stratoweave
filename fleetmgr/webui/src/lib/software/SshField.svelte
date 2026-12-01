<script lang="ts">
  // The extra adapters of a new device that log in to its SSH server: the
  // IOS XE CLI (iosxe-cli) and SCP, which sends the images from the image
  // folder; and the port of that server.
  interface Value {
    cli: boolean;
    scp: boolean;
    /** As typed; '' for the adapters' own, 22. */
    port: string;
  }

  interface Props extends Value {
    error?: string;
    help?: string;
    disabled?: boolean;
    onchange: (next: Value) => void;
  }

  let { cli, scp, port, error = '', help = '', disabled = false, onchange }: Props = $props();

  const uid = $props.id();
  const TIP = 'Adapters that log in to the SSH server of the device.';
  let metaText = $derived(error || help || ' ');
  let described = $derived(error || help ? `${uid}-meta` : undefined);

  function patch(partial: Partial<Value>): void {
    onchange({ cli, scp, port, ...partial });
  }
</script>

<div class="field" role="group" aria-labelledby={`${uid}-label`}>
  <span id={`${uid}-label`} class="field__label" title={TIP}>Over SSH</span>
  <div class="ssh">
    <label class="opt" title="Connect to the IOS XE CLI too.">
      <input
        type="checkbox"
        checked={cli}
        aria-describedby={described}
        {disabled}
        onchange={(event) => patch({ cli: event.currentTarget.checked })}
      />
      <span>IOS XE CLI</span>
    </label>
    <label class="opt" title="Send images to the device over SCP from the image folder, instead of letting it fetch them.">
      <input
        type="checkbox"
        checked={scp}
        aria-describedby={described}
        {disabled}
        onchange={(event) => patch({ scp: event.currentTarget.checked })}
      />
      <span>SCP</span>
    </label>
    <label class="port-label" for={`${uid}-port`}>port</label>
    <input
      id={`${uid}-port`}
      class="input port"
      class:has-error={!!error}
      aria-label="SSH port"
      aria-invalid={error ? 'true' : undefined}
      aria-describedby={error ? `${uid}-meta` : undefined}
      placeholder="22"
      value={port}
      disabled={disabled || !(cli || scp)}
      oninput={(event) => patch({ port: event.currentTarget.value })}
    />
  </div>
  <small id={`${uid}-meta`} class:field__meta--error={!!error} class="field__meta">{metaText}</small>
</div>

<style>
  .ssh {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .opt {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--sw-text-sm);
    cursor: pointer;
  }

  .port-label {
    font-size: var(--sw-text-sm);
    color: var(--sw-text-secondary);
  }

  /* Out to the edge of the field, as the inputs beside it. */
  .port {
    flex: 1;
    min-width: 0;
  }
</style>
