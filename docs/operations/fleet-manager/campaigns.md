# Run a campaign

A campaign reserves its devices as soon as you create the plan. You can
review the schedule and resolve alarms before starting any upgrades.

## Before you start

- In the web UI, sign in as an `admin` to create a campaign or add devices.
  An `operator` can run, pause and change a campaign, including removing
  devices. See [Users and roles](running.md#users-and-roles).
- [Add the devices](devices.md) and wait for their models and versions.
- [Upload an image](images.md) for each model.
- [Set maintenance windows](schedules.md) for the devices or choose a
  default schedule in the campaign. If neither the campaign nor any
  device has a schedule, upgrades can start at any time.

## Create a campaign

1. Open **Campaigns**.
2. Click **New campaign**.
3. Select the devices. Use the search and the filters to find them, or
   click **Paste names** and paste a list of device names. **Select all**
   selects every device that the filters show. You cannot select the
   devices under **In a campaign**, which a different campaign reserves.
4. Click **Next: images**.
5. Select an image for each model. The wizard preselects a matching
   [default image](images.md#default-images) when available. If no image
   lists a model, click **Add an image**, or click **Leave out** to leave
   out its devices.
6. Check the lines under each model. A line shows a release that the
   devices run, the release that they get and the number of devices. The
   wizard leaves out the lines marked **Already on it** and **Downgrade**.
   Select such a line to include its devices, for example to keep peers
   together in a [redundancy group](groups.md). The campaign counts the
   devices that already run the release as done.
7. Click **Next: configure**.
8. Type a name in **Name**.
9. Set the schedule, pace and limits. They are the fields of
   [Settings](#settings). **Review** shows the upgrades, the devices left
   out and why, and how many devices each schedule has.
10. Click **Create plan**.

![The Choose images step of New campaign. Each model has an image and a line for each release that its devices run](../../images/fleet-manager/new-campaign-images.png)

The campaign opens in plan mode. It reads the version of each device, but it
does not change the devices.

## Check the plan

The plan assumes you start now. Compare the summary with your device
list. For example, “761 of 800 placed in 3 windows, 39 already done”
accounts for every member. A device in no window cannot start.

On the timeline, each band represents a window. Each square marks a
device's planned start. Click the bell next to **planned** to see
[alarms](reference.md#plan-alarms) and the affected devices. Check the
timeline again after [changes to the plan](planning.md#when-the-plan-changes).

## Settings

1. On the campaign page, open **Schedule, pace and limits**.
2. Change the fields.
3. Click **Save**.

Click **Reset** to discard unsaved changes. You can also adjust these
settings during a run.

![Schedule, pace and limits of fleet-upgrade. The pace is 10 at once, with a maximum of 20. Prepare ahead is selected](../../images/fleet-manager/campaign-settings.png)

| Field | Default | What it does |
|---|---|---|
| Default schedule | None | Applies to devices without their own schedule. See [How schedules work](schedules.md#how-schedules-work) for mixed fleets |
| Pace by › At once | 10 | Target number of concurrent upgrades. The campaign starts with one device and increases the [pace](planning.md#pace) after successful upgrades |
| Pace by › Deadline | None | Uses the slowest pace expected to finish by this time. Check for an alarm if the deadline is out of reach |
| Max at once | 50 | Upper limit when a window or deadline requires a faster pace. A value below **At once** counts as **At once** |
| Advanced › Close margin (%) | 150 | Minimum time remaining in a window to start an upgrade. At 150%, allow 1.5 times the [slow upgrade time](planning.md#upgrade-times) |
| Advanced › Stagger (%) | 25 | Spreads simultaneous starts over this percentage of an expected upgrade. Set to 0 to start them together |
| Notice (days) | 0 | Ignores windows that open before the [notice period](planning.md#notice-period) ends. The period starts with the first run |
| Failure budget (%) | None | Stops new upgrades and preparations when failures exceed the [budget](failures.md#failure-budget). A blank field allows unlimited failures |
| Prepare ahead | Off | Allows [preparation](staging.md) before the device's window, including changes to device storage |

## Before you run a production campaign

- [ ] Check that every device is connected and reports the expected model
  and version. Confirm the target image, its [verification method](images.md#image-verification)
  and the transfer path for each model.
- [ ] Save pending configuration changes and back up the configurations.
  Check bootflash space and [what preparation can change](staging.md#what-changes-on-the-device),
  especially if **Prepare ahead** is on.
- [ ] Confirm the [installation mode](../../reference/software-upgrade.md#what-an-install-does-to-the-device)
  and recovery procedure for each platform. Arrange console access if a
  reload could cut off remote management.
- [ ] Check the actual start times, time zones, freezes and time left for
  recovery. Resolve alarms and account for every device without a window.
- [ ] Open **Redundancy groups**. Investigate any peers outside this
  campaign. [Groups](groups.md) only coordinate members in the same campaign.
- [ ] Choose concurrency and failure limits that your network can tolerate.
  For a small pilot, set **At once** and **Max at once** to 1 to run one
  upgrade at a time. Set **Failure budget (%)** to 0 to stop new starts
  after the first failure. Confirm service after the pilot before
  increasing the pace or budget.

## Run

1. Click **Run**.
2. In the dialog, make sure that the start time of the first upgrade is
   correct.
3. Click **Run** in the dialog. The status changes to **running**.

The window controls when an upgrade can **start**. A long upgrade can
continue past closing time. If a device does not start as planned, check
the [hold reason](failures.md#held-devices).

## Pause

1. Click **Pause**.
2. Click **Pause** in the dialog. The status changes to **paused**.

Devices that have reached the install step finish. Earlier upgrades stop
before install. Click **Run** and confirm to continue. If a window closed
during the pause, [check the new start times](planning.md#pause-and-run-again).

## Add devices

1. On the campaign page, click **Add devices**.
2. Select the devices.
3. Click **Next: images**.
4. Select an image for each model.
5. Click **Add *n* devices**.

The filters and the image step are the same as in
[Create a campaign](#create-a-campaign).

## Remove devices

!!! warning
    Removing a member stops an upgrade only before installation begins.
    It can also release [redundant peers](groups.md) immediately.

1. On the campaign page, open **Devices**.
2. Select the devices.
3. Click **Remove from campaign**.
4. Click **Remove** in the dialog.

To remove one device, you can also click **Remove from campaign** on the page
of the device.

A device can be in only one campaign at a time. To move a device to a
different campaign, remove it from its campaign first. You can also wait
until its campaign is complete.

## When a campaign is complete

A running campaign becomes **complete** once every member has a result
and no upgrade is running. It keeps those results and releases the
devices. Another campaign can now reserve them.

Check the summary for failures even after completion. For example, “No
work outstanding: 70 upgraded, 2 already up to date, 7 failed” means seven
members still need investigation. A [held device](failures.md#held-devices)
or a device with no window can keep a campaign open.

## Delete a campaign

!!! warning
    **Delete** removes the campaign, its plan and its results. Save any
    results you need first. Upgrades already at or past install continue.
    Earlier upgrades stop before installation.

1. On the campaign page, click **Delete**.
2. Click **Delete** in the dialog.

To start a campaign again with no results, delete it. Then create it again.
