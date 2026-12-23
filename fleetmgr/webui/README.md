# fleetmgr web UI

A SvelteKit UI for the fleetmgr contract (see ../README.md): fleet
inventory, software images and software upgrade campaigns over RESTCONF.

It is a static SPA served by the fleetmgr top itself, next to its RESTCONF
API on the same origin, so there is no proxy and no CORS:
`acton build webui` (from ../) builds it into `build/`, and `just build`
embeds those files in the binary (`derived_modules` in ../Build.act). The
top serves them with an `index.html` fallback for client-routed pages.
`build/` is committed, so building fleetmgr needs no Node; the build is
byte-deterministic (see `vite.config.ts`) so it only changes with the UI.
Writes send `async: true` so a PATCH returns when the transaction commits
instead of after devices finish applying — a real install takes minutes.

## Run

    # backend, from ../
    just build
    just demo
    # -> http://127.0.0.1:18200/ serves the embedded UI

    # UI development, from ../
    just webui
    # -> http://localhost:3000, /restconf, the image folder routes and /layer proxied to FLEETMGR_API

Type check: `npm run check`. After UI changes: `acton build webui` (needs
Node 22.17 or newer), then `just build` and commit `build/`.

## Guide screenshots and video

Run `npm ci` and `npx playwright install chromium` in `fleetmgr/webui`.
For the clip, install ffmpeg with libx264 on the PATH or set `FFMPEG` to
the executable. Without ffmpeg the script skips the clip and its poster.

Start a fresh [large mock demo](../../docs/operations/fleet-manager/get-started.md#large-fleet-demo)
with `just demo-big` in `fleetmgr`. In another terminal in `fleetmgr`, choose
the captures to refresh.

- `just docs-captures pages` captures the setup pages in about a minute.
  It leaves the campaign state unchanged.
- `just docs-captures` **starts the campaign** and records the Europe
  window. Allow about two hours. Start between 09:00 and 13:30 UTC or
  between 20:00 and 02:30 UTC to keep the other windows out of the clip.

Check that `FLEETMGR_API` points to the demo or leave it unset for
`http://127.0.0.1:18200`. The script checks the 1000 mock devices and 800
campaign members before capturing and again before confirming **Run**.
Review and commit the changed files in `docs/images/fleet-manager/` with
the UI change and refresh the captures before a release.

## Login

The top serves the UI only after a login, and keeps the login in a session
cookie that the browser sends with every request (`src/lib/core/login.ts`). A
`401` sends the tab to the login page, which comes back after the login. The
header shows the user from `/access`, and Log out posts to `/logout`. The
login page is `build/login.html`, which `vite.login.config.ts` builds from
`src/login.html` and `src/login.css`. The top serves it without a login, so
it can load no other file: the build puts the CSS in the page, and the fonts
and the logo in the CSS.

## How it reads and writes

- At start, and on Refresh, the UI asks the top what the user may do,
  `GET /access`: the operations on each top-level node, and whether the
  user has full access (`access.svelte.ts`). It shows every page and
  button. Those that the user may not open or use get a lock and do
  nothing (`AccessLink.svelte`, `AccessButton.svelte`); the forms of a user
  who may only read are disabled. What each page needs is in
  `access.svelte.ts` by route id, and the page's load checks it before it
  reads. A page sets the node that its buttons change once, with
  `setAccessNode`, and each button names its operation, or the page that it
  opens. A page the user may not open says so, and a user who may open no
  page is told that the user has no role. The top also refuses the requests
  that the user's rules do not permit, those for image files and device logs
  included.
- Creates and updates PATCH `/restconf/data` with module-qualified
  wrappers: `"fleetmgr:fleet"` for inventory (devices),
  `"software:software"` for campaigns. The backend rejects a PATCH whose
  target does not exist yet, so nothing PATCHes list entries directly.
  RESTCONF PATCH merges: launching a campaign sends only
  `{name, admin-state: run}`.
- Campaign members are a list of `{name, image}` entries: the name
  references `/fleetmgr:fleet/device`, the image names an entry of the
  image list.
- A new campaign takes three steps, and Back keeps what each holds.
  - Select devices (`DevicePicker.svelte`) lists the devices to tick, with
    the filters of the devices page, and pasted names. A filter menu counts
    the devices of the list shown: available, selected or in a campaign. At
    first none is selected, or the devices given by the devices page, or by
    Copy on a complete campaign. The filters only narrow the list:
    what is selected stays selected, and the bar says how many selected
    devices they hide. A tab counts all its devices, whatever the filters,
    so Selected always says what is selected; the filter row says how many
    the filters leave, as on the devices page. Select all takes every device
    that the filters match. A device that another campaign has acquired
    cannot be selected; one that a complete campaign freed can. Its links
    open in a new tab, so the wizard keeps what it holds.
  - Choose images (`ImagePicker.svelte`) has an image per model, from the
    images that list the model; the family default is preselected when
    exactly one default image lists the model. For a copy, it is the default
    of the family that the copied campaign installed on the model, when
    there is one. Under it is a line for each release that the model's
    devices last reported, with the release they get and whether that is an
    upgrade, the same release or a downgrade (`compareVersions`). The last
    two are left out until their line is ticked. Devices that have not
    reported a model are left out. A model without an image blocks the step
    until one is picked or added, or its devices are left out. The step
    reads the image list again when its tab gets the focus, so it shows an
    image added in another tab.
  - Configure and review has the name and the campaign page's form for
    schedule, pace and limits, next to what the campaign will have: the
    upgrades, the devices left out and why, and how many devices each
    schedule has. The form warns when devices get no window: those with no
    schedule, when others have one and there is no `default-schedule`.
    Create plan sends one PATCH with `admin-state: plan` and the settings
    that differ from their defaults, and opens the campaign page, which
    shows the plan.
- The image list's `url-base`, set on the images page, is where devices
  fetch images from: url-base followed by the image's `file`. A device
  with the `scp` extra adapter gets its images sent over SCP instead. The
  same card sets `prepare-max-bandwidth`, the cap of a campaign that sets
  none, in Mbit/s in the form and bits/s as a string in the leaf. An empty
  field stores the default, 1 Gbit/s.
- Each fleet device entry carries config-false `state/platform`: `os`,
  `version`, `model` and `serial-number` as the device reports them, absent
  until it has connected. The devices list shows them and filters by model
  and version. `state/connected` is `connected`, `device-down` or
  `flotilla-down`, absent until the device first connects; the devices and
  device pages show it as a dot, and the devices list filters by it.
- A redundancy group's entry under `fleetmgr:redundancy-groups` has
  `separation-policy`, `min-separation` and `failure-policy`. A GET omits
  them at their defaults (`spread`, 0 and `continue`), and a group with no
  entry has the defaults. The group pages PATCH all three with each save.
- Pacing is campaign config: `default-schedule` naming a shared
  `maintenance:schedules` entry, `deadline` (seconds since the Unix epoch),
  `target-concurrency` and `max-concurrency` (devices upgrading at the same
  time, defaults 10 and 50). A GET omits leaves left at their default, so
  the UI fills the defaults in. The UI paces by a deadline or by a number
  of devices at once, not both: `target-concurrency` is a floor under the
  deadline's pace, so pacing by the deadline sets it to 1, the slowest
  pace, and pacing by concurrency removes the deadline. A campaign that
  has a deadline opens paced by it. The same form sets
  `notification-period` (days, default 0), `failure-budget` (a
  decimal64 percent, sent as a string; absent for none), `close-margin`
  (percent, default 150) and `stagger` (percent, default 25), the last two
  under Advanced. The campaign page and the new-campaign page have the form
  (`PlanningFields.svelte`). A change on the campaign page PATCHes the leaves;
  clearing the default schedule, the deadline, the failure budget or Max
  bandwidth, or setting Between windows to Automatic, PUTs the entry back
  without the leaf and without `state`, since DELETE on a leaf returns
  500. The controller keeps the devices it has already released, so a
  running campaign can be edited too. With a plan, the campaign page also
  shows the devices at once as devices per hour, from the plan's install
  estimates. Prepare ahead, in the same form, sets `allow-staging`; a merge
  sets it true or false. While it is ticked, the form also sets
  `prepare-before-first-window` and `prepare-during-windows`, merged true
  or false, `prepare-between-windows` and `prepare-max-bandwidth`, in
  Mbit/s in the form and bits/s as a string in the leaf; unticked, a save
  leaves them as they are. Prepare again, on a member's page, merges the
  member's `prepare-attempt` one higher, as the page last read it. Try
  again, on the page of a member whose status for its `attempt` is
  `failed`, `rolled-back` or `not-started`, and for all such members on the
  campaign page, merges each member's `attempt` one higher.
- The campaign page's header names the releases its members go to: each
  member's image's version in the image list, or the one the image's
  name carries. Its tip lists each model's images and how many members
  install them. The device table filters by model, from each row's
  `model` or, for a freed member, its fleet device's; the filter chips
  then count within that model.
- Add devices, on the campaign page, merges new `device` entries, each
  with its `image`, into the campaign. It does not offer the campaign's
  own members, freed ones too: merged again, a member would only get a
  new image. Each model starts with the image that the campaign's members
  of that model install, when they all install the same one. Removing
  members, from the campaign page's device table or from a member's page,
  PUTs the campaign entry back without them and without `state`: one write
  for all of them, so the campaign plans again once.
- Progress is config-false `state` under each campaign, merged into GET
  responses; each `device-status` row also carries `version`, `model`,
  `stage`, `reason`, the `precheck` and `postcheck` verdicts, the `attempt`
  its status is for and, while the campaign holds the member, `held` and
  `held-by`. While a `prepare` job transfers the image, its `progress`
  draws a bar and the UI drops the bytes from its `message`. The progress bar comes from the counters `total`,
  `in-progress`, `succeeded`, `up-to-date`, `failed` and `held`, read with
  `fields` between state reads of a large campaign, and splits `failed`
  into failed and rolled back, and `held` into down, not answered and the
  rest, by the last rows read. Its legend counts each share in the plan
  timeline's colours, and is the key to the timeline's cells too.
  The redundancy groups card and the timeline's colours take
  `held` and `held-by` as they are; the UI does not work out holds itself.
  `state/plan` is the planner's layout: the windows it places devices into
  (`start`/`end` as seconds since the Unix epoch, one `device` entry per
  member with `estimated-start` and `estimated-duration`), plus an `alarm`
  list for what does not fit, with one entry per device that fits no
  window; the campaign page counts the alarms in a pill by its state,
  which opens to them and to the held devices by why they are held. The
  pill also counts the devices whose post-check is failing.
  A released device stays in the window it was released in, with
  `started`, and `finished` once done, instead of `estimated-start`.
  Members in no plan window are not actuated; the UI shows them as one
  count that expands to the device list. The plan timeline draws these
  times on the wall clock with a marker for now, and the campaign's
  device tables show each member's times in a When column: its start and
  finish, ~ before an estimate, and the day when it is not today.
  With `allow-staging`,
  each plan `device` that prepares ahead also has `prepare-start`, and the
  plan has `prepare-concurrency`, the most members that prepare at once.
  For a campaign that leaves them to the plan and the image list, the form
  shows the plan's `prepare-between-windows` next to an automatic Between
  windows, and its `prepare-max-bandwidth` in an empty Max bandwidth.
- A campaign's `state/completed` says when it was complete: every member
  done, and freed for other campaigns. The campaign page and list then show
  the campaign as complete in place of its `admin-state`, which stays `run`.
  The page offers Copy in place of Pause, and the list on the campaign's
  row. Copy opens New campaign with the campaign's devices selected, as
  pasted names, and its schedule, pace and limits; a deadline that has
  passed is left empty. The images start from the defaults, as on any new
  campaign. The list has only the members' names, so its Copy reads the
  campaign's config first.
- Reads of the fleet and of the campaigns ask with the RFC 8040 `fields`
  parameter for only what the page shows; `src/lib/software/model.ts` has
  one constant per selection. The fleet list (`data/fleetmgr:fleet`
  without credentials, mock settings or any device state but the
  platform, 14 MB at 100k devices) is cached in the browser for 30 s and
  shared by the devices, groups and new-campaign pages and the search. A
  write through the RESTCONF client drops the cache and Refresh bypasses
  it; changes made elsewhere show when it expires. The devices page takes
  a cached list only up to 10 s old.
- The campaigns, schedules and groups pages read the campaigns with
  `content=config` (RFC 8040), which leaves out the published state: the
  device rows and the plan, most of the subtree once a campaign has
  members. The new-campaign page reads each campaign's members and the
  `freed` of its device rows, to leave out only the devices that a
  campaign has acquired. The campaigns list adds each campaign's counters,
  `completed` among them, and alarm lines from one GET of its `state` with
  `fields`, which costs the server the same as a leaf GET at any campaign
  size.
- Polling. The campaign page ticks every 1.5 s, one tick at a time and
  none while the tab is hidden. A campaign with up to 600 members gets its
  `state` node (plan and per-device rows, ~150 B per member) every tick; a
  larger one its counters (`.../state?fields=total;in-progress;...`) every
  tick, and its `state` every 12 s, or 6 s after the last one when
  `failed` moved. Every 12 s the page reads the campaign's config with
  `content=config`, which is how a change made elsewhere or a deletion
  shows. Until a campaign has published state, when its state paths 404,
  the page reads the whole entry instead, which is small then. Each read
  is numbered when it starts, and an answer older than what is shown,
  than the page's last write, or for another campaign is dropped. The list
  page GETs the counters of up to six running campaigns every 2 s,
  busy ones first, and reloads the list every 30 s; a polled counter shows
  only while it is newer than the reload. The devices page GETs
  `state/connected` and the platform of every device every 10 s, which
  takes the top about 0.1 s at 10k devices and 0.8 s at 100k, and keeps the
  rest of its list as loaded. Nothing ever polls
  `GET /restconf/data` — it also hauls the full yang-library.
- Schedules are the shared `maintenance:schedules` entries: a name, a
  `utc-offset` in minutes and a `window` list keyed by a numeric `id`.
  A window has an optional `description` and `at`, the local time of day
  a rule opens. It has an optional `date` for a one-time window, a
  `duration` and an optional `day` leaf-list. A monthly window has
  `month-day` or `week`. `first-date` and `last-date` are optional. The
  editor gives a
  new window the lowest free `id` and shows the description as the
  window's label. New names are limited to letters, digits, dots, dashes and
  underscores since they end up in URLs; an existing entry opens and saves
  whatever its name. Creating one PATCHes the datastore root; saving an
  existing one PUTs the whole entry, because a rule removed in the editor
  has to disappear and a merging PATCH cannot remove a list entry.
  Removing a leaf on its own fails upstream (DELETE on a leaf returns
  500), which is another reason the editor replaces entries. The schedules
  page draws a week of every schedule's occurrences in the viewer's local
  clock; the occurrences are generated the way the planner generates them,
  so what the calendar shows is the supply of windows a campaign will be
  placed into. The calendars start on today and step seven days at a
  time, up to the planner's 730 days. Next window jumps to the days of the
  first window after those shown; on the freeze dates page Next freeze
  jumps to the next freeze. In the editor an upcoming window's time shows
  its days on the calendar, to drag it there. The editor types a window like a calendar event: starts,
  ends (the same day up to six days later; a new start keeps the length)
  and repeat (does not repeat, every day, every weekday, every weekend,
  weekly on picked days, or monthly). Does not repeat writes the `date`.
  Monthly opens on picked dates (`month-day`; a month without the date
  skips it) or on picked weekdays of the first to fourth or last week of
  the month (`week` and `day`, e.g. the second Tuesday). A week with no
  weekday picked opens every day of that week. Days of the month win over
  a week, as in the planner. From and until write `first-date` and
  `last-date`. A one-time window shows them only when it has one from the
  API; a switch to does not repeat drops them. A date that is not one,
  e.g. `2027-02-30` from the API, or a year before 2000, as a date input
  makes of a typed 27, is an error, not dropped, as is a half-typed date
  (the input gives '', which would be no bound). A window that opens on
  none of the days from its first to its last date is an error. An empty
  `day` list means every day, so weekly needs at least one day. Two
  windows of one kind may open at the same time only on different days
  (the planner would count only the longer one). A one-time window may
  open with a repeating one, and a monthly window with a weekly one or a
  monthly one of the other kind, e.g. a long window for one weekend. The
  calendar then shows the longer. The editor's list of upcoming windows
  covers the planner's 730 days. Like the planner, it also shows a window
  that opened on an earlier day and is still open. The time zone is a fixed `utc-offset` picked from the usual
  offsets, a new schedule defaulting to the browser's. In the editor the
  calendar edits the rules: drag a window
  to move it, an edge to resize it, or across an empty stretch of a day to
  add one, in quarter-hour steps. A rule has one opening time, so moving
  one window moves all of its weekdays in time, and past midnight its
  first and last date too. Sideways only the dragged weekday moves: a
  rule on that weekday alone moves its first and last date along, a rule
  on more days stretches them to keep the dragged window. A one-time
  window moves its date, and its first and last date with it; a monthly
  one keeps its days and moves in time only. A window drawn with the start and length of a weekly row
  joins that row, unless the row has a first or last date. The calendar
  places times by the viewer's wall clock, so on a daylight-saving day
  the hour lines keep their times. A new schedule checks that its name is
  still free right before it is created, since the create merges.
- A schedule's `freeze` list, keyed by `id` like the windows, holds local
  days on which no window runs: `start` and `end` dates, both included,
  and an optional `description` shown as the label. A window open for any
  part of a frozen day is left out whole, as the planner does. The editor
  lists them under Freeze dates; a new one is today in the schedule's
  zone, and a new first day takes the last one along when it would end
  before it. The calendars hatch frozen days in the schedule's colour and
  the schedules table lists them under the windows.
- The `freeze` list of `maintenance:schedules` itself freezes all
  schedules, each in its own zone; a campaign without a schedule does not
  freeze. Freeze dates on the schedules page edits it at
  /schedules/freezes, so a new schedule cannot be named `freezes` (nor
  `new`). A save writes each freeze on its own: PATCH the new ones into
  the datastore root, PUT the changed ones, then DELETE the removed ones,
  so a day that moves to a new freeze, or out of a removed one, stays
  frozen. A day that moves from one changed freeze to another can be open
  between their PUTs. A PUT of the list would need the whole schedules
  container. The save
  reads the freezes first and stops when someone changed them since the
  page loaded. The calendars
  hatch these days grey, one block for the schedules that share a zone.
- Add device and Import PATCH new fleet entries. `credentials` has the
  username, the password when typed and the private key file picked, as one
  `key` entry named by the file name; the file is read in the browser, and
  one with a passphrase is refused, since the adapters take none. With an
  address the entry gets an `address` named `oob` and needs a password or a
  key; without one it is a mock. Over SSH adds the `extra-adapter` entries
  `iosxe-cli` (IOS XE CLI) and `scp` (SCP, on by default), both with the
  port typed, only to a device with an address.
- A device's page sets its settings in one form, `file-transfer/vrf`
  and `software/install-protocol` among them, and its `extra-adapter`
  list, which offers `iosxe-cli` and `scp`.
- A device binds to a schedule with the `schedule` leaf on its fleet
  entry. Binding merges, so one PATCH binds any number of devices (1000
  in about a second). Unbinding PUTs each entry back without the leaf,
  one device at a time, since DELETE on a leaf returns 500. Every binding
  write re-plans the campaigns, about half a second with a 1000-member
  campaign, so unbinding many devices takes minutes; leaving the page
  stops it. The leafref is not validated upstream, so the UI offers only
  existing schedules and flags bindings to a missing one.
- Images are `stratoweave-images:images/image` entries keyed by `name`,
  which campaign members name, with `file`, the path of the image's file in
  the top's image folder (`--software.image-dir`), such as
  `iosxe/17.18/c8000v-universalk9.17.18.03a.SPA.bin`, the name when absent;
  each has `os`, `version` and a `model` leaf-list. The `checksum` list,
  keyed by `algorithm` (`md5`, `sha256`, `sha512`), holds the digests the
  vendor publishes: one Checksum field takes them separated by spaces, the
  number of hex digits tells the algorithm, and they are saved lowercase.
  `size` (bytes, a JSON number) comes from the file on upload; the image
  page shows it and a save keeps it. Adding one PATCHes the
  datastore root, which merges into an image of the same name rather than
  fail, so the add reads the image names again first and refuses one that
  exists; saving one PUTs the whole entry, so a model removed in the form
  disappears (DELETE on a leaf returns 500); deleting one, from its row in
  the list or on its page, DELETEs the entry and then its file at
  `/image-file/{file}`, where a 404 counts as removed. The form requires
  `os`, `version` and a model, though the YANG does not. A model is added
  by Enter or by picking a suggestion; other text left in the model field
  blocks the save, so a half-typed model is neither lost nor saved. The
  suggestions are the models the fleet's devices report in
  `state/platform/model`, with how many devices report each, read with
  `fields`, then the models only other images list.
- An image also has a `family` and a `default` flag. A family has at most
  one default; the YANG says so, but the server does not check it yet, so
  the UI keeps it. Ticking Default in the form takes the default over
  from the family's current one: an add clears it in the same PATCH, an
  edit PATCHes it clear first and then PUTs the entry.
- Image files dropped on the image pages, or picked with Upload images,
  open a table with one row per file. An IOS XE name
  (`<family>.<version>.SPA.bin`) fills OS, version and family, in the
  table and in the one-image form until they are typed; the operator picks the models
  or copies them from the newest older image of the same family. Upload
  sends the files one at a time, each in one PUT to `/image-file/{name}`,
  which stores it in the top's image folder (`--software.image-dir`), and
  then PATCHes that file's entry. A row can be the default of its family
  (the Default column): ticking it clears the other rows of that family, and its PATCH clears
  the family's current default. A row that is done leaves the table; a
  failed one shows why, and Upload sends it again from the start. Leaving
  the page stops the upload, so while one runs the page asks first. Names
  the folder refuses and empty files are flagged before any upload. Files
  dropped on the one-image form replace it; what was typed there goes to
  the row of the same file name, and with no such row the form asks
  before it is lost.
  Without an image folder `/image-file` answers 404, and the page says so
  and uploads nothing.
- The images page is a file manager over one tree: the folders and files of
  `GET /image-file` (every file and folder, by path) and the images of the
  list, each placed at its `file`, with the folders on those paths. The
  folder shown is in the URL, `/images?folder=iosxe/17.18`; an image's page
  stays at its name, `/images/{name}`. A trail of the folders above it opens
  them. Folders come first, then the images by the column picked; a row
  shows the file name, and the image's name under it when the two differ. A
  list entry whose file is not in the folder says "no file", and a file the
  list lacks shows with "not listed · add", which opens the add form for
  that file (`/images/new?file={path}`). New folder PUTs
  `/image-folder/{path}`; uploads, by drop or Upload images, go into the
  folder shown: each image is named by its file name, with `file` the
  folder and that name. An upload whose name is already an image's, or
  whose path is another image's file, is refused in its row; the names are
  read again before each file is sent and before its entry is added, so one
  added meanwhile stops it too, and a PATCH never merges into another
  image. Rows have a menu, also on a right-click: Edit (or Open, or Add),
  Rename, Move to… with a folder picker, and Delete. Checked rows,
  shift-click for a range, move and delete together, and rows dragged onto
  a folder row or a folder in the trail move there. A move POSTs
  `/image-move` for the file or folder, then one PATCH sets the `file` of
  every image whose file it took along. The images keep their names, so
  campaigns follow: their members get the new URL, and those that answered
  or finished keep their status, since the target release is the same. The
  move and rename dialogs say which campaigns install the images. Without an
  image folder nothing moves, as the files would not follow. Delete takes
  the list entries out, then DELETEs the file or `/image-folder/{path}` with
  everything in it; it warns, and does not refuse, when a campaign uses an
  image. The search field matches folders by name and images as the old
  filter did, in the folder shown and every folder in it, each match with
  the folder it is in.
- The devices page searches names, addresses, serial numbers and
  descriptions, and shows the text it found under the name when no column
  shows it. Each of its filters takes any number of values, from a menu
  that lists the values the devices have and how many have each when the
  other filters apply (`facetOptions` in `selection.ts`). Any column
  sorts; devices with nothing in it come last. The new-campaign and Add
  devices pages have the same filter row (`DeviceFilters.svelte`) and the
  same table (`DeviceTable.svelte`). Which columns show is one choice for
  all of them, kept in the browser's `localStorage`
  (`column-choice.svelte.ts`). The bars under these lists and under a
  campaign's devices say what is selected in the same words
  (`SelectionSummary.svelte`). In these tables, the box in the head selects
  every device that the filters match, on every page, not only the page
  shown.
- The filters, the sort order and the page of the devices page and of a
  campaign's device table are in the URL (`list-view.svelte.ts`), so a
  reload and a shared link show the same rows. A filter with more values
  repeats its parameter, as in `?model=C8000V&model=ISR4331`, and
  `?schedule=` lists the devices bound to none. A change replaces the
  history entry and reads nothing. The selection, the open cards and the
  scroll position are kept with the history entry, as SvelteKit snapshots,
  for Back, Forward and a reload. A breadcrumb opens the list as it was
  left, without the selection; the sidebar opens it with no filters.
- Search (Search in the header, or Ctrl/⌘+K) jumps to a page, campaign,
  image, device or schedule by name, and to a device also by what the
  devices page searches. It reads the four lists through the 30 s read
  cache the devices page uses, so at 30k devices a first open takes about
  0.4 s and a reopen none. Each group shows at most 8 matches and then a
  Show all row to its list page; for devices that page opens with the same
  search (`/devices?search=`).
- Per-device status values: `pending`, `unknown`, `up-to-date`,
  `upgrade-needed`, `in-progress`, `succeeded`, `failed`, `rolled-back`.
  The `succeeded` counter includes `up-to-date`, `failed` includes
  `rolled-back`; `pending`/`unknown` count into nothing, so counters need
  not sum to `total`. Status is not latched — it tracks live device state
  until the campaign is complete and keeps each member's result.
- The Config page shows layer 0, the top's configuration, from
  `GET /layer/0` (next to RESTCONF, not under it): `content=config`,
  `nonconfig` (the state its transforms publish, such as campaign
  progress) or `all`, as JSON, XML or AData. The choice is in the URL, so
  Refresh reads it again.
- The Apply config page PATCHes `/restconf/data` with a JSON or XML body
  as typed, so it merges. An XML body without a `<data>` root gets one:
  the top answers 204 to a bare top-level element and drops it. So the
  page takes what the Config page shows, in JSON or XML.
- The Users page lists the names in `/users` (`fields=user(name)`) and
  each user's role: the NACM groups that list the user. Add user PATCHes
  `/restconf/data` with the user and its group. A change of role PUTs each
  group that the user leaves or joins. Delete takes the user out of its
  groups first, so a later user of that name gets no old role. The browser
  hashes a password with `bcryptjs` (bcrypt, cost 10), as `/users` takes no
  clear text. The logged-in user cannot delete itself or change its own
  role.

## Campaigns

Campaigns are the model's own concept and nothing more: created in plan,
launched by merging `{name, admin-state: run}`. The planner fits the members
into the configured windows with as many devices at once as the deadline
demands, at least `target-concurrency` and at most `max-concurrency`; the
plan is published in plan and in run alike, so the layout and its alarms
are visible before anything is actuated. In run the
controller releases devices a few at a time as their window opens and
completions come in; the estimated starts follow that release schedule, and
the campaign page draws them on a timeline, one cell per device, that takes
the live status as the run passes them. Pointing at a cell, tapping it,
or moving to it with the arrow keys names the device and its times under
the chart; a click, a second tap or Enter opens the device.
Below it, each device's run is a
chain of its steps, prepare, pre-check, install, post-check and commit: the
step running now pulses, a failed step is red with a cross, and a rollback
shows as ↺ after it; the device's `reason` says why the run stopped. The
campaign page lists its failed devices right under the plan. A run whose
rollback failed too is rollback failed, and comes first: its device needs
an operator.
A run whose prepare failed for a transient reason waits at prepare, and its
detail says that it waits to prepare again, with the device's message. A
device that a campaign freed after a rollback keeps no check verdicts: its
post-check and commit show as not known, with a dashed ring. A
device that waits for its window shows prepare running while it prepares
its target ahead, and done once it has; while its prepare waits to be
tried again, the step does not pulse. Next to
the chain, the message of the device's `prepare` or `install` says what the
device does now, as `add: extract`, with a bar while the prepare transfers
the image, and at the commit when the commit window ends. Once half of
the `timeout` of a running post-check has passed, a warning counts down to
the rollback. The UI
adds no semantics the model does not carry —
anything done here can be done identically over NETCONF or plain RESTCONF.
Two rules go beyond the model, in the wizard and on the campaign page: a
newly set deadline must lie ahead, and the pace comes from a deadline or a
number of devices at once, not both. Status tracks live device state
until the campaign is complete. Pause merges `admin-state: plan`:
members that upgrade stop before their install and go on when the
campaign runs again. The campaign's header counts its failures against
`failure-budget`, in whole devices as the campaign rounds them: amber
when two more failures, or a fifth of the budget, would stop it, and red
once more have failed than it allows, when no more devices start.
A campaign in run that is over its budget then shows as over budget in
place of running, on its page and in the campaigns list, which reads each
campaign's `failure-budget` for it.

With `allow-staging` (Prepare ahead), members copy their image before
their window. A member's prepare is scheduled, preparing, retrying,
prepared or failed from its `prepare` job while it waits for its window,
and only when the job is for its `target-release` and its
`prepare-attempt`; a member without a report yet, or whose job is for an
earlier `prepare-attempt`, is scheduled. Retrying is a prepare that failed
for a transient reason and that the device tries again. A failed prepare
is a warning: the device copies its image in its window. When a waiting
member's prepare failed or retries, its page has Prepare again, which
raises its `prepare-attempt` so that the campaign lets it prepare again.
Until its device prepares for that `prepare-attempt`, the page says that
it waits to prepare again. Once the member's window run starts, that run
fills the same `prepare` entry, so the member only counts as released. A
bar over the timeline counts the prepared, preparing, retrying and failed
members; its tooltip adds when the last prepare starts and names the
failed ones. On the timeline, a waiting member's cell shows its prepare
once it has started, and a window that has not opened says how many of its
members that prepare ahead are ready. The Prepare chip, after the
timeline's zoom buttons, hides the bar, the cells' prepare colours and the
plan's prepare alarms;
the browser keeps the choice. The device list gets a Prepare column and a
prepare failed filter.

Sharding is internal: the top places each device on a flotilla by its
name, and nothing in the UI shows the placement.
