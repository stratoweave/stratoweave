# Fleet Manager

Fleet Manager upgrades Cisco IOS XE devices in batches. You choose the
devices, the target image for each model and the maintenance windows.
Fleet Manager plans the upgrades, limits how many run at once and checks
the devices before and after installation.

[Try a short campaign on mock devices](get-started.md) or
[plan your first production campaign](campaigns.md).

<figure markdown="span">
  <video src="../../images/fleet-manager/campaign-run.mp4" poster="../../images/fleet-manager/campaign-run.png" width="1600" height="1420" autoplay loop muted playsinline controls></video>
  <figcaption>The Europe window of an 800-device campaign, shown in time-lapse. Each square represents one device.</figcaption>
</figure>

## How it works

You connect to one server, called the **top**, through the web UI, RESTCONF
or NETCONF. The top plans campaigns and assigns each device to one of ten
local processes called **flotillas**. Each flotilla connects to its devices,
runs their upgrades and reports their status to the top.

| Item | Page | Contents |
|---|---|---|
| [Devices](devices.md) | Inventory › Devices | The address and the login details of each device. Fleet Manager reads the model and the version from the device |
| [Images](images.md) | Software › Images | The image files. Each image has a version and a list of the models that it is for |
| [Schedules](schedules.md) | Maintenance › Schedules | The windows in which upgrades may start |
| [Redundancy groups](groups.md) | Inventory › Redundancy groups | Optional groups of devices that a campaign upgrades one at a time |
| [Campaigns](campaigns.md) | Software › Campaigns | The devices to upgrade, the image for each model, the pace and the failure budget |

```mermaid
flowchart LR
  devices[Devices] --> campaign[Campaign]
  images[Images] --> campaign
  schedules[Schedules] --> campaign
  groups[Redundancy groups] -.-> campaign
  campaign -- Plan --> plan[A window for each device]
  plan -- Run --> upgrades[Upgrades in the windows]
```

## How a campaign works

1. **Plan** reserves the devices, reads their versions and assigns a window
   to each upgrade that fits. Nothing is installed. Review the
   [plan and alarms](campaigns.md#check-the-plan) before you start.
2. **Run** starts upgrades in their windows. If you enable
   [Prepare ahead](staging.md), preparation can begin before a window opens.
3. The campaign starts with one device and increases the pace as upgrades
   succeed. It can exceed the target pace to keep a window or meet a
   deadline, up to the configured maximum.
4. When every device has a result and no upgrade is running, the campaign
   releases its devices for other campaigns. **Complete** can include
   failures.

## How an upgrade works

Open a device in a campaign to follow its progress.

| Step | What Fleet Manager does |
|---|---|
| prepare | [Prepares the image](staging.md#what-changes-on-the-device) on the device |
| pre-check | Records the state of the device, for example its BGP sessions |
| install | Installs the image and reloads the device |
| post-check | Compares the state of the device with the state before the install |
| commit | Makes the new version permanent if the install left it uncommitted |

If a pre-check fails, Fleet Manager stops before installation. If a
post-check or commit fails, recovery depends on how IOS XE installed the
image.

!!! warning "Check whether the device can roll back"
    With a commit window, Fleet Manager attempts to restore the previous
    version. An install that commits during activation or boots an image
    directly has no commit window. A failed post-check can then leave the
    device running the target version. Check the
    [IOS XE installation modes](../../reference/software-upgrade.md#what-an-install-does-to-the-device)
    before the upgrade and [verify the result](failures.md#recover-after-a-failed-rollback)
    before retrying.

## Stop or limit the upgrades

- **Pause** stops each upgrade before its install step. Upgrades that are in
  or after the install step complete. **Run** continues the campaign from the
  point where it stopped.
- The failure budget stops new upgrades when too many devices fail.
- A campaign upgrades members of a [redundancy group](groups.md) one at a
  time. Keep peers in the same campaign so it can coordinate their upgrades.

## Roles

In the web UI, an `admin` creates campaigns and adds devices. An `operator`
can run, pause and change campaigns. A `viewer` can follow their progress.
See [Users and roles](running.md#users-and-roles) for the permissions and
how they apply to API calls.

## Next steps

- [Set up a server](running.md) and [add devices](devices.md).
- [Understand the plan](planning.md) and [check readiness before a run](campaigns.md#before-you-run-a-production-campaign).
- [Diagnose failures and holds](failures.md).
