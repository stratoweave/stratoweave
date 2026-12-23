# Run Fleet Manager

Fleet Manager runs on one Linux host. The top serves the web UI and API.
It starts ten [flotillas](index.md#how-it-works) on the same host to manage
devices.

## Before you start

1. Install [Acton](../../introduction/index.md#development-environment) and
   [just](https://github.com/casey/just). From the root of the StratoWeave
   repository, build both binaries.

    ```sh
    cd fleetmgr
    just build
    ```

2. Stay in `fleetmgr` for the remaining commands, as your own user. Fleet
   Manager starts more programs from `out/bin`, and keeps its database, logs
   and images in this folder. Create the image folder:

    ```sh
    mkdir images
    ```

3. Check that the [ports](#ports) are free. For a persistent NETCONF SSH
   host key and other server settings, see
   [Running StratoWeave](../run.md#run-time-configuration).

## Start Fleet Manager

1. Generate a [password hash](../users.md#passwords) for the
   first administrator. Create `users.xml` in `fleetmgr` and replace
   `$y$j9T$...` with the full hash. The same username must appear under
   both `users` and the `admin` group.

    ```xml title="users.xml"
    <data>
        <users xmlns="http://stratoweave.org/yang/stratoweave-users">
            <user>
                <name>netadmin</name>
                <password>$y$j9T$...</password>
            </user>
        </users>
        <nacm xmlns="urn:ietf:params:xml:ns:yang:ietf-netconf-acm">
            <groups>
                <group>
                    <name>admin</name>
                    <user-name>netadmin</user-name>
                </group>
            </groups>
        </nacm>
    </data>
    ```

2. Start Fleet Manager. The first time, also give `users.xml`, to load the
   first administrator.

    ```sh
    out/bin/fleetmgr --http.port 18200 --netconf.port 12900 \
      --db db --software.image-dir images nacm.xml users.xml
    ```

3. Look for `fleetmgr: all 10 flotillas ready` and the top's listener
   messages. Open <http://localhost:18200/> on the host and log in as
   `netadmin`.
4. Open **Users** to add the other users and assign their roles. Open
   **Images** and confirm that the image folder loads.

For later starts, use the same command without `users.xml`. The files on
the command line apply at every start, so `users.xml` would reset the
password of `netadmin`. Keep `nacm.xml`: a new version of Fleet Manager can
add rules to it. Reserve `--auth.bootstrap-user` for tests. See
[Users and logins](../users.md).

## Ports

| TCP port | Use | Access |
|---|---|---|
| 18200 in this example | Web UI, RESTCONF and image files. Set with `--http.port`, default 80 | Management clients |
| 12900 in this example | NETCONF. Set with `--netconf.port`, default 830 | Management clients |
| 12901–12910 | Internal NETCONF, one fixed port per flotilla | Local host only |
| 18201–18210 | Internal HTTP, one fixed port per flotilla | Local host only |

Changing the top's ports leaves the flotilla ports unchanged.

## The image folder

`--software.image-dir` sets the folder for uploads and SCP transfers.
Relative paths start in Fleet Manager's working directory. If the folder
is missing or unreadable, Fleet Manager logs a warning and the **Images**
page cannot list the files. Check the directory and its permissions before
uploading images.

Devices that fetch their images from a separate server need the same files
at the same relative paths on that server. See
[How devices get the images](images.md#how-devices-get-the-images).

## Keep the configuration

`--db` points to the LMDB directory in this example. The database preserves
configuration, the first run time of each campaign, image locks and saved
results. Without it, only the files supplied on the command line remain
after a restart. Avoid passing campaigns, schedules or devices on every
start because their settings will revert to the values in those files.

After a restart, users must log in again. The campaign rebuilds the plan
for devices that have yet to start and ramps up from one device again.
Review the new windows before relying on times you gave to customers.

The campaign saves failures at intervals of one second per 1000 members,
with a minimum of one second and a maximum of 30 seconds. A failure from
the last two intervals before shutdown can be lost. The campaign can then
release the device again on the same attempt. Check recent failures before
and after a restart.

## Users and roles

`nacm.xml` defines three roles. An admin assigns each user to the
corresponding NACM group on the **Users** page. The table shows what each
group can do in the web UI.

| Role | Permissions |
|---|---|
| `admin` | Manage devices, groups, images, schedules, campaigns and users |
| `operator` | Read devices and groups. Manage schedules. Run, pause and change campaigns, retry upgrades and remove members |
| `viewer` | Read devices, groups, schedules and campaigns |

The web UI requires access to the image list to create a campaign or add
members. Only admins can read that list, because the URL base can contain
a password. Users without a role cannot open the management
pages. The bootstrap user has full access.

![The Users page with the three demo users admin, operator and viewer, and their roles](../../images/fleet-manager/users.png)

## Logs

The top writes to `logs/` by default. Flotilla 3, for example, writes to
`logs/flotilla-3/`. Look for a device's log and its latest
[debug dump](../../reference/software-upgrade.md#debug-dump) by name.

```sh
find logs -name 'edge-01.*'
```

In the web UI, open the device and click **Download** in **Log** to save
a copy. See [Logging](../run.md#logging) for levels and rotation.

### Diagnose a disconnected flotilla

A **flotilla down** hold means the top has lost its NETCONF connection to
the flotilla. Its devices may still be running upgrades.

1. Check the top's `logs/core.log` and the supervisor's console output for
   connection errors or a process exit. For `flotilla-3`, check
   `logs/flotilla-3/core.log` and `logs/flotilla-3/netconf.log`.
2. Check that the flotilla process is running and that the top can reach
   its local NETCONF port. For `flotilla-3` this is 12903. Keep the port
   blocked to external clients.
3. After the connection recovers, confirm that **Devices** shows current
   connection states and the campaign has cleared the hold. Check any
   upgrades that were in progress.
4. If the process exited, correct the cause and plan a Fleet Manager
   restart. Check [what survives a restart](#keep-the-configuration) and
   account for active upgrades first.
