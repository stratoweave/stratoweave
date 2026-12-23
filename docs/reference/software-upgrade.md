# Software upgrades

StratoWeave upgrades the software of each device on its own. You set the
release a device should run, and the device's software manager moves the
device to it. Which devices to upgrade, and when is decided by fleetmgr.

A release is one name per device, for example `17.18.03a`. Platforms that
version parts of their software separately are not supported yet.

## Parts

| Part | Where | Role |
| --- | --- | --- |
| `SoftwareManager` | `src/device.act` | One per device. Runs the upgrade steps in order and publishes their state. |
| `SoftwareAdapter` | `src/device.act` | One per platform. Does the device work for each step. |
| `SoftwareType` | `src/device.act` | The adapter of one OS, and its estimates. |
| `SysSpec.software_types` | `src/app.act` | The app's software types by platform `os`. `software_types.SOFTWARE_TYPES` unless the app gives its own. |
| Checks | your application | Decide if an upgrade may start, and if the new release may stay. |

Every `DeviceMgr` owns one `SoftwareManager`. The `os` of the device's
[platform](device-platform.md) picks its software type in the app's
`software_types`, and the manager gets the adapter of that type. The device
type does not count. Until the platform probe answers, the manager does
nothing. An `os` without a software type gives `NoSoftwareAdapter`, so its
upgrades fail with "no software type for the platform".

The adapter changes only when the `os` changes. A read or a run under way
ends with the adapter that it started with. When the platform goes, as when
no probe applies after a reconnect, the device keeps its adapter.

## Configuration

Set under `stratoweave-rfs:device=<name>/software`:

| Leaf | Meaning |
| --- | --- |
| `target-release` | Release the device should run. Setting it makes the manager read the device, and upgrade it if no veto holds the install. |
| `image-path` | The image's path in the image folder (`software.image_dir`), e.g. `iosxe/17.18/c8000v-universalk9.17.18.03a.SPA.bin`. An adapter that sends the image reads this file. The last part of the path is the file name on the device; the folders are not made on the device. |
| `url-base` | Where the device fetches the image from, e.g. `http://192.0.2.10/images/`. The device fetches `url-base` followed by `image-path`. An adapter that sends the image does not use it. |
| `veto[holder]` | While any entry exists, no install starts. The manager still reads the device. An install already running goes on. |
| `upgrade-campaign` | Campaign whose intent this is. The manager answers each attempt at `target-release` in this campaign as an entry of `state/attempt`. |
| `attempt` | A number, 0 by default. A new value is a new attempt: the manager reads the device again, and runs a failed upgrade again. A run of another attempt that is under way finishes first. |
| `prepare-attempt` | A number, 0 by default. A new value prepares the target again under a veto with `allow-staging`, also after a prepare that is done or failed. |
| `skip-postcheck` | An attempt number, absent by default. While the run of that attempt waits for its post-checks, the run stops waiting and commits, also when a check fails. Set before the post-checks start, the post-checks do not run. After a post-check failed, it changes nothing. |
| `allow-staging` | While a veto holds the install, prepare the target once for each `attempt` and `prepare-attempt`: copy its image to the device ahead of the window. |
| `install-protocol` | `cli` or `netconf`: how the install operations (add, activate, commit, abort, remove) run on a device that has both a CLI adapter and a NETCONF module for them. Absent: over the CLI. |
| `uncommitted-release` | `commit` or `leave`: what prepare and install do with another release that the device runs activated and not committed, with no auto-abort timer. Absent: commit it. With `leave`, the upgrade fails and the device stays as it is. |

The manager acts when `target-release`, `upgrade-campaign`, `attempt`,
`prepare-attempt`, `allow-staging` or a veto changes, when the device gets
its software adapter, and when the device connects. A new `image-path` or `url-base`
alone does not make it act. A status that ends a read or a run (`up-to-date`, `succeeded`,
`failed`, `rolled-back` or `not-started`) stands for its attempt. A
reconnect, another config change, a new software adapter, or `target-release`
removed and set again does not run the attempt again. To run a failed
upgrade again, change `attempt`.

## Upgrade steps

```text
check ──> already on target ──> up-to-date
  │
  ├─> a veto holds the install ──> upgrade-needed ──> with allow-staging: prepare once
  │
  └─> prepare ─> pre-checks ─> install ─> post-checks ─> commit ─> cleanup ─> succeeded
         │           │            │            │            │
         └───────────┴────────────┴─> failed   └────────────┴─> rollback ─> rolled-back
```

| Step | What happens |
| --- | --- |
| check | Read the running release. If it is the target, stop with `up-to-date`. If a veto holds the install, stop with `upgrade-needed`, and with `allow-staging` prepare the target once for each `attempt` and `prepare-attempt`. If the read fails, go on, but see the rules. |
| prepare | Copy the image to the device. No outage. |
| pre-checks | Ask every pre-check. A refusal, or no answer within 60 seconds, ends with `failed`. Nothing is activated. |
| install | Activate the new release. The device reboots. The step ends when the device runs the target. |
| post-checks | Ask every post-check. A refusal, or no answer in time, starts a rollback. `skip-postcheck` for the attempt ends the step, and the run commits. |
| commit | Tell the device to keep the new release. Then read the release again and re-read the device config. |
| cleanup | Remove the software that the device does not run, which makes room for the next upgrade. A failed cleanup leaves the run `succeeded`, with the error in `reason`. |
| rollback | Go back to the release the device ran before. |

Rules:

- An error in install ends with `failed`, and so does an error in prepare
  that is not a `TransientError`. A failed install does not roll back.
- A prepare that fails with a `TransientError`, such as on a device that is
  not connected or a connection that drops, does not end the run. The run
  waits, `in-progress` at the stage `prepare`, with its prepare `retrying`.
  The manager tries the prepare again on the schedule of a prepare under a
  veto that is `retrying`. It tries at once when the device connects or the
  config changes, also when that happens while the try that fails runs. A
  veto, a changed campaign, or a changed or removed target stops the
  waiting run with `upgrade-needed`, as after the pre-checks.
- A failed commit starts a rollback. A failed rollback ends with `failed`.
  It can leave the device on the release that the run installed,
  uncommitted, and a read would take that for the target. So the attempt
  that the configuration names then, when it is another attempt, does not
  start: it answers `not-started`, and its `reason` names the attempt that
  failed.
- If the device does not run the target after the commit, the run ends with
  `failed`. This happens when the device went back on its own before the
  commit arrived.
- Post-checks get 15 minutes. When the platform goes back on its own after a
  set time (IOS XE does), the limit is cut so the commit is sent at least 2
  minutes before that. With less than 2 minutes left, the manager rolls back
  at once.
- A device runs one upgrade at a time. A change of intent during a run is
  taken up when the run ends.
- Under a veto, a read that fails gives `unknown`, with the error in
  `reason`. If the device was not connected, the manager reads it again when
  it connects; after another error, after 5 seconds, then twice as long each
  time, up to 5 minutes. Without a veto, a device that is not connected
  gives `unknown` too, and is read again when it connects; another read
  error goes on to the upgrade, which reports what fails.
- Right before the install, after the pre-checks, the manager looks at the
  config again. A veto now holds the install, with `upgrade-needed` and the
  holders in `reason`. A changed or removed target, or a changed campaign,
  ends the run with `upgrade-needed` and says so in `reason`; a new target
  or campaign is read then. A new attempt does not stop the run. The install
  installs the release the run read the device for.
- Run state lives in memory. After a restart the state has no attempts, and
  the stored config makes the manager read the device again.

## Checks

Applications add checks by name. Every check must pass.

```acton
def precheck(done: action(bool, str) -> None) -> None:
    if peer_is_up:
        done(True, "peer up")
    else:
        done(False, "redundant peer is down")

swmgr = dev.get_swmgr()
swmgr.add_precheck("my-app", precheck)
swmgr.add_postcheck("my-app", postcheck)
```

A check gets a `done` action and calls it once it has decided, so it can do
other work first. The manager passes it no device data; the check reads the
device itself. A check added during a run counts from the next run.
`remove_precheck` and `remove_postcheck` take a check out, also during a run.
An answer that arrives after its round has ended is ignored.

A check that waits for the device, for example for BGP to come back after
the reload, can say what it sees until it decides:

```acton
swmgr.check_progress("postcheck", "my-app", "1/2 sessions established")
```

The text shows in the `running` verdict of the round. It is ignored when
the check is not waited for.

A post-check that refuses after a time of its own can say so when it
starts, in seconds:

```acton
swmgr.postcheck_wait("my-app", 600.0)
```

It shows in the `timeout` of the running post-checks.

The device-health checks in `fleetmgr/src/flotilla/rfs.act`, `bgp`,
`interfaces` and `ospf`, are working examples.

## State

Published under `stratoweave-rfs:device=<name>/software/state`:

| Leaf | Value |
| --- | --- |
| `upgrade-campaign`, `target-release` | The campaign and the target of the attempts: those of the read or run that answered them, not the configuration of the moment |
| `attempt[number]` | One entry for each attempt that the manager has answered at that target in that campaign, with the leaves below. The first answer for another campaign or target starts the list over |
| `attempt/status` | `unknown`, `up-to-date`, `upgrade-needed`, `in-progress`, `succeeded`, `failed`, `rolled-back` or `not-started` |
| `attempt/stage` | The step the attempt's run is in, or the step it ended in |
| `attempt/reason` | Why the run failed or rolled back, why the release could not be read, or what held the install |
| `attempt/precheck`, `attempt/postcheck` | `verdict` (`not-run`, `running`, `pass`, `fail` or `skipped`), `detail`, and `at`, the time of the verdict. While the round runs, `detail` has one part per check, `name: text`, with its pass, its last progress or `waiting`, and `at` is when the round started. A post-check that `skip-postcheck` skipped is `skipped`, and `detail` has the parts of the round at the skip. A post-check skipped before it started has `not run` in its part. While the post-checks run, `postcheck/timeout` is the most seconds that they take from `at`. Then the run rolls back, unless they all passed |
| `attempt/job[prepare]` | The attempt's last prepare: `state` (`running`, `done`, `retrying` or `failed`), `release`, `prepare-attempt`, which is the `prepare-attempt` that it ran for, `started`, `ended` and, when it failed, `message`. While it runs, `message` says what the device does, as the adapter reports it, and an adapter that transfers the image sets `progress` in percent of `image-size` and `message` with the bytes |
| `attempt/job[install]` | The install of the attempt's run, with the same leaves. While it runs, `message` says what the device does, for example `add: extract` or `waiting for the device to boot`. After the install, until the run commits or rolls back, it says when the commit window ends, for example `commit window ends 23:07 UTC` |
| `veto[holder]` | The vetoes of the configuration, with their `reason`, so that a campaign sees the vetoes of other holders |

The release the device runs is `state/platform/version` (see
`device-platform.md`). The manager reads the platform again when an install
ends, also after a rollback.

Every change goes into the device's operational data, so reads and oper
subscriptions see it right away. A run of an attempt that a veto held
removes its `reason` and sets both verdicts back to `not-run`. A new
attempt is a new entry, and the entries of the earlier attempts stay.
Removing `target-release` keeps the state. State is not saved; after a
restart it has no attempts.

A prepare under a veto runs once for each `attempt` and `prepare-attempt`,
and again after a restart. Its result is only in the attempt's
`job[prepare]`: a failed prepare leaves the status `upgrade-needed`. A
prepare that fails with a `TransientError`, such as on a device that is not
connected, is `retrying`: while `allow-staging` is on, the manager tries it
again after 60 seconds, then twice as long each time, up to 5 minutes, and
at once when the device connects or `allow-staging` is set. Any other failed
prepare is not run again, also not when `allow-staging` goes off and on,
until `prepare-attempt` changes. Turning `allow-staging` off does not stop a
prepare that runs. When the veto goes, the run prepares again and fills
the same job entry. The [IOS XE adapter](#prepare) reuses the staged
image if it passes verification.

## Debug dump

When a run fails or rolls back, the manager writes a debug dump of the
device for troubleshooting: `devices/<name>.debug.txt` in the log
directory. A new failure overwrites the dump of the one before.
`GET /device/<name>/debug-dump` sends it; see the
[HTTP inspection API](../operations/http-api.md).

The dump has one or two snapshots and then the device's log from a minute
before the run started. A log line longer than 4 KB keeps its first and
last kilobyte: such a line is mostly the whole output of a command or a
reply, such as the progress dots of `verify` or the configuration that the
device sends, and its end has the result. A snapshot has what StratoWeave
knows of the device (its device type, the adapters that are not connected,
the software intent and the device's state) and what the platform adapter
reads from the device at that moment.

| When | Snapshots |
| --- | --- |
| The run fails | `The run failed` |
| A prepare ahead of the install fails, other than with a `TransientError` | `The prepare ahead of the install failed` |
| The run rolls back | `Before the rollback`, while the device runs the release that failed, then `After the rollback` |
| The run rolls back because no time is left to commit | `After the rollback` only |
| The rollback fails | `After the rollback, which failed` |

The rollback waits for the snapshot before it at most 15 seconds. A
snapshot after the run stops after 5 minutes. Reads that have not ended by
then are left out, and the snapshot says it stopped.

The IOS XE adapter first says how each step of an upgrade runs at that
moment, over the CLI or NETCONF, as the connected adapters and
`install-protocol` decide; see [Steps](#steps). Then it runs the show
commands of `DEBUG_COMMANDS` in `src/adapters/software_iosxe.act` over the
IOS XE CLI adapter: the clock, the version, the last 1000 lines of the
syslog buffer, the install summary, log and rollback points, the boot
variable, the files on bootflash, interfaces, BGP and OSPF neighbors, the
platform and its resources, redundancy, the inventory and the NETCONF
server. At the same time it gets the operational data of `DEBUG_GETS` over
NETCONF: hardware, install, bootflash, interfaces, BGP and OSPF. Each reply
goes in the dump as the device sent it, without the elements in
`DEBUG_LEAVE_OUT`, which tell little about an upgrade: the files on
bootflash, which `dir bootflash:` lists, the sub-packages of each release,
the policies and capabilities of BGP neighbors, and the protocol and storm
control counters of interfaces. Each read goes to an adapter that is
connected at the time, and a read without one says so. A device with
NETCONF only has the NETCONF reads, and one with the CLI only has the show
commands.

The `debug/dump` leaf of a device, true by default, turns the dump off. A
system with an empty `log.dir` writes no dumps. The user and password of a
URL are left out, as in the log, but the output of the show commands is as
the device prints it.

## Adapter API

A platform adapter is an actor that inherits `SoftwareAdapter` in `src/device.act`.

| Method | Does |
| --- | --- |
| `check(done)` | Read the running release. |
| `matches_release(running, target)` | Whether two names mean the same release. The default compares strings. |
| `prepare(done, release)` | Copy the image to the device. |
| `install(done, release)` | Activate the release. Call `done` only once the device runs it. |
| `commit(done)` | Keep the activated release. |
| `commit_window(done)` | Seconds left before the device goes back on its own, or `None`. |
| `rollback(done, previous)` | Go back to `previous`. Call `done` only once the device runs it. |
| `cleanup(done)` | Remove old images. The manager calls it after the commit, once the device runs the target. |
| `read_debug(add, done, seconds)` | Read the device for the [debug dump](#debug-dump): `add(title, text)` for each read, then `done()`. The default reads nothing. |
| `supports_mocking()` | Whether the adapter works with the device mock. |

A `SoftwareType` gives the adapter of an OS:

| Field | Is |
| --- | --- |
| `adapter_type` | The factory that makes the adapter for a device. |
| `plan_estimate` | Seconds a whole upgrade takes, for planners. |
| `prepare_estimate` | Seconds the copy of the image takes, for planners. |

Planners read the estimates without an adapter. An app gives its software
types by `os` in `software_types`, in its `device_types.act`, next to its
platform probes. `software_types.SOFTWARE_TYPES` has the one of IOS XE, which
the IOS XE adapter's `software_type(adapter_type)` gives. To use another
adapter or other estimates for an OS, give a software type for that `os`:

```acton title="src/myapp/device_types.act"
software_types: dict[str, swdev.SoftwareType] = {
    platform_iosxe.OS: swxe.software_type(my_adapter),
}
```

An app whose `device_types.act` was written before `software_types` existed
must add it: the build does not change the file.

Jobs report through `done`. The error message becomes the run's `reason`, so
it should name the operation and the device's cause, for example
`add failed: install-verify-pkg-fail`.

While prepare or install runs, the adapter can tell the device's
`SoftwareManager` (`dev.get_swmgr()`) what the device does:
`report_step(message)` sets the job's `message`, and
`report_transfer(transferred, total)` its `progress` and the bytes.

## IOS XE

### What an install does to the device

An install reloads the device once. Before that, prepare copies the image to
bootflash and checks it, with no outage. When bootflash lacks the room, it
first removes the software that the device does not run, as cleanup does
after the commit. With the IOS XE CLI adapter, the install does not start
while the running configuration has changes that `write memory` has not
saved.

How the device gets to the target depends on what it boots and runs:

| The device | The install | Commit window | The device then boots |
| --- | --- | --- | --- |
| Boots `packages.conf` (install mode) | Adds the image, and activates it with a 30 minute auto-abort timer | Yes | `packages.conf` |
| Boots `packages.conf` and runs IOS XE 16, over the CLI | Adds, activates and commits the image with one command | No | `packages.conf` |
| Boots an image file (bundle mode) | Sets the boot statements to `packages.conf` and then the running image, saves them, and adds, activates and commits the image with one command. If the device rejects the boot statement for `packages.conf`, as IOS XE 17 does before bootflash has it, the boot statements name only the image. If the device then boots that image again, the adapter sets them to `packages.conf` and then the image, saves them, and reloads | No | `packages.conf`, else the image it ran before |
| Cannot add the image, as a C1111 with 17.15 cannot add 16.8.1 | Sets the boot statements to the image and then what the device boots now, saves them, and reloads | No | The image file, else what it booted before |

With a commit window, the adapter attempts to abort the install when a
post-check or the commit fails. A successful abort reloads the previous
release and the run ends `rolled-back`. If rollback fails, check the
running release and install state. A device that gets no commit within
30 minutes goes back on its own. Without a commit window, nothing takes the
device back. A post-check that refuses ends the run `failed`, with the
device on the target. When the one command of a device in bundle mode fails
for another reason, or the device rejects a boot statement, the adapter sets
the boot statements back to the image that the device booted, and saves them.

On a device that never ran in install mode, bootflash has no
`packages.conf` until the one command makes it. IOS XE 17 rejects a boot
statement that names a file which bootflash does not have, and IOS XE 16.8.1
keeps it. So the adapter first adds the boot statement for `packages.conf`
alone, which keeps the others, and names `packages.conf` only when the
device keeps it. IOS XE 17.15 then points the boot statements at
`packages.conf` itself, in the one command. A device that does neither
boots the image again, and a second reload boots the target.

The first row runs over the IOS XE CLI adapter or over NETCONF, as
[Steps](#steps) says. The other rows run over the IOS XE CLI adapter, and
fail without it.

So a C1111 that goes from 17.15 down to 16.8.1 ends up in bundle mode. Its
next install, as back to 17.15, puts it in install mode again. IOS XE 16
cannot read the type 9 secrets that 17 saves, so after such a downgrade,
users with those secrets cannot log in. The `secrets` pre-check of fleetmgr
refuses that downgrade.

### Steps

`IosXeSoftwareAdapter` in `src/adapters/software_iosxe.act` runs each step
that reads over NETCONF when the device has the module for it, and over the
IOS XE CLI adapter when the device has that as an extra adapter and lacks
the module, as IOS XE 16.8 on a C1111 lacks NETCONF. The install operations
change the device. They run over the IOS XE CLI adapter when the device has
it, and over NETCONF when it has not. With `install-protocol` `netconf`,
they run over NETCONF when the device has `Cisco-IOS-XE-install-rpc`. The
versions, which the install operations change, are read the same way, and
the image that the device refused to add is deleted the same way, over
NETCONF with `Cisco-IOS-XE-rpc`. It plans from the adapters that are
connected. Before it stages, after a reload, and before a commit, a rollback
or a cleanup, it waits for the adapters that are not connected. It waits up
to 10 minutes from the loss of the connection for an adapter that the device
manager expects back, because it had a connection with its present address,
credentials and SSH settings, and up to 2 minutes for another one. After a
reload, NETCONF on IOS XE starts minutes after the CLI, about 3 minutes later
on a real device, so the upgrade goes on over the adapters it started with.
An adapter that never connects, like NETCONF on 16.8, holds up only the first
step that waits. The wait ends as soon as every adapter is back, and the job
says `waiting for <adapters> to connect` meanwhile. A commit waits no longer
than until a minute before the device goes back on its own.

Each step runs on one adapter. The NETCONF adapter is the device's own; the
IOS XE CLI and SCP adapters are extra adapters of the device.

| Step | Adapter | NETCONF | CLI |
| --- | --- | --- | --- |
| read the release | NETCONF with `Cisco-IOS-XE-device-hardware-oper`, else IOS XE CLI | `get` of `software-version` in `Cisco-IOS-XE-device-hardware-oper` | `show version` |
| read the versions | IOS XE CLI, else NETCONF with `Cisco-IOS-XE-install-rpc`; see `install-protocol` | `get` of `install-location-information` in `Cisco-IOS-XE-install-oper`: the state of each version, the abort timer and the boot mode | `show install summary` |
| read the records | NETCONF, for its install RPCs | `get` of `install-oper` and `install-oper-hist` in `install-oper-data` | none: a command returns when it ends |
| list bootflash | NETCONF with `Cisco-IOS-XE-platform-software-oper`, else IOS XE CLI | `get` of `partitions` `bootflash:` in `Cisco-IOS-XE-platform-software-oper` | `dir bootflash:` |
| check the image | IOS XE CLI | none | `dir bootflash:`, then `verify /sha512 bootflash:<file> <digest>`, `verify /md5 bootflash:<file> <digest>`, or `verify bootflash:<file>` for the signature |
| read unsaved changes | IOS XE CLI | none | `show running-config` and `show startup-config`, each with `include` of the line that says when the configuration changed last |
| save the configuration | IOS XE CLI | none | `write memory` |
| transfer the image | SCP adapter, with `put` of `image-path` to `bootflash:<file>`, when the device has it; else NETCONF or IOS XE CLI, see [Image transfer](#image-transfer) | `xcopy` from `url-base` + `image-path`, or `copy` of `Cisco-IOS-XE-rpc` | `copy <url-base><image-path> bootflash:<file>`, answered Enter to its questions |
| add | IOS XE CLI, else NETCONF with `Cisco-IOS-XE-install-rpc`; see `install-protocol` | `install` with `one-shot` false and `path` `bootflash:<file>` | `install add file bootflash:<file>` |
| activate | IOS XE CLI, else NETCONF with `Cisco-IOS-XE-install-rpc`; see `install-protocol` | `activate` with the `version` that the add gave and `auto-abort-timer-val` 30 | `install activate auto-abort-timer 30 prompt-level none` |
| one command | IOS XE CLI | none | `install add file bootflash:<file> activate commit prompt-level none` |
| commit | IOS XE CLI, else NETCONF with `Cisco-IOS-XE-install-rpc`; see `install-protocol` | `install-commit` | `install commit` |
| roll back | IOS XE CLI, else NETCONF with `Cisco-IOS-XE-install-rpc`; see `install-protocol` | `abort` | `install abort`, answered `y` |
| remove inactive | IOS XE CLI, else NETCONF with `Cisco-IOS-XE-install-rpc`; see `install-protocol` | `remove` with `inactive` true | `install remove inactive`, answered `y` |
| delete the image | IOS XE CLI, else NETCONF with `Cisco-IOS-XE-rpc`; see `install-protocol` | `delete` of `bootflash:<file>` | `delete bootflash:<file>`, answered Enter to its questions |
| list a log directory | IOS XE CLI | none | `dir bootflash:<directory>` |
| read the boot statements | IOS XE CLI | none | `show bootvar` |
| delete a log file or an unused image | IOS XE CLI | none | `delete bootflash:<path>`, answered Enter to its questions; `<path>` is `<file>` or `<directory>/<file>` |
| set the boot statements | IOS XE CLI | none | `configure terminal`, `no boot system`, `boot system flash <file>` for each file in order, `end` |
| reload | IOS XE CLI | none | `reload`, answered `no` to saving the configuration and Enter to confirm |

`<file>` is the last part of `image-path`. Each install RPC over NETCONF has a
new `uuid`, as `swi-remove-17.15.04c-1796426524-940143`.

- `activate` names the image by the version the device gave it during the
  add, for example `17.18.03a.0.5540`.
- Without `install-commit` within 30 minutes of `activate`, the device goes
  back to the old release on its own. 30 is the lowest value IOS XE accepts.
- Releases are compared part by part, so `17.18.03a` matches `17.18.3a`.
- Prepare keeps an image that is on bootflash and passes its check, and
  transfers one that is missing or fails it. Install checks it again,
  unless the image passed the same check and `dir bootflash:` shows the
  index, size and date that it had then, as stat would: a file written
  again, also deleted and copied anew, gets another index. A check of a
  735 MB image takes about a minute on a C1111. The adapter keeps the
  checks in memory: after a restart it checks again.
- While the install runs, the adapter reports its step: over NETCONF the
  `txn-cmd` of the last transaction that the operation began, without
  `install-txn-`, as `add: extract` or `activate: reload`; over the CLI
  the last step line that the install command printed, as `Performing Add
  on Active/Standby`, from a read of `install-progress`. During a reboot
  the step is `waiting for the device to boot`. The check and the
  transfer of the image are steps too.
- On a C1111 with 16.8.1, `install activate` with the auto-abort timer
  waited until its SSH session closed, and from 17.9.5a `install abort`
  back to 16.8.1 failed. So a device on IOS XE 16 installs with the one
  command too.
- A C1111 with 17.15.04c or 17.15.06 cannot extract an image of 16.8.1, so
  the adapter boots that image.

### Call flow

The manager runs the jobs in the order of [Upgrade steps](#upgrade-steps).
Here is each job of the IOS XE adapter as the steps of the table above. Before
prepare and install stage, and before commit, rollback and cleanup start, the
job waits for the adapters that are not connected, as above.

#### check

1. Read the release.
2. Read the versions. When the device runs that release activated and not
   committed, check gives the committed release, so that a new run commits
   the running one.

#### prepare

1. Read the versions.
    - Another release runs activated and not committed, as when a person
      or an earlier run stopped in a commit window:
        - Its auto-abort timer runs: an upgrade of the device is under way.
          Prepare fails with a transient error, `the device runs <release>
          activated and not committed, and goes back to the committed
          release in <n> min`, and changes nothing. The manager tries
          again.
        - No timer runs, as after an abort that failed: commit it, and go
          on at 1. With `uncommitted-release` `leave`, prepare fails and
          changes nothing.

      The adapter never aborts another release: the abort can have no
      release to go back to, as an abort to IOS XE 16 has not.
    - The target is added: prepare is done. Activate needs no image file.
      On a device that runs IOS XE 16, remove inactive once and go on at 2:
      the one command adds the target again from the image file.
    - Another release is added and not activated: remove inactive once, and
      go on at 1. The device adds nothing next to it.
2. Without the IOS XE CLI adapter, and without `image-size` or a listing of
   bootflash over NETCONF, the adapter cannot check the image. It transfers
   the image, and prepare is done.
3. List bootflash.
    - The image is there: check the image. When it passes, prepare is done.
      When it fails, go on at 4.
    - The image is not there, and bootflash has less than 2.2 times
      `image-size` free: the image, and the packages that the add makes of
      it. Remove inactive once. Then list bootflash again every 10 seconds,
      up to 6 times, until the room is there: a C1111 frees the space of the
      deleted files up to 30 seconds after the remove ends. Without the
      room, and with the IOS XE CLI adapter, delete the log files and the
      unused images once, and list bootflash again in the same way. The log
      files are the files of the top directory whose name ends in `.log`,
      and the files of each directory there whose name ends in `log` or
      `logs`, as `tracelogs`, where IOS XE writes its trace logs at a
      reload. The unused images are the files of the top directory whose
      name ends in `.bin` that no boot statement names, that the device does
      not run, and that are not the image to install: IOS XE 16.8.1 keeps
      an image of 17.18.05 when it removes the inactive software, as it
      cannot mount it. A delete that fails, as of a file that the device
      deleted itself, is skipped. Without the room then, prepare fails with
      `bootflash: has <n> bytes free, the image and its packages need <m>`.
4. Transfer the image.
5. Check the image. When it fails, prepare fails.

With the IOS XE CLI adapter, `verify` uses `sha512` in preference to
`md5`. If neither is available, including when only `sha256` is set,
`verify` checks the image signature. Without the CLI adapter, the check
compares the byte count in the bootflash listing with `image-size` when
both are available.

#### install

1. Run prepare, then go on at 2. When the adapter cannot check the image,
   it trusts what prepare staged and transfers nothing.
2. With the IOS XE CLI adapter, read unsaved changes. A change by a user
   that `write memory` has not saved refuses the install: the reload would
   lose it. A change that the device made itself as it booted names no
   one. When the install runs over the CLI, save the configuration: with
   `prompt-level none`, install refuses to run while the running and the
   startup configuration differ.
3. Find the boot mode. Over NETCONF, read the versions. Over the CLI, read
   the release: `show version` names the image file that a device in bundle
   mode booted.
    - Bundle mode: go on at 7. Without the IOS XE CLI adapter, install fails.
    - Install mode with IOS XE 16, over the CLI: go on at 7.
4. Read the versions.
    - The device runs the target activated and not committed: install is
      done, and the commit follows.
    - It runs another release activated and not committed: as in step 1
      of prepare. The device adds nothing while one is.
    - The target is added: go on at 6.
    - Else list bootflash. With less than 1.2 times `image-size` free, for
      the packages, remove inactive once and start again at 1: the remove
      deleted the image too. When the room is still short then, delete the
      log files and the unused images once, as in prepare step 3, and look
      again. When the room is still short then, install fails with `add
      failed: bootflash: has <n> bytes free, the packages of the image need
      <m>`. Else add.
5. Add. Then read the versions for the version that the add gave.
    - Over NETCONF, an add that fails with `install-verify-pkg-fail` or
      `install-status-invalid-image-file`: delete the image, so that the
      next run transfers it again, and fail.
    - An add that fails with `install-pkg-extract-fail` over NETCONF, or
      with `Install failed during package extraction` over the CLI: go on
      at 8.
6. Activate. Over NETCONF, read the records until the activate fails or
   ends, or until a read fails as the device reloads. Go on at 9.
7. The one command. List bootflash for the room first, as in 4. In bundle
   mode, add the boot statement for `bootflash:packages.conf` alone. Then set
   the boot statements to `bootflash:packages.conf`, when the device kept
   that one, and then the image that the device booted, and save the
   configuration. Then run the one command, and go on at 9.
    - When it fails as the add in 5 does: go on at 8.
    - When it fails otherwise in bundle mode, or the device rejects a boot
      statement: set the boot statements to the image that the device
      booted, save the configuration, and fail.
8. Boot the image. Set the boot statements to `bootflash:<file>` and then
   what the device boots now: `bootflash:packages.conf`, or the image that
   it booted in bundle mode. Save the configuration, and reload.
9. Read the release every 20 seconds, for up to 35 minutes, until it is the
   target. Reads fail while the device reloads. Then wait for the adapters
   that the device had before the reload.
    - When the boot statements of 7 named only the image, and `show version`
      says that the device booted it again since the one command: list
      bootflash. With `packages.conf` there, set the boot statements to
      `bootflash:packages.conf` and then the image, save the configuration,
      reload, and read the release again. Without it, fail.

#### commit

After the one command or a boot of the image, commit does nothing. Else
commit. The wait for adapters ends a minute before the abort timer. Over
NETCONF, a commit with nothing to do, `install-op-marked-succ`, fails: the
device has gone back on its own.

#### rollback

After the one command or a boot of the image, rollback fails: nothing takes
the device back. Else roll back. Over NETCONF, read the records until the
abort fails or ends, or until a read fails as the device reloads. Then read
the release every 20 seconds, for up to 35 minutes, until the device runs
the release that it ran before. An abort can have no release to go back to,
as an abort to IOS XE 16 has not. Then rollback fails at once: when the
abort fails, with its error, and when the device goes down and comes back
on the same release, with `the device has no release to go back to: it
reloaded and runs <release> still`.

#### cleanup

After a boot of the image, cleanup does nothing: ROMMON boots
`packages.conf` when the image fails. Else remove inactive.

#### An install RPC over NETCONF

IOS XE runs one install operation at a time. Over NETCONF it replies `<ok/>`
to an install RPC that arrives while another one runs, and then drops it: it
writes no record. Each add, activate, commit, roll back and remove inactive
over NETCONF goes:

1. Read the records. While `install-oper` lists an operation of another
   uuid with `op-done` `op-not-complete`, such as an `install remove
   inactive` that waits at its question on the CLI, read them again every
   10 seconds, for up to 30 minutes. The job says `waiting for install
   operation <uuid> (<op-status>)`. After 30 minutes, it fails with `<op>
   failed: another install operation runs: <uuid> (<op-status>)`, where
   `<op>` is `add`, `activate`, `commit`, `abort` or `remove`.
2. Send the RPC. The reply `<ok/>` says only that the device accepted it.
3. Read the records every 10 seconds, for up to 30 minutes, until the
   record with the uuid says that the operation ended. Each RPC writes one
   record. Its transactions do not decide the end, because IOS XE 17.9.3a
   sends an error in place of the transactions of a record in
   `install-oper-hist`. A failed operation fails the step with the
   `txn-sub-state` of the transaction that failed. Activate goes on as in
   install step 6, and roll back as in rollback.
4. When 6 reads find no record with the uuid, the job says `no record of
   <op> on the device yet`. The RPC is not sent again: IOS XE 17.9.3a
   writes no record of an activate while it runs, and runs a second
   activate together with the first. If no read finds a record before the
   wait in 3 ends, the step fails with `<op> failed: the device accepted it
   and wrote no record of it`.

#### An install command over the CLI

The IOS XE CLI adapter types the command in its SSH shell, and answers the
questions as the table says. The command ends when the prompt follows, after
up to an hour, or when the session ends as the device reloads. While it
runs, the adapter reads its last step line every 10 seconds. When another
install operation runs, the command fails at once with `FAILED: cannot start
new install operation, some operation is already running`. When the SSH
session ends while an add runs, the step fails, and the device goes on with
the add. The next attempt reads the versions, finds the target added, and
activates it.

### Image transfer

Prepare puts the image on `bootflash:` in one of four ways. The adapter
takes the first that the device can do, from the adapters that are
connected:

| Transfer | When | How |
| --- | --- | --- |
| SCP push | The device has the SCP adapter as an extra adapter | The `put` RPC of the SCP adapter sends `image-path` from the image folder. The device needs `ip scp server enable`, and no `url-base`. |
| `xcopy` | NETCONF has `Cisco-IOS-XE-xcopy-rpc` and `Cisco-IOS-XE-xcopy-events`, and the device has no `file-transfer/vrf` | The device fetches `url-base` + `image-path`. |
| `copy` over the CLI | The device has the IOS XE CLI adapter, and has `file-transfer/vrf` or no `xcopy` with its status | The device fetches `url-base` + `image-path` with `copy`. |
| `copy` RPC | NETCONF has `Cisco-IOS-XE-rpc`, the device has no IOS XE CLI adapter, and has `file-transfer/vrf` or no `xcopy` with its status | The device fetches `url-base` + `image-path` with the `copy` RPC. |

When the subscription to the status of the `xcopy` fails, or is not in
place after 30 seconds, the adapter fetches with `copy` instead, as in the
rows below `xcopy`. Without any of them, or without `url-base` when the
device fetches its image, prepare fails. When an adapter is not connected,
that failure is transient, and prepare runs again later.

While a transfer runs, the adapter reports how far it is every 10 seconds,
in percent of `image-size` and in bytes. The check of the image follows the
transfer and replaces both.

| Transfer | Progress | End | Failure |
| --- | --- | --- | --- |
| SCP push | The bytes `sent` in the `transfer` list of the SCP adapter, which it answers without a command to the device. When the SCP adapter does not answer, the size of the file on bootflash. | The `put` returns when the device has written the file. | The device answers the file only after all of it is sent, as `Write failed` for a file system that it does not have. Without `ip scp server enable` it answers `Administratively disabled.`. A lost connection is a transient error, retried later. |
| `xcopy` | The size of the file on bootflash, in the listing over NETCONF, else in `dir bootflash:` over the CLI. The size does not say that the `xcopy` is done: on a C8000V with 17.18.2 the listing shows the file at its full size before all of it is written. | `xcopy-success`, or the operation records, whichever comes first. | `xcopy-failed`, at once, with the reason of the device. |
| `copy` over the CLI | The `!` marks that `copy` printed so far, 196608 bytes each over http (C1111 with 16.8.1 and 17.15.06), which the CLI adapter answers from the output of the running copy, without a command. | `copy` returns. | The error line of `copy`, as `%Error opening http://10.0.0.9/a.bin (HTTP error: Connection failure)`. Over scp, a server that copy cannot reach gives `% Destination unreachable; gateway or host down`. |
| `copy` RPC | None: the device answers no other RPC of the NETCONF session before the reply of the copy. | The reply of the RPC. When NETCONF lists the files, the file must then be on bootflash and not empty. | The error line of `copy`. Over scp, a server that copy cannot reach gives a reply of success and an empty file, so prepare fails on the empty file. |

- The SCP adapter gives a transfer 300 seconds plus 10 seconds per MB. The
  adapter gives `xcopy` a `timeout` of 29 minutes, a minute less than it
  waits, where `Cisco-IOS-XE-xcopy-rpc` has the leaf, from IOS XE 17.8.
  The device then ends a transfer from a server that stops sending, with
  `derr-oper-tout`. A `copy` over the CLI can run for an hour.
- Before it sends `xcopy`, the adapter subscribes to `xcopy-status` of
  `Cisco-IOS-XE-xcopy-events`, which IOS XE sends on the
  `yang-notif-native` stream when the copy starts, about every 9 seconds
  while it runs, and when it ends. Only the notification has the reason
  of a failure, as `download failed: derr-http-returned-error: Curl error -
  22` for a file that the http server does not have: `install-oper-data`
  says only `install-download-fail`, and IOS XE 17.9.5a records no `xcopy`
  at all, so there only the notification says that the `xcopy` ended. The
  percentage and the sizes in the notification are not used: on a C8000V
  with 17.18.2 they stay 0 over http, and over scp the percentage is above
  100.
- `xcopy` takes a `vrf` but does not use it, and does not follow the
  source interface of the configuration (C8000V with 17.18.2). So with
  `file-transfer/vrf`, the device fetches with `copy`. `copy` goes out from
  the source interface that the device configuration sets for the scheme
  of `url-base`: `ip http client source-interface` for http and https,
  `ip ssh source-interface` for scp, `ip ftp source-interface` for ftp. That
  interface puts the copy in its VRF. The SCP adapter connects from
  StratoWeave to the device, so it needs no VRF.
- An SCP push shows on bootflash as it goes, because IOS XE writes the file
  as it arrives. The bytes `sent` of the SCP adapter count what the SSH
  connection has taken, which the device may not have written yet.

The YANG for these RPCs and oper nodes is a trimmed copy in
`src/adapters/software_iosxe_yang.act`. The bindings are the derived modules
`adapters.software_iosxe_rpc` and `adapters.software_iosxe_oper`: a build
makes them from that YANG and writes their source to
`out/derived/src/adapters/`.

## Other OSes

IOS XR, Junos, SR Linux, SR OS and ArcOS have a shell: a software adapter to
build on, in `src/adapters/software_<os>.act`. Its `check` gives the release
that the platform probe read, so the manager can say `up-to-date` or
`upgrade-needed`. Its other jobs fail, and say that they are not
implemented. Its estimates are those of IOS XE, 395 s and 130 s, as nothing
is measured yet.

`software_types.SOFTWARE_TYPES` has none of them. To work on one, give its
software type for its `os`:

```acton title="src/myapp/device_types.act"
software_types: dict[str, swdev.SoftwareType] = {
    platform_iosxe.OS: swxe.software_type(swxe.adapter),
    platform_iosxr.OS: swxr.software_type(swxr.adapter),
}
```

## Testing

| File | Tests |
| --- | --- |
| `src/test_swmgr.act` | The manager, with the in-memory adapter from `src/adapters/software_mock.act` |
| `src/adapters/test_software_iosxe.act` | The IOS XE adapter, against `IosXeSoftwareMock` |
| `src/adapters/test_software_shells.act` | The shells of the other OSes |

`IosXeSoftwareMock` in `src/adapters/software_iosxe_mock.act` runs behind the
in-process NETCONF mock server. Like a real device, it answers an RPC before
the work is done. It also serves one BGP neighbor, seven interfaces and two
OSPF neighbors for checks to read. A mock device sets these leaves under
`mock/software`:

| Leaf | Meaning |
| --- | --- |
| `upgrade-duration` | Seconds a whole upgrade takes. Absent or 0 ends each step at once. |
| `upgrade-duration-variance` | Percent by which each upgrade's duration can differ from `upgrade-duration`, either way. Each upgrade draws its duration evenly in that range when its `xcopy` starts. Default 20; 0 makes every upgrade exact. |
| `failure` | One device failure to reproduce, see below. |

`mock/platform/version` is the release before the upgrade. Default `17.18.02`,
which the mock reports as `17.18.2`, as a device does.

The upgrade duration is split in the shares measured on a lab c8000v with a
962 MB image: copy 130 s, add 20 s, activate 240 s and commit 5 s, 395 s in
all. An abort takes 240 s.

| `failure` | What the device does | Run ends |
| --- | --- | --- |
| `download-failed` | The copy fails after `xcopy` was accepted | `failed` |
| `add-failed` | The add fails after `install` was accepted | `failed` |
| `activate-refused` | `activate` is rejected | `failed` |
| `commit-failed` | The commit fails after `install-commit` was accepted | `rolled-back` |
| `reverts` | The timer ran out before the commit | `failed` |
| `bgp-down` | BGP is down from the start, so a BGP pre-check refuses | `failed` |
| `bgp-lost` | BGP is down on the new release, so a BGP post-check refuses | `rolled-back` |
| `interface-lost` | GigabitEthernet0/0/1 and Virtual-Access2 have their line protocol down on the new release, so an interface post-check refuses | `rolled-back` |
| `ospf-lost` | The OSPF neighbor 10.255.0.3 is stuck in init on the new release, so an OSPF post-check refuses | `rolled-back` |

