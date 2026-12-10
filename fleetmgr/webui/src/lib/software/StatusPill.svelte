<script lang="ts">
  import { STATUS_LABEL, STATUS_TONE, type KnownStatus } from '#lib/software/model.ts';

  interface Props {
    status: KnownStatus;
    /** The wire value; shown as a tooltip when the pill does not read as
     * it. */
    raw?: string;
    /** A failed run whose rollback failed too: says so, as it needs an
     * operator. */
    rollbackFailed?: boolean;
  }

  let { status, raw = '', rollbackFailed = false }: Props = $props();
  let tone = $derived(STATUS_TONE[status]);
  let label = $derived(rollbackFailed ? 'rollback failed' : STATUS_LABEL[status]);
  let tip = $derived(
    rollbackFailed
      ? 'The install and its rollback failed: check the device by hand before you try it again.'
      : raw && raw !== label
        ? raw
        : undefined
  );
</script>

<span
  class="pill"
  class:pill-run={tone === 'accent'}
  class:success={tone === 'success'}
  class:warning={tone === 'warning'}
  class:danger={tone === 'danger'}
  class:muted={tone === 'muted'}
  title={tip}
>
  <span class="dot"></span>
  {label}
</span>
