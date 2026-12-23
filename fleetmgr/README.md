# fleetmgr — layered fleet management

`fleetmgr` is the top of the layered deployment. It owns the complete
per-device inventory and generic software upgrade campaigns. It places each
device on one of its ten flotillas, `flotilla-1` to `flotilla-10`, by a hash
of the device name, so a device always lands on the same flotilla.

`flotilla` is the bottom. It has no application CFS layer: its northbound is
the standard StratoWeave RFS, and every `/device` entry is managed directly as
an IOS XE device.

    fleetmgr CFS /fleet/device{cpe, type=iosxe}
        -> fleetmgr RFS /rfs{flotilla-1}/device{cpe}, flotilla-1 from hash(cpe)
        -> NETCONF -> flotilla RFS /device{cpe}
        -> IOS XE adapter -> physical or mock IOS XE device

    flotilla operational datastore /device{cpe}/software/state
    and /device{cpe}/state/platform
        -> one on-change subscription per device
        -> fleetmgr RFS /rfs{flotilla-1}/device{cpe}/state
        -> fleetmgr CFS /software/upgrade-campaign/state
           and /fleet/device{cpe}/state/platform and state/connected

    flotilla RFS /rfs{cpe}/device-health
        -> periodic BGP, interface and OSPF subscriptions while a check runs
        -> the device's software upgrade pre-checks and post-checks

There is no range expansion. A flotilla assigned 500 devices receives 500
complete `/device` entries, including addresses, credentials, SSH options, policy,
mock and debug settings, feature flags, and software intent.

## Build

    just build

Set `ACTON=/path/to/acton` when the compiler is not on `PATH`. The build
produces both binaries. `just build` builds them with `--release`, optimized
for execution speed and without debug symbols.

The modules of both system specifications, such as `fleetmgr.sysspec` and
`flotilla.layers.y_0`, are derived modules. The entry in `derived_modules`
of `Build.act` names them, with the function `spec.derive_modules` of
`src/spec.act` and the YANG files below `spec/yang/` as its input files. A
build runs the function when a YANG file is changed, added or removed, and
writes the source of the modules below `out/derived/src/`. The modules have
no file under `src/` and are not committed.

## Ten-flotilla subprocess demo

The demo uses default credentials on the top and all ten flotillas.
Start the top from `fleetmgr`.

    just demo

The top starts ten `flotilla` subprocesses and waits for every NETCONF listener
before starting its own runtime. `just demo` generates a hundred mock IOS XE
devices, `cpe-0001` to `cpe-0100`, five router models in four families, and
`fleet-upgrade`, a planned campaign over 80 of them to 17.18.03a. The other
20 are in no campaign, to pick for a new one in the web UI. Most devices run
17.15.04, the release before the target, 15 run an older 17.12.03 and 5
already run 17.18.03a. Every device takes 120 to 150 s to upgrade, and ten of
them, picked by a fixed shuffle so the grids show no pattern, fail in one of
the mock's nine ways. The campaign's regional windows open within three
minutes of the start, so it is ready to run: each member reads the release
it runs, and the campaign holds every install until it is set to `run` and
its window opens.
`demo-images.xml` fills the image list with test IOS XE images, the four
families in three releases, each family in its own folder, `c1100`,
`isr4300`, `c8000be` and `c8000v`, with 17.18.03a the default. The demo
makes an empty file of each image's size in `out/images`, sparse so it
takes no disk, and keeps image files uploaded in the web UI there too. The
mocks copy files of the image's size, so a transfer shows its percent. The processes use
these ports:

    process          HTTP          NETCONF
    fleetmgr         18200         12900
    flotilla-1..10   18201..18210  12901..12910

A flotilla takes its settings only from the command line that the top
builds, which carries the top's `software.image_dir`. Settings in the top's
environment, such as `STRATOWEAVE_DB`, apply to the top alone.

`just demo` is `just demo-fleet 100 8 16 10 120-150 3600 all`, and `just
demo-fleet 100 8 16 10` the same with eight-second installs, for a quick
run. `just demo-fleet` takes the knobs, a hundred devices by default or
`just demo-fleet 1000` for more: `cpe-0001`
onwards, spread over the flotillas by name hash, with quick eight-second
installs, three regional schedules, europe, americas and asia, whose
one-hour windows open half a minute, a minute and a half and two and a half
minutes after the top starts, and `fleet-upgrade`, a planned campaign over
four fifths of them. Every
thirtieth device and the next form a redundancy group, `site-0001` and on,
and `cpe-0003` to `cpe-0005` form `hub`, which packs with a minute between
upgrades and starts with `cpe-0005`. The
positional knobs are the device count, the target and maximum number of
devices upgrading at once, the failing share in percent, the install
duration in seconds or a range, the window length in seconds, and which
schedules open soon rather than at their local midnight. `just demo-big`
is `just demo-fleet 1000 10 20 10 120-150 14400 europe`: a thousand
devices with `just demo`'s knobs, 120 to 150 s installs and a tenth failing
one of the mock's nine ways, picked by a fixed shuffle so the grids show no
pattern, in four-hour windows with ten devices at once, where only europe
opens right away and americas and asia wait for their midnight, as a real
fleet's windows would. The files land in `out/`; a thousand devices come up
in about half a minute and take about a gigabyte of memory. `just
demo-reschedule` reopens a running demo's windows shortly; give it the same
window length and schedule list, `just demo-reschedule 14400 europe` for the
big demo.

`just run` starts the same top and flotillas with no devices, images or
campaigns.

For bottom-node development, `just flotilla` still starts one standalone
instance on the first flotilla's ports. Do not run it alongside `just demo`.

Mock devices take three leaves under `mock/software`. `upgrade-duration` is how many
seconds a whole software upgrade takes; the mock spreads it over the
operations as measured on a lab c8000v (the numbers are in
`docs/reference/software-upgrade.md`), and absent or 0 completes each
operation at once. `upgrade-duration-variance` lets each upgrade take up to
that percentage longer or shorter, 20 by default, drawn at random per
upgrade, so devices released together do not all finish together. `failure`
names one IOS XE failure to reproduce: `download-failed`, `add-failed`,
`activate-refused`, `commit-failed` or `reverts`, or one that fails an
upgrade check: `bgp-down` keeps the BGP session idle from the start, so the
pre-check refuses, while `bgp-lost` keeps it idle on the new release,
`interface-lost` takes the line protocol of GigabitEthernet0/0/1 and
Virtual-Access2 down on the new release, and `ospf-lost` keeps the OSPF
neighbor 10.255.0.3 in init on the new release, so the post-check fails and
the activation is aborted. The mock serves seven interfaces,
GigabitEthernet0/0/0 to 0/0/2 (0/0/2 shut), Loopback0, NVI0,
Virtual-Access1 and Virtual-Access2, and two full OSPF neighbors on
GigabitEthernet0/0/0, 10.255.0.2 and 10.255.0.3. `mock/platform` takes
`version`, the release the device runs before any upgrade, 17.18.02 when
absent, and `model` and `serial-number`, the chassis the device reports,
C8000V and 9ABCDEFGHIJ when absent; the demo devices report five IOS XE
models in a rough field mix, each with its own serial number. In `just
demo` ten devices each reproduce one of the nine failures, named in their
description: `cpe-0036` fails its commit, so the campaign aborts it and it
ends `rolled-back`, while `cpe-0035` fails its download and ends `failed`.
`cpe-0010` refuses on its pre-check, and `cpe-0099`, `cpe-0009` and
`cpe-0032` roll back on their post-checks, which miss a BGP session, an
interface and an OSPF neighbor. `cpe-0017` and `cpe-0031` already run the
target and end `up-to-date`.
The leaves are read when the device is created; change them by deleting and
re-creating the device.

Inspect the top CFS and the bottom RFS independently:

    curl -u admin:admin -H "Accept: application/yang-data+json" \
      http://127.0.0.1:18200/restconf/data

    curl -u admin:admin -H "Accept: application/yang-data+json" \
      http://127.0.0.1:18201/restconf/data

The second response should contain the `stratoweave-rfs:device` entries the
top placed on `flotilla-1` and rendered there, twelve in the demo.

Follow a campaign's state from the top, `fleet-upgrade` unless named:

    just watch-campaign       # print each change until every device settled
    just campaign-status      # print one current snapshot

Set `FLEETMGR_API` to point these targets at a top node on another address.

## Campaigns

The [Fleet Manager guide](../docs/operations/fleet-manager/index.md) tells operators
how campaigns work and how to use them:

- [Run a campaign](../docs/operations/fleet-manager/campaigns.md) and
  [Handle failed devices](../docs/operations/fleet-manager/failures.md)
- [How Fleet Manager plans a campaign](../docs/operations/fleet-manager/planning.md) covers windows, pace,
  promises, pause, results and completion
- [Prepare devices ahead](../docs/operations/fleet-manager/staging.md)
- [Upgrade redundant devices](../docs/operations/fleet-manager/groups.md)
- [Statuses, holds and alarms](../docs/operations/fleet-manager/reference.md)

The descriptions in `spec/yang/cfs/software.yang` give the exact rules of
each campaign setting and state leaf. What an install does to an IOS XE
device is in the IOS XE section of `docs/reference/software-upgrade.md`.

## Web UI

`webui/` is a SvelteKit UI for the same northbound: fleet inventory,
maintenance schedules, software images and upgrade campaigns over RESTCONF.
The images page sorts and filters the image list, uploads dropped image
files and adds their entries, adds entries by hand, and edits and deletes
them. The schedules
page shows a week of every schedule's windows on a calendar and edits the
schedules themselves: the local time zone, and rules of an opening time, a
duration and a date, weekdays or days of the month, typed or dragged on
the calendar. The devices page
searches, filters and sorts the fleet, and binds the selected devices to a
schedule or starts a campaign with them. A
campaign page draws the plan as a timeline: each window is a band as wide
as its duration, with one cell per device at its start on the wall
clock, the real one once the controller has released the device; a marker
shows now, and once the campaign runs the cells take the devices' live
status, grey for a member held because it is down and amber for one held
for another reason. Members that already run their target take no cell.
The progress bar splits the members into upgraded, already up to date,
in progress, failed, held, not answered and waiting, and names what holds
the held ones. The same page changes the campaign's default schedule and
its pace, set by a deadline or by how many devices upgrade at once, plus
the most at once, its notification period and its failure budget. The new
campaign page counts, for each model, the devices that already run the
picked image or a newer release, and leaves out the ones that run it. The
devices pages show whether each device can be reached. The top serves the
UI itself: the static build in `webui/build` is committed and embedded
in the `fleetmgr` binary (`derived_modules` in `Build.act`), so with
`just demo` running the UI is at http://127.0.0.1:18200/. The top's login
page asks for a login: `admin`/`admin`, the bootstrap user that `just demo`
starts the top with, `operator`/`operator` or `viewer`/`viewer`; see
[Users and roles](../docs/operations/fleet-manager/running.md#users-and-roles) and
[Users and logins](../docs/operations/users.md). After a UI
change, `acton build webui` rebuilds `webui/build` (needs Node), then
`just build` picks it up. For UI work,

    just webui

starts the Vite dev server on :3000 and proxies `/restconf` to
`FLEETMGR_API`. See `webui/README.md`.

## Roles

`nacm.xml` has the three roles `admin`, `operator` and `viewer` as NACM rules.
The top gets them as a startup file, as the `just` recipes give it. `just
demo` adds the users `operator` and `viewer`, each with its name as the
password, from `demo-users.xml`. What each role may do is in
[Users and roles](../docs/operations/fleet-manager/running.md#users-and-roles).

The rules apply to the HTTP API and to the NETCONF `get`, `get-config` and
`edit-config`, but not to NETCONF subscriptions; see
[Access control](../docs/operations/access.md). Operator and viewer read the
logs and debug dumps of the devices with their read rule on
`/stratoweave-api:device-logs`. Only admin reaches the other device routes
and `/layer`. StratoWeave checks top-level nodes only, so a viewer also reads
the device passwords under `/fleetmgr:fleet/device/credentials`.

## Lab with real devices

`test/lab` is a containerlab lab: three c8000v CEs peering eBGP with an FRR
PE, plus an image server the devices pull software from over SCP. It runs
real upgrades and downgrades through campaigns against real IOS XE, and the
BGP sessions give the devices real routing state. See `test/lab/README.md`.

## Models and transforms

The `fleetmgr` CFS inventory is `/fleet/device`: complete device
configuration plus an explicit device `type`. The top starts ten flotillas,
`flotilla-1` to `flotilla-10`, and a device goes to `flotilla-N`, where N is
the device name's hash modulo ten, plus one. Acton hashes a string the same
way on every run, so the placement survives restarts. The device's transform
writes its entry under `/rfs{flotilla-N}/device`, and the top's own
`/device{flotilla-N}` entry with device type `flotilla`, the flotilla's local
NETCONF port and the `admin`/`admin` NETCONF login, which the supervisor
gives each flotilla as its bootstrap user.
Every device on a flotilla writes the same entry, so the top connects to a
flotilla once it has a device.

The device list exposes an `ssh` container using the shared
`stratoweave-ssh:ssh-client-config` grouping. Set SSH client options under
`/fleet/device/ssh` to pass them through to the device's owning flotilla.
Algorithm preference order is preserved through both transforms.

The generic `software` model remains separate from inventory. Each campaign
device list entry links its name to the referenced `/fleet/device` entry,
routing each member to its flotilla before merging all software intent into the
same device entry that the inventory transform writes. Each member names its
`image` from `/images`: the device's target release is the image's
`version`, its `image-path` is the image's `file`, and its `url-base` is the
list's `url-base`. The device fetches `url-base` followed by `image-path`. A
member whose image is not in the list, or has no version, gets only
the campaign's name, its attempt and the veto, with no target release, and the
campaign's plan alarms say so.

`/images` is the StratoWeave image list (`swyang.images`): software images
by file name, each with its `os`, `version`, `family` and the hardware
`model`s it is for. One image of a family can be its `default`; the YANG
`must` statements that say so are not checked yet, and the web UI keeps to
the rule. `url-base` says where devices fetch the images from. The web UI
uploads the image files into the top's image folder,
`--software.image-dir`, and adds their entries. Like `/schedules`, the
container is a transform that produces no configuration, so campaigns link
the whole list.

A fleet device with an `extra-adapter` of type `scp` gets its image sent
instead: its flotilla copies the image's file from the image folder to the
device over SCP, on port 22 unless the entry sets `port`, and the device
needs no `url-base`. The top gives each flotilla the image folder of its
command line. The campaign alarms on a missing `url-base` only for the
members that fetch their image.

The RFS transform renders that entry directly into the flotilla's standard
`/device` schema. Its actor keeps one on-change subscription on the flotilla
to the device's `/device/software/state` and `/device/state`, and publishes
the campaign and target release of the device's attempts, each attempt with
its status, stage, reason, prepare, install and check verdicts, and the
vetoes in the entry's own `state`, the platform as
its `state/platform`, and whether the flotilla is connected to the device as
`state/connected`. A change on one device publishes one entry. Removing the
entry closes the subscription and clears the state. Each campaign transform
subscribes to the `state` of every entry, one subscription, and aggregates
its own members, each with the version and model its platform reports. It
also subscribes to the top's `/device` entries of the flotillas, to learn
whether the top is connected to each flotilla. Each `/fleet/device` actor
subscribes to its RFS entry's platform and publishes it as its own
`state/platform`: OS, version, model, serial number and last boot. It also
subscribes to the entry's `state/connected` and to the top's `/device` entry
of its flotilla, and publishes whether the device can be reached as
`state/connected`: `connected`, `device-down`, or `flotilla-down` while the
top is not connected to the flotilla and the device was not down before.
The connection is absent until the device first connects.

`flotilla` supplies one modeled layer, the standard RFS plus the
`flotilla-rfs` augment below. StratoWeave adds the implicit device layer
beneath it.

## Upgrade checks

Every device the top places on a flotilla also gets `/rfs{cpe}/device-health`
there. Its transform registers the `bgp`, `interfaces` and `ospf` checks with
the device's software manager, each as a pre-check and a post-check under its
name, and the `secrets` pre-check. A check reads the device only while it
runs, every `poll-period` seconds, default 2. What each check reads and
wants, and the device settings that change them, are in
[Upgrade checks](../docs/operations/fleet-manager/failures.md#upgrade-checks).

The mock IOS XE device serves one established BGP neighbor, its interfaces
up and two full OSPF neighbors, so in the demo every check passes with its
numbers, except on the `bgp-down`, `bgp-lost`, `interface-lost` and
`ospf-lost` devices.

## Tests

    just test

The focused tests cover device placement by name, the top's flotilla
entries, precise campaign links, campaign aggregation, the stage, reason and
check verdicts reaching the campaign, the platform reaching the top, the parent RFS-to-flotilla render, direct `/device` configuration at
the RFS-only bottom, the mock leaves reaching the flotilla, reading the BGP
neighbors, the interfaces and the OSPF neighbors, the pre-check and
post-check rules of the three checks, and a complete mock IOS XE software
upgrade gated by them, which the mock's BGP, interface and OSPF failures
refuse or roll back. The
root tests also cover IOS XE adapter behavior and ensure that a software-intent
change preserves the existing NETCONF adapter and session.
