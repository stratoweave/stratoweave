<script lang="ts" module>
  export type NavIconName =
    | 'campaigns'
    | 'images'
    | 'devices'
    | 'groups'
    | 'schedules'
    | 'config'
    | 'apply'
    | 'refresh'
    | 'columns'
    | 'copy'
    | 'download'
    | 'check'
    | 'pace'
    | 'shield'
    | 'bell'
    | 'hourglass'
    | 'play'
    | 'zoom-in'
    | 'zoom-out'
    | 'logout'
    | 'lock'
    | 'users'
    | 'warning';
</script>

<script lang="ts">
  // Line icons on a 24 px grid, drawn in the current text colour. Ported from
  // the sorespo web UI; `campaigns`, `config` and `columns` are fleetmgr's own.
  let { name, size = 18 }: { name: NavIconName; size?: number } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.6"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
>
  {#if name === 'campaigns'}
    <path d="M12 16V4m-5 5 5-5 5 5" />
    <path d="M4 20h16" />
  {:else if name === 'images'}
    <path d="M12 3 3 7.5l9 4.5 9-4.5L12 3z" />
    <path d="m3 12 9 4.5 9-4.5M3 16.5 12 21l9-4.5" />
  {:else if name === 'devices'}
    <rect x="3" y="4" width="18" height="6" rx="1.5" />
    <rect x="3" y="14" width="18" height="6" rx="1.5" />
    <path d="M6 7h.01M6 17h.01M16 7h2M16 17h2" />
  {:else if name === 'groups'}
    <rect x="2.5" y="6" width="7.5" height="12" rx="1.5" />
    <rect x="14" y="6" width="7.5" height="12" rx="1.5" />
    <path d="M10 12h4M5.5 9.5h.01M17 9.5h.01" />
  {:else if name === 'schedules'}
    <rect x="3" y="5" width="18" height="16" rx="1.5" />
    <path d="M3 10h18M8 3v4M16 3v4M7 14h3v3H7z" />
  {:else if name === 'config'}
    <path d="M14 3H5v18h14V8zM14 3v5h5M8 12h8M8 16h5" />
  {:else if name === 'apply'}
    <path d="M14 3H5v18h14V8zM14 3v5h5m-11 6 3 3 5-6" />
  {:else if name === 'lock'}
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  {:else if name === 'users'}
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  {:else if name === 'logout'}
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
  {:else if name === 'refresh'}
    <path d="M20 4v5h-5M4 20v-5h5M20 9a8 8 0 0 0-14-3M4 15a8 8 0 0 0 14 3" />
  {:else if name === 'columns'}
    <rect x="3" y="4" width="18" height="16" rx="1.5" />
    <path d="M9 4v16M15 4v16" />
  {:else if name === 'copy'}
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V6a2 2 0 0 1 2-2h9" />
  {:else if name === 'download'}
    <path d="M12 4v11m-5-5 5 5 5-5M5 20h14" />
  {:else if name === 'check'}
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  {:else if name === 'pace'}
    <path d="M4 17a8 8 0 1 1 16 0" />
    <path d="m12 17 4-5" />
  {:else if name === 'shield'}
    <path d="M12 3 5 6v5.5c0 4.2 3 7.8 7 9.5 4-1.7 7-5.3 7-9.5V6z" />
  {:else if name === 'bell'}
    <path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z" />
    <path d="M10 20.5a2 2 0 0 0 4 0" />
  {:else if name === 'hourglass'}
    <path d="M6 3h12M6 21h12" />
    <path d="M8 3c0 4.5 4 5.5 4 9s-4 4.5-4 9M16 3c0 4.5-4 5.5-4 9s4 4.5 4 9" />
  {:else if name === 'play'}
    <path d="M8 5v14l11-7z" />
  {:else if name === 'zoom-in'}
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4.5 4.5M8.5 11h5M11 8.5v5" />
  {:else if name === 'zoom-out'}
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4.5 4.5M8.5 11h5" />
  {:else if name === 'warning'}
    <path d="M12 4 2.8 20h18.4z" />
    <path d="M12 10v4.5M12 17.2h.01" />
  {/if}
</svg>
