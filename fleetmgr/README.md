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
        -> periodic BGP, interface and OSPF subscriptions, all the time
        -> /rfs{cpe}/device-health/state: health and the details
        -> the device's software upgrade pre-checks and post-checks

    flotilla /rfs{cpe}/device-health/state/health
        -> a second on-change subscription per device
        -> fleetmgr RFS /rfs{flotilla-1}/device{cpe}/state/health
        -> fleetmgr CFS /fleet/device{cpe}/state/health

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

Start the top:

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

`just demo-import` shows the devices page's CSV import on a busy fleet:
it is `just demo-big 5000` with the campaign started (the last argument
of `demo-fleet` and `gen-demo-fleet` is the campaign's admin-state, plan
or run) and slower, 20 devices at once, so europe's devices take two of
its windows, most in today's and the rest in the next day's. It also
writes `out/demo-import.csv` with 500 more mock devices, `branch-0001` to
`branch-0500`, in the same mix of models, releases and regions, each
bound to its region's schedule, and a tenth of them failing. Paste the
file into Devices > Import CSV while the campaign runs; the 500 join the
fleet, not the campaign, and show their health within half a minute; the
name filter `branch-*` finds them. `just demo-import N ADD` changes the two
counts, and `just gen-demo-import ADD` writes only the file.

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

A campaign acquires its members as soon as it exists, in `plan` and in
`run`. Each member in the fleet gets the campaign's name, its `attempt`, the
target release and image URL of its image, and a veto with the holder
`campaign:NAME`, which holds the install. The member reads the release it
runs and answers `up-to-date` or `upgrade-needed`. Nothing is installed. A
member added later, also while the campaign runs, is acquired the same way.
In `run`, the campaign removes the veto of a member when it releases the
member in a window, and puts the veto back when the member is done.

What an install does to an IOS XE device, by what the device boots and
runs, is in the IOS XE section of `docs/reference/software-upgrade.md`.

A member's `device-status` shows the attempt that counts for the member.
Of the attempts that its device reports for the campaign's name, that is
the one `in-progress`, and else the member's `attempt` for the member's
target release. Its `attempt` says which one. A member that runs its
target release already answers `up-to-date`: `succeeded` counts it, and
`up-to-date` counts it again.

A member's result is the last final status that its device reported for
the member's attempt. A status that says nothing new leaves the result as
it is: a status that is not final, no status, or a status that is lost, as
when the flotilla of a device that failed restarts and the device answers
`upgrade-needed` again. Only another final status of the attempt, a new
attempt or removing the member changes the result. So does another image
or version of its image, or its device leaving the fleet, for a member
that the campaign has not let prepare or released, unless the result is a
failed rollback or `not-started`. While a member has a result, its
`device-status` shows it with the attempt that its device reported with
it, the counters count it, and the campaign does not release the
member again. A member without a result whose device has not answered
shows `pending`, and the counters do not count it.

A restart of fleetmgr keeps the result of each member that failed, rolled
back or did not start. The campaign saves these failures at most once every
N seconds, where N is the number of its members in thousands, from 1 to
30. After the restart, the member keeps its failure, and its
`device-status` shows the attempt, status, stage and reason. A failure can
be lost when it comes less than about 2N seconds before fleetmgr stops:
the campaign can then release that member again in the same attempt. In
the same way, a failure that an edit takes away less than about N seconds
before fleetmgr stops can come back: that member then stays failed until
it gets a new attempt.

A member answers the campaign's target with `upgrade-needed` or a final
status, and the campaign releases a member only once it answers
`upgrade-needed`. A member whose status is final while it waits, such as
one that is up to date, or one that succeeded or failed before it left the
campaign and joined it again with the same attempt, is done at once: it
takes no window. A failed one still counts as failed: it counts against
`failure-budget` and holds its redundancy groups as their `failure-policy`
says. A member that needs the upgrade waits the group's `min-separation`
after each other member of its redundancy groups, before or after it in
the group. It waits from when that member's device last booted, its
`last-boot` in `state/platform`, or from the end of that member's last
upgrade that the campaign saw, when that end is later or the device tells
no boot. A boot that a device tells for a time after it tells it, as from
a clock that is ahead, counts as the time it tells it. The campaign keeps
the last boot that the device of each member told, also while the
device's state is gone, as when its flotilla restarts. For a freed member,
only a boot later than its `finished` time counts. For a member done at
once without an upgrade in the run, the boot takes the place of its
answer or report, for example after a restart of fleetmgr,
when the campaign did not see its upgrade end: the next member need not
wait for a device that has run the target for months. Without a boot, the
next member waits the `min-separation` from the answer of a member that
is up to date, and each other member waits it from the report of one that
succeeded or failed before. A member that was done at once, such as one whose
failure a restart of fleetmgr kept, keeps its done time when it gets a new
`attempt` or another image or version of its image, or leaves the campaign
and joins it again, also when it was up to date: the other members of its
redundancy groups wait the `min-separation` from that time, as from the
end of an upgrade in the run. A member that shows `pending` or `unknown`
has not answered. Until it answers, the plan holds the member in its
window, and the plan's alarms name it. A campaign in `plan` plans again as
the answers come in. Before the first run, its plan is that of a run that
starts now, so it shows what `run` would do. A campaign created directly
in `run` promises its windows in the order its members answer. Create it
in `plan` first to keep the campaign's order.

The plan gives each member that can start a window of its schedule and
promises it that window, however far ahead it is. It uses as many windows
as the members need: the schedules make windows for 730 days from now, or
from the end of `notification-period` when that is later, and the
`deadline` ends them earlier. A member that starts in no window gets a
plan alarm that says why: it fits in no window, it waits behind a member
of its redundancy group that starts in no window, it cannot start before
the deadline, it cannot start in the 730 days ahead, it is bound to no
schedule, or its schedule has no window left.

One campaign at most acquires a device in the fleet, in `plan` and in
`run`. An edit that makes a second campaign acquire a device fails with
"Cannot merge leaves with different values at /software/upgrade-campaign".
To move an acquired device to another campaign, first remove it from its
campaign, or delete the campaign. Then add it to the other campaign in a
later edit. A move in one edit fails too. A campaign gives a member that
is not in the fleet nothing, so two campaigns can name it. The edit that
adds such a device to the fleet then fails with the same error, while two
campaigns that have not freed it name it.

A campaign in `run` is complete when every member is done: it has a
result, also a failure, and it is not in flight. The campaign then frees
its members, all in one commit: it keeps each member's result in its
memory and writes nothing more to their devices, so another campaign can
acquire them, also in the edit that removes them from this one. A freed
member's `device-status` shows its result, with `freed` and `finished`,
and nothing that its device reports. The counters count the results, and
`state/completed` is when the campaign freed its members. Each member that
is not done keeps the campaign incomplete. A member that cannot start,
such as one held by `failure-budget`, one that is not in the fleet or one
with no window before the deadline, keeps it incomplete until an operator
removes the member or lifts what holds it. Only `run` completes a
campaign: a campaign in `plan` whose members are all up to date completes
when it is set to `run`. A restart of fleetmgr keeps the results and frees
nothing again; the plan then shows the freed members in no window.

A new `attempt` for a freed member whose attempt failed acquires its
device again, and so does adding a member: the campaign is incomplete
until that member is done, and then frees it again with its new result.
Such an edit fails while another campaign has acquired the device. A
freed member that is removed and added again is acquired again too, and
is done at once: its device keeps the final status of its attempt. A
member with a new attempt waits for its freed group-mates by their
results: behind one that failed in a group that holds, one whose rollback
failed and one that is down, and for the group's `min-separation` after
the group-mate, as after any other member.
Freed failures still count against `failure-budget`. Nothing else
acquires a freed member again: it keeps its result through a new
`prepare-attempt`, a pause, and another image or version of its image
when the campaign has not let it prepare or released it. Removing a freed
member forgets its result.

Setting a running campaign back to `plan` pauses it. A member in flight
stops before its install and shows `upgrade-needed`. A member past its
install finishes. The pause keeps the run: in `plan`, the plan shows what
the run does when it goes on, and setting the campaign to `run` again
carries the run on from there. The members that are done keep their start
and finish, and the other members of their redundancy groups wait the
`min-separation` after them. The windows promised to the
waiting members and the order of the promises stay, and so do the
concurrency, the ramp and the expected pace. A member released before the
pause that stopped before its install waits again in the window it was
released in, before the members promised that window after it, and the
other members of its redundancy groups wait the `min-separation` from when
it stopped. A member has started its run once it reports `in-progress` for
the campaign after its release. When the campaign runs again, such a
member counts in flight and keeps the campaign's veto, also while its
status is lost, as when its flotilla restarts. So does a member that
reports `in-progress` after a restart of fleetmgr. It holds a slot and its
redundancy groups until it is done, or until it stops before its install
and waits again. After a long pause, the members whose window closed
meanwhile get the next window of their schedule, in their place in the
order of the promises: before the members promised that window after them.
The campaign may raise its concurrency, up to `max-concurrency`, to keep
the windows it promised. To start a campaign over, delete it and create it
again.

A change to a running campaign keeps its plan where it can. Once the
concurrency has risen above `target-concurrency`, it stays there for the
run: a higher target or a new `max-concurrency` keeps it, capped at the
new max, and only a lower target starts it over at the new target. An edit
that takes away a window promised to waiting members before it closes, of
a schedule's windows or its `utc-offset`, or of the campaign's `deadline`
or `notification-period`, moves each promise to the window of the schedule
that has not closed and whose opening is nearest, the later one of two as
near. So a window moved by less than half a day, or made longer or
shorter, that closes after the edit keeps its members on their day, in the
order of their promises; a larger move can put them on the day before or
after. A freeze that takes away a promised window moves its promises to the
first window of the schedule after it, not to the day before the freeze.
A member that keeps a promise but that the plan can start in no
window stays in its promised window in the plan, and the plan's alarm says
that it will miss it.

A campaign keeps the image of each member that it has let prepare or
released, the image's version and the path of the image's file. An edit
that gives such a member another image, or that changes or removes the
version of its image in the image list, fails and changes nothing, with
"upgrade-campaign NAME keeps the image and the release of DEVICES: it has
let each prepare or released it". An edit that moves or renames the file
of such a member's image, as the image's `file` gives it, fails the same
way, with "upgrade-campaign NAME keeps the image file of DEVICES: it has
let each prepare or released it". A pause and a restart of fleetmgr keep
this. Until then, a member's image may change: a waiting member keeps its
window, and the campaign holds it until it answers the new target. A new
`url-base` in the image list is taken at any time. A member removed from
the campaign and added again is a new member.

Stopping and running a campaign again does not try its failed members
again, and neither does removing a member and adding it again: its device
keeps the final status of its attempt. A member removed while in flight
stops before its install and answers `upgrade-needed`, so added again it
waits for a window. To try a member again whose attempt failed, as
`failure-budget` below counts it, change its `attempt`, for example from 0
to 1. The member keeps its image. The campaign then takes it as a new
member: the device reads its release again, and the campaign holds the
member until it answers the new attempt, and releases it in a window. An
edit that gives any other member a new attempt fails and changes nothing,
with "upgrade-campaign NAME gives no new attempt to DEVICES: the attempt of
each has not failed". To prepare a member again without a new attempt,
change its `prepare-attempt` instead.

One edit can give a new attempt to several members whose attempt failed,
freed or not, such as `cpe-0035`, `cpe-0036` and `cpe-0010` in `just
demo`. The `async` header makes the write return once it commits, as the
web UI's writes do:

    curl -u admin:admin -X PATCH -H "Content-Type: application/yang-data+json" \
      -H "async: true" -d '{"software:software": {"upgrade-campaign": [
        {"name": "fleet-upgrade", "device": [{"name": "cpe-0035", "attempt": 1},
          {"name": "cpe-0036", "attempt": 1}, {"name": "cpe-0010", "attempt": 1}]}]}}' \
      http://127.0.0.1:18200/restconf/data

With `failure-budget`, a campaign stops its releases when too many members
fail. The budget is a percent of the members the campaign has, rounded
down to whole devices: at 0.5, 5 of 1000 members may fail, and at 1, none
of 50. A member has failed while its result is `failed`, `rolled-back` or
`not-started`, as the `failed` counter counts it. A pause and a restart of
fleetmgr keep the count. When more members have failed than the budget, no
member starts or prepares: the members in flight finish, the others keep
their windows, and the plan's alarm says "N device(s) failed, more than
the failure budget of M: no more devices start". To go on, raise or remove
the budget, or give failed members a new attempt or remove them. A member
with a new attempt no longer counts as failed. Each member removed also
makes the budget smaller: at 2 percent, 3 failed members of 100 stop the
releases, and 2 of 99 still do.

A member is down while its flotilla is not connected to it, or while the
top is not connected to its flotilla. A member that has not connected
since fleetmgr started is not down: the campaign holds it until it
answers. The campaign holds a member that waits while it is down. It
starts when it is back up, in its window if the window still fits, so a
dead flotilla holds only its own members. When the top connects to a
flotilla again, its members are up at once, with the states they had
before, until the flotilla sends new ones. A member that the campaign
releases then reports `unknown` while its device is not connected yet, and
starts its run when the device connects. Its run waits as a run that waits
to prepare again does: past the last start that fits its window, the
campaign puts its veto back, and the member waits for its next window. A
member that goes down while it upgrades, as in the reboot of its upgrade,
keeps its slot, and the plan's alarm names it when it is still down after
its expected end. So does a member that started its run and then has no
status, as when its flotilla restarts: the plan's alarm names it when it
still has no status after its expected end. Neither a pause nor a veto of
another holder frees the slot of such a member, and the campaign refuses a
new `attempt` while the member's attempt has not failed: only removing the
member, or its device from the fleet, frees its slot. When the window of a
held member closes, the member gets the next window of its schedule, and
the plan's alarm names it until it starts. Each held member's
`device-status` says why in `held`, and `held-by` names the device or the
flotilla that holds it. The state's `held` counts them.

The plan estimates a member's upgrade from the software type of the `os`
of its platform, such as `ios-xe`, as its flotilla picks it. The campaign
keeps the last `os` that each device reported, also while the device
reports none, as after a restart of its flotilla. A member that is not in
the fleet, whose device has not reported an `os`, or whose `os` has no
software type, has no estimate: the plan puts it in no window, holds it as
`not-in-fleet`, `no-platform` or `no-software-type`, and the plan's alarm
names it. The member joins the plan when its device reports an `os` with
a software type, or an edit adds the device to the fleet.

A member whose prepare fails in its window for a transient reason, such as
a connection that drops during the copy, does not fail. Its run waits,
`in-progress` at the stage `prepare`, and its device tries the prepare
again, as it tries a prepare ahead that is `retrying`, below. The wait
does not count against `failure-budget`, and the upgrade gives no sample
of the expected pace. Once a try that starts then no longer has the time
that `close-margin` asks for left in its window, the campaign puts its
veto back: the run stops before its install, and the member waits for its
next window. An install that fails still fails the run.

The campaign also holds a member whose device has a veto of another
holder than the campaign, for example a service health check that holds
the device while its redundant peer has not converged. `device-status`
shows the device's vetoes, and the member is held as `vetoed`, with the
veto's holder in `held-by`. The members after it in its redundancy groups
are held behind it as `group-vetoed`, and the plan's alarms name both. It
starts when the veto goes. A member that gets such a veto after its
release waits again, unless it has started its run: a veto never stops an
install, and the member keeps its slot, also while its status is lost. A
member that a veto stops before its install waits again too, and the
other members of its redundancy groups wait the `min-separation` from
when it stopped.

A redundancy group's `failure-policy` says what a failed member does to
the other members. With `continue`, the default, a member that failed or
rolled back holds them only until it is done and up again; they then wait
the group's `min-separation` after it. A member whose rollback
failed holds them until an operator acts, as all failures do with
`hold`. So does a member that shows `not-started`, with the failed
attempt in its `reason`: the run of another attempt on its device failed
its rollback, so the device may run the release that run installed,
uncommitted, and the member's attempt does not start. It counts as failed
until it has another attempt.

With `notification-period`, in days, a campaign uses only the windows that
open that long or more after its `run-since`, so that the customers of its
members can be told about their window in time. `run-since` is in the
campaign's state: the time it first went to `run`. A pause and a restart of
fleetmgr keep it, and deleting the campaign clears it. Before the first run,
the plan counts from now. A window that opens earlier is left out, also when
it closes later, and a campaign without a schedule opens its window at the
end of the period. The prepares spread over the period, because the first
window that the campaign uses is their deadline when they fit before it. A
member added later gets no notice of its own: it gets the first window that
the campaign uses. Raising `notification-period` during a run takes windows
away: the members released in them keep them, and the others get the next
window that is left.

With `allow-staging`, a campaign in `run` lets each member that needs the
upgrade, and that the plan gives a window, prepare once before its window:
the device copies its image, with no outage, while the campaign's veto
holds the install. The first member prepares as soon as the settings below
let it. The others follow, as far apart as their deadlines and the
bandwidth cap allow. In a campaign of thousands of members, the members
whose turns fall in the same few seconds, up to 30, start together.

Three settings say when the members may prepare. With
`prepare-before-first-window`, on by default, a member prepares before the
campaign's first window opens, by its opening less `close-margin` percent
of its expected prepare time: 195 s at the IOS XE estimate of 130 s and
the default 150. Once the first window opens, it stays the campaign's
first window, also after it closes. The members of the earliest windows go
first; with `prepare-during-windows`, a member with a longer expected
prepare time can go before them. Without `prepare-before-first-window`, a
member promised the first window cannot prepare, and the plan's alarm
names it. A member that does not fit before the first window under the cap
prepares between windows, by the opening of its own window less that
margin. Absent, `prepare-between-windows` is on, and `state/plan` shows
whether a member prepares between windows: one that does not fit before
the first window, or one that was let before it and had not begun when it
opened. Set to false, no member prepares between windows, nor in the time
before each close that the longest expected prepare time needs at
`close-margin`, and without `prepare-during-windows` the plan's alarm
names the members that do not fit before the first window. With
`prepare-during-windows`, off by default, the members may also prepare
while a window is open, each still before its own window. Without it, no
member prepares while any window of the campaign is open, a window that
still holds a member in flight included, nor in the time before each
opening that the longest expected prepare time needs at `close-margin`, so
no copy is planned to run into a window.

A prepare uses the size of its image divided by its expected prepare time,
and none when its image has no size. `prepare-max-bandwidth` caps the sum
over the prepares that run, in bits per second. Without it, the campaign
takes `prepare-max-bandwidth` of the image list: what the image server
gives to prepares, 1 Gbit/s by default. Each campaign keeps under its own
cap. The turns stay evenly spread, and a turn that the cap holds comes
later; a prepare that alone uses more than the cap runs alone.
`state/plan` has the settings in effect, the cap, the bandwidth over time
in `prepare-bandwidth`, and its peak.

The turns stay put. A member that waits to prepare keeps its
`prepare-start` when other members join, leave, go down or answer late: a
new member takes the middle of the widest time between two turns that the
cap allows. Only a turn that passed, as after a pause or a hold of
`failure-budget`, one that a moved window puts after the member's
deadline, or one that the cap no longer allows, moves. Of the members
whose turns passed, one goes at once when that leaves the widest gap, and
the others take new turns between the turns kept. Changing a setting or
the cap during a run gives the waiting members new turns.

In `plan` nothing is copied: the plan shows each member's `prepare-start`
in the run as it would go on now, or before the first run in a run that
starts now, and `prepare-concurrency`, the most copies at once.
`device-status` shows each member's `prepare`, and `preparing` and
`prepared` count the members that wait for their release. The plan's
alarms name the members that cannot prepare before their window opens and
the members that wait for their window after a failed prepare. A prepare
that fails for a transient reason, such as a device that is not
connected, is `retrying`: the device tries it again, after a minute, then
twice as long each time up to 5 minutes, and at once when it connects or
is let again. The member stays let until its window opens. Its prepare
counts from now while it is retrying, and from when it runs again. A
prepare that fails for any other reason needs a person: the member is not
let again until its `prepare-attempt` changes. Turning `allow-staging`
off, or setting the campaign to `plan`, stops the prepares; a copy that
runs finishes. A member that was let and has not prepared stops being let
when a window opens in which it may not prepare, a window closes while
`prepare-between-windows` is false, the campaign pauses or a hold of
`failure-budget` begins, and is let again, with its first `prepare-start`,
once it may prepare: after the window closes, when the campaign runs
again, or when the hold ends. Its prepare counts from then. After its
deadline it is not let again, and the alarm names it. A member let that
has not begun its prepare a debounce after it was let, or that retries
it, is named in the alarm once its deadline has passed, and stays let. A
member that prepared is not let prepare again until its `prepare-attempt`
changes, as below. The upgrade in the window still copies the image
again, so windows are not shorter.

To prepare a member again, as after a failed prepare, change its
`prepare-attempt`, for example from 0 to 1. In `run`, the campaign lets
it prepare at once, as soon as `prepare-max-bandwidth` allows, also after
its deadline, and the member keeps its first `prepare-start`. It is not
let while it is down, in a pause, inside a time in which no member may
prepare, or once its window has opened: then the upgrade in the window
copies the image. Without `prepare-during-windows`, all the time from its
deadline to its window is a time in which no member may prepare.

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
shows each device's health and filters on it, and binds devices to a
schedule, one at a time or a whole filtered selection. Export CSV
downloads the devices' config as `devices.csv` and Import CSV takes one
back, pasted, dropped or chosen as a file: one row per device and one
column per leaf, named by its path in the device entry
(`credentials/username`); repeated elements take an index
(`redundancy-group[2]`, `address[2]/name`). Existing devices are updated,
and an empty cell leaves the leaf as it is. A device's page
shows the details of its health check, which the top reads from the
device's flotilla when the page opens (`GET /device-health/<name>`): one
row per check (BGP, interfaces, OSPF) with the BGP neighbors, the
interfaces and the OSPF neighbors; once a campaign's upgrade of the device
reaches the pre-check, each check's pre-check apart, and from the
post-check on its post-check too. A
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
the most at once, its notification period and its failure budget. The
plan's Export CSV downloads the maintenance window each device is
upgraded in, in plan and in run: one row per device in upgrade order,
with its model, image, status, schedule, the window's start and end, and
the real start and finish once released; members already done come next
as `already done`, and devices that fit no window last as `not placed`.
Times are on the browser's clock, its zone in the header. The new
campaign page counts, for each model, the devices that already run the
picked image or a newer release, and leaves out the ones that run it. The
devices pages show whether each device can be reached. The top serves the
UI itself: the static build in `webui/build` is committed and embedded
in the `fleetmgr` binary (`derived_modules` in `Build.act`), so with
`just demo` running the UI is at http://127.0.0.1:18200/. The top's login
page asks for a login: `admin`/`admin`, the bootstrap user that `just demo`
starts the top with, `operator`/`operator`, `engineering`/`engineering`
or `viewer`/`viewer`; see
[Roles](#roles) and
[Users and logins](../docs/operations/users.md). After a UI
change, `acton build webui` rebuilds `webui/build` (needs Node), then
`just build` picks it up. For UI work,

    just webui

starts the Vite dev server on :3000 and proxies `/restconf` and the other
API paths to `FLEETMGR_API`. See `webui/README.md`.

## Roles

`nacm.xml` has four roles as NACM rules. The top gets them as a startup
file, as the `just` recipes give it:

- `admin` reads and changes everything.
- `operator` reads and changes the campaigns and the schedules, and reads
  the devices and the redundancy groups, but not the images. A new
  campaign and the devices added to one need the image list, so an admin
  or an engineering user creates a campaign and adds its devices, and an
  operator runs, pauses and changes it, and removes devices from it.
- `engineering` does what `operator` does, and also reads and changes the
  images.
- `viewer` reads what `operator` reads, and changes nothing.

A user has a role when the user's name is in the NACM group of that name. A
user in no group has no access. The bootstrap user has full access. An admin
adds and deletes users, and sets their role and password, on the Users page
of the web UI. Each user changes their own password on the Account page,
which their name at the top right opens. The web UI asks the top what the user may do, `GET /access`. It shows each user
every page and button, with a lock on those that the user may not open or
use, and tells a user in no group that the user has no role.

NACM checks RESTCONF and the NETCONF `get`, `get-config` and `edit-config`
only; see [Access control](../docs/operations/access.md). The rest of the
HTTP API, such as `/layer`, `/device` and the image files, and NETCONF
subscriptions let each user in, so there an operator or a viewer can still
read the image settings, upload image files and resync devices. `just demo`
adds the users `operator`, `engineering` and `viewer`, each with its name as
the password, from `demo-users.xml`.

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
there. Its transform runs three checks, each reading the device all the
time, every `health-period` seconds (default 30), and every `poll-period`
seconds (default 2) while that check's upgrade check runs. Each check is
also one of the device's software upgrade pre-checks and post-checks,
registered with its software manager under its name.

Each check has two rules that judge every read. The post-check rule
compares against a baseline: an upgrade's pre-check takes it, and until
one does, the first read the pre-check rule passes takes it.

- `bgp` reads the BGP neighbors (`Cisco-IOS-XE-bgp-oper`). The pre-check
  rule passes when a neighbor is established, or when there are no BGP
  neighbors at all. The post-check rule wants as many established sessions
  and advertised prefixes as at the baseline.
- `interfaces` reads which interfaces are up with their line protocol up
  (`Cisco-IOS-XE-interfaces-oper`: admin-status `if-state-up` and
  oper-status `if-oper-state-ready`), what `show interfaces | inc up, line
  protocol is up` lists. The pre-check rule passes on every read. The
  post-check rule fails when an interface that was up at the baseline is not
  any more, NVI and Virtual-Access interfaces aside, or when fewer
  Virtual-Access interfaces are up than at the baseline. A fleet device's
  `upgrade-checks/excluded-interface` names interfaces whose state decides
  nothing: regular expressions that match whole interface names, such as
  `Cellular.*` for an LTE module without a SIM, which one release shows up
  and another down. Both rules still report them, in parentheses, but the
  post-check rule does not wait for them.
- `ospf` reads the OSPF neighbors on each interface and their adjacency
  state (`Cisco-IOS-XE-ospf-oper`, `ospf-state`), what `show ip ospf
  neighbor detail` lists. The pre-check rule passes on every read. The
  post-check rule fails unless the neighbors are the baseline's, each in the
  same state: none missing, none new.

Between upgrades, the verdicts are published under
`/rfs{cpe}/device-health/state`: `health` (healthy when every check
passes), when it last changed, each check's rule verdicts and baseline
time, the BGP neighbors, the interfaces and the OSPF neighbors. The top
subscribes only to `health` and relays it to
`/fleet/device{cpe}/state/health`. The details stay on the flotilla:
`GET /device-health/<name>` on the top reads them from the device's
flotilla when asked, and the web UI's device page does that when it opens.

A fourth check, `secrets`, is a pre-check only, read while it runs and not
between upgrades. It refuses an upgrade to a release before 17 while the
running configuration has a type 9 user or enable secret, which such a
release cannot read: after the reload, no user with that secret can log in,
as on a C1111 that boots 16.8.1 with the configuration that 17 saved. It reads the secrets over the `iosxe-cli`
adapter (`show running-config`, the types only), at once and again each
poll period while the read fails, and passes on a device without that
adapter. A fleet device's `upgrade-checks/secrets-check` false turns it off.

During an upgrade the checks are consulted as before. A check judges the
reads delivered after it started, so a post-check cannot pass on numbers
read before the reload; a periodic subscription delivers every successful
read, so the first one is at most a poll period away. A pre-check passes
on the first read its rule passes and takes the baseline. While every BGP
neighbor is down the `bgp` pre-check keeps waiting and refuses after 45 s;
the device is then left on the old release. A post-check passes once its
rule passes and refuses after 10 minutes, which aborts the activation. A
fleet device's `upgrade-checks/precheck-wait` and `postcheck-wait` change
those waits; the demo's `bgp-lost`, `interface-lost` and `ospf-lost`
devices wait a minute. `upgrade-checks/enabled` false turns the checks off,
for a device whose BGP state, interfaces or OSPF neighbors no adapter
reads. An IOS XE device without NETCONF, such as 16.8 on a C1111, has its
BGP state from the `iosxe-cli` adapter, but no adapter reads its
interfaces or OSPF neighbors yet, so its pre-checks refuse unless the
checks are off.

An upgrade's verdicts are published under
`/device{cpe}/software/state/attempt/precheck` and `postcheck`, one part
per check: `bgp: ...; interfaces: ...; ospf: ...`. The top carries both up
to the campaign's `device-status`, next to the device's status, the step
its upgrade is at and why it stopped.

The mock IOS XE device serves one established BGP neighbor, its interfaces
up and two full OSPF neighbors, so in the demo every device is healthy and
all checks pass, except on the `bgp-down` devices, which are unhealthy all
the time, and the `bgp-lost`, `interface-lost` and `ospf-lost` devices,
which are unhealthy while the new release runs. At 10,000 mock devices the
reads every 30 s cost each flotilla about 5% of a core.

## Tests

    just test

The focused tests cover device placement by name, the top's flotilla
entries, precise campaign links, campaign aggregation, the stage, reason and
check verdicts reaching the campaign, the platform reaching the top, the parent RFS-to-flotilla render, direct `/device` configuration at
the RFS-only bottom, the mock leaves reaching the flotilla, reading the BGP
neighbors, the interfaces and the OSPF neighbors, the pre-check and
post-check rules of the three checks, health shown with no upgrade, the
top's health subscription, and a complete mock IOS XE software upgrade
gated by them, which the mock's BGP, interface and OSPF failures refuse or
roll back. The
root tests also cover IOS XE adapter behavior and ensure that a software-intent
change preserves the existing NETCONF adapter and session.
