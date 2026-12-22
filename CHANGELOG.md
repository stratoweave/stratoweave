# Changelog

## Unreleased

## [26.12] - 2026-12-24

### Release summary

Hello again, world! This release irons out the wrinkles in Fleet Manager
campaigns. They are easier to set up, the campaign page shows at a glance how
the upgrades are going, and results survive a restart. Maintenance windows can
repeat monthly, and campaigns are planned up to two years ahead. Software
install on IOS XE works on more devices in bundle mode, and frees up space when
bootflash is full. You can also decide who gets to pull the strings, with access
rules for users and an audit log of who did what.

#### Fleet Manager

Creating a campaign now takes three steps: select the devices, choose an image
for each model, then set the schedule, pace and failure budget. The last step
also shows a summary of the campaign before you create it. Devices that already
run a newer release are left out by default, to avoid accidental downgrades.
Once a campaign is complete, you can copy it to start the next one. [#1010]

![The last step of a new campaign: schedule, pace and failure budget next to a review of the upgrades and the devices left out](docs/images/releases/26.12/new-campaign.png)

The campaign page is easier to read. Progress is a single bar, and next to it
you see the failures so far against the failure budget. Alarms are one click
away, and failed devices are listed right below the plan, where you can retry
them. You can also add devices to a campaign or remove them. [#900] [#934]
[#975] [#977]

![A running campaign with its progress, allowed failures and plan, and the failed devices below](docs/images/releases/26.12/campaign-page.png)

On the devices page, you can filter by software version and connection, and
search by serial number or address. The filters are part of the URL, so you can
share a link to a filtered list. [#994]

Maintenance windows can repeat monthly, for example on the second Tuesday.
Campaigns are planned up to two years ahead instead of nine days. If you freeze
a window, its devices move to the first window after the freeze.
[#963] [#976]

![A schedule with a maintenance window on the second Tuesday of each month](docs/images/releases/26.12/monthly-window.png)

Campaign results are kept when Fleet Manager or one of its flotillas restarts.
A failed device stays failed and counts against the failure budget. A device
that is being upgraded keeps its slot, even if its status is lost for a while.
If a device in a redundancy group reboots for some other reason, the rest of the
group waits for the configured time before upgrading. [#960] [#965]

While the pre- and post-checks are running, you can see what they are waiting
for, such as BGP sessions that haven't come back yet. If an install fails or
rolls back, StratoWeave saves a debug dump that you can download from the web
UI. [#998] [#1003]

![A device that is waiting for its BGP sessions to come back after the upgrade](docs/images/releases/26.12/campaign-member.png)

#### Software install

Software install on IOS XE now works on devices in bundle mode that have never
run in install mode. If a device runs a release that was activated but never
committed, that release is committed first and the install continues. When
bootflash is full, old logs and unused images are deleted to make room for the
new image. [#936] [#937] [#991] [#1005]

On devices with the IOS XE CLI adapter, software is now installed over the CLI,
which also tells you why an install failed. Installs over NETCONF no longer get
stuck on IOS XE 17.9 and 17.15. [#941] [#967] [#970] [#972]

StratoWeave now picks the software adapter by the OS that the device reports, so
software install also works on IOS XE devices that you added as generic NETCONF
devices. There are basic software adapters for IOS XR, Junos, SR Linux, SR OS
and ArcOS. They only read the version, but you can build on them to add the
install itself. [#906] [#913] [#939]

Devices that you add in the web UI get their images over SCP by default, and you
can follow the transfer on a progress bar. Older devices that only support
legacy SSH algorithms connect without extra SSH settings. [#900] [#930]

#### Access control and audit log

You can now limit what each user may do, with NACM rules (RFC 8341) in
`/ietf-netconf-acm:nacm`. In this release, the rules only apply to top-level
nodes. They cover all model-driven northbound interfaces (NETCONF, RESTCONF,
TMF), as well as the REST API via a placeholder `stratoweave-api` YANG module.
[#946] [#958] [#999] [#1013]

Logins, sessions and requests, including denied ones, are recorded in
`audit.log` with the user name and the address they came from. [#990] [#1013]

Fleet Manager comes with three roles: `admin`, `operator` and `viewer`. Pages
and buttons that you don't have access to are shown with a lock. [#986]

#### APIs and tools

`ncurl cli` caches the YANG modules it downloads, so connecting to another
device with the same modules takes less time. You can also see what it is doing
while it starts, and output is indented instead of wrapped in curly braces.
[#916] [#929] [#931] [#935]

The TMF APIs now support resource-facing services. When you read a service, you
get its complete configuration. When you create one, the supporting services in
the request are created too. [actmf#88] [actmf#90] [#1012]

#### Before you upgrade

Read the Compatibility Notes below.

- Start with an empty TTT database. This release can't read a persistent
  database written by an earlier version.
- Only the bootstrap user can change `/users` and use the device, device log and
  layer routes. Add NACM rules for other users who need access.
- Add `software_types = swsoft.SOFTWARE_TYPES` to your application's
  `device_types.act`, and import `stratoweave.software_types as swsoft`. It sets
  the software adapter for each device OS. Change it if you have your own
  adapter.
- On IOS XE devices with the IOS XE CLI adapter, software is installed over the
  CLI. To keep using NETCONF, set `software/install-protocol` to `netconf`.
- Logins and sessions are logged to `audit.log` instead of `netconf.log` and
  `http.log`.
- StratoWeave requires Acton 0.33.0.

### Core
- StratoWeave's classes now define `__str__` and `__repr__` in an `extension`
  of `Show`, for Acton's new `Show` and `Bool` protocols [acton#3449].
  Strings, numbers, bytes, lists, dicts, exceptions and `logs.LogXml` data
  values look the same in the logs as before. Data values of any other class
  are logged with Acton's default rendering instead of their own `__str__`,
  so pass `str(x)` for those. `netconf.LogXml` moved to `logs.LogXml`, and
  `netconf` keeps it as a subclass. [#899]
- Fixed edits that succeeded although a transform function had rejected its
  input. This happened when the edit removed a source from a transform in the
  layer below, or when a later link update in the same edit replaced the
  error. The rejected configuration was then committed. Such an edit now
  fails, unless a later link update gives the transform function input that
  it accepts. [#901]
- A device's software adapter is now chosen by the `os` of its platform
  instead of its device type. For example, a device with the device type for
  any NETCONF device gets the IOS XE adapter if the platform probe finds IOS
  XE. An app lists its software types by `os` in `software_types` in its
  `device_types.act`, which is passed to `SysSpec.software_types`. The
  default, `software_types.SOFTWARE_TYPES`, has IOS XE. A `SoftwareType` has
  the adapter's factory, and the `plan_estimate` and `prepare_estimate` for
  planning, which were static methods of `SoftwareAdapter`. `DeviceType` no
  longer has `software_adapter_type`. The software manager does nothing until
  the platform probe has answered, and keeps its adapter if the platform is
  later lost. [#906] [#913]
- IOS XR, Junos, SR Linux, SR OS and ArcOS have shell software adapters to
  build on, in `adapters.software_<os>`. The only job they implement is the
  check, which returns the release from the platform probe. The other jobs
  fail as not implemented, and the estimates are the same as for IOS XE. The
  shells are not in `software_types.SOFTWARE_TYPES`, so an app must add the
  ones it wants to use. [#939]
- Fixed list entries staying in a list after they were removed, until the
  process was restarted. This happened after an earlier edit that touched the
  list had failed, for example because a transform function rejected it. The
  transaction of a failed edit or recompute is now aborted. [#907]
- Transform actors for transforms that have *dynstate* take a `dynstate`
  argument after `transaction`. It is the *dynstate* restored from the
  database at start, or `None`. [#932]
- Fixed edits that never got an answer because `gdata.patch` raised an error
  while applying the change to a transform's configuration. The edit now
  fails with that error. Before, the transform could also stay locked, and
  then later edits of it got no answer either. [#956]
- `ttt.Node` and `ttt.Transaction` are abstract actors instead of actors that
  forward their calls to an implementation class. Container, list, transform,
  RFS transform and device nodes are actors that inherit from `Node`, and
  their transactions are actors that inherit from `Transaction`. [#981]
- Transform actors inherit from the generated actor of the same name in their
  layer's `base_<N>` module, such as `base.InterfaceTransform`. They take the
  transform's `transaction` instead of the `update_dynstate`, `update_oper`
  and `write_output` callbacks, which are now inherited methods. The
  `on_conf` method, called after a commit, is renamed to `configured`. The
  generated actor inherits from `ttt.TransformActor`, which is now an
  abstract actor instead of a class. A hand-written transform actor that
  works on gdata inherits from `ttt.TransformActor` directly and implements
  `on_conf()` and `on_shutdown()`. Call the inherited `update_oper()` without
  `async`. It converts the state to gdata right away and does not wait for
  the transaction. [#983] [#987] [#993]
- When a TTT persistence store is closed, in LMDB or etcd, writes sent before
  the close finish and report their results first. Writes sent after the
  close fail. `db.Store` and `db.Scan` are abstract actors instead of
  classes, and each store is a single actor. [#968]
- Only the records that a commit changes are written to the TTT persistence
  store: the configuration of each source that is added, changed or removed,
  and a transform's output, *memory* and *dynstate* if they differ from the
  committed ones. Before, every record of each transform in the commit was
  written. [#982]
- Fixed list entries being removed along with one source's configuration
  under them, although other sources still configured the entry. For example,
  this could happen to a flotilla's `/rfs` entry in Fleet Manager when one of
  its devices was deleted. A later commit that removed another source's
  configuration from the entry then got no answer, and `ListState` raised a
  `KeyError`. [#988]
- Fixed RFS transforms losing their *memory* if they were computed while
  their device had no modules, for example after a restore from the database,
  before the device has connected. [#1000]
- Fixed edits that only removed links from a transform, such as removing a
  member from a Fleet Manager campaign, or only added a link to a list entry
  that does not exist. The transform did not run, so the layer below kept the
  old output and the transform lost its *memory*. After a restart, the
  transform had its configuration from before the edit again. [#982] [#1002]
- Fixed deleted list entries showing up without their keys in the linked
  input of transforms that link to them. [#1006]
- Errors in commits from a transform actor's `write_output()` or
  `update_dynstate()` are now written to the transform's log, for example
  when the TTT persistence store returns an error. Before, these failures
  went unnoticed. [#1018]
- Removed `ttt.layer()` and `ttt.container()`, which were kept for
  generators that set up layers synchronously. Use `ttt.Layer()` and
  `ttt.Container()`. [#1019]
- Each element of a keyed list with 16 or more elements is now a record of
  its own in the TTT persistence store. This applies to a transform node's
  running config per source, output, *memory* and *dynstate*. Lists that are
  `ordered-by user` are not split. A commit writes the records of changed
  elements and deletes those of removed elements. Before, each value was one
  record, and changing one element meant writing the whole value again,
  hundreds of MB for a list of 100,000 elements. [#978]
- Restoring TTT from etcd is faster. Restarting Fleet Manager with 45,000
  devices in etcd takes 57 s instead of 758 s. Long ranges are read in pages
  that grow from 64 keys to 4096 keys, or until a page has 8 MB of data, and
  etcd is no longer asked to sort the keys. [#1024]

### Northbound APIs
- The `HTTP response` lines in `http.log` include the client's `address` and
  `port`. [#903]
- The new audit log, `audit.log`, contains records of logins to the NETCONF
  and HTTP servers and the start and end of NETCONF and web UI sessions. It
  also contains records of all reads and writes over NETCONF and RESTCONF,
  and of requests to the device, layer, image and TMF service routes, both
  permitted and denied. Each record has the user name and the client's
  address and port. Logins are no longer in `netconf.log` and `http.log`. Set
  the level with `log.audit.level`. It is `info` by default and does not
  follow `log.level`. See the Audit log page of the operations guide for the
  records and their keys. [#990] [#1013]
- StratoWeave supports part of NACM, the access control model of NETCONF (RFC
  8341), for NETCONF and the HTTP API, including RESTCONF. Use rules in
  `/nacm` to limit which top-level nodes each user may read and change.
  NETCONF subscriptions are not checked. The `ietf-netconf-acm` module is
  added to the top layer of every application. See the Access control page of
  the operations guide for the rules. [#946] [#958] [#1013]
- When the configuration has no `/nacm`, StratoWeave adds `write-default
  permit` at start. Users can then read and write as before, except for a few
  top-level nodes that need a rule, such as `/users` and `/nacm`. See the
  Access control page for the defaults. [#946] [#1013]
- An app's web UI can have a login page, `/login.html` in its
  `static_assets`. Browsers without a session are redirected to `/login`, and
  get a session cookie when the user logs in. A session ends when the user
  logs out or is removed from `/users`, after an hour without requests,
  twelve hours after the login, or when the server restarts. Change the two
  times with `http.session.idle_timeout_seconds` and
  `http.session.max_lifetime_seconds`. API clients log in with HTTP Basic as
  before. [#955]
- `GET /device/<name>/log-file` returns a device's log file as it is, without
  the rotated files. If another system manages the device, such as a Fleet
  Manager flotilla, the request is forwarded to it, as for `log-entries`.
  [#961]
- By default, the HTTP server, the NETCONF server and `yp_mockserver` listen
  on all IPv6 and IPv4 addresses of the host, or on `0.0.0.0` on a host
  without IPv6. The default listen address is now `""` instead of `::`, which
  failed on hosts without IPv6. [acton#3522] [#964]
- `GET /access` returns the name of the logged-in user, the operations that
  NACM rules allow them on each top-level node, and whether they have full
  access. A web UI can use it to lock what the user may not do. [#986]
- `GET /device/<name>/running` returns the running configuration that
  StratoWeave has for the device, and no longer reads it from the device if
  there is none. Use the new `POST /device/<name>/resync` to read it from the
  device. The response is sent when the read is done, with `502` if it
  failed. [#992]
- Fixed the TMF API returning any node of the configuration as a service. A
  user with write access to `tmf-store` could store a service with an id that
  pointed to another node, such as `/users`, and read the password hashes
  there. A stored service is now only returned if its id points to an entry
  of a `tmf:cfs-service` list. Otherwise the response is `500`. [actmf#83]
  [#997]
- `GET /device/<name>/debug-dump` returns the debug dump of a device's last
  failed upgrade, or `404` if there is none. In Fleet Manager, the request is
  forwarded to the flotilla, as for `log-entries`. [#998]
- `SysSpec.compile` adds the `stratoweave-api` module, `swyang.api`, to the
  top layer of every application. Use its nodes in NACM rules for the device
  routes, the device logs and `GET /layer/<index>`. [#1013]
- The rules in `/nacm` also apply to the device, image and TMF service routes
  and `GET /layer/<index>`. Users without access get `403`. The Access
  control page has a table of the routes and the access that each one needs.
  [#999] [#1013]

### Devices & Adapters
- The IOS XE CLI adapter has a `show` RPC, which runs a `show` or `dir`
  command and returns the output. [#998]
- If an algorithm list in a device's `ssh` container is empty, all algorithms
  that the SSH library supports are offered, except `none`. Before, only the
  library defaults were offered. The defaults come first, so a device that
  supports one of them negotiates the same algorithm as before. Devices that
  only have older algorithms, such as `ssh-rsa`, SHA-1 key exchanges or CBC
  ciphers, can now connect without SSH settings. The same algorithms are
  offered by `ncurl`. [#930]
- `ncurl cli` shows text output nested by indentation, with a colon at the
  end of a line that starts a block and no semicolons. Use `--format curly`,
  or `set cli format curly` in operational mode, to get curly braces as
  before. The format applies to `show`, `show | compare`, `request` replies,
  notifications and monitor panes. [#916]
- On a terminal, `ncurl cli` shows its progress while it starts: when the
  device is connected, how many YANG modules have been downloaded, and when
  it compiles the schema and reads the running configuration. `--timeout` now
  applies to each module instead of the whole start, so a slow download of
  many modules no longer fails. Compiling has no timeout. `SchemaRegistry`
  has a new `on_progress` callback for each downloaded module and the start
  of a compilation. [#929]
- `ncurl cli`, `monitor`, `notifications` and `platform` cache the YANG
  modules they download, with one entry for each YANG library. If another
  device has the same library text, its modules come from the cache instead
  of being downloaded. The cache is in `ncurl/yang` in the user's cache
  folder. Use `--yang-cache` to set another folder, or set it to an empty
  value to turn the cache off. `SchemaRegistry` takes the cache as a
  `yang_cache.YangCache`. On a terminal, `ncurl cli` shows the `content-id`
  or `module-set-id` of the device's YANG library, whether the entry was
  found in the cache or saved to it, and the first digits of the entry's
  name. [#931]
- YANG modules that don't compile are also kept in the cache, so they are not
  downloaded again at the next start. `ncurl cli` now shows the compile
  error. Before, it only said that it had no schema. `SchemaRegistry` reports
  the error to `on_progress` as the `compile-error` stage. [#935]
- The SSH session of the IOS XE CLI adapter runs over `ssh.pipe.SshPipe`. In
  mock mode it runs over an actor pipe to the device's `CliMock`, and reads
  the same bytes as from a real device. `adapters.mock_shell` provides the
  shell of a mock device on a pipe, in process, or over SSH with
  `ShellServer`. If the device closes the session, the error includes `SSH
  connection closed`. [#945]
- The IOS XE CLI adapter has a `reload` RPC, and reads the types of the user
  and enable secrets in the running configuration into `secrets`. When an
  install command fails over the CLI and there is no `ERROR` line in the
  output, the error now includes the reason from the line of the failed
  member, such as `Install failed during package extraction`. [#936]
- The IOS XE software adapter boots the image in bundle mode if the device
  cannot extract it. For example, IOS XE 17.15.06 cannot extract a 16.8.1
  image. Over the CLI, the adapter sets `boot system` to the image and then
  `packages.conf`, saves this with `write memory` and reloads the device.
  There is no commit window for that release, so commit and cleanup do
  nothing, and a rollback fails. [#936]
- The IOS XE software adapter also boots the image if it cannot be extracted
  by the single command that installs from bundle mode or on IOS XE 16. The
  boot statements then name the new image first, followed by what the device
  boots now. If the command fails for another reason in bundle mode, the boot
  statements are set back to the image that the device booted. Before, they
  named `packages.conf` first, and a reload could boot another release.
  [#937]
- Fixed the IOS XE software adapter failing to convert a device in bundle
  mode that has never run in install mode, with `%Error parsing
  bootflash:/packages.conf (No such file or directory)`. IOS XE 17 rejects
  boot statements for files that are not on bootflash, and the failed
  conversion left the running configuration without boot statements. The boot
  statements now only name `packages.conf` if the device keeps that
  statement, as IOS XE 16.8.1 does. Otherwise they only name the image that
  the device booted. If the device boots that image again after the install,
  the adapter sets it to boot `packages.conf` and reloads it once more. If
  the device rejects a boot statement, the boot statements are set back to
  the image that the device booted. [#1005]
- Over NETCONF, the IOS XE software adapter waits for any other install
  operation on the device to end before it sends an install RPC. IOS XE 17.15
  replies `<ok/>` to an install RPC that arrives while another one is
  running, but then drops it without a record. The adapter used to wait 30
  minutes for the record and then fail with `remove did not finish in time`.
  While the adapter waits for the other operation, the job shows `waiting for
  install operation <uuid> (<status>)`. If there is still no record of an
  install RPC after 6 reads, the job shows `no record of <op> on the device
  yet`. On IOS XE 17.9.3a this is normal for an activate, which has no record
  until the device reloads. If no record appears before the wait ends, the
  job fails with `<op> failed: the device accepted it and wrote no record of
  it`. [#941] [#970]
- After a remove to make room for an image, the IOS XE software adapter
  checks bootflash for up to a minute until the space is free. A C1111 takes
  up to 30 seconds after the remove to free the space, so prepare used to
  fail with `bootflash: has <n> bytes free` although the remove had made
  enough room. [#941]
- Fixed installs on IOS XE 17.9.3a failing after 30 minutes with `add did not
  finish in time`, although the device had added the image in 42 seconds. IOS
  XE 17.9.3a returns an error instead of the transactions of a record in
  `install-oper-hist`, and the IOS XE software adapter waited for the last
  transaction of an add or an xcopy. An install operation is now considered
  finished when its record says so. [#967]
- The IOS XE software adapter runs the install operations (add, activate,
  commit, abort and remove) and reads the versions over the CLI if the device
  has the IOS XE CLI adapter. Before, it used NETCONF if the device had
  `Cisco-IOS-XE-install-rpc`. Over the CLI, an install command only returns
  when the operation has ended, and prints the reason if it failed. If
  another install operation is running, the command is refused at once. Set
  the new `software/install-protocol` to `netconf` to run the operations over
  NETCONF as before. If the device refuses to add an image, the image is
  deleted over the same protocol. [#972]
- Fixed the IOS XE software adapter aborting the same release on every
  attempt when the device had no release to go back to. An abort to IOS XE 16
  fails, and if `install remove inactive` has deleted the old release, an
  abort reloads the device on the same release. The attempt failed with the
  device's error, or after 35 minutes with `abort did not finish in time`.
  Prepare and install no longer abort another release that is activated but
  not committed. If the auto-abort timer of that release is running, they
  fail with a transient error without changing anything, and the manager
  tries again later. If there is no timer, they commit the release and
  continue, or fail if the device's new `software/uncommitted-release` is set
  to `leave`. A rollback now fails at once if the abort fails or the device
  reloads on the same release. [#991]
- If there is not enough room on bootflash for an IOS XE image after `install
  remove inactive`, prepare and install delete log files and unused images
  over the IOS XE CLI adapter, and check the room again. The log files are
  the `.log` files in the top directory of bootflash, and the files in its
  directories with names that end in `log` or `logs`, such as `tracelogs`.
  The unused images are the `.bin` files in the top directory, except those
  named by a boot statement, the one that the device runs and the one to
  install. For example, IOS XE 16.8.1 cannot mount a 17.18.05 image, and
  keeps it after a remove. The IOS XE CLI adapter can now list the files in a
  directory and delete them. [#991]
- `adapters.adapter.DeviceAdapter`, `device.SoftwareAdapter` and
  `yp.engine.YangPushBackend` are abstract actors instead of classes. Each
  device adapter, software adapter and YANG-push backend is now a single
  actor that inherits from its base. Before, each was a class that forwarded
  most calls to an actor with the state. [#912]
- Device adapters report to `device.DeviceMgr` with `adapter_connected()`
  when they connect and `adapter_disconnected()` when they lose the
  connection, instead of `on_connect()` and `on_disconnect()`. `DeviceMgr`'s
  `on_software_state()` and `on_modset_update()` are renamed to
  `software_state_changed()` and `modset_updated()`. Callbacks across the
  library are now named after their event, in the past tense. [#980]
- The methods of a NETCONF client fixup, `netconf.fixups.base.Fixup`, are
  renamed from `on_request()`, `on_response()` and `on_raw_message()` to
  `fix_request()`, `fix_response()` and `fix_raw_message()`. [#985]

### Software Images & Install
- When a software upgrade fails or rolls back, StratoWeave saves a debug dump
  of the device in `devices/<name>.debug.txt` in the log directory. It
  contains what StratoWeave knows about the device, data that the software
  adapter reads from the device, and the device's log from a minute before
  the run. The IOS XE software adapter runs show commands over the IOS XE CLI
  adapter and gets operational data over NETCONF. A software adapter can add
  its own reads in `read_debug()`, which reads nothing by default. Set a
  device's `debug/dump` to `false` to turn the dump off. See the Debug dump
  section of the software upgrade reference for the contents. [#998]
- While the pre- or post-checks of an upgrade are running, `attempt/precheck`
  or `attempt/postcheck` in the device's software state has the verdict
  `running`. Its `detail` lists each check with its result if it passed, the
  last progress it reported with `check_progress()` of the `SoftwareManager`,
  or `waiting`. The BGP, interfaces and OSPF checks of the Fleet Manager
  flotillas report what they last read. [#1003]
- Set a device's `software/skip-postcheck` to the number of an attempt to
  skip its post-checks. If the post-checks are already running, the device
  stops waiting for them and commits, even if a check fails. The post-check
  verdict is then `skipped`, with the last report from each check. If it is
  set before the post-checks start, they don't run. It has no effect after a
  post-check has failed. [#1022]
- While the post-checks of a software upgrade are running,
  `postcheck/timeout` is the maximum number of seconds they can take before
  the device rolls back. A check with its own time limit reports it with
  `postcheck_wait()`. [#1022]

### Fleet Manager
- Campaign members have a `skip-postcheck` setting, which is passed on to the
  member's device. While the post-check is running, the member page of the
  web UI has a Skip post-check button. When you click it, the device commits
  the new release, even if a check fails. [#1022]
- Halfway through the time limit of a post-check, the web UI warns that it is
  failing and counts down to the rollback, on the member page, in the
  campaign's device list and in the campaign's alarms. The end of the commit
  window, which is later, is no longer shown while the post-check runs.
  [#1022]
- Fleet devices have a `software/install-protocol` setting, which is passed
  on to the flotilla. Set it to `netconf` to install over NETCONF on a device
  that also has the IOS XE CLI adapter. If it is not set, software is
  installed over the CLI. In the web UI, the setting is under Software on the
  device's page. [#972]
- Fleet devices have a `software/uncommitted-release` setting, which is
  passed on to the flotilla. [#991]
- A campaign plans its members over as many windows as they need, for 730
  days from now, or from the end of `notification-period` if that is later,
  or up to its `deadline`. All members that fit in the plan keep their
  promised window. Before, the plan only covered 9 days of windows, and
  members that did not fit had no window. A member that cannot start in any
  window gets a plan alarm with the reason. A `deadline` more than 9 days
  away now raises the concurrency so that every member starts before it. The
  web UI lists the upcoming windows of a schedule for 730 days, and the plan
  timeline scrolls when the windows do not fit. [#963]
- Flotillas log devices at the `debug` level. You can still set another level
  with a device's `debug/log-level`. [#953]
- The web UI's device log has a Download button that saves the device's
  log file. [#961]
- Fleet devices have a `debug/dump` setting, which is passed on to the
  flotilla. It is the Debug dump checkbox in the web UI's device settings. If
  a campaign member failed or rolled back, its page has a Download debug dump
  button. [#998]
- The web UI shows the pre- and post-checks of a campaign member while they
  are running, with the latest from each check, such as BGP sessions that
  have not come back after the reload. Before, only the final verdict was
  shown. [#1003]
- You can remove devices from a campaign in the web UI. Select them in the
  campaign page's device table to remove them all in one write, or remove a
  single device on its page in the campaign. [#934]
- The web UI's campaign page has an Add devices button. You pick devices and
  an image for each model, like on the New campaign page. The image that the
  campaign already installs on a model is preselected. [#934]
- Use a fleet device's `upgrade-checks/excluded-interface` to list interfaces
  that the interfaces check should report but not wait for. The values are
  regular expressions that match whole interface names, such as `Cellular.*`.
  An edit with an invalid expression fails. [#928]
- Campaigns estimate the upgrade time of a member from the software type for
  the `os` that its device reports, the same one that the flotilla uses to
  pick the software adapter. Before, the IOS XE estimates were used for every
  device that is not a mock. Members without an estimate are not planned in
  any window. In their `device-status`, `held` is `not-in-fleet`,
  `no-platform` if the device has not reported an `os`, or `no-software-type`
  if there is no software type for the `os`. The plan alarm names these
  members. The campaign remembers the last `os` that each device reported.
  [#906] [#909] [#913]
- The web UI's forms to add and import devices have IOS XE CLI and SCP
  checkboxes under Over SSH, for port 22 or the port you enter. SCP is on by
  default. Devices with an address then get the `scp` extra adapter, and
  their images are copied from the image folder. You can also add the `scp`
  extra adapter on a device's page, and set `file-transfer/vrf` there. [#900]
- You can set the image list's `prepare-max-bandwidth` on the web UI's images
  page, next to the URL base. [#900]
- The web UI's image forms suggest models. Models reported by devices come
  first, with the number of devices, followed by models listed by other
  images. [#900]
- The web UI shows image transfers as a progress bar with a percentage,
  without the bytes. If the size is unknown, it shows how many MB have been
  transferred. The campaign's device table fits a 1280 px screen without
  scrolling. [#900]
- The demo images have sizes, and the IOS XE mock copies a file of the same
  size, so transfers in the demo show a percentage. [#900]
- Failed campaign members have a Try again button on their page, and the
  campaign page has one for all failed devices. It raises each member's
  `attempt`, and the campaign then treats it as a new member. This also works
  for members that a completed campaign has freed. [#900]
- The campaign page shows when the campaign completed, and no longer has a
  Pause button after that. An image's page lists the campaigns that use the
  image. [#900]
- A device's page only lists campaigns that have not completed, and the
  member page shows a completed campaign as complete instead of running. The
  image pills show a freed member's model from the fleet. [#900]
- A campaign locks the path of a member's image file once it has let the
  member prepare or released it, along with the image and its version. Moving
  or renaming the file then fails without changing anything, with
  "upgrade-campaign NAME keeps the image file of DEVICES: it has let each
  prepare or released it". If you did it on the images page, the file is
  moved back. You can change `url-base` at any time. [#915]
- The flotilla's device-health has a `secrets` pre-check. It refuses an
  upgrade to a release before 17 if the running configuration of the device
  has a type 9 user or enable secret, because those releases cannot read it.
  The secrets are read over the `iosxe-cli` adapter, and devices without that
  adapter pass the check. Set a fleet device's `upgrade-checks/secrets-check`
  to `false` to turn it off. [#936]
- Run `acton build webui` in `fleetmgr` to build the web UI into
  `webui/build`. It uses a generator in `fleetmgr/Build.act` [acton#3510] and
  replaces `just gen-webui`. The output of npm is shown while it runs
  [acton#3516]. [#942] [#949]
- Fixed flotillas that kept running after fleetmgr was killed or crashed. A
  flotilla now exits when its standard input, held open by fleetmgr, is
  closed. [#948]
- Fixed every flotilla opening fleetmgr's database if fleetmgr was started
  with `STRATOWEAVE_DB`. Flotillas inherited the `STRATOWEAVE_` settings from
  fleetmgr's environment, and now only use the settings on the command line
  that fleetmgr starts them with. You can still set the image folder of the
  flotillas with `STRATOWEAVE_SOFTWARE__IMAGE_DIR` in fleetmgr's environment.
  [#962]
- The web UI has a login page, and shows the logged-in user with a Log out
  button. [#955]
- Fixed the web UI falling further and further behind a large running
  campaign while fleetmgr's memory grew. The campaign published its whole
  state about once a second, which is faster than the state of 80,000 members
  can be converted. The campaign now converts each state to gdata itself
  before it publishes the next. [#951] [#993]
- The web UI's new-campaign page has three steps: select devices, choose
  images, and configure and review. You tick the devices in a list, and the
  filters only narrow the list. Before, the filters picked the devices. A bar
  with the selection and the buttons is always in view. For each model's
  image, you see which releases the devices go from and to. Devices on a
  newer release are left out until you tick them. Before, they were
  downgraded unless you left them out. In the last step you also set the
  schedule, the pace and the failure budget, next to a summary of the
  campaign. Add devices, on the campaign page, has the same first two steps.
  [#1010]
- The web UI's new-campaign and Add devices pages have the same device table
  and filters as the devices page: the same columns and column menu, sorting
  by any column, and the search match shown under the name. The choice of
  columns is shared by these pages. You can select several values in each
  filter, from a menu that shows the number of devices with each value.
  Before, the filters on the devices page took one value. The new-campaign
  page can also filter by connection and redundancy group. [#1010]
- The checkbox in the header of the web UI's device tables selects all
  devices that match the filters, on every page. Before, it only selected the
  devices on the current page. This applies to the devices page, the
  new-campaign and Add devices pages, and a campaign's devices. [#1010]
- You can copy a completed campaign in the web UI, from its page or its row
  in the campaigns list. The new-campaign page then opens with the same
  devices, schedule, pace and limits. The default image is preselected for
  each model. If a model has defaults in several families, the one from the
  family that the campaign installed is used. A deadline that has passed is
  left empty. [#1010]
- The web UI's form for a campaign's schedule, pace and limits has Close
  margin and Stagger under Advanced, with an explanation of each. [#1010]
- If a model has no image picked or no devices are left, the new-campaign
  page explains it next to the Next button. The focus moves to the image to
  pick, or to Add an image if no image lists the model. Before, clicking Next
  seemed to do nothing. [#957] [#1010]
- Fixed the web UI's header scrolling out of view when the focus moved to
  something far down a page. [#1010]
- A campaign's page shows when fleetmgr has stopped responding. After three
  reads in a row without an answer, you see the time of the last answer and a
  note that the page shows the state from then. Before, the page still looked
  live. [#957]
- The upcoming windows in the schedule editor and the calendar on the
  schedules page now include windows that opened on an earlier day and are
  still open, like in the plan. Examples are a 4-hour window from 23:00 when
  it is 01:00, or a weekend window on Sunday. Before, both left them out.
  [#957]
- In the campaign list, the column with the progress bars is called Progress
  instead of State. The campaign's state is in the Mode column. [#957]
- In the plan timeline and its legend, rolled back devices are shown with red
  stripes and failed ones in solid red, so colour-blind users can also tell
  them apart. Before, rolled back was a slightly darker red and looked like
  failed. [#957]
- Campaign members keep their result when the status of their device is lost,
  for example when its flotilla restarts. The result is the last final status
  that the device reported for the member's attempt. It changes if the device
  reports another final status for the attempt, or if the member gets a new
  attempt or is removed. If the campaign has not let the member prepare or
  released it, the result also changes if the member gets another image or
  image version, or if its device leaves the fleet, unless the result is a
  failed rollback or `not-started`. A member with a result is done and does
  not upgrade again in the campaign. The result is shown in `device-status`,
  and is included in the counters and when deciding if the campaign is
  complete. A failure counts against the failure budget and holds the
  member's redundancy groups. Before, the result was lost along with the
  status, unless the rollback had failed. The member then waited again, and a
  failed member could upgrade again. [#960]
- When fleetmgr restarts, failed campaign members that have not been freed
  stay done and failed. They count against the failure budget and hold their
  redundancy groups, and you can give them a new attempt. Before, they
  upgraded again in the same attempt, and an edit that gave them a new
  attempt failed. [#960]
- Once a campaign member has reported `in-progress` after its release, it
  keeps its release and its slot, and holds its redundancy groups, until its
  final status counts. This is also the case if its status is lost, for
  example when the device's flotilla restarts, if the campaign is paused, or
  if there is a veto from another holder. After a pause, the member keeps the
  campaign's veto. If the member still has no status after its expected end,
  it is named in the plan's alarm. If it answers `upgrade-needed`, its run
  stopped before the install, and the other members of its redundancy groups
  wait the `min-separation` from that answer. Before, a member with a lost
  status had to wait again after a pause or a veto from another holder.
  Another member took its slot, and the members of its redundancy groups
  could start while its device was still upgrading. When it then reported
  `in-progress` again, the campaign exceeded its concurrency. A member that
  stopped before its install after a pause or a veto no longer held its
  redundancy groups. [#965]
- Some campaign members are done without a release, for example because they
  were up to date, or because they had failed before fleetmgr restarted.
  These members now keep their done time when they get a new attempt, another
  image or another image version, and when they leave the campaign and join
  it again. The done time is the last boot of the device if the device
  reports it, or else the time of the result. The other members of the
  redundancy groups wait the `min-separation` from that time. Before, the
  done time was lost, and members earlier in the redundancy groups could
  start at once, even if the device had just rebooted. [#965]
- Campaign members wait the `min-separation` of their redundancy groups from
  the last boot of each other member's device, `last-boot` in
  `state/platform`. If the end of that member's last upgrade seen by the
  campaign is later, or the device does not report a boot, they wait from the
  end of the upgrade instead. A `last-boot` that is later than the time of
  the report, for example because the device's clock is ahead, counts as the
  time of the report. The campaign remembers the last boot of each member's
  device, even if the device's state is lost or no longer includes a boot.
  For freed members, only a boot after their `finished` time counts. Before,
  a boot only counted for a member done without a release, and only for the
  members after it or if its final status was not `up-to-date`. A member that
  upgraded in the run was done at the end of its upgrade, even if its device
  booted later. The boot was forgotten when the device's state was lost or
  did not include one, and was ignored for freed members. [#965]
- The web UI shows a complete campaign as complete, and no longer also as
  running, on the campaign page and in the campaigns list. A running campaign
  with more failures than its failure budget allows is shown as over budget,
  in red. Neither is counted as running in the campaigns list. [#975]
- The header of the web UI's campaign page shows the number of failures out
  of those that the failure budget allows, as in "5 of 11 allowed failures",
  in amber near the limit and red over it. A pill next to the campaign's
  state shows the number of plan alarms. Click it to see the alarms and the
  held devices by reason, and to list the devices of each in the device
  table. [#975]
- The web UI's campaign page shows the progress as one bar and one line of
  counts instead of the progress card. The bar and the plan timeline share a
  legend and colours. In the bar, rolled back is separate from failed, and
  down is separate from held. [#975]
- The web UI's campaign page lists the failed devices right under the plan.
  Devices whose rollback also failed come first, shown as rollback failed.
  The device tables have a When column with the start and finish of each
  device from the plan, with ~ in front of estimates. [#975]
- You can use the web UI's plan timeline with the keyboard. The arrow keys
  move between the devices, and Enter opens one. The buttons for each zoom
  level are replaced by zoom in and zoom out. [#975]
- Removed the button on the web UI's campaign page that took a failed member
  out of its redundancy group. You can still remove members on the group's
  page. [#975]
- Maintenance windows can repeat monthly, on days of the month (`month-day`)
  or on weekdays of a `week` of the month, e.g. the second Tuesday. Use
  `first-date` and `last-date` to limit the days that a window opens on. The
  web UI has Monthly and From/until for each window. In its calendars, you
  can step through the weeks up to 730 days ahead or jump to the next window.
  [#976]
- If a window is removed by a freeze, the members that were promised that
  window move to the first window after the freeze. Before, they moved to the
  nearest window, which could be before the freeze. [#976]
- Fixed the web UI's Freeze dates page overwriting freezes that another
  operator had saved after the page was loaded. The page now asks you to
  reload it instead of saving. New and changed freezes are written before any
  are deleted, so a day that moves to another freeze stays frozen while the
  campaigns are planned again. [#976]
- The header of the web UI's campaign page shows the release that the devices
  go to, with each model's image in the tooltip, instead of a pill for each
  model and release. You can filter the device table by model, and the
  numbers in the filter chips are then for that model. [#977]
- `nacm.xml` defines the roles `admin`, `operator` and `viewer` as NACM
  rules. Add it to the top's startup files to use them. The Users and roles
  section of the Fleet Manager guide lists what each role may do. In the web
  UI, pages and buttons that the user has no access to are shown with a lock,
  based on `GET /access`. `just demo` starts with the roles and adds the
  users `operator` and `viewer`, each with its name as the password. [#986]
  [#1013]
- The web UI has a Users page, where admins can add and delete users and set
  their role and password. Admins cannot delete their own user or change
  their own role. Passwords are hashed with bcrypt in the browser, with
  `bcryptjs`, because `/users` does not accept clear text. [#989]
- When you go back to the web UI's devices page or a campaign page with the
  browser's Back button, the device list is as you left it, with the same
  filters, sort order, page, selected devices and scroll position. The
  filters, the sort order and the page are in the URL, so they are also
  included when you share a link. Pages opened from a long list start at the
  top. [#994]
- You can filter the web UI's devices page by software version and
  connection, and search by address, serial number and description as well as
  name. You can sort by any column, and choose the columns with a button next
  to the filters. Use New campaign to start a campaign with the selected
  devices. The connection, model, version and serial number of each device
  are refreshed while the page is open. [#994]
- In the web UI, up to ten schedules have a colour of their own. Before, the
  fourth and later schedules were all grey. [#1015]

### Dependencies

#### Acton
- Requires Acton 0.33.0, for the `Show` and `Bool` protocols [acton#3449],
  the client address and port of `http.Request` [acton#3495], the `cptr` type
  used by acton-ssh and acton-lmdb [acton#3509], `None` for stdin handlers at
  the end of stdin [acton#3508], the generators that build the Fleet Manager
  web UI [acton#3510] [acton#3516], `""` as any address in listeners
  [acton#3522], and the `str` and `bytes` values made of blocks, views and
  nodes, used by acton-ssh, acton-lmdb, actsnmp and actxcrypt [acton#3589].

#### acton-yang
- Fixed `Statement.pryang()` printing an empty argument without quotes, as
  in `presence ;`, which is not valid YANG. [acton-yang#574]
- Fixed a list `key` with more than one space between its names, like
  `key "tcp-src-port  tcp-dst-port"` in the IOS XE models. The extra space
  gave an empty key name. [acton-yang#575]
- Builds with Acton's `Show` and `Bool` protocols [acton#3449].
  [acton-yang#578] [#899]
- `from_data` reuses one path list while it walks the data, instead of
  allocating a new list for each node and list entry. When the keys of a
  RESTCONF path are resolved, the path of the list is only built once.
  [acton-yang#583] [acton-yang#584] [#947]
- Removed `yang.adata.ToGdataPrevWrapper`, which the generated transform
  actors no longer use. [acton-yang#588] [#997]
- `Node.to_json_str()` writes gdata in a compact JSON form, in which the
  children of a node are keyed by name and a leaf is its plain value. The
  JSON is about a sixth of the size, and encoding and decoding take about a
  fifth of the time. This is also the form of the records in the TTT
  persistence store. `Node.from_json_str()` cannot read the earlier form.
  [acton-yang#586] [#979]
- `gdata.merge()`, `diff()` and `patch()` no longer build the path of each
  node they visit. If there is a `ValueError`, they run again with the path
  to name the node in the error, so a failed call costs up to twice as much.
  [acton-yang#585] [#979]

#### acton-ssh
- Builds with Acton's `Show` and `Bool` protocols [acton#3449].
  [acton-ssh#32] [#899]
- Fixed the `scp` extra adapter failing with `Write failed` on IOS XE 16.8.1,
  which treats the quotes around the remote path as part of the path. The
  path is now only quoted if a POSIX shell needs it. [acton-ssh#36] [#940]
- Fixed a crash when an SSH client or server that failed to start is
  closed, and a race in which a new session of an SSH server read the
  server's list of sessions from another worker. [acton-ssh#34] [#940]
- Accepted SSH pipes have `user()` and `endpoints()`, which return the
  logged-in user and the addresses and ports of both ends. The NETCONF server
  uses them for NACM and its log. [acton-ssh#37] [#958]
- `Server` with the host `""` and `SshPipeListener` with the address `""`
  listen on all IPv6 and IPv4 addresses of the host, or on `0.0.0.0` on a
  host without IPv6. The NETCONF server listens on `""` by default.
  [acton-ssh#38] [#964]
- Fixed SSH client connections failing with `SSH connect failed: Couldn't
  apply options` in a process that has no `HOME` and whose user has no
  entry in `/etc/passwd`, as in a container run with `docker run -u <uid>`.
  [acton-ssh#40] [#974]
- Fixed SSH hosts, user names, passwords and commands being cut off at a NUL.
  The connect, the channel or the listen now fails if a string contains a
  NUL. [acton-ssh#44] [#984]
- Builds with Acton's `str` and `bytes` values made of blocks, views and
  nodes [acton#3589]. [#1009]

#### acton-lmdb
- Builds with Acton's `Show` and `Bool` protocols [acton#3449].
  [acton-lmdb#9] [#899]
- Builds with Acton's `str` and `bytes` values made of blocks, views and
  nodes [acton#3589]. [#1009]

#### actmf
- Updated for Acton's `Show` and `Bool` protocols [acton#3449]. [actmf#82]
  [#899]
- In the TMF APIs, YANG containers and lists marked `tmf:rfs-service` are
  resource-facing services, just as those marked `tmf:cfs-service` are
  customer-facing services. State data and subtrees marked `tmf:ignore` are
  left out. An app with the HTTP server on fails to start if its schema has a
  service root inside another. [actmf#90] [#1012]
- A TMF640 `GET` of a service returns all configuration under the service's
  root as characteristics and features, including what was configured over
  other APIs. Before, it only returned the characteristics that the service
  was created with. [actmf#90] [#1012]
- When you create a service with a TMF640 `POST`, supporting services given
  by value are created as services of their own, with their own id and href
  in `tmf-store`. Supporting services given by reference are not created
  again. In `tmf-store`, a service only has references to its supporting
  services, in the `supportingService` list. [actmf#88] [#1012]
- In TMF633, the characteristic value specifications of a YANG integer leaf
  or leaf-list include its range as `valueFrom` and `valueTo`. [actmf#89]
  [#1012]
- Fixed times without a time zone in TMF633, such as `lastUpdate`. They are
  in UTC and end in `Z`, as the TMF633 Swagger definition requires.
  [actmf#87] [#1012]

#### actsnmp
- Builds with Acton's `Show` and `Bool` protocols [acton#3449].
  [actsnmp#10] [#899]
- Builds with Acton's `str` and `bytes` values made of blocks, views and
  nodes [acton#3589]. [actsnmp#13] [#1009]

#### actxcrypt
- Builds with Acton's `str` and `bytes` values made of blocks, views and
  nodes [acton#3589]. [#1009]

#### http-router
- `access_log_middleware()` logs the client's `address` and `port` in each
  `HTTP response` line. [#903]

#### pipe
- When one end of an actor pipe is closed, the reader at the other end gets
  an error after the data written before the close. Restarting either end
  opens both ends again. [pipe#1] [#947]

### Documentation
- The transforms guide shows how to write a transform actor, with an example
  RFS transform whose actor watches an interface's link and reports it in
  *dynstate*. The transform function enables routing the first time the link
  comes up and remembers that in *memory*. [#911]
- The operations guide has a Fleet Manager section, with a tutorial based on
  the demo, a page for each task, an explanation of how campaigns are
  planned, and a reference of statuses and alarms. It replaces the Campaigns,
  Roles and Upgrade checks sections of the Fleet Manager README, which is now
  for developers. Run `just docs-captures` in `fleetmgr` to make the guide's
  screenshots and clip from a run of `just demo-big`. [#1020]
- Fixed the description of `allow-staging` and the software upgrade
  reference, which said that a staged image is copied again during the
  upgrade in the window. The IOS XE adapter reuses a staged image that passes
  verification. [#1020]

### Testing & CI
- CI and the REUSE check run for pull requests into any branch, such as a
  pull request stacked on another one. For pushes, CI only runs on main.
  [#938]
- The `fleetmgr-webui` CI job runs `acton build webui` and fails when the
  result differs from the committed `webui/build`. [#942]
- minisys has restart tests, `test_mini_restart`, which make a series of
  edits and restore TTT from LMDB or etcd after each one. The configuration
  of the transforms and devices must not change in a restart, and must match
  that of a run without restarts. CI runs them on both stores.
  `stratoweave.open_store()` opens the TTT persistence store given by a
  `--db` value. [#1011]

### Compatibility Notes
- Requires Acton 0.33.0. [#899]
- An app's `device_types.act` must define `software_types`. See
  `stratoweave.build.device_types_source()` for an example. [#913]
- `ncurl cli` shows text output nested by indentation. Pass `--format curly`
  for the curly-brace format. [#916]
- The callback of `netconf.Client.list_schemas()` has a new third argument,
  the text of the YANG library, before the error. [#931]
- Over NETCONF and the HTTP API, only the bootstrap user and users with a
  NACM rule that permits it can change `/users` and use the device routes,
  the device logs and `GET /layer/<index>`. Add rules for the users who need
  access. The Access control page has an example, and explains how to keep
  write access for the other users. [#946] [#958] [#1013]
- On devices with both NETCONF and the IOS XE CLI adapter, software is
  installed over the CLI. Set `software/install-protocol` to `netconf` to
  install over NETCONF. [#972]
- If an IOS XE device runs another release that is activated but not
  committed, and no auto-abort timer is running, prepare and install commit
  that release. Before, they aborted it. Set `software/uncommitted-release`
  to `leave` to make them fail instead. [#991]
- `GET /device/<name>/running` no longer reads from the device if StratoWeave
  does not have its running configuration, and returns `# No running
  configuration available`. Send `POST /device/<name>/resync` first to read
  the device. [#992]
- Logins are in `audit.log` instead of `netconf.log` and `http.log`. The
  start of a NETCONF session is logged there as `Session started`, instead of
  `NETCONF session accepted` in `netconf.log`. If you monitor the logs for
  logins and sessions, use `audit.log`. [#990]
- Device adapters must call `adapter_connected()` and
  `adapter_disconnected()` of `device.DeviceMgr` instead of `on_connect()`
  and `on_disconnect()`. [#980]
- Subclasses of `netconf.fixups.base.Fixup` must override `fix_request()`,
  `fix_response()` and `fix_raw_message()` instead of `on_request()`,
  `on_response()` and `on_raw_message()`. Methods with the old names are not
  called. [#985]
- This version cannot read a TTT database (`--db`) written by an earlier
  version, because gdata is stored in a new JSON form. Start with an empty
  database. [acton-yang#586] [#979]
- The image routes return `500` in an app without
  `/stratoweave-images:images` in its top layer. Add the `stratoweave-images`
  module to the top layer to keep using them. [#1013]

## [26.11] - 2026-11-30

### Release summary

Hello again, world! This release is tailored for speed. A campaign plan for
100,000 devices is cut from minutes to seconds. Fleet Manager campaigns also
plan around maintenance windows, upgrade redundancy groups one member at a time,
and stop when too many devices fail. The developer experience is improved as
well - generating sysspec (building layer modules) is no longer a separate step,
the modules are derived in the main project.

#### Fleet Manager

On the images page, operators upload images by drag and drop and
organize files in folders. Operators can record vendor checksums so
devices can verify staged images. [#709] [#778] [#806] [#823]

![The images page browsing a folder of IOS XE images](docs/images/releases/26.11/images-page.png)

On the New campaign page, operators filter the fleet or paste a list of
device names, then pick an image for each model. Before they create the
campaign, the page shows how many devices already run the selected
release and warns if any would be downgraded. [#743] [#816]

![The New campaign page with an image picked for each model and a warning that two devices would be downgraded](docs/images/releases/26.11/campaign-wizard.png)

A campaign's plan shows what its run will do. Before, a plan without alarms
could raise alarms as soon as the campaign ran. Campaigns limit how many
devices upgrade at once, stagger starts, and share slots across overlapping
maintenance windows. Devices already on the target release count as done
without taking a slot. At 100,000 devices, the first plan takes seconds
instead of minutes, and a new plan after a device report takes 85 ms
instead of 521 ms. [#723] [#730] [#748] [#770] [#787] [#830]

![Five minutes of a running campaign: devices upgrade in their maintenance windows while two wait behind a failed redundancy group member](docs/images/releases/26.11/campaign-run.gif)

Devices in a redundancy group upgrade one at a time, with configurable
spacing, and the web UI has pages to create groups and order their members.
A campaign holds devices that are down, or that have a veto from another
holder such as a health check, until they can upgrade. Once its failure
budget is spent, a campaign can stop starting upgrades while those already
under way finish. When an operator pauses a campaign, it keeps its
progress and the windows assigned to waiting devices. [#740] [#789]
[#791] [#794] [#811] [#855]

![A redundancy group page with members in upgrade order and the group's separation and failure policy](docs/images/releases/26.11/redundancy-group.png)

Campaigns can copy images before the first maintenance window, between
windows, or during a window. The planner uses image sizes and estimated
transfer times to spread copies within a configurable bandwidth cap.
[#784] [#856]

If a connection drops during a transfer, the campaign retries the prepare.
When a retry can no longer fit in the current maintenance window, the
campaign defers the device to its next window. [#869] [#870]

The campaign page shows image preparation and retries alongside upgrade
progress, and why devices are held. For each device in the campaign,
there is a page that shows its transfer progress, pre- and post-upgrade
checks, failure reasons, and a live view of its log. [#700] [#803] [#816]
[#850] [#851] [#853] [#869]

![A running campaign: progress by outcome, devices held behind a failed redundancy group member, and the plan timeline](docs/images/releases/26.11/campaign-page.png)

![A campaign member that failed its interfaces post-check and rolled back, with the rollback in its device log](docs/images/releases/26.11/campaign-member.png)

Besides BGP, the upgrade checks compare interfaces and OSPF neighbors
before and after an upgrade. [#821]

The IOS XE upgrade adapter chooses NETCONF or the SSH CLI for each step
based on what the connected adapters support. Older IOS XE devices that
only offer the CLI can now be upgraded, including from bundle mode to
install mode. A resumed upgrade can reuse a staged image that passes
verification and pick up from the steps already completed. [#781] [#799]

With Search (⌘K), operators go to a device, campaign, image, group, or
schedule. Pages work on narrower screens and show data as it arrives.
Each page reads only the fields it shows. [#679] [#737] [#754] [#805]
[#807]

The Config page shows the running configuration and the state published
by transforms, and operators can download them. It renders large
configurations in chunks to keep the page responsive. On the Apply config
page, operators apply JSON or XML configuration. [#736] [#848]

#### Performance improvements

Reads of large lists are faster. In a 10,000-device Fleet Manager
benchmark, a full datastore read takes 88 ms instead of 103 ms. [#812]
[#815]

Configuration replacements skip transactions and transform runs for nodes
reused from the previous output. Tools that only monitor a device can also
connect without fetching its full running configuration. [#731] [#840]

RESTCONF clients can request specific fields, and JSON and XML responses
use compact encoding. The HTTP server compresses text responses when
clients accept gzip or deflate. Compression brought the 100,000-device
fleet list down from 14 MB to about 1.3 MB. [#684] [#805] [#832]

Large YANG module sets compile faster, as modules are parsed concurrently.
[acton-yang#550] [acton-yang#567]

Improvements to Acton's garbage collector and runtime system significantly
improve the Fleet Manager performance. [#764]

Due to improvements to internal data structures memory consumption for
processing device data is reduced. This in turn results in fewer GC pauses and
improves the overall performance for Fleet Manager operations. [#790]
[acton-yang#557] [acton-yang#558]

#### Device and API tooling

`ncurl cli` opens an interactive shell for a device, with command
completion and help built from its YANG schema. Operators can inspect
running configuration, edit a candidate configuration, invoke RPCs and
actions, or watch YANG-push data update in panes above the prompt.
[#843] [#862] [#866] [#871]

![ncurl cli against an IOS XE device: show configuration, ? help, configure with Tab completion, show | compare, and a pane that streams the statistics of GigabitEthernet1](docs/images/releases/26.11/ncurl-cli.gif)

StratoWeave can generate SNMP adapters from MIBs and use multiple adapters
on a device, such as NETCONF alongside an SSH CLI adapter. [#701] [#756]

Platform probes for IOS XE, IOS XR, Junos, SR Linux, SR OS and ArcOS read
each device's OS family, release, model, serial number and last boot, and
the device publishes them under `state/platform`. The New campaign page
groups devices by this model, and operators pick an image for each.
[#712] [#717] [#743] [#841] [#865]

Northbound NETCONF clients can discover YANG modules through the YANG
library and retrieve their schemas with `<get-schema>`. An `<edit-config>`
completes once the datastore commit is persisted, without waiting for the
devices to apply their configuration. An offline device no longer holds up
the edit, or in Fleet Manager, later edits to its flotilla. When a device
rejects its configuration, the edit no longer returns an `rpc-error`; the
Compatibility Notes say where to look instead. [#716] [#792] [#820]

#### Before you upgrade

Read the Compatibility Notes below.

- NETCONF and RESTCONF require authentication. Provide the first user in a
  startup configuration file or with `auth.bootstrap_user` and
  `auth.bootstrap_password`.
- An application no longer needs a separate `spec` project to generate the
  modules of its system specification. A `derived_modules` entry in its
  `Build.act` lists the input (YANG) files and the function used to derive
  the adata modules. Previously these were committed to `src/layers` for the
  TTT layers and `src/devices` for the device models.
- Fleet Manager does not start when two campaigns name the same device.
- Campaigns take an `image` for each device, and `target-concurrency` and
  `max-concurrency` instead of rates.
- StratoWeave requires Acton 0.32.0.

### Core
- Transform actors can write their output to the layer below at any time
  with `write_output`, each write in its own transaction. Enable it with
  `sw:direct-output` under `sw:transform`. The transform function then gets
  the output written last, `prev_output`, and should return what the actor
  would write for its input, so a recompute keeps the actor's output. A
  write is replayed after a conflicting commit.
  `fleetmgr.cfs.UpgradeCampaignTransform` is an example. [#698] [#731]
  [#783]
- A transform's output replaces the configuration it wrote before, instead of
  being applied as a diff. Fixed source deletion, concurrent edits, restored
  list membership and subscriptions on newly committed list elements. [#680]
- A full configuration replacement, like a transform's output, skips list
  elements and container children that are the same node as in the last
  replacement committed from that source. They get no transaction, lock or
  commit, and their transforms don't run. An equal value in a newly built
  node is not skipped. [#731]
- A session commit reports `done` and `complete` only after every transform
  below it has committed. Before, a link subscriber could commit without its
  linked input. [#685]
- Fixed a deadlock in `update_dynstate` when the root transform was blocked
  on a `get_data` call to the same transaction. [#675]
- Optional parameters declare explicit defaults, which newer Acton versions
  require. The transform generator emits them too.
- Child processes, environment variables and stdin go through the `Env`
  services `env.process`, `env.vars` and `env.stdio`. [#704]
- Fixed the etcd store leaving a request without a result when etcd answers
  with an HTTP error whose body is not UTF-8. [#724]
- Fixed subscription data running in the actor of the device adapter or TTT
  layer that delivered it, when the consumer passed its own actor method.
  `declare_subscriptions()` of `DeviceMgr`, `ttt.Layer` and
  `adapters.adapter.DeviceAdapter` takes the data callback, and the layer's
  `delta`, as an action instead of a proc. [#763]
- A software adapter has a static `prepare_estimate()`: the seconds the copy
  of the image takes, for planners. The IOS XE adapter gives 130. The unused
  `estimate(staged)` is removed. [#784]
- Reads of a transform's data no longer copy each list entry to add its keys
  when the entry already has them. In Fleet Manager with 10,000 devices, a
  read of the fleet configuration takes 37 ms instead of 45 ms. [#815]
- Acton library modules such as `json`, `http` and `argparse` are imported
  from `std`, as Acton moves them out of base [acton#3410]. [#833]
- Fixed a filtered read of a list entry that two filters with different
  predicates both match, like a NETCONF subtree filter with `<service>` by
  name next to `<service>` by a leaf value. The entry had only what the first
  filter selects, and now has what each of them selects, as a subscription
  to the same filters does. [#812]
- Reading a big list is faster. The list asks all its entries at once, so
  they are read on all worker threads instead of one after the other. In
  Fleet Manager with 10,000 devices, a read of the whole fleet takes 61 ms
  instead of 75 ms, and of the whole datastore 88 ms instead of 103 ms, for
  about 13% more CPU time. [#812]
- Actors do their setup in `__startup__`, for Acton's declarative actor
  construction and automatic startup [acton#3442]. [#846]
- Fixed TTT restore from DB after a restart. A transform wrote its output to
  the layer below under a source name taken from its (actor wrapper) object
  address on the heap, which obviously does not work across restarts. The
  source name is now a hash of the transform's path. [#857]
- `yang_files(inputs, dir)` in `stratoweave.build` gives the text of each
  `.yang` file directly in a directory, from the input files of a
  `derived_modules` entry. The function of the entry makes a layer or a
  device type from it, as in `Layer(yang_files(inputs, "spec/yang/cfs"))`.
  `stratoweave.build` imports `std.build.derive`, so the library needs an
  Acton with derived modules. [#889]
- The thirteen modules that the library makes from its YANG text, such as
  `device_oper` and `server_yang`, are derived modules. `Build.act` names
  them in `derived_modules` with the function `gen_adata.derive_modules`,
  and `acton build` runs the function when the YANG text that they are made
  from changes. The modules have no file under `src/` and are not
  committed: a build writes their source below `out/derived/src/`. `make`
  runs no generator program, and `make gen` and `make gen-ldep` are removed.
  [#889]
- The modules of the system specification of mini, such as `mini.sysspec`
  and `mini.devices.ietf_snmp`, are derived modules. The entry in
  `derived_modules` of `minisys/Build.act` names them, with the function
  `spec.derive_modules` of `minisys/src/spec.act`, and with the YANG files
  below `spec/yang/` and the three MIB files below `spec/mibs/ietf-snmp/` as
  its input files. The 23 modules have no file under `src/` and are not
  committed. The generator program of minisys, `minisys/Justfile`, and
  the Makefile targets `gen-mini`, `gen-mini-ldep` and
  `check-mini-is-up-to-date` are removed. [#889]
- TTT restore decodes the gdata it reads back from the database with
  acton-yang's `gdata.Node.from_json_str()` instead of its own copy of that
  decoder. A record that fails to decode is reported with its TTT path.
  [#877]
- Callbacks follow Acton's new effect hierarchy, which puts `pure` below
  `action` and keeps `proc` and `mut` callbacks out of actor interfaces
  [acton#3471]. Transform actors get their `update_oper` and
  `update_dynstate` callbacks as actions. [#875]
- `SysSpec.compile` adds the stratoweave-users module, `swyang.users`, to the
  top layer of every application, so every application can hold the users
  that log in. A layer definition need not list it. [#882]
- The NETCONF and HTTP servers open when TTT has committed the startup
  configuration files, not before them, so the users from those files can log
  in from the first connection. [#882]
- Fixed the dynstate of a transform whose configuration is deleted staying in
  the database. Under a list element, the next start failed with "Persisted
  data for unknown list element". Elsewhere, the transform function got the
  old dynstate when configuration came back at the same path. [#898]

### Northbound APIs
- Fixed NETCONF `<get-config>` returning the operational state published by
  transforms. [#683]
- RESTCONF supports the `content` query parameter on GET. [#686]
- RESTCONF supports the `fields` query parameter on GET, which narrows the
  reply to the selected nodes, like
  `GET /restconf/data/demo-fleet:device=cpe-16?fields=software(target;state)`.
  The reply for a list entry keeps its keys. `/restconf-state/capabilities`
  lists the `fields` capability. An invalid `fields` value, `fields` on any
  method other than GET, and a query parameter given twice get 400 Bad
  Request. [#805]
- Fixed RESTCONF GET, NETCONF `<get>` and yang-push filters that could not
  reach an operational subtree under a config node, like
  `/software:software/upgrade-campaign=foo/state` in fleetmgr. [#677] [#681]
- Fixed `/restconf-state/capabilities` listing YANG modules next to the
  RESTCONF protocol capabilities. [#676]
- RESTCONF replies use compact JSON and XML. `ncurl` output and the
  `/device/<name>/target`, `/running` and `/diff` inspection endpoints are
  still indented. [#684]
- The `/layer/<idx>` inspection endpoint takes the same `content` query
  parameter, so it can return a layer's operational state too. [#736]
- The NETCONF server serves the YANG library at `/yang-library` and
  `/modules-state`. Besides the modules of the CFS schema, it lists
  ietf-subscribed-notifications and ietf-yang-push as implemented, with the
  features `subtree`, `xpath` and `on-change`. The `<hello>` has one
  `yang-library:1.1` capability instead of a capability per module.
  RESTCONF serves `/modules-state` too. [#716]
- The NETCONF server serves `<get-schema>` (RFC 6022) for each module and
  submodule of the CFS schema, of ietf-yang-library, and of the modules that
  the server implements itself and their imports. The YANG library lists
  ietf-netconf-monitoring as implemented. [#820]
- The NETCONF server serves RFC 5277 `create-subscription` and advertises the
  `:notification` and `:interleave` capabilities. Application code sends a
  notification to the subscribed sessions with `publish()` on
  `NetconfServer.event_hub()`. There is no replay yet, and a session with an
  RFC 5277 subscription cannot also hold RFC 8639 subscriptions. [#752]
- The `/device/<name>/modules` and `/device/<name>/info` inspection endpoints
  give the adapter of each module. [#756]
- A NETCONF `<edit-config>` transaction is complete once it is committed to
  TTT and persisted. Device interaction is left outside the transaction, so
  the edit no longer waits for the devices to apply their configuration.
  Before, a device that never connected kept the transaction from ever
  completing, and since a Fleet Manager top sends one edit at a time to each
  flotilla, a single such device blocked all further configuration to its
  flotilla. [#792]
- The HTTP server sends embedded static assets unchanged as bytes, so an
  application's web UI can include images, fonts and other binary files,
  which are served with their content type. `stratoweave.main()` takes
  `static_assets` as `dict[str, bytes]` instead of `dict[str, str]`.
- The HTTP server compresses text responses, such as RESTCONF and HTTP API
  replies and the web UI's files, with gzip or deflate when the client
  accepts it in `Accept-Encoding`. In Fleet Manager with 100,000 devices,
  the 14 MB fleet list goes out as about 1.3 MB. [#832]
- `GET /device/<name>/log-entries` reads a device's log file when asked:
  the newest messages, older ones a page at a time, and the ones written
  since an earlier answer, filtered by levels and text, with a count of the
  messages of each level. Each message is an object like a line of the
  `json` log format, from either format. An application gives
  `stratoweave.main()` a `remote_device_http` function that gives, for a
  device that another StratoWeave system manages, the address, HTTP port and
  login of that system, and the request goes on to it. [#853] [#882]
- NETCONF checks logins against the users in `/users`, from the new
  stratoweave-users module. A user logs in with a password, which the entry
  holds as a crypt(3) hash (yescrypt, or bcrypt with cost 10 to 12), or with
  an SSH key, a line of a `.pub` file. Give the first user in a startup
  configuration file, or with the new settings `auth.bootstrap_user` and
  `auth.bootstrap_password`, which add it to the startup configuration with a
  bcrypt hash of the password. Before, NETCONF took only `netconf.user` and
  `netconf.password`, and no keys. See the users and logins reference.
  [#882]
- The HTTP server needs the HTTP Basic credentials of a user on every
  request, the web UI included, and checks them as NETCONF does. It refuses
  requests that change state when a browser sends them from a page of
  another origin, and it tells browsers not to show its pages in frames.
  [#882]
- `POST /device/<name>/resync` replaces the GET, so no GET request changes
  state. [#882]

### Devices & Adapters
- SNMP device adapters are generated from MIBs. `stratoweave.build`
  translates the MIBs to YANG and generates Acton types and subscription
  paths from them. Transforms choose the polling period, and the SNMPv2c
  adapter uses `credentials/password` as the community. Mini has an example
  `ietf_snmp` device type with SNMPv2-MIB and IF-MIB. See the SNMP devices
  reference. [#701]
- `DeviceType.from_mib_texts` in `stratoweave.build` makes an SNMP device
  type from the text of MIB files. It looks up the modules and what they
  import among the texts. [#889]
- Device and software adapters get the `Env` instead of a `TCPConnectCap`, so
  they can use other transports, like UDP for SNMP, or start subprocesses.
  [#702]
- Each device publishes its operating system family, release, chassis model
  and serial number under `state/platform`. A platform probe reads them on
  every connect and after a software install. There are probes for IOS XE,
  IOS XR, Junos, SR Linux, SR OS and ArcOS, and an app sets its probes with
  `platform_probes` in its `device_types.act`. See the device platform
  reference. [#712] [#717]
- Transforms can subscribe to a device's YANG event notifications with
  `declare_notif_subscriptions()` on the `DeviceMgr`, naming them in
  `NotifSpec`s. Each `NotifEvent` carries the event time, the payload decoded
  against the device schema and the raw XML. The NETCONF adapter uses RFC 8639
  `establish-subscription` on the main session where the device supports it,
  and otherwise an RFC 5277 subscription on a session of its own. Delivery is
  at most once, with no replay. Pass a `synced` action to learn when the
  subscriptions are in place, before sending an RPC whose result arrives as
  an event. See the event notifications reference. [#752]
- `ncurl notifications` prints the event notifications a device sends, all of
  them or those named with `--notification module:name`, and how the adapter
  subscribed to them. [#752]
- When a device advertises `ietf-netconf-notifications` (RFC 6470), the
  `DeviceMgr` subscribes to `netconf-config-change` and resyncs the device's
  running configuration when one arrives. A change made outside StratoWeave
  is found without waiting for a reconnect. StratoWeave's own commits cause
  a resync too, because the `DeviceMgr` does not check `changed-by`. [#753]
- `adapters.iosxe_cli.IosXeCliAdapter` runs IOS XE commands over SSH, for
  what NETCONF lacks on a device, or on older releases where NETCONF does
  not start at all. It returns what it reads in the `stratoweave-iosxe-cli`
  YANG module: the files on a file system from `dir`, the release, model,
  serial number and boot image from `show version`, and the output of
  `show install summary` and `show bootvar`. A device type that uses it adds
  `adapters.iosxe_cli_yang.models` to its schema. [#755] [#777]
- A device can run extra adapters beside the adapter of its device type, for
  what that adapter does not have, like a CLI adapter for an RPC that the
  device lacks over NETCONF. An extra adapter is a device type too, listed in
  the device's `extra-adapter` list with an optional `address`, `port` and
  `credentials`. Without a `port` it uses its own default port, not the port
  of the address. A module goes to the first connected adapter that has it,
  the adapter of the device type first, and moves when an adapter connects
  or loses its connection. Gets, subscriptions, RPCs and event
  notification subscriptions go to the adapters of the modules that their
  top-level nodes name, and configuration goes only to the adapter of the
  device type. `state/adapter` shows whether each adapter is connected. An
  adapter runs as an extra adapter when it passes its device type to the
  `DeviceMgr`'s `on_connect()` and `on_disconnect()`, as the NETCONF, SNMP
  and IOS XE CLI adapters do. See the device management reference. [#756]
  [#765] [#799]
- `DeviceMgr.get_connected_modules()` gives the modules of a device's
  connected adapters, and `get_unconnected_durations()` how long each adapter
  that is not connected has been without a connection. [#799]
- Fixed devices without yang-library or netconf-monitoring, like Junos 10.4,
  getting an empty module set, so transforms computed nothing for them.
  Their module set has the other capabilities of their `<hello>`, named by
  URI, except the NETCONF protocol ones. The Junos platform probe applies on
  the `http://xml.juniper.net/netconf/junos/1.0` capability. [#721]
- The NETCONF adapter fails a get whose filter names a node that the device
  schema lacks, with `Filter node <path> not found in device schema`. Before,
  those nodes were dropped from the reply without an error. [#712]
- `ncurl` takes the repeatable `--ssh-key-exchange`,
  `--ssh-host-key-algorithm`, `--ssh-cipher` and `--ssh-mac` options for
  devices that only offer old SSH algorithms, like Junos 10.4. Its new
  `platform` command prints the platform the probes read. The default port
  is 830 instead of 42830, and without `--password` it prompts for the
  password instead of using `admin`. [#717] [#720]
- After refused credentials, an untrusted host key or no common SSH
  algorithm, the NETCONF adapter tries to connect again once a minute
  instead of every second. Repeated failed logins can lock the account on
  some devices. A change to the device's settings connects at once. [#720]
- Fixed NETCONF RPCs to Junos 10.4 waiting until their timeout. Its replies
  carry `xmlns` twice, which is not valid XML. The NETCONF client drops the
  repeated attribute with the new `duplicate-attributes` fixup. [#719]
- Fixed "Invalid NETCONF chunk framing" errors around NETCONF session
  restarts, seen with large mock fleets. After such an error the device
  adapter restarts the session once, not once for every write. [#691] [#693]
- Fixed the mock NETCONF server keeping a session's yang-push subscriptions
  after the session ended. Every client restart added another set of
  updates. [#692]
- Fixed a transform's subscriptions to a device being lost when they were
  declared before the `DeviceMgr` had its adapter, for example when the
  device and the transform's input are written in one transaction. The
  `DeviceMgr` passes them on to the adapter it gets later. In Fleet Manager,
  a campaign could keep upgraded devices pending because the top never
  subscribed to their flotilla. [#747]
- The NETCONF adapter logs in with the first private key in the device's
  `credentials/key`, with or without a password, on the main session and on
  the RFC 5277 notification sessions. Before, it connected only with a
  password. `ncurl` takes a private key file with `--key`. [#776]
- An extra adapter can have SSH settings of its own in `extra-adapter/ssh`,
  which replace the device's `ssh` for that adapter, as `credentials` does.
  The IOS SSH server of a C1111 sends no server-sig-algs, so an RSA key needs
  `public-key-algorithm` `ssh-rsa` on its CLI port, while its NETCONF port
  takes the RSA SHA-2 signatures. [#776]
- The `verify` RPC of the IOS XE CLI adapter runs the IOS XE `verify`
  command in its forms. Without an algorithm, the device checks the hashes
  and the signature that an image holds. With `md5` or `sha512`, it
  computes the digest, and with a `hash` too, it compares them and
  `verified` says whether they match. [#755] [#777]
- The IOS XE CLI adapter runs install commands with its `install` RPC: add,
  activate with an abort timer, commit, abort, remove and rollback. It says
  whether the device reloads. A device in bundle mode refuses `install add`
  alone, and `install add file F activate commit` converts it to install
  mode. [#777]
- The `configure` RPC of the IOS XE CLI adapter types configuration lines in
  `configure terminal` over an SSH shell, one at a time, and stops at the
  first line that the device rejects. `write-memory` saves the
  configuration. Install mode boots `bootflash:packages.conf`, which the
  boot statement has to name, and a conversion sets it this way. [#777]
- In mock mode, the IOS XE CLI adapter answers from a `CliMock`, which a test
  gets with `get_mock()` and gives the replies of the device. [#777]
- The IOS XE CLI adapter logs in once per device and keeps an SSH shell
  open, in which it types one command at a time. IOS XE closes the
  connection when an exec channel ends. The device is connected while the
  shell is ready. When a login fails, the connection closes, or a command
  gets no prompt within its time, the adapter reports the device as
  disconnected and logs in again. After a minute without a command, it
  types an empty line, so a dead connection shows. [#765] [#780]
- The `install` RPC of the IOS XE CLI adapter answers the question that
  `install remove` asks before it deletes files, which has no
  `prompt-level none` on IOS XE 17.15 and comes twice on 16.8, and the
  question of `install abort`. At debug level the adapter logs each command
  that it types and each question that it answers. [#780] [#799]
- The `ios-xe-cli` platform probe reads `show version` through the IOS XE CLI
  adapter, after the NETCONF probe, so an IOS XE device without NETCONF, like
  16.8 on a C1111, has a platform. Probes run over the modules of the
  connected adapters, so a device whose NETCONF went down reads its platform
  over the CLI. [#799]
- The IOS XE CLI adapter has a `copy` RPC, which fetches a file onto the
  device and tells how far it is from the `!` marks of the copy, and a
  `delete` RPC. It reads when the running and the startup configuration last
  changed, and the index of each file in `dir`. [#799]
- The IOS XE CLI adapter reads the BGP neighbors into `Cisco-IOS-XE-bgp-oper`
  from `show bgp ... neighbors`, in the shape that NETCONF gives them, and
  realizes subscriptions by polling, as the SNMP adapter does. The fleetmgr
  BGP upgrade checks then work on a device without NETCONF. The polling
  moved out of the SNMP adapter into the `adapters.polling.Poller` actor,
  which both adapters use. [#799]
- Fixed event notifications of the IOS XE `-events-oper` modules, like
  `interface-admin-state-change` in `Cisco-IOS-XE-ios-events-oper`, never
  arriving. The NETCONF adapter subscribed to them on the RFC 5277 `NETCONF`
  stream, which the device accepts but sends nothing on. It now subscribes to
  them on `yang-notif-native`, as it does for the `-events` modules. [#782]
- The device setting `telemetry` selects how the adapter receives the data
  of subscriptions: `push` (YANG-push) or `poll`. With `poll`, the NETCONF
  adapter reads with periodic `<get>` and receives event notifications
  through RFC 5277, and an on-change subscription fails. Without the
  setting, ArcOS devices are polled, as IOS XR devices already were. ArcOS
  refuses every other RPC on a session that holds a subscription. A change
  of the setting reconnects the device and moves its subscriptions to the
  new method. [#831] [#838]
- Runtime schema fetch no longer skips `tailf-rollback`. It was on the list
  of broken modules because acton-yang failed to compile it, and
  `tailf-netconf-with-rollback-id` imports it, so a device that lists both,
  like ArcOS 8.2.1A, got no schema at all. [#837]
- The device platform has `last-boot`: when the device last booted, in
  seconds since the Unix epoch by the device's clock. The IOS XE probe reads
  it from `boot-time` and the SR Linux probe from `last-booted`. The IOS XE
  mock boots when it starts and at each reload of an upgrade. [#841]
- The IOS XR, Junos, SR OS, ArcOS and IOS XE CLI platform probes read the
  last boot too: Junos from `system-booted-time` of
  `get-system-uptime-information`, which a cRPD refuses, and SR OS from
  `software-last-boot-time` of the active CPM. IOS XR, ArcOS and IOS XE over
  the CLI tell their uptime, to the minute. The ArcOS probe subtracts the
  uptime in `system/state` from the device's clock in the same reply. The
  IOS XR probe subtracts the uptime in `install/version`, and the IOS XE CLI
  probe the one in `show version`, from StratoWeave's clock. A new read of
  the same boot keeps the published last boot. The IOS XE CLI adapter has
  the uptime in `version/uptime`. `ncurl platform` prints the last boot.
  [#865] [#893]
- Fixed a NETCONF resync or checked edit that never finished when the device
  configuration does not match the schema, like a value outside a range. The
  resync now fails with the decode error. A checked edit fails with it before
  it edits the device. When only the configuration after the commit does not
  decode, the edit succeeds and the next checked edit resyncs first. [#839]
- A `DeviceMgr` reads the running configuration of its device, and subscribes
  to `netconf-config-change`, only from the first configuration for the
  device, the first `get_config()` or `resync()`, or from the first connect
  with `track_config=True`. Before, it read it on every connect, so tools that
  only read data or subscribe, like `ncurl monitor`, read the whole
  configuration too. `get_config()` takes a `done` action and reads the
  configuration from the device when the `DeviceMgr` does not keep it.
  `GET /device/<name>/running` uses it, so it also gives the configuration
  of a device that StratoWeave does not configure. [#840]
- `ncurl cli` is an interactive command line in the style of the Junos CLI.
  Its commands, completion with TAB and space, and `?` help come from the
  device schema, shaped by the Junos `cli-feature` and the Tail-f
  `cli-drop-node-name` and `cli-no-keyword` statements in it.
  `show configuration` prints the running configuration in curly braces, or
  in other formats with `| display set`, `| display xml` and
  `| display json`. `show <path>` reads configuration and state data from
  the device, and `request` makes the device run an RPC, or the action at a
  path, with its input, as in `request interfaces ge-0/0/0 clear-counters`.
  `monitor notifications` subscribes to event notifications and prints each
  one above the prompt as it arrives; `monitor <path>` shows the data at a
  path in a pane above the CLI, updated by the device with YANG-push,
  periodic or on change. `monitor list` shows the notifications and panes,
  and `monitor stop` ends them. `configure` starts configuration mode on a
  candidate kept in the CLI, with `set`, `delete`, `edit`, `up`, `top`,
  `rollback`, `run`, `show` and `show | compare`. With a command as
  arguments, it runs that command and exits. Without a terminal, it reads
  commands line by line from stdin. [#843] [#862] [#866] [#871]
- The SCP adapter, `adapters.scp.ScpAdapter`, copies files from the image
  folder to a device over SCP, as an extra adapter. Its `put` RPC sends one
  file. It logs in to the SSH server of the device's CLI, port 22 by
  default, on a connection of its own for each transfer. IOS XE, IOS XR and
  Junos take no SCP on the NETCONF port, 830. A device that refuses the
  file gives a `PermanentError`, a lost connection a `TransientError`. The
  adapter reads the image folder set with `--software.image-dir`. [#881]
- The `transfer` list of the SCP adapter has each `put` that sends its file
  now, with the file's `size` and the bytes `sent` so far. The adapter
  answers a read of it without a command to the device. [#888]
- The device log says what each NETCONF RPC does: `NETCONF get` and
  `NETCONF get-config` name the paths that their filter selects,
  `Sending RPC` has the RPC's XML, and a debug line `Received rpc-reply`
  gives the RPC that a reply answers, how long it took and its size. The
  software status line has the campaign, the target, the status and stage,
  the jobs with their step and progress, the check verdicts and the reason,
  and is logged only when it changes. Both log formats remove the user and
  password from URLs, such as an scp image URL. A connect error that
  repeats, as while a device reloads, is logged as an error once, then at
  debug. [#874]

### Software Images & Upgrades
- Software images can be uploaded over HTTP into an image folder, set with
  `--software.image-dir`. Upload with `PUT /image-file/<name>`, list with
  `GET /image-file` and remove with `DELETE /image-file/<name>`. The new
  `stratoweave-images` module adds an image list, `/images/image`. Add
  `swyang.images` to the top layer to use it. The list and the folder are not
  kept in sync yet. [#703]
- An image in `/images/image` has a `family`, like `c8000v-universalk9`, and
  a `default` flag. A family has at most one default image.
  `/images/url-base` says where devices fetch the images from. [#742] [#743]
- The device software state has two new leaves: `stage`, the step the
  run is in or ended in, and `reason`, set when a run fails or rolls back.
  The IOS XE adapter takes `reason` from the `txn-sub-state` of the failed
  install. [#669] [#678]
- The IOS XE mock can serve a BGP neighbor for the upgrade checks. Two new
  mock failures use it: with `bgp-down` the pre-check refuses the install, and
  with `bgp-lost` the post-check fails and the device rolls back. [#667]
  [#678]
- The IOS XE mock serves seven interfaces in `Cisco-IOS-XE-interfaces-oper`
  and two full OSPF neighbors in `Cisco-IOS-XE-ospf-oper` for the upgrade
  checks. Two new mock failures change them while the activated release
  runs, until a commit or an abort: `interface-lost` takes the line protocol
  of GigabitEthernet0/0/1 and Virtual-Access2 down, and `ospf-lost` keeps the
  OSPF neighbor 10.255.0.3 in init. [#821]
- Removed `running-release` from the device software state. The release a
  device runs is in `state/platform/version`, which is read again when a
  software install ends, also after a rollback. [#718]
- Mock devices set the platform that the IOS XE mock reports under
  `mock/platform`: `version`, the release before an upgrade, `model` and
  `serial-number`. Without them a mock runs 17.18.02 on a C8000V.
  `mock/platform/version` replaces `mock/software/running-release`. The mock
  reports a release the way a device does, 17.18.02 as 17.18.2. [#718]
- Mock upgrades vary in length. Each takes a time within
  `mock/software/upgrade-duration-variance` percent of `upgrade-duration`,
  either way, 20 by default, so devices released together no longer all
  finish together. 0 keeps every upgrade at exactly `upgrade-duration`.
  [#770]
- A software veto holds only the install. The software manager still reads
  the release the device runs and reports `up-to-date`, or the new
  `upgrade-needed` when it differs. The vetoes are read again right before
  the install, so a veto added during the pre-checks holds it too. Before, a
  veto stopped even the read. [#775]
- The software state says which campaign and target release its status
  answers, in `state/upgrade-campaign` and `state/target-release`. A final
  status stands, so a reconnect or an unrelated config change no longer
  runs a failed upgrade again. The install installs the release the run
  read the device for, and a target changed during the pre-checks is read
  again before anything is installed. [#775]
- Under a veto, a read of the release that fails gives `unknown` with the
  error, and is read again when the device connects, or after a while.
  With `runtime-schema-fetch`, a NETCONF get or RPC on a device that has not
  connected yet fails as not connected, instead of with a missing schema. [#775]
- With `allow-staging`, the software manager prepares the target while a
  veto holds the install: it copies the image to the device ahead of the
  window, once per intent. The result is in `state/job[prepare]`, which also
  says which `release` it is for. A failed prepare leaves the status
  `upgrade-needed`. The prepare of a run reports in the same entry. Before,
  `allow-staging` was stored and not used. [#775]
- An image in `/images/image` can have the `md5`, `sha256` and `sha512`
  digests that its vendor publishes in its `checksum` list, and its `size`
  in bytes. A campaign copies them with the image URL into the software
  intent of each device, as `software/image-checksum` and
  `software/image-size`, for the device's adapter to check the staged image
  against. [#778]
- The IOS XE software adapter picks how each step of an upgrade runs from the
  modules of the device's connected adapters: over NETCONF where the device
  has the module for the step, else over the IOS XE CLI adapter. That covers
  reading the release and the versions, the transfer, the check, add,
  activate, commit and abort. It lists `bootflash:` over NETCONF
  (`Cisco-IOS-XE-platform-software-oper`) or the CLI, and checks a staged
  image with the CLI adapter's `verify`: against the image checksum of the
  intent, sha512 before md5, or else against the signature that the image
  holds. A device that can compute no checksum compares the size of the
  staged file with `software/image-size`. [#781] [#799]
- IOS XE prepare and install can run again at any time and do only what is
  left. A release that the device has added needs no image file, and a
  staged file that passes its check stays. A missing or failing file is
  transferred and checked again. Install activates a release that the
  device has added, and a release that the device runs activated and not
  committed is committed instead of reported up to date. When install add
  refuses an image as bad, the adapter deletes the file over NETCONF, so the
  next run transfers it again. [#781]
- Before it stages an image, the IOS XE adapter waits until each adapter of
  the device that is not connected, such as a CLI adapter that connects
  after NETCONF, has been without a connection for 2 minutes. The wait
  counts from when the adapter lost its connection or was set up, so the
  later stages of an upgrade do not wait again. [#781] [#799]
- The IOS XE software adapter converts a device in bundle mode, which it
  also detects over NETCONF, to install mode, and on IOS XE 16 it installs
  with one command, `install add file ... activate commit`. A C1111 went
  from 16.8.1 in bundle mode to 17.15.06 over the CLI alone. [#799]
- Before a transfer the IOS XE adapter looks for room for 2.2 times the
  image size, and before an add for 1.2 times. When short, it removes the
  software that the device does not run, once. The manager calls `cleanup`
  after the commit. [#799]
- The IOS XE adapter removes another added release before it stages the
  target, and aborts another release pending commit before an install. It
  refuses to install while a change that someone made to the running
  configuration is not saved, and saves a change that the device made
  itself as it booted. [#799]
- The IOS XE commit window comes from the device's abort timer. [#799]
- A staged IOS XE image that passed a check is not checked again while its
  index, size and modification time in `dir` stay the same. [#799]
- The prepare job tells how far a transfer is, in `progress` and in its
  message: over NETCONF from the size of the file on bootflash, over the
  CLI from the output of the copy. A software adapter reports it with the
  new `SoftwareManager.report_transfer`. [#799]
- No upgrade runs while the device is not connected: the software manager
  waits as under a veto and reads the release again when an adapter
  connects. [#799]
- The install is a job in the device software state, `job[install]`. While
  the prepare or the install runs, the message of its job says what the
  device does, as the adapter reports it with the new
  `SoftwareManager.report_step`. After the install, the install job says
  when the commit window ends, until the run commits or rolls back. The
  IOS XE adapter reports the transaction that the device runs, like
  `add: extract` or `activate: reload`, the step lines of an install command
  over the CLI, the check and the transfer of the image, and `waiting for
  the device to boot`. The IOS XE CLI adapter has `install-progress`, the
  last step line of the install command that runs. The IOS XE mock lists a
  running operation in `Cisco-IOS-XE-install-oper` and takes it through its
  stages. [#803]
- The software intent has an `attempt`, 0 by default. The state has an
  entry for each attempt at the target in the campaign,
  `state/attempt[number]`, with its status, stage, reason, checks and
  jobs; the entries of earlier attempts stay. A final status stands for its
  attempt: a reconnect, a new device type, or the target removed and set
  again runs nothing. A new attempt reads the device again, and runs a
  failed upgrade again when no veto holds the install. A run of another
  attempt that is under way finishes first. When that run fails its
  rollback, the device may run the release it installed, uncommitted, so
  the new attempt does not start: it answers the new status `not-started`,
  with the failed attempt in its `reason`. A run that a new target or
  campaign, or a removed target, stops before its install ends at
  `upgrade-needed`. [#804] [#814]
- Images can be kept in folders inside the image folder. An image in
  `/images/image` has a `file` leaf, the path of its file there, such as
  `iosxe/17.18/c8000v-universalk9.17.18.03a.SPA.bin`. Without it, the file is
  the image's name. A device's URL is `url-base` followed by the file.
  Campaigns keep naming the image, so moving its file changes only the
  `file` leaf, and the campaigns give their members the new path. Members
  that answered or finished keep their status, since the target release
  stays the same. `GET /image-file` lists the files in every folder, by
  path, and the folders under `folders`. `PUT /image-file/<path>` makes the
  folders on the way. `PUT` and `DELETE /image-folder/<path>` make a folder
  and remove one with everything in it, and `POST /image-move` with
  `{"from": ..., "to": ...}` moves or renames a file or folder without
  replacing anything. [#806]
- The software state shows the vetoes of the configuration under
  `state/veto`, with their reasons. [#811]
- Fixed the software messages of a device's log naming the job, `prepare`
  or `install`, as the device in their `device` field once its adapter
  had reported a step. [#853]
- `/images/prepare-max-bandwidth` is the bandwidth that the image server
  gives to prepares: the most that the members of one software campaign
  use together to copy their images, when the campaign sets none. It is 1
  Gbit/s by default. [#856]
- The software intent of a device has `image-path` and `url-base` instead
  of `image-url`, as the image list has them: the image's path in the image
  folder, and where the device fetches images from. The device fetches
  `url-base` followed by `image-path`, and the file on the device is the
  last part of the path, without its folders. When the device has the SCP
  adapter, the IOS XE adapter sends the file at `image-path` with it and
  needs no `url-base`. While it sends, it reports the bytes sent from the
  transfer list of the SCP adapter, or the size of the file on bootflash
  when the SCP adapter does not answer. A device that answers
  `Administratively disabled.` needs `ip scp server enable`. [#881] [#888]
  [#895]
- A failed IOS XE xcopy fails prepare at once, with the reason that the
  device gives, such as `download failed: derr-http-returned-error: Curl
  error - 22`. Before it sends the xcopy, the adapter subscribes to
  `xcopy-status` of `Cisco-IOS-XE-xcopy-events`, now in
  `adapters.software_iosxe_yang.models`. The status or the install records
  end the transfer. Before, a transfer on IOS XE 17.9.5a, which records no
  xcopy, did not end until the timeout. A device that does not send the
  status, or whose subscription to it fails or is not in place after 30
  seconds, fetches its image with copy instead: over the IOS XE CLI adapter,
  else with the `copy` RPC. [#887] [#891] [#894]
- The IOS XE adapter gives an xcopy a timeout of 29 minutes, from IOS XE
  17.8, a minute less than it waits for the transfer. A transfer from a
  server that stops sending then ends on the device, with
  `derr-oper-tout`. Before, it did not end, and the xcopys and installs
  after it waited, also those of the next attempt. [#887]
- A device can have a transfer VRF, `file-transfer/vrf`. An IOS XE device
  that fetches its image then fetches it with copy, not xcopy, which does
  not use a VRF: over the IOS XE CLI adapter when the device has one,
  which shows how far the copy is and leaves the NETCONF session free,
  else with the `copy` RPC of `Cisco-IOS-XE-rpc`, which shows no progress
  while it runs. Copy goes out from the source interface that the device
  configuration sets for the scheme of the URL, such as `ip http client
  source-interface`. A copy RPC that leaves an empty file, as over scp
  when it cannot connect, fails prepare. fleetmgr carries the leaf to its
  devices. [#887]
- While an xcopy runs on an IOS XE device whose NETCONF does not list the
  files of bootflash, the adapter reads the size of the image file with
  `dir bootflash:` over the IOS XE CLI adapter, for the progress. [#888]
- The device manager remembers which adapters have had a connection with
  their present connection settings, and `DeviceMgr.get_expected_adapters()`
  gives them. The IOS XE adapter waits up to 10 minutes for such an adapter
  after a reload, and before staging, a commit, a rollback or a cleanup.
  It waits 2 minutes for an adapter that has never connected. Before, only
  staging waited, so NETCONF, which an IOS XE device starts minutes after
  the CLI, missed the steps after the reload, and the upgrade went on over
  the CLI. [#890]

### Fleet Manager
- Campaigns show each device's pre-check and post-check verdicts, upgrade
  stage and failure reason, and the web UI draws each run as a chain of
  steps. How long the checks wait is set per device under `upgrade-checks`.
  [#667] [#669] [#678] [#700]
- Fixed replanning a campaign moving done and in-flight devices to the time
  of the replan. Released devices keep their real times, and only the
  waiting ones are placed again. A window that is already open is planned
  with the time it has left, instead of counting the devices that don't fit
  as late. [#672]
- Campaigns are paced by how many devices upgrade at the same time, with
  `target-concurrency` and `max-concurrency`, instead of `target-rate` and
  `max-rate` in devices per hour. With rates, slower upgrades put more
  devices in flight, which overloaded the system further. [#723]
- Fixed campaigns that never ended after a window of a schedule opened again
  while its earlier window still held released devices. The waiting devices
  were placed in both windows and counted twice. [#722]
- The release decisions of a campaign moved from the campaign actor into the
  `stratoweave.fleet_ctl.Controller` class. The controller has no clock and
  no I/O, so `test_fleet_ctl` runs it without an actor. [#725]
- Removed the `stratoweave.fleet_sched` module. Its helpers moved into
  `stratoweave.fleet_ctl`, and the campaign simulator
  `stratoweave.fleet_sched_sim` is now `stratoweave.fleet_ctl_sim`. [#740]
- A campaign's plan comes from the controller that releases the devices, run
  ahead at the expected upgrade durations. Before, a campaign could plan
  without alarms and raise alarms as soon as it ran, especially in fleets
  that mix fast and slow devices. Each device keeps the window its plan
  gives it, and a device that misses its window moves to the next window of
  its schedule. The controller goes above `target-concurrency`, up to
  `max-concurrency`, only when the windows or the deadline need it.
  `max-concurrency` counts the devices of the whole campaign. Plan alarms
  name the affected devices. A window that opened on an earlier day and is
  still open is used too. [#730]
- Devices can be members of redundancy groups, set under
  `/fleet/device/redundancy-group` with a `redundancy-priority`. A
  campaign upgrades the members of a group one at a time, lower priority
  first and equal priorities by name. `/redundancy-groups` sets how far
  apart they go: `spread`, the default, moves later members to later
  windows of the campaign where a device of the same estimate in no group
  can trade windows with them, and `pack` starts each member as soon as
  the one before it is done; both keep an optional `min-separation`. When
  the upgrade of a member fails or rolls back, the other members keep their
  windows and wait as the group's `failure-policy` says. The plan's alarms
  name the devices that wait. [#740]
- Fixed upgrade duration estimates being reduced by devices that already
  run the target release. These devices could cause the campaign to
  underestimate upgrade times and schedule too many devices in the first
  windows. [#740]
- A campaign no longer raises its concurrency for good when a device
  reports a few seconds late or upgrade times scatter around the estimate.
  The expected pace is the mean of the last upgrades, a round and a
  quarter at `target-concurrency`, and a device is late only a fifth of
  its upgrade after it was expected to end. Before, one late device could
  raise the concurrency for the rest of the campaign and give alarms.
  [#746]
- A window starts a device only while its close margin is left before the
  window closes, by default one and a half times the device's slow time.
  The slow time is the 98th percentile of the last upgrade times, two
  rounds at `max-concurrency` and at least 50, so the margin grows when
  slow upgrades show, and one slow upgrade alone moves it only through the
  mean of the last upgrades. Set the margin with `close-margin` on the
  campaign. Before, a fifth of the expected duration was the only margin,
  and upgrades in a heavy tail ran past the close. A device whose margin
  is longer than the time left in every window of its schedule does not
  start, and the plan says so. [#746]
- The ramp lets three more devices start for each device that is done
  without a failure, up to the concurrency, instead of doubling once a
  whole round has finished. A round now takes four times as many devices,
  the starts spread out as devices finish, and when the plan raises the
  concurrency, the extra devices start as devices finish instead of all
  at once. Failed upgrades no longer grow the ramp. [#746]
- A campaign spreads its starts over the `stagger`, in percent of the
  expected upgrade time: 25 by default. A device that starts holds the
  next start back by that part of its upgrade time, divided by the
  concurrency, so a larger campaign starts faster. Before, a window that
  opened with room for many devices started them all in the same second.
  [#748]
- Campaign plans are computed faster. The first plan for 100,000 devices
  takes seconds instead of minutes, and a decision that only starts devices
  reuses the last plan while no report came in, no device is due and no
  window opens or closes. [#748]
- Campaign decisions are about 6 times faster at 100,000 devices: a plan
  after a report takes 85 ms instead of 521 ms in a release build. Most of
  the gain is in the run ahead that computes a plan. The controller numbers
  the devices and keeps their state in lists by number, so a run ahead
  copies and indexes lists instead of hashing device names in tables of
  100,000 entries. Each step of the controller takes the reports that it
  has not counted yet from a heap ordered by time, instead of going through
  all of them. The windows of a schedule share one count of their waiting
  devices and one sort of the devices by estimate, instead of one per
  window. The campaign reads its members' schedules, estimates and
  redundancy groups from the inventory when the campaign or the inventory
  changes, instead of at every decision. [#787]
- Fixed a member whose final report came before its release, but in the
  same second, counting as an upgrade of one second. It happened to members
  that were already up to date when the campaign started, and dragged the
  campaign's pace down. [#766]
- Maintenance windows that are open at the same time share a campaign's
  free slots. Before, the window that opened first took every slot it
  could use, and a window that opened later waited until the first had
  nothing left to start. Each schedule with an open window now gets slots
  by the upgrade time it must start before the first of their last
  starts, counting the time it has after the others close. So a schedule
  with time of its own at the end leaves the slots to one that closes
  first, and a deadline needs about the concurrency it needed before.
  Windows that close together share in proportion to the upgrade time
  waiting in them. [#770]
- Fixed an edit of a campaign, or of its schedules, images, redundancy
  groups or member devices, removing the software intent of the devices
  that the campaign had released, until the campaign wrote it again a
  moment later. An upgrade that had not reached its install could fail.
  [#783]
- Campaigns acquire their members in `plan` and in `run`. Each member in
  the fleet gets the campaign's name, its target release and image URL, and
  a veto with the holder `campaign:NAME`, which holds the install. So each
  member reads the release it runs and answers `up-to-date` or
  `upgrade-needed`, and nothing is installed. A member added to a running
  campaign is acquired the same way. In `run`, the campaign removes a
  member's veto when it releases the member, and puts it back when the
  member is done. Before, a campaign wrote nothing until it released a
  member in a window. [#783]
- One campaign at most acquires a device in the fleet, also while the
  campaign is in `plan`. An edit that makes a second campaign acquire a
  device fails with "Cannot merge leaves with different values at
  /software/upgrade-campaign". To move an acquired device, remove it from
  its campaign, or delete the campaign, in an earlier edit. A device that is
  not in the fleet gets nothing from a campaign, so two campaigns can name
  it. The edit that adds it to the fleet then fails with the same error
  while two campaigns that have not freed it name it. [#783] [#878]
- A campaign's `device-status` shows a member's status only when the status
  is for the campaign's intent, its name and the member's target release,
  its result once the campaign has freed it, and `pending` otherwise. The
  counters count only those statuses and results. Before, a `succeeded` left
  from an earlier campaign made a member done at its release, with no
  upgrade. [#783] [#878]
- Setting a running campaign back to `plan` pauses it: members in flight
  stop before their install, and are released again when the campaign runs
  again. A member that still reports `in-progress` for the campaign when it
  runs again, or after a restart of fleetmgr, counts in flight and keeps
  the campaign's veto until it is done, or until it stops before its
  install. Stopping a campaign and running it again no longer retries its
  failed members. [#783]
- With `allow-staging`, a campaign in `run` lets each member that needs the
  upgrade, and that the plan gives a window, prepare its image once before
  its window, under the campaign's veto. The first member prepares at once.
  The others follow as far apart as their deadlines allow: the opening of
  a window, less `close-margin` percent of the member's expected prepare
  time. In `plan` nothing is copied. The plan's new `prepare-start` says
  when each member prepares, and `prepare-concurrency` how many copies run
  at most at once. `device-status` shows each member's `prepare`, and the
  new counters `preparing` and `prepared` count the members that wait for
  their release. New plan alarms: "N device(s) cannot prepare before their
  window opens" and "N device(s) failed to prepare and copy the image in
  their window". The upgrade in the window still copies the image again.
  Before, `allow-staging` on a campaign had no effect. [#784]
- The web UI's campaign page shows preparing ahead. With `allow-staging`,
  a bar over the plan timeline counts the members that prepared, that
  prepare and that failed to, as "443 / 1,115 · 7 failed", with the rest
  of the bar still to start. On the timeline a waiting member's cell says
  whether its image is prepared, preparing or failed to prepare, and a
  window that has not opened says how many of its members are ready. The
  Prepare chip in front of the bar hides all of it, and the plan's prepare
  alarms with it. The device list has a Prepare column and a prepare
  failed filter, and Schedule and pace turns Prepare ahead on or off.
  [#851]
- The new-campaign wizard sets the campaign's `notification-period`, as
  Notice in days, as the campaign page does. [#851]
- The new-campaign wizard and the campaign page's Schedule and pace set when
  the members prepare, under Prepare ahead: before the first window, between
  windows and during windows, and the campaign's Max bandwidth in Mbit/s,
  empty for the image list's. Between windows is automatic, and says whether
  the plan has it on now, until it is set on or off; Automatic puts it back.
  [#856]
- The web UI shows a prepare that is `retrying`, and a run that waits to
  prepare again. A campaign member's page has a Prepare again button, which
  raises the member's `prepare-attempt`. [#869] [#870]
- A campaign releases a member only once the member's status answers the
  campaign's target: `upgrade-needed`, or a final status. Until then the
  plan holds the member in its window, with the alarm "N device(s) have not
  answered the campaign's target", and the members after it in its
  redundancy groups with "N device(s) wait behind a redundancy group member
  that has not answered". `unknown` and `pending` are no answer. A campaign
  in `plan` plans again as its members answer, and plans a run that starts
  now, so its plan shows what `run` would do. So a member added to a
  running campaign waits until it has read the release it runs, and is then
  planned and released. A campaign created directly in `run` promises its
  windows in the order its members answer. Create it in `plan` first to
  keep the campaign's order. A decision that only starts devices still
  takes the last plan again when the plan's only alarms are for held
  devices. [#783]
- A campaign's new `failure-budget`, in percent of its members, stops its
  releases when more members have failed than the budget. The members in
  flight finish, and the plan's alarm says "N device(s) failed, more than
  the failure budget of M: no more devices start". To go on, raise or
  remove the budget, or remove failed members. Without a budget, a
  campaign releases as before. [#791]
- A campaign holds a waiting member while the member is down: its flotilla
  is not connected to it, or the top is not connected to its flotilla. The
  member starts when it is back up, so a dead flotilla holds only its own
  members. Before, a member that was down was released and failed. Each
  held member's `device-status` gives the reason in `held` and the device
  or flotilla that holds it in `held-by`, and `state/held` counts them. New
  plan alarms name the members that are down, the members in flight that
  are still down after their expected end, and the held members that lost
  the window promised to them. [#794]
- A campaign's new `notification-period`, in days, gives the customers of
  its members time to be told about their window: the campaign uses only
  the windows that open that long or more after it first went to `run`.
  That time is the campaign's `state/run-since`, and a pause and a restart
  of fleetmgr keep it. For a campaign from an earlier version, `run-since`
  is the time Fleet Manager first starts on this version, or, for a
  campaign in `plan`, the time it next goes to `run`. 0, the default, gives
  no notice. [#795]
- A campaign member has an `attempt`. Changing the attempt of a member that
  failed tries it again: the campaign takes it as a new member, its device
  reads its release again, and the member is released again in a window.
  Removing a member and adding it again no longer tries it again: its device
  keeps the final status of its attempt. `device-status` shows the attempt
  that counts, the one in progress or else the member's attempt, in its new
  `attempt`, and no longer the `upgrade-campaign` and `target-release` of
  the device. A member with a new attempt no longer counts against the
  failure budget. A member that shows `not-started`, because the run of
  another attempt on its device failed its rollback, counts as failed, and
  holds its redundancy groups as a failed rollback does, until it has
  another attempt. [#804] [#814]
- A redundancy group's new `failure-policy` says what a failed member does
  to the other members. With `continue`, the default, a member that failed
  or rolled back holds them only until it is done and up again, and the
  next member starts after the group's `min-separation`. A member whose
  rollback failed is in an unknown state, and holds them until an operator
  acts. With `hold`, the other members wait for an operator after any
  failure, as before. [#811]
- A campaign holds a member whose device has a veto of another holder,
  such as a service health check, until the veto goes. `device-status`
  shows the device's vetoes, and the held reason `vetoed` with the veto's
  holder in `held-by`; the members after it in its redundancy groups are
  held as `group-vetoed`. The plan's alarm says "N device(s) are held by a
  veto of another holder". A released member that gets such a veto before its
  run starts, or that the veto stops before its install, waits again and
  frees its slot. Before, the campaign released it, and it held a slot
  while its device did not install. [#811]
- Each `/fleet/device` says in `state/connected` whether it can be reached:
  `connected`, `device-down` while its flotilla is not connected to it, or
  `flotilla-down` while the top is not connected to its flotilla. A device
  that was down before the top lost its flotilla stays `device-down`, as a
  campaign holds it for `down`. `state/connected` is absent while the
  device has not connected since fleetmgr started. A campaign's new
  `state/up-to-date` counts the members that answered `up-to-date`, as they
  already ran the target release when they read it; `succeeded` still
  counts them too. [#816]
- A campaign member whose status is final while it waits is done at once,
  without a release: a member that is up to date, or one that succeeded or
  failed before it left the campaign and joined it again with the same
  attempt. It takes no window and no slot, and adds nothing to the pace or
  the ramp. The next member of its redundancy groups waits the group's
  `min-separation` from the answer of a member that is up to date, or, when
  that member upgraded in the run before it joined again, from the end of
  that upgrade. After one that succeeded or failed before, it waits the
  `min-separation` from that member's report. A failed one still counts
  against the failure budget and holds its groups as their `failure-policy`
  says. The plan shows it in no window, and the campaign page counts it as
  already done. It waits again when its final status goes, unless its
  rollback failed. Before, it waited for a window of its schedule and held a
  slot there until the next decision. [#830]
- A paused campaign carries its run on. Before, setting a campaign from `plan`
  back to `run` started a new run: the members released before the pause were
  released again, the windows and the prepare turns were given out again, and
  the ramp, the concurrency and the expected pace started over. Now the members
  that are done keep their start and finish, and the next members of their
  redundancy groups wait the `min-separation` from when they were done. A member
  that still upgrades keeps its slot and the campaign's veto, also when its
  final report comes in the pause. A member released before the pause that
  stopped before its install waits again in the window it was released in,
  before the members promised that window after it. The waiting members keep
  their windows, and the ramp, the concurrency and the pace stay. Each member
  keeps its `prepare-start`: one that prepared is not let prepare again, and one
  that was let and has not prepared is let again. In `plan`, the plan shows what
  the run does when it goes on. To start a campaign over, delete it and create
  it again. The next members of a member's redundancy groups never wait less
  than the `min-separation` from the end of an upgrade that the member ran in
  the run, also when its device tells a boot before then. A member that needs
  the upgrade waits the `min-separation` from when each other member of its
  redundancy groups was done after an upgrade in the run, or with a final status
  other than `up-to-date`, also one after it in the group, as when it waits
  again after a new attempt, also after a restart of fleetmgr, or when it is
  added to a running campaign; before, it could start right after such a member
  was done. A member whose rollback failed stays done and failed, holds its
  redundancy groups and counts against the failure budget, until its device
  reports another final status, it gets a new attempt, or it leaves the
  campaign, also when its status is lost. [#855]
- A change to a running campaign moves less of its plan. A higher
  `target-concurrency` or a new `max-concurrency` keeps the concurrency
  that the run rose to, capped at the new max; only a lower target starts
  it over. Before, any change of the limits dropped it to the target. An
  edit of a schedule's windows or `utc-offset`, or of the campaign's
  `deadline` or `notification-period`, that takes away a window promised
  to waiting members moves each promise to the window that has not closed
  and whose opening is nearest, the later one of two as near, so a window
  moved by less than half a day that closes after the edit keeps its members
  on their day. Before, every promise of an edited window went to the first
  window that had not closed, where many of them broke. A member that the
  plan can start in no window stays in its promised window in the plan, with
  its `prepare-start`, while the alarm names it; before, it left the plan. A
  hold of the failure budget that ends before the next member's
  `prepare-start` keeps the `prepare-start`s; before, the turns started over
  when the hold ended. [#855]
- A campaign with `allow-staging` has three settings that say when its
  members may prepare: `prepare-before-first-window`, on by default,
  `prepare-between-windows`, automatic when absent, and
  `prepare-during-windows`, off by default. By default each member prepares
  before the campaign's first window opens, also a member of a later window
  or of another schedule. The campaign's first window stays the first once
  it opens, also after it closes. The new
  `prepare-max-bandwidth` caps the bandwidth that the members use together
  to prepare, each the size of its image divided by its expected prepare
  time, and none for an image without a size. Without it, the campaign
  takes `prepare-max-bandwidth` of the image list. The turns stay evenly
  spread, and a turn that the cap holds comes later. A member that does not
  fit before the first window under the cap prepares between windows, by
  the opening of its own window. Absent, `prepare-between-windows` is on,
  and the plan says whether a member prepares there. Set to false, no
  member prepares between windows, and without `prepare-during-windows` the
  plan's alarm names the members that do not fit. With
  `prepare-during-windows`, the members may also prepare while a window is
  open; without it, no member prepares while any window of the campaign is
  open, nor in the time before each opening that the longest prepare needs.
  The plan has the settings in effect, the cap, the bandwidth over time in
  `prepare-bandwidth`, and its peak in `prepare-peak-bandwidth`. [#856]
- The prepare turns of a campaign stay put. A member that waits to prepare
  keeps its `prepare-start` when other members join, leave, go down or
  answer late; a new member takes the middle of the widest time between two
  turns. A turn that passed, as after a pause or a hold of the failure
  budget, one that a moved window puts after the member's deadline, and one
  that the cap no longer allows move, and a change of a setting or of the
  cap gives the waiting members new turns. A member that was let prepare
  and has not prepared when a window opens, or when a hold of the failure
  budget begins, is let again, with its first `prepare-start`, once it may
  prepare and by its deadline; its prepare counts from then. After its
  deadline, the alarm names it. [#856]
- A prepare of a campaign member that fails for a transient reason, such as
  a device that is not connected or a connection that drops, is `retrying`:
  while `allow-staging` is on, the device's software manager tries it again
  after a minute, then twice as long each time up to 5 minutes, and at once
  when the device connects or is let again. The campaign lets the member
  prepare until its window opens, and counts its prepare from now. Any other
  failure needs a person: a new `prepare-attempt` of the member prepares it
  again, at once as `prepare-max-bandwidth` allows and outside the times in
  which no member may prepare, and the member keeps its `prepare-start`. The
  device's software has the same `prepare-attempt`, and its prepare job says
  which one it ran for. A member let that has not begun its prepare a
  debounce after it was let, or that retries it, is named in the alarm
  "N device(s) cannot prepare before their window opens" once its deadline
  has passed. [#869]
- A window run of a campaign member whose prepare fails for a transient
  reason, such as a connection that drops during the copy, no longer fails.
  It waits, `in-progress` at the stage `prepare`, and the device's software
  manager tries the prepare again as it tries a prepare ahead that is
  `retrying`, and at once when the device connects or the intent changes.
  The wait does not count against the failure budget, and the upgrade gives
  no sample of the pace. Once a try that starts then no longer fits the
  window with its `close-margin`, the campaign puts its veto back: the
  device stops the run before the install, and the member waits for its next
  window. An install that fails still fails the run. Before, the run
  failed. A member released while its device is not connected, so that its
  run reports `unknown`, waits the same way: past the last start that fits
  its window, the campaign puts its veto back. Before, its device could
  start the run when it connected after the window. [#870]
- A campaign in `run` is complete once every member is done, also when some
  failed, and then frees its members. It keeps each member's result and
  writes nothing more to their devices, so another campaign can acquire
  them, also in the edit that removes them from the first campaign. Before,
  a device stayed in its campaign until an operator removed it or deleted
  the campaign. `state/completed` gives the time the campaign was complete.
  A freed member's `device-status` shows its result, with the times in
  `freed` and `finished`. Fleet Manager keeps the results across restarts,
  and the counters and the failure budget count them. A member that cannot
  start, such as one held by the failure budget, one that is not in the
  fleet or one with no window, keeps the campaign incomplete until an
  operator removes it or lifts what holds it. A new `attempt` for a freed
  member that failed, or a new member, acquires the device again, and the
  campaign frees it again once it is done. [#878]
- Each `/fleet/device` has the platform that its flotilla reads from the
  device under `state/platform`, absent until the device has connected. A
  campaign's `device-status` has each member's `version` and `model` instead
  of `running-release`. The web UI shows the platform on the devices, device
  and campaign pages, and the devices page filters by model. [#718]
- The top always starts ten flotillas and places each device on `flotilla-N`
  by a hash of its name. Removed `/fleet/node` and `/fleet/device/shard`.
  Devices without a shard, which the top managed itself, are no longer
  supported. [#713]
- Campaigns select an `image` for each device instead of setting one
  `target-release` and `image-url` for the whole campaign. Images must be
  listed under `/images/image` with a `version`. The campaign does not
  configure an upgrade for a device if its image is missing from the list
  or has no version. An alarm identifies the image and how many devices
  are affected. The campaigns page no longer has a Release column. [#743]
  [#759]
- The new campaign page has three steps: pick devices by filtering or from
  pasted names, pick an image for each model in the selection, and create
  the campaign, which opens its page to set the schedule and pace. A
  family's default image is preselected when exactly one default image lists
  the model. Devices that haven't reported a model are left out, and a model
  that no image lists prevents campaign creation. [#743]
- The web UI has image pages. Image files dropped on them are uploaded, with
  OS, version and family filled in from IOS XE file names. An image can be
  made the default of its family, and the images page sets the image list's
  `url-base`. Deleting an image also deletes its file. [#709] [#742] [#743]
- The web UI's images page browses the image folder like a file manager:
  open folders, make them, upload into the one shown, and rename, move and
  delete files and folders, from a row's menu, by dragging rows onto a
  folder, or on several selected rows at once. A move changes the `file` of
  the images it takes along and keeps their names, also for images that
  campaigns install. An upload whose file name is already an image's name
  fails before the file is sent. Search covers the folder shown and the
  folders in it, and files that the image list lacks show, ready to add.
  [#806]
- The web UI's image pages have a Checksum field for the checksums that the
  vendor publishes: MD5, SHA-256 or SHA-512, told apart by their length. An
  upload sets the image's `size` from the file. [#823]
- The web UI has a Config page that shows the top's configuration, the state
  its transforms publish, or both, as XML, JSON or AData, and downloads it as
  a file. It draws the text in chunks, so a configuration of hundreds of
  thousands of lines does not freeze the page. The Apply config page merges
  JSON or XML configuration into the running system with a RESTCONF PATCH,
  after a confirmation. [#736] [#848]
- The web UI has a search, in the header or with Ctrl/⌘+K, that jumps to a
  page, campaign, image, device or schedule by name. [#737]
- The web UI has redundancy group pages: a list, one page per group with its
  members in upgrade order and its separation, and a page to create a group.
  A member's priority can be typed there, or the member dragged to another
  place, which sets the priorities that give that order. A change that
  reorders another group of the device asks first. The device page sets a
  device's groups and priority, and the devices page shows and filters by
  group. The demo fleet pairs devices in groups. A campaign's page shows the
  groups of its members, each member in upgrade order with its status and
  time. Groups held behind a failed member come first, with a button that
  takes that member out of the group. [#789]
- The campaign page has Schedule and pace under the plan, folded each time
  the page opens. The failed devices, the redundancy groups and the devices
  fold too, and only the failed devices start open. Folded, the redundancy
  groups say how many of them are held. [#789]
- The campaign page's Revert to plan is now Pause, and its confirmation says
  what a pause does: members that upgrade stop before their install and go
  on when the campaign runs again. A campaign in plan that has run shows as
  paused. Schedule, pace and limits set the campaign's `close-margin` and
  `stagger`. [#823]
- The device page holds the device's settings in one form with one Save,
  and shows its configuration as JSON with the secrets masked. The upgrade
  run of a campaign member, with its stage chain, checks and jobs, has a
  page of its own, opened from the campaign page. [#674] [#850]
- Web UI pages explain their fields in tooltips instead of intro text. A
  page whose read fails shows the error with a Retry button instead of an
  empty page. The schedule editor asks before it discards unsaved changes
  or saves a schedule that is in use. The campaign page no longer shows a
  rate and an ETA, which were measured only from when the page was opened.
  [#850] [#851]
- The web UI's add and import device forms take a username and password,
  instead of writing admin/admin for every device. Import uses one pair for
  all its devices. [#726]
- The web UI's add and import device forms take a private key file, and a
  CLI over SSH box that gives the device the `iosxe-cli` extra adapter, on
  port 22 or the port typed. A device with an address needs a password or a
  key. Import gives the CLI only to the devices with an address. [#823]
- The web UI works on narrow screens and has better contrast and
  accessibility. The campaign page leads with live progress and failures.
  [#679]
- The web UI reads less from the server. Each page reads only the fields
  that it shows, with the RESTCONF `fields` query parameter, and the device
  page no longer reads the device's credentials. The pages that read the
  whole fleet, like the devices page, share one read for 30 s, so a change
  that another client makes can take that long to show.
  [#671] [#687] [#689] [#805] [#807]
- Web UI pages show at once and fill in as their reads arrive, and the
  sidebar marks the page that is loading. On large fleets the pages read
  less: the device page reads only the device's own `device-status` entry,
  a large campaign's page reads its state less often the longer the read
  takes, and adding, importing, removing or scheduling devices updates the
  devices list without reading the whole fleet again. Newly added devices
  show no model or version until the page is loaded again. [#754]
- Fixed the campaign plan timeline drawing a crowded window past its end.
  Its columns grow taller instead. [#761]
- Fixed a tall last column in plan timeline windows whose devices start
  until the window closes. Every start in the window's last few pixels
  went to that column; the starts are now spread over the window's
  columns. [#851]
- The campaign page shows why members wait. Its progress bar splits the
  members that it upgraded from those that were up to date already, and
  the members that wait into held, not answered and waiting, and says what
  holds the held ones: the device or its flotilla being down, a veto of
  another holder, a member of its redundancy groups, or the failure budget.
  Before, up-to-date members counted as succeeded, and every waiting member
  as pending or unknown. The devices table says why each held member waits,
  links the group member that holds it and filters by the reason. The plan
  timeline draws members that are down grey and the other held members
  amber, with a legend of the colours it shows, and leaves out the members
  that already run their target, which are listed above it. The redundancy
  groups take whom each member waits behind from the campaign, and offer to
  take out only the failed members that others wait behind. A `pending`
  member shows as not answered, and the member's page names the attempt it
  has not answered. [#816]
- The campaign page sets the campaign's notification period and failure
  budget, shows how many failures the budget allows and how many there
  are, and when the campaign first ran. [#816]
- The new campaign page shows, for each model, how many of the selected
  devices already run the picked image and how many run a newer release.
  It leaves out the devices that run their image, unless told not to, and
  warns that the campaign would downgrade the newer ones. [#816]
- The new campaign page leaves out only the devices that a campaign has
  acquired, so a device that a complete campaign freed can join a new
  campaign. The campaigns list shows when a campaign was complete, and a
  device's page shows, for a campaign that freed it, when the device was
  done and when it was freed, in place of its planned start. [#878]
- The devices and device pages show whether each device can be reached.
  [#816]
- The redundancy group pages set a group's `failure-policy` next to its
  separation, and the groups list shows it. On a campaign's page, each
  group gives its policies under its name, a member whose rollback failed
  says so, as it holds its groups whatever their policy, and the
  confirmation to take a member out says why the group waits for it.
  [#819]
- fleetmgr and flotilla run Acton's generational garbage collector. Start
  them with `ACTON_GC_MODE=ordinary` for the ordinary collector. [#764]
- Removed the unused `cpe-device` model. The IOS XE device type directory is
  now `dev-iosxe`. [#694]
- `just demo-all` deploys the CEs, starts the top and loads both campaigns.
  [#690]
- `just run` starts the top and its ten flotillas with no devices, images or
  campaigns. [#736]
- `just build` builds fleetmgr and flotilla with `--release`, optimized for
  speed and without debug symbols. [#805]
- The web UI is built with SvelteKit 3, and `just gen-webui` needs Node 22.17
  or newer. [#739] [#745]
- A fleet device can have extra adapters, as a StratoWeave device can: the
  `extra-adapter` list with the type, address, port, credentials and SSH
  settings of each, which the transforms pass to the device on its
  flotilla. The flotillas register the device type `iosxe-cli`, the IOS XE
  CLI adapter, so an IOS XE device can have the CLI beside NETCONF. [#779]
- A fleet device has `upgrade-checks/enabled`, true by default. With false,
  its upgrades go without the pre- and post-checks. [#799]
- The flotilla checks a device's interfaces and OSPF neighbors before and
  after an upgrade, as it checks BGP. The `interfaces` post-check wants every
  interface that was up, line protocol up, before the upgrade to be up
  again, NVI and Virtual-Access interfaces aside, and as many Virtual-Access
  interfaces up. The `ospf` post-check wants the same OSPF neighbors, each in
  the same state. Their pre-checks only record what they read. The checks
  are registered as `bgp`, `interfaces` and `ospf` instead of
  `rfs-device-health`, so a verdict says what each check saw. As before, the
  device is read only while a check runs, and `upgrade-checks` sets the
  waits of all three or turns them off. No adapter reads the interfaces or
  the OSPF neighbors of an IOS XE device without NETCONF, such as 16.8 on a
  C1111, so its pre-checks refuse unless the checks are off. [#821]
- The prepare in the upgrade status of a fleet device, and in the
  `device-status` of a campaign, has `progress`: how far the device's
  transfer is. [#799]
- The upgrade status of a fleet device, and the `device-status` of a
  campaign, have `install`: the device's install job, whose message says
  what the device does. The web UI shows it for each device of a campaign
  and on each member's page, with a bar for the transfer of the prepare.
  [#803]
- `just demo` generates its fleet like `just demo-fleet`: a hundred devices
  of five models, most on 17.15.04, some older and a few already on
  17.18.03a, and a campaign over 80 of them whose windows open within three
  minutes. The other 20 are left to pick for a new campaign. The demo
  images are four families in three releases, each family in its own
  folder, with an empty sparse file for each in `out/images`. `demo.xml`,
  `demo-campaign.xml`, `upgrade.xml`, `just upgrade` and `just
  upgrade-and-watch` are gone. Each demo device names its schedule, and the
  campaign has no default schedule. [#825] [#872]
- A `/fleet/device` has the device's `last-boot` in `state/platform`. [#841]
- A member that is done without a release, and whose upgrade the campaign
  did not see end, is done when its device last booted, when the device
  tells. After a restart of fleetmgr, the next member of its redundancy
  groups then need not wait for a device that has run the target for
  months, and waits the `min-separation` from the boot of one that booted
  a minute ago. When the campaign saw the member's upgrade end in the run,
  the member is done at that end, or at a later boot.
  A member whose device does not tell is done at its answer, as before.
  [#842]
- The web UI shows a device's log on its page and on a campaign's page of
  it, under the checks: newest first, read from its flotilla, filtered by
  level and text, following new messages while Live is on, and older ones a
  page at a time. The log's header shows the level the device logs at,
  which its settings set (`debug/log-level`). The top sends a fleet
  device's log request on to the device's flotilla. [#853]
- A campaign keeps the image of each member that it has let prepare or
  released, and the image's version. An edit that gives such a member
  another image, or that changes or removes the version of its image in the
  image list, fails and changes nothing, and the error names the campaign
  and the members. A pause and a restart of fleetmgr keep this. A campaign
  gives a new attempt only to a member whose attempt failed, as the failure
  budget counts it, and an edit that gives one to any other member fails the
  same way. Before, a new version made a member that was done upgrade again,
  and a new attempt made a member that succeeded read its release again.
  [#876]
- A fleet device with an `extra-adapter` of type `scp` gets its image sent
  from the image folder over SCP. Campaigns write the image's `file` and the
  list's `url-base` into the software intent of each member, as
  `image-path` and `url-base`, and alarm on a missing `url-base` only for
  the members that fetch their image. The top gives its flotillas the image
  folder of its command line. The lab CEs take SCP, and
  `just SCP=1 add-devices` onboards them with the SCP adapter. [#881] [#895]
- The modules of the system specifications of fleetmgr and flotilla, such as
  `fleetmgr.sysspec` and `flotilla.layers.y_0`, are derived modules. The
  entry in `derived_modules` of `fleetmgr/Build.act` names them, with the
  function `spec.derive_modules` of `fleetmgr/src/spec.act` and the YANG
  files below `spec/yang/` as its input files. A build runs the function when
  a YANG file is changed, added or removed. The 33 modules have no file under
  `src/` and are not committed. The generator program of `fleetmgr/spec`,
  `just gen` and the CI steps that ran it and compared its output are removed.
  [#889]
- The web UI build is committed as files in `fleetmgr/webui/build`, and the
  fleetmgr build embeds them with Acton's `embed`, through a derived module
  in `fleetmgr/Build.act`. The generated `webui_assets.act` and
  `gen-embedded-assets.mjs` are gone, and `just gen-webui` only builds the
  UI. [#884]
- A maintenance schedule's `window` list is keyed by a numeric `id` and has
  an optional `description`, so two windows can open at the same time, such
  as a short one on weekdays and a long one on weekends. On a day when two
  windows open at the same time, the longer one counts. A window with a
  `date` opens on that local date only. [#883]
- Freeze dates leave out every window that is open for any part of a frozen
  local day. A schedule has its own `freeze` list, and
  `/maintenance:schedules/freeze` freezes all schedules, each in its own
  `utc-offset`. A campaign without a schedule does not freeze. A freeze with
  a date that does not exist, such as 2026-02-30, freezes every day. [#883]
- The web UI's schedule editor sets a window like a calendar event: its
  start, its end up to six days later, and whether and how it repeats. Freeze
  dates are edited in the schedule editor and, for all schedules, on a new
  Freeze dates page. [#883]
- Fleet Manager stops its flotillas when it exits. Before, they kept running.
  [#880]
- The supervisor starts each flotilla with `admin`/`admin` as its bootstrap
  user, and the top logs in to the flotillas as that user, over NETCONF and
  when it forwards a request for a device log. The `just` recipes start the
  top with the same bootstrap user, so the web UI and the API calls of `just
  demo` log in as `admin`/`admin`. [#882]

### Dependencies

#### Acton
- Requires Acton 0.32.0, for explicit parameter defaults [acton#3211], the
  `Env` services [acton#2768], the write barriers of the generational
  garbage collector [acton#3390], HTTP server bodies as bytes [acton#3403],
  compressed HTTP responses [acton#3404], the raw terminal mode of stdin
  [acton#3419], the `on_listen` callback of HTTP listeners [acton#3418],
  declarative actor construction with automatic startup [acton#3442], the
  effect hierarchy with `pure` below `action` [acton#3471], `embed`
  [acton#3463], derived modules [acton#3467] [acton#3468] and
  `terminate_on_exit` of `env.process` [acton#3450].

#### acton-yang
- gdata is encoded as compact XML and JSON by default, as in the Acton
  stdlib. Pretty output was only meant for developers. [acton-yang#541]
  [#684]
- Removed the YANG parser statement cache and the `yang.compile_with_cache()`
  function. With the recent improvements to Acton RTS and GC that part of the
  pipeline is no longer significant. `~/.cache/ayang` is not used any more.
  [acton-yang#544] [#707]
- `DRoot.module_metadata` entries are `yang.schema.ModuleMetadata` tuples,
  with the module in `name` instead of `module`. The new `submodules` and
  `implemented` fields are for schema discovery APIs. [acton-yang#545] [#714]
- Optional APIs and generated constructors declare explicit defaults.
- Fixed YANG patterns with a `.` or `$` in a character class. The nokia-conf
  module of SR OS 25.10 failed to compile with "Invalid range bound", and
  `[.]` and `[$]` matched any character and the end of the string instead of
  a literal dot and dollar sign. [acton-yang#546] [acton-yang#547] [#729]
- YANG sources are parsed concurrently, which makes compiling large module
  sets faster. Removed `yang.parse_modules()` and `yang.compile_from_stmt()`,
  which were only needed for the statement cache. [acton-yang#550] [#734]
- `yang.schema.DRoot.merge()` merges compiled schema roots into one, like the
  CFS schema and ietf-yang-library that a northbound server serves together.
  It raises `ValueError` when two roots hold the same top-level node or
  different revisions of a module. [acton-yang#548] [#716]
- `take_leaf()` and `take_leaflist()` of the `yang.data.YangData` protocol
  return no `t` type field. gdata keeps a union's value as its Acton type,
  so the field is no longer needed. [acton-yang#553] [#741]
- The `take_container()`, `take_list()`, `take_leaf()` and `take_leaflist()`
  methods of `yang.data.YangData` no longer take the node's adata attribute
  name. The adata generator stores that name in the schema as the new
  `adata_name` of each node, and `yang.data.from_data()` reads it from there
  instead of computing it on every call. [acton-yang#552] [#762]
- `yang.schema.DNode.gname` is the node's `gdata.Id` instead of the name of
  its gdata class, like `Container`, and a `DList` has the `gdata.Id` of each
  key in `key_gnames`. `yang.data.from_data()` uses them instead of creating
  a `gdata.Id` for every node it reads, and the generated adata
  `from_gdata()` methods use `gdata.Id` constants of their module. Fleet
  Manager with 50,000 devices has all of them connected in 22 s instead of
  33 s. [acton-yang#557] [acton-yang#558] [#762] [#790]
- Fixed subscription data callbacks running in the provider's actor.
  `yang.gdata.Dst` and the data callback of `TreeProvider.declare_subscriptions`
  take an action again instead of a proc, so a consumer that passes its actor
  method gets the data in its own actor. A generated `dst()` converts each
  tree in an actor of its own instead of in the provider. [acton-yang#556]
  [#758]
- Fixed XML parser skipping a leaf with an empty tag, like `<k1/>` or
  `<k1></k1>`. Its normalized value is an empty string. This makes it
  possible to use the empty string as a key value too. [acton-yang#554]
  [#744]
- A `root_path` passed to `yang.data.from_data()` can lead to a notification,
  top-level or nested in a container, so a notification payload decodes like
  RPC output. [acton-yang#555] [#751]
- Fixed XML decoding keeping only the first of a container element that
  occurs more than once in the same parent. IOS XE 17.15 periodic yang-push
  updates repeat `<neighbors>` for each BGP neighbor, so a NETCONF
  subscription got only the first neighbor and the fleetmgr BGP post-check
  failed. The occurrences are now read as one container. [acton-yang#560]
  [#802]
- `yang.restconf.resolve_fields()` parses a RESTCONF `fields` value against
  the schema below the target resource, and `select_fields()` narrows data
  to the result. [acton-yang#561] [#805]
- `yang.compile_with_sources()` compiles like `yang.compile()` and also gives
  each source with the name and revision of its module or submodule, as a
  `yang.schema.YangSource`. `DRoot.prschema()` and `DRoot.prdaclass()` take
  their `schema_yang` sources in that form, and the generated `src_yang()`
  functions return them. [acton-yang#562] [#820]
- Fixed subtree filters dropping a list entry when one of its selection
  nodes selected nothing. A fleet device in no campaign has no software
  state on its flotilla, so the top's subscription got nothing and the
  device showed no platform or connection. A content match node that
  matches is now in the output too. [acton-yang#563] [#822]
- Imports Acton library modules from `std`, and the schema code generator
  writes `import std.base64` and `import std.json` into the modules it
  generates. [acton-yang#565] [#833]
- Fixed the compile failing on an augment whose target is inside a
  structure: `tailf:structure`, `sx:structure` or `rc:yang-data`. A
  structure describes a message, not datastore data, and its contents are
  not compiled, so the augment is now skipped. An augment into any other
  extension still fails. ConfD's `tailf-rollback` augments a structure of
  `tailf-yang-patch` like this. [acton-yang#564] [#837]
- Fixed relative leafref paths in an action, an rpc or a notification. The
  action, rpc or notification is the parent of its leaves (RFC 7950 6.4.1),
  but the path left it out, so `..` went one level too far, and in an rpc
  `../a` resolved to a top-level leaf `a`. A path into another action or rpc
  than the one that holds the leafref now fails. [acton-yang#564] [#837]
- A leafref path can have whitespace between two predicates, like
  `acl-set[name=current()/../name] [type=current()/../type]`, as XPath and
  ConfD allow. The path used to end at the whitespace, so it pointed at the
  wrong node. A path with any other trailing input now fails to compile.
  [acton-yang#564] [#837]
- A JSON leaf with the value `null` fails to decode, as RFC 7951 requires.
  [acton-yang#566] [#837]
- The YANG tokenizer no longer copies the rest of the line for every token.
  Parsing the 1115 modules of Cisco XRd 25.3.1 takes 26% less time and
  allocates 76% less. Their full compile is only about 4% faster, because
  many modules are parsed concurrently. [acton-yang#567] [#847] [#860]
- Builds with Acton's new effect hierarchy [acton#3471].
  `yang.adata.ToGdataPrevWrapper` is an actor, so the `update` callback that
  it gives a transform actor is an action. [acton-yang#571] [#875]

#### acton-ssh
- Fixed SSH events being delivered out of the order libssh raises them.
  Under load, pipe streams were reordered and broke NETCONF chunk framing.
  [acton-ssh#15] [#670]
- Fixed a `Client` hanging forever when its `on_hostkey` handler never
  responds. `connect_timeout` also covers the `on_hostkey` decision.
  [acton-ssh#6] [#707]
- `SshPipe` takes `connect_timeout` and `auth_timeout`. Before, it always
  used the `Client` defaults of 10 seconds. [acton-ssh#18] [#707]
- `SshPipe` can request an interactive shell with `shell=True`, instead of a
  subsystem or a command. [acton-ssh#20] [#714]
- Builds with Zig 0.17. [acton-ssh#17] [#670]
- Imports Acton library modules from `std`. [#833]
- Connect failures are reported as `ssh.SshError`, or its subclasses
  `KeyExchangeError`, `HostKeyError` and `AuthenticationError`, instead of
  an `OSError` for everything. An `OSError` is left for failures before the
  server's SSH banner, like a refused TCP connect. `Client.on_connect` gets
  an exception instead of a string. [acton-ssh#21] [#720]
- Stores GC pointers with write barriers, so programs that link it can run
  in Acton's generational GC mode. [acton-ssh#23] [#764]
- `ssh.Server` serves interactive shells when it gets an `on_shell` action,
  which receives the client's terminal as a `PtyRequest`, or `None` when the
  client asked for none. Without `on_shell` the server refuses shells, as
  before. `Channel.change_pty_size()` sends a terminal size change, which a
  `ServerChannel` receives with `on_window_change`. [acton-ssh#24] [#780]
- Fixed writes that queue more than 8 MiB failing their channel, which kept
  a NETCONF message over 8 MiB from going out over an `SshPipe`.
  `max_write_buffer` of `Client` and `Server` defaults to 0, no limit.
  Writes go to libssh in pieces of at most 256 KiB, which also bounds
  libssh's send buffer per connection. [acton-ssh#25] [#788]
- `ssh.ScpPut` and `ssh.ScpGet` copy one file to or from the server over SCP
  on an existing `Client`, without blocking. They run the server's `scp` on
  an exec channel and hold the whole file in memory. [acton-ssh#22] [#818]
- `ssh.ScpPut` reports the bytes of the file sent so far to `on_progress`,
  and `ssh.Channel` the bytes of all its writes to `on_write_progress`.
  [acton-ssh#30] [#888]
- Fixed a busy loop while a channel has writes queued and the peer's window
  is shut. [acton-ssh#22] [#818]
- A failed connect or a dropped connection reports the socket's error, such
  as "connection refused" or "no route to host", instead of "bad file
  descriptor". [acton-ssh#22] [#818]
- Builds with Acton's declarative actor construction and automatic startup
  and its new effect hierarchy [acton#3471]. [acton-ssh#26] [acton-ssh#27]
  [#847] [#875]
- `ssh.AuthRequest` has the client's `remote_address` and `remote_port`, and
  the `auth_check` of `SshPipeListener` gets them before its `respond`
  callback. NETCONF logs the client address of each login. [acton-ssh#31]
  [#897]
- Copies the strings and buffers of libssh messages before its callbacks get
  them, as Acton's C string and bytes constructors borrow the buffer instead
  of copying it [acton#3448]. [#849]

#### acton-lmdb
- Builds with Zig 0.17. [acton-lmdb#6] [#670]
- Builds with Acton's declarative actor construction and automatic startup
  and its new effect hierarchy [acton#3471]. [acton-lmdb#7] [#847] [#875]
- Copies the values of lookups and cursors before the transaction or cursor
  moves on, as Acton's C bytes constructors borrow the buffer instead of
  copying it [acton#3448]. [#849]

#### actmf
- Updated for explicit defaults, for Acton library modules imported from
  `std`, for Acton's new effect hierarchy [acton#3471], and for the changes
  to the `yang.data.YangData` protocol and `yang.schema.DNode.gname` in
  acton-yang. [actmf#76] [actmf#77] [actmf#78] [actmf#79] [actmf#80]
  [actmf#81] [#741] [#762] [#790] [#833] [#875]

#### actsnmp
- New dependency: an SNMP implementation in Acton, with SNMPv1, v2c and v3
  and a MIB compiler that emits YANG (RFC 6643). The SNMP device adapters use
  it. [#701]

#### http-router
- Query parameter names and values are percent-decoded.
  `Context.query()` gives every value of each name as a list, in request
  order, instead of one value, and `query_param()` gives the first. [#805]
- Imports Acton library modules from `std`. [#833]
- The `respond` callback of handlers and middleware takes the body as
  `bytes` instead of `str`, as `http.Server` in Acton does. [acton#3403]
- `Router.use()` takes a middleware as a pure function of the next handler
  instead of a `proc`. [#875]

#### pipe
- `create_actor_pipe_pair()` creates the two ends of an actor pipe in an
  actor body, and `connect_actor_pipe_pair()` connects them in
  `__startup__`. `actor_pipe_pair()` does both. [pipe#2] [#847]

#### actxcrypt
- New dependency: libxcrypt for Acton, which computes crypt(3) password
  hashes. Logins use it to check the hashes in `/users`. [#882]

### Documentation
- The software upgrade reference is rewritten to match the code, and is part
  of the guide. [#697] [#699]
- The guide has a Releases page, which includes this changelog, and a
  Roadmap page. [#800]
- The guide describes how an application derives the modules of its system
  specification: the function of a `derived_modules` entry and the entry in
  `Build.act`, with minisys and fleetmgr as the examples, where it described
  a generator program and `make gen`. It says how a new application gets its
  `device_types.act`, from `device_types_source()`. [#889] [#896]
- The software upgrade reference has tables of the IOS XE image transfers:
  when each one runs, where its progress comes from, how it ends and how it
  fails. [#888]
- The guide has a Users and logins page, on the users in `/users`, the first
  user and how NETCONF and HTTP check logins. [#882]

### Testing & CI
- A live test with the tag `iosxe-transfer` stages a file on a real IOS XE
  device in each way the IOS XE adapter transfers an image: over SCP, with
  xcopy, with copy over the CLI and with the copy RPC. It checks the
  progress that prepare showed and the file on bootflash. The `scp` live
  test reads the transfer list of the SCP adapter while it sends. `just
  transfer-test` runs both on a CE of the fleetmgr lab, and the testing
  guide lists the tags of the tests against real devices. [#891] [#894]
- The fleetmgr lab runs containerlab from its container image,
  `ghcr.io/srl-labs/clab`, where containerlab is not installed. `NODES`
  limits a deploy to some of the nodes, as in
  `just NODES=ce1,image-server start` for `just transfer-test`. [#894]
- Removed the actor pipe restart stress test, which was too slow for CI.
  [#696]
- Fixed the build of the multi-arch `ghcr.io/stratoweave/ncurl:latest` image
  on runners with Docker Engine 29. [#735]
- The notconf tests connect to 127.0.0.1 instead of `localhost`, which macOS
  resolves to IPv6 first, where Docker's published port does not answer.
  [#751]
- Fixed `just system-test` in fleetmgr timing out. It runs each system test
  once. [#747]
- The `gc-check` CI job runs the fleetmgr tests with `acton test --gc-check`
  and the fleetmgr demo for a minute under the GC write-barrier checker.
  [#764]
- `stratoweave.plan_timeline.render()` draws a campaign plan from
  `Controller.layout()` as braille text, the way the Fleet Manager web UI
  draws its plan timeline. Snapshot tests of the controller draw its plans
  with it, so a change to how the controller shares slots between windows
  shows as a changed drawing. [#826]

### Compatibility Notes
- Requires Acton 0.32.0. The first build of a project that depends on the
  library makes the derived modules of the library. [#704] [#714] [#764]
  [#889]
- `stratoweave.build` has no `SysSpec.gen_app`, `CompiledSysSpec.gen_app`,
  `Layer.from_dir`, `DeviceType.from_dir` and
  `apply_schema_transforms_to_dir`. An application that made the modules of
  its system specification with a generator program derives them: the
  function of a `derived_modules` entry in its `Build.act` makes a layer or
  a device type from `yang_files(inputs, dir)` and returns
  `compile().modules()`. `minisys/src/spec.act` is an example. Remove the
  generator program, `make gen` and the modules that the program wrote below
  `src/`, and keep `device_types.act`. Where the program called
  `apply_schema_transforms_to_dir`, the function applies each
  `SchemaTransformChain` to the text of an input file with `matches` and
  `apply`. [#889] [#896]
- An actor body can no longer call a `proc` or wait for another actor's
  reply [acton#3442]. Move such calls into `proc def __startup__()`, like
  `stratoweave.main()` in an application's `main` actor. A transform actor
  that took `dev.tree_provider()` in its body can build
  `swdev.DeviceTreeProvider(dev)` there instead. [#846]
- Transform actors take `update_oper` and `update_dynstate` as
  `action(...)` instead of `proc(...)`. The generated transform code passes
  actions, and Acton no longer accepts `proc` callbacks in an actor's
  parameters [acton#3471]. For the same reason, a handler that gives its
  http-router `respond` callback to another actor must give it an action of
  its own actor that calls `respond`. [#875]
- `adapter_type` and `software_adapter_type` in a `DeviceType` take `?Env`
  instead of `?net.TCPConnectCap`. Adapters in other repositories, like
  sw-adapter-cisco-ios-cli, need the same change. [#702]
- gdata `to_xmlstr()` and `to_yang_jsonstr()` return compact output by
  default. Pass `pretty=True` for indented output. [acton-yang#541] [#684]
- `/restconf-state/capabilities` no longer lists YANG modules. Read them from
  `/ietf-yang-library:modules-state` or `/ietf-yang-library:yang-library`
  instead. [#676] [#716]
- The NETCONF server's `<hello>` lists no module capabilities, only
  `yang-library:1.1`. Clients that take the server's modules from the
  `<hello>` must read them from `/yang-library` or `/modules-state`. [#716]
- The device software state has no `running-release`. Read the release a
  device runs from `state/platform/version`, and in Fleet Manager from the
  `version` of a campaign's `device-status`. Mock devices take the release
  they start on as `mock/platform/version` instead of
  `mock/software/running-release`. [#718]
- An app with its own `device_types.act` must add
  `import stratoweave.platform_probes as swplat` and
  `platform_probes: list[swdev.PlatformProbe] = swplat.PROBES` to it. The
  generated `sysspec.act` reads `platform_probes` from it, and a build does
  not write `device_types.act`. [#712]
- Fleet Manager has no `/fleet/node` and `/fleet/device/shard`. Remove them
  from its configuration. [#713]
- Fleet Manager campaigns take `target-concurrency` and `max-concurrency`
  instead of `target-rate` and `max-rate`. Move configuration that sets the
  old leaves. A campaign that sets neither upgrades 10 devices at once and
  goes up to 50 when its windows or deadline need it. There is no unlimited
  value. [#723] [#730]
- Fleet Manager campaigns take an `image` in each `device` entry instead of
  `target-release` and `image-url`. Add the images to `/images/image`, with
  their `version`, set `/images/url-base`, and name an image for each member.
  [#743]
- The device software intent takes `image-path` and `url-base` instead of
  `image-url`. Split an `image-url` such as
  `http://192.0.2.10/images/x.bin` into the `url-base`
  `http://192.0.2.10/images/` and the `image-path` `x.bin`. The file on the
  device is the last part of `image-path`. [#895]
- One Fleet Manager campaign at most acquires a device. Before you upgrade,
  remove each device that two campaigns name from one of them. Otherwise
  Fleet Manager cannot load its configuration and does not start. [#783]
- Since a NETCONF `<edit-config>` transaction completes before the devices
  have applied their configuration, a device rejecting its configuration is
  no longer reported as an `rpc-error`. The device side is visible per
  device instead: `state/adapter` shows whether it is connected, and the
  inspection API's `/device/<name>/info` and `/device/<name>/log` show its
  queue and what was sent to it. [#792]
- `stratoweave.main()` takes `static_assets` as `dict[str, bytes]`. Embed
  the files of the web UI build with a derived module that calls
  `std.build.derive.embed_files`, as `fleetmgr/Build.act` does. See
  "Embedded static assets" in the HTTP API docs. http-router handlers and
  middleware call `respond` with a `bytes` body: call `.encode()` on a `str`
  body.
- NETCONF and HTTP always ask for a login, and there is no default user.
  Before, NETCONF took `admin`/`admin` unless `netconf.user` and
  `netconf.password` said otherwise, and HTTP asked for no login. Without a
  user in the startup configuration or the database, nobody can log in.
  [#882]
- The settings `netconf.user` and `netconf.password` are gone. Only the users
  in `/users` log in, to NETCONF and to HTTP. Give the first user in a
  startup configuration file or with `auth.bootstrap_user` and
  `auth.bootstrap_password`; see the users and logins reference. A settings
  file or command line with an old name fails at startup, and an old
  environment variable such as `STRATOWEAVE_NETCONF__PASSWORD` has no effect.
  [#882]
- The `netconf.log` lines `NETCONF user authenticated` and `NETCONF
  authentication failed` are now `Login accepted` and `Login refused`, as in
  `http.log`, with the address and port of the client. [#882] [#897]
- Every HTTP client must log in as a user in `/users`, for example with
  `curl -u`. A proxy that serves StratoWeave over plain HTTP must pass the
  `Host` header through, or writes from browsers get 403. Call resync with
  `POST /device/<name>/resync`. The TMF service catalog answers 405 with
  `Allow: GET` to POST, PUT, PATCH and DELETE, instead of 401. [#882]
- Each `window` of a Fleet Manager maintenance schedule needs an `id`, its
  key instead of `at`. Add one to each window in configuration files and in
  requests that write schedules. [#883]

## [26.10] - 2026-10-23

Hello, world! This is the first formal release of StratoWeave, woven from
first principles.

There’s still work ahead before it’s ready for production, but it’s coming
together quickly, and we think it’s ready for people to pick up and try. This
release is an invitation to explore, experiment, and help shape what comes
next. Give it a spin. We’d love to hear what you think.

[26.12]: https://github.com/stratoweave/stratoweave/releases/tag/v26.12
[26.11]: https://github.com/stratoweave/stratoweave/releases/tag/v26.11
[26.10]: https://github.com/stratoweave/stratoweave/releases/tag/v26.10
[#667]: https://github.com/stratoweave/stratoweave/pull/667
[#669]: https://github.com/stratoweave/stratoweave/pull/669
[#670]: https://github.com/stratoweave/stratoweave/pull/670
[#671]: https://github.com/stratoweave/stratoweave/pull/671
[#672]: https://github.com/stratoweave/stratoweave/pull/672
[#674]: https://github.com/stratoweave/stratoweave/pull/674
[#675]: https://github.com/stratoweave/stratoweave/pull/675
[#676]: https://github.com/stratoweave/stratoweave/pull/676
[#677]: https://github.com/stratoweave/stratoweave/pull/677
[#678]: https://github.com/stratoweave/stratoweave/pull/678
[#679]: https://github.com/stratoweave/stratoweave/pull/679
[#680]: https://github.com/stratoweave/stratoweave/pull/680
[#681]: https://github.com/stratoweave/stratoweave/pull/681
[#683]: https://github.com/stratoweave/stratoweave/pull/683
[#684]: https://github.com/stratoweave/stratoweave/pull/684
[#685]: https://github.com/stratoweave/stratoweave/pull/685
[#686]: https://github.com/stratoweave/stratoweave/pull/686
[#687]: https://github.com/stratoweave/stratoweave/pull/687
[#689]: https://github.com/stratoweave/stratoweave/pull/689
[#690]: https://github.com/stratoweave/stratoweave/pull/690
[#691]: https://github.com/stratoweave/stratoweave/pull/691
[#692]: https://github.com/stratoweave/stratoweave/pull/692
[#693]: https://github.com/stratoweave/stratoweave/pull/693
[#694]: https://github.com/stratoweave/stratoweave/pull/694
[#696]: https://github.com/stratoweave/stratoweave/pull/696
[#697]: https://github.com/stratoweave/stratoweave/pull/697
[#698]: https://github.com/stratoweave/stratoweave/pull/698
[#699]: https://github.com/stratoweave/stratoweave/pull/699
[#700]: https://github.com/stratoweave/stratoweave/pull/700
[#701]: https://github.com/stratoweave/stratoweave/pull/701
[#702]: https://github.com/stratoweave/stratoweave/pull/702
[#703]: https://github.com/stratoweave/stratoweave/pull/703
[#704]: https://github.com/stratoweave/stratoweave/pull/704
[#707]: https://github.com/stratoweave/stratoweave/pull/707
[#709]: https://github.com/stratoweave/stratoweave/pull/709
[#712]: https://github.com/stratoweave/stratoweave/pull/712
[#713]: https://github.com/stratoweave/stratoweave/pull/713
[#714]: https://github.com/stratoweave/stratoweave/pull/714
[#716]: https://github.com/stratoweave/stratoweave/pull/716
[#717]: https://github.com/stratoweave/stratoweave/pull/717
[#718]: https://github.com/stratoweave/stratoweave/pull/718
[#719]: https://github.com/stratoweave/stratoweave/pull/719
[#720]: https://github.com/stratoweave/stratoweave/pull/720
[#721]: https://github.com/stratoweave/stratoweave/pull/721
[#722]: https://github.com/stratoweave/stratoweave/pull/722
[#723]: https://github.com/stratoweave/stratoweave/pull/723
[#724]: https://github.com/stratoweave/stratoweave/pull/724
[#725]: https://github.com/stratoweave/stratoweave/pull/725
[#726]: https://github.com/stratoweave/stratoweave/pull/726
[#729]: https://github.com/stratoweave/stratoweave/pull/729
[#730]: https://github.com/stratoweave/stratoweave/pull/730
[#731]: https://github.com/stratoweave/stratoweave/pull/731
[#734]: https://github.com/stratoweave/stratoweave/pull/734
[#735]: https://github.com/stratoweave/stratoweave/pull/735
[#736]: https://github.com/stratoweave/stratoweave/pull/736
[#737]: https://github.com/stratoweave/stratoweave/pull/737
[#739]: https://github.com/stratoweave/stratoweave/pull/739
[#740]: https://github.com/stratoweave/stratoweave/pull/740
[#741]: https://github.com/stratoweave/stratoweave/pull/741
[#742]: https://github.com/stratoweave/stratoweave/pull/742
[#743]: https://github.com/stratoweave/stratoweave/pull/743
[#744]: https://github.com/stratoweave/stratoweave/pull/744
[#745]: https://github.com/stratoweave/stratoweave/pull/745
[#746]: https://github.com/stratoweave/stratoweave/pull/746
[#747]: https://github.com/stratoweave/stratoweave/pull/747
[#748]: https://github.com/stratoweave/stratoweave/pull/748
[#751]: https://github.com/stratoweave/stratoweave/pull/751
[#752]: https://github.com/stratoweave/stratoweave/pull/752
[#753]: https://github.com/stratoweave/stratoweave/pull/753
[#754]: https://github.com/stratoweave/stratoweave/pull/754
[#755]: https://github.com/stratoweave/stratoweave/pull/755
[#756]: https://github.com/stratoweave/stratoweave/pull/756
[#758]: https://github.com/stratoweave/stratoweave/pull/758
[#759]: https://github.com/stratoweave/stratoweave/pull/759
[#761]: https://github.com/stratoweave/stratoweave/pull/761
[#762]: https://github.com/stratoweave/stratoweave/pull/762
[#763]: https://github.com/stratoweave/stratoweave/pull/763
[#764]: https://github.com/stratoweave/stratoweave/pull/764
[#765]: https://github.com/stratoweave/stratoweave/pull/765
[#766]: https://github.com/stratoweave/stratoweave/pull/766
[#770]: https://github.com/stratoweave/stratoweave/pull/770
[#775]: https://github.com/stratoweave/stratoweave/pull/775
[#776]: https://github.com/stratoweave/stratoweave/pull/776
[#777]: https://github.com/stratoweave/stratoweave/pull/777
[#778]: https://github.com/stratoweave/stratoweave/pull/778
[#779]: https://github.com/stratoweave/stratoweave/pull/779
[#780]: https://github.com/stratoweave/stratoweave/pull/780
[#781]: https://github.com/stratoweave/stratoweave/pull/781
[#782]: https://github.com/stratoweave/stratoweave/pull/782
[#783]: https://github.com/stratoweave/stratoweave/pull/783
[#784]: https://github.com/stratoweave/stratoweave/pull/784
[#787]: https://github.com/stratoweave/stratoweave/pull/787
[#788]: https://github.com/stratoweave/stratoweave/pull/788
[#789]: https://github.com/stratoweave/stratoweave/pull/789
[#790]: https://github.com/stratoweave/stratoweave/pull/790
[#791]: https://github.com/stratoweave/stratoweave/pull/791
[#792]: https://github.com/stratoweave/stratoweave/pull/792
[#794]: https://github.com/stratoweave/stratoweave/pull/794
[#795]: https://github.com/stratoweave/stratoweave/pull/795
[#799]: https://github.com/stratoweave/stratoweave/pull/799
[#800]: https://github.com/stratoweave/stratoweave/pull/800
[#802]: https://github.com/stratoweave/stratoweave/pull/802
[#803]: https://github.com/stratoweave/stratoweave/pull/803
[#804]: https://github.com/stratoweave/stratoweave/pull/804
[#805]: https://github.com/stratoweave/stratoweave/pull/805
[#806]: https://github.com/stratoweave/stratoweave/pull/806
[#807]: https://github.com/stratoweave/stratoweave/pull/807
[#811]: https://github.com/stratoweave/stratoweave/pull/811
[#812]: https://github.com/stratoweave/stratoweave/pull/812
[#814]: https://github.com/stratoweave/stratoweave/pull/814
[#815]: https://github.com/stratoweave/stratoweave/pull/815
[#816]: https://github.com/stratoweave/stratoweave/pull/816
[#818]: https://github.com/stratoweave/stratoweave/pull/818
[#819]: https://github.com/stratoweave/stratoweave/pull/819
[#820]: https://github.com/stratoweave/stratoweave/pull/820
[#821]: https://github.com/stratoweave/stratoweave/pull/821
[#822]: https://github.com/stratoweave/stratoweave/pull/822
[#823]: https://github.com/stratoweave/stratoweave/pull/823
[#825]: https://github.com/stratoweave/stratoweave/pull/825
[#826]: https://github.com/stratoweave/stratoweave/pull/826
[#830]: https://github.com/stratoweave/stratoweave/pull/830
[#831]: https://github.com/stratoweave/stratoweave/pull/831
[#832]: https://github.com/stratoweave/stratoweave/pull/832
[#833]: https://github.com/stratoweave/stratoweave/pull/833
[#837]: https://github.com/stratoweave/stratoweave/pull/837
[#838]: https://github.com/stratoweave/stratoweave/pull/838
[#839]: https://github.com/stratoweave/stratoweave/pull/839
[#840]: https://github.com/stratoweave/stratoweave/pull/840
[#841]: https://github.com/stratoweave/stratoweave/pull/841
[#842]: https://github.com/stratoweave/stratoweave/pull/842
[#843]: https://github.com/stratoweave/stratoweave/pull/843
[#846]: https://github.com/stratoweave/stratoweave/pull/846
[#847]: https://github.com/stratoweave/stratoweave/pull/847
[#848]: https://github.com/stratoweave/stratoweave/pull/848
[#849]: https://github.com/stratoweave/stratoweave/pull/849
[#850]: https://github.com/stratoweave/stratoweave/pull/850
[#851]: https://github.com/stratoweave/stratoweave/pull/851
[#853]: https://github.com/stratoweave/stratoweave/pull/853
[#855]: https://github.com/stratoweave/stratoweave/pull/855
[#856]: https://github.com/stratoweave/stratoweave/pull/856
[#857]: https://github.com/stratoweave/stratoweave/pull/857
[#860]: https://github.com/stratoweave/stratoweave/pull/860
[#862]: https://github.com/stratoweave/stratoweave/pull/862
[#865]: https://github.com/stratoweave/stratoweave/pull/865
[#866]: https://github.com/stratoweave/stratoweave/pull/866
[#869]: https://github.com/stratoweave/stratoweave/pull/869
[#870]: https://github.com/stratoweave/stratoweave/pull/870
[#871]: https://github.com/stratoweave/stratoweave/pull/871
[#872]: https://github.com/stratoweave/stratoweave/pull/872
[#874]: https://github.com/stratoweave/stratoweave/pull/874
[#875]: https://github.com/stratoweave/stratoweave/pull/875
[#876]: https://github.com/stratoweave/stratoweave/pull/876
[#877]: https://github.com/stratoweave/stratoweave/pull/877
[#878]: https://github.com/stratoweave/stratoweave/pull/878
[#880]: https://github.com/stratoweave/stratoweave/pull/880
[#881]: https://github.com/stratoweave/stratoweave/pull/881
[#882]: https://github.com/stratoweave/stratoweave/pull/882
[#883]: https://github.com/stratoweave/stratoweave/pull/883
[#884]: https://github.com/stratoweave/stratoweave/pull/884
[#887]: https://github.com/stratoweave/stratoweave/pull/887
[#888]: https://github.com/stratoweave/stratoweave/pull/888
[#889]: https://github.com/stratoweave/stratoweave/pull/889
[#890]: https://github.com/stratoweave/stratoweave/pull/890
[#891]: https://github.com/stratoweave/stratoweave/pull/891
[#893]: https://github.com/stratoweave/stratoweave/pull/893
[#894]: https://github.com/stratoweave/stratoweave/pull/894
[#895]: https://github.com/stratoweave/stratoweave/pull/895
[#896]: https://github.com/stratoweave/stratoweave/pull/896
[#897]: https://github.com/stratoweave/stratoweave/pull/897
[#898]: https://github.com/stratoweave/stratoweave/pull/898
[#899]: https://github.com/stratoweave/stratoweave/pull/899
[#900]: https://github.com/stratoweave/stratoweave/pull/900
[#901]: https://github.com/stratoweave/stratoweave/pull/901
[#903]: https://github.com/stratoweave/stratoweave/pull/903
[#906]: https://github.com/stratoweave/stratoweave/pull/906
[#907]: https://github.com/stratoweave/stratoweave/pull/907
[#909]: https://github.com/stratoweave/stratoweave/pull/909
[#911]: https://github.com/stratoweave/stratoweave/pull/911
[#912]: https://github.com/stratoweave/stratoweave/pull/912
[#913]: https://github.com/stratoweave/stratoweave/pull/913
[#915]: https://github.com/stratoweave/stratoweave/pull/915
[#916]: https://github.com/stratoweave/stratoweave/pull/916
[#928]: https://github.com/stratoweave/stratoweave/pull/928
[#929]: https://github.com/stratoweave/stratoweave/pull/929
[#930]: https://github.com/stratoweave/stratoweave/pull/930
[#931]: https://github.com/stratoweave/stratoweave/pull/931
[#932]: https://github.com/stratoweave/stratoweave/pull/932
[#934]: https://github.com/stratoweave/stratoweave/pull/934
[#935]: https://github.com/stratoweave/stratoweave/pull/935
[#936]: https://github.com/stratoweave/stratoweave/pull/936
[#937]: https://github.com/stratoweave/stratoweave/pull/937
[#938]: https://github.com/stratoweave/stratoweave/pull/938
[#939]: https://github.com/stratoweave/stratoweave/pull/939
[#940]: https://github.com/stratoweave/stratoweave/pull/940
[#941]: https://github.com/stratoweave/stratoweave/pull/941
[#942]: https://github.com/stratoweave/stratoweave/pull/942
[#945]: https://github.com/stratoweave/stratoweave/pull/945
[#946]: https://github.com/stratoweave/stratoweave/pull/946
[#947]: https://github.com/stratoweave/stratoweave/pull/947
[#948]: https://github.com/stratoweave/stratoweave/pull/948
[#949]: https://github.com/stratoweave/stratoweave/pull/949
[#951]: https://github.com/stratoweave/stratoweave/pull/951
[#953]: https://github.com/stratoweave/stratoweave/pull/953
[#955]: https://github.com/stratoweave/stratoweave/pull/955
[#956]: https://github.com/stratoweave/stratoweave/pull/956
[#957]: https://github.com/stratoweave/stratoweave/pull/957
[#958]: https://github.com/stratoweave/stratoweave/pull/958
[#960]: https://github.com/stratoweave/stratoweave/pull/960
[#961]: https://github.com/stratoweave/stratoweave/pull/961
[#962]: https://github.com/stratoweave/stratoweave/pull/962
[#963]: https://github.com/stratoweave/stratoweave/pull/963
[#964]: https://github.com/stratoweave/stratoweave/pull/964
[#965]: https://github.com/stratoweave/stratoweave/pull/965
[#967]: https://github.com/stratoweave/stratoweave/pull/967
[#968]: https://github.com/stratoweave/stratoweave/pull/968
[#970]: https://github.com/stratoweave/stratoweave/pull/970
[#972]: https://github.com/stratoweave/stratoweave/pull/972
[#974]: https://github.com/stratoweave/stratoweave/pull/974
[#975]: https://github.com/stratoweave/stratoweave/pull/975
[#976]: https://github.com/stratoweave/stratoweave/pull/976
[#977]: https://github.com/stratoweave/stratoweave/pull/977
[#978]: https://github.com/stratoweave/stratoweave/pull/978
[#979]: https://github.com/stratoweave/stratoweave/pull/979
[#980]: https://github.com/stratoweave/stratoweave/pull/980
[#981]: https://github.com/stratoweave/stratoweave/pull/981
[#982]: https://github.com/stratoweave/stratoweave/pull/982
[#983]: https://github.com/stratoweave/stratoweave/pull/983
[#984]: https://github.com/stratoweave/stratoweave/pull/984
[#985]: https://github.com/stratoweave/stratoweave/pull/985
[#986]: https://github.com/stratoweave/stratoweave/pull/986
[#987]: https://github.com/stratoweave/stratoweave/pull/987
[#988]: https://github.com/stratoweave/stratoweave/pull/988
[#989]: https://github.com/stratoweave/stratoweave/pull/989
[#990]: https://github.com/stratoweave/stratoweave/pull/990
[#991]: https://github.com/stratoweave/stratoweave/pull/991
[#992]: https://github.com/stratoweave/stratoweave/pull/992
[#993]: https://github.com/stratoweave/stratoweave/pull/993
[#994]: https://github.com/stratoweave/stratoweave/pull/994
[#997]: https://github.com/stratoweave/stratoweave/pull/997
[#998]: https://github.com/stratoweave/stratoweave/pull/998
[#999]: https://github.com/stratoweave/stratoweave/pull/999
[#1000]: https://github.com/stratoweave/stratoweave/pull/1000
[#1002]: https://github.com/stratoweave/stratoweave/pull/1002
[#1003]: https://github.com/stratoweave/stratoweave/pull/1003
[#1005]: https://github.com/stratoweave/stratoweave/pull/1005
[#1006]: https://github.com/stratoweave/stratoweave/pull/1006
[#1009]: https://github.com/stratoweave/stratoweave/pull/1009
[#1010]: https://github.com/stratoweave/stratoweave/pull/1010
[#1011]: https://github.com/stratoweave/stratoweave/pull/1011
[#1012]: https://github.com/stratoweave/stratoweave/pull/1012
[#1013]: https://github.com/stratoweave/stratoweave/pull/1013
[#1015]: https://github.com/stratoweave/stratoweave/pull/1015
[#1018]: https://github.com/stratoweave/stratoweave/pull/1018
[#1019]: https://github.com/stratoweave/stratoweave/pull/1019
[#1020]: https://github.com/stratoweave/stratoweave/pull/1020
[#1022]: https://github.com/stratoweave/stratoweave/pull/1022
[#1024]: https://github.com/stratoweave/stratoweave/pull/1024
[actmf#76]: https://github.com/stratoweave/actmf/pull/76
[actmf#77]: https://github.com/stratoweave/actmf/pull/77
[actmf#78]: https://github.com/stratoweave/actmf/pull/78
[actmf#79]: https://github.com/stratoweave/actmf/pull/79
[actmf#80]: https://github.com/stratoweave/actmf/pull/80
[actmf#81]: https://github.com/stratoweave/actmf/pull/81
[actmf#82]: https://github.com/stratoweave/actmf/pull/82
[actmf#83]: https://github.com/stratoweave/actmf/pull/83
[actmf#87]: https://github.com/stratoweave/actmf/pull/87
[actmf#88]: https://github.com/stratoweave/actmf/pull/88
[actmf#89]: https://github.com/stratoweave/actmf/pull/89
[actmf#90]: https://github.com/stratoweave/actmf/pull/90
[acton#2768]: https://github.com/actonlang/acton/pull/2768
[acton#3211]: https://github.com/actonlang/acton/pull/3211
[acton#3390]: https://github.com/actonlang/acton/pull/3390
[acton#3403]: https://github.com/actonlang/acton/pull/3403
[acton#3404]: https://github.com/actonlang/acton/pull/3404
[acton#3410]: https://github.com/actonlang/acton/pull/3410
[acton#3418]: https://github.com/actonlang/acton/pull/3418
[acton#3419]: https://github.com/actonlang/acton/pull/3419
[acton#3442]: https://github.com/actonlang/acton/pull/3442
[acton#3448]: https://github.com/actonlang/acton/pull/3448
[acton#3449]: https://github.com/actonlang/acton/pull/3449
[acton#3450]: https://github.com/actonlang/acton/pull/3450
[acton#3463]: https://github.com/actonlang/acton/pull/3463
[acton#3467]: https://github.com/actonlang/acton/pull/3467
[acton#3468]: https://github.com/actonlang/acton/pull/3468
[acton#3471]: https://github.com/actonlang/acton/pull/3471
[acton#3495]: https://github.com/actonlang/acton/pull/3495
[acton#3508]: https://github.com/actonlang/acton/pull/3508
[acton#3509]: https://github.com/actonlang/acton/pull/3509
[acton#3510]: https://github.com/actonlang/acton/pull/3510
[acton#3516]: https://github.com/actonlang/acton/pull/3516
[acton#3522]: https://github.com/actonlang/acton/pull/3522
[acton#3589]: https://github.com/actonlang/acton/pull/3589
[acton-lmdb#6]: https://github.com/stratoweave/acton-lmdb/pull/6
[acton-lmdb#7]: https://github.com/stratoweave/acton-lmdb/pull/7
[acton-lmdb#9]: https://github.com/stratoweave/acton-lmdb/pull/9
[acton-ssh#6]: https://github.com/actonlang/acton-ssh/pull/6
[acton-ssh#15]: https://github.com/actonlang/acton-ssh/pull/15
[acton-ssh#17]: https://github.com/actonlang/acton-ssh/pull/17
[acton-ssh#18]: https://github.com/actonlang/acton-ssh/pull/18
[acton-ssh#20]: https://github.com/actonlang/acton-ssh/pull/20
[acton-ssh#21]: https://github.com/actonlang/acton-ssh/pull/21
[acton-ssh#22]: https://github.com/actonlang/acton-ssh/pull/22
[acton-ssh#23]: https://github.com/actonlang/acton-ssh/pull/23
[acton-ssh#24]: https://github.com/actonlang/acton-ssh/pull/24
[acton-ssh#25]: https://github.com/actonlang/acton-ssh/pull/25
[acton-ssh#26]: https://github.com/actonlang/acton-ssh/pull/26
[acton-ssh#27]: https://github.com/actonlang/acton-ssh/pull/27
[acton-ssh#30]: https://github.com/actonlang/acton-ssh/pull/30
[acton-ssh#31]: https://github.com/actonlang/acton-ssh/pull/31
[acton-ssh#32]: https://github.com/actonlang/acton-ssh/pull/32
[acton-ssh#34]: https://github.com/actonlang/acton-ssh/pull/34
[acton-ssh#36]: https://github.com/actonlang/acton-ssh/pull/36
[acton-ssh#37]: https://github.com/actonlang/acton-ssh/pull/37
[acton-ssh#38]: https://github.com/actonlang/acton-ssh/pull/38
[acton-ssh#40]: https://github.com/actonlang/acton-ssh/pull/40
[acton-ssh#44]: https://github.com/actonlang/acton-ssh/pull/44
[acton-yang#541]: https://github.com/stratoweave/acton-yang/pull/541
[acton-yang#544]: https://github.com/stratoweave/acton-yang/pull/544
[acton-yang#545]: https://github.com/stratoweave/acton-yang/pull/545
[acton-yang#546]: https://github.com/stratoweave/acton-yang/pull/546
[acton-yang#547]: https://github.com/stratoweave/acton-yang/pull/547
[acton-yang#548]: https://github.com/stratoweave/acton-yang/pull/548
[acton-yang#550]: https://github.com/stratoweave/acton-yang/pull/550
[acton-yang#552]: https://github.com/stratoweave/acton-yang/pull/552
[acton-yang#553]: https://github.com/stratoweave/acton-yang/pull/553
[acton-yang#554]: https://github.com/stratoweave/acton-yang/pull/554
[acton-yang#555]: https://github.com/stratoweave/acton-yang/pull/555
[acton-yang#556]: https://github.com/stratoweave/acton-yang/pull/556
[acton-yang#557]: https://github.com/stratoweave/acton-yang/pull/557
[acton-yang#558]: https://github.com/stratoweave/acton-yang/pull/558
[acton-yang#560]: https://github.com/stratoweave/acton-yang/pull/560
[acton-yang#561]: https://github.com/stratoweave/acton-yang/pull/561
[acton-yang#562]: https://github.com/stratoweave/acton-yang/pull/562
[acton-yang#563]: https://github.com/stratoweave/acton-yang/pull/563
[acton-yang#564]: https://github.com/stratoweave/acton-yang/pull/564
[acton-yang#565]: https://github.com/stratoweave/acton-yang/pull/565
[acton-yang#566]: https://github.com/stratoweave/acton-yang/pull/566
[acton-yang#567]: https://github.com/stratoweave/acton-yang/pull/567
[acton-yang#571]: https://github.com/stratoweave/acton-yang/pull/571
[acton-yang#574]: https://github.com/stratoweave/acton-yang/pull/574
[acton-yang#575]: https://github.com/stratoweave/acton-yang/pull/575
[acton-yang#578]: https://github.com/stratoweave/acton-yang/pull/578
[acton-yang#583]: https://github.com/stratoweave/acton-yang/pull/583
[acton-yang#584]: https://github.com/stratoweave/acton-yang/pull/584
[acton-yang#585]: https://github.com/stratoweave/acton-yang/pull/585
[acton-yang#586]: https://github.com/stratoweave/acton-yang/pull/586
[acton-yang#588]: https://github.com/stratoweave/acton-yang/pull/588
[actsnmp#10]: https://github.com/stratoweave/actsnmp/pull/10
[actsnmp#13]: https://github.com/stratoweave/actsnmp/pull/13
[pipe#1]: https://github.com/actonlang/pipe/pull/1
[pipe#2]: https://github.com/actonlang/pipe/pull/2
