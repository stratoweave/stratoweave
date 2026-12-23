# Statuses, holds and alarms

Match the labels in the web UI to [RESTCONF](../restconf.md) values.
For recovery procedures, see [Handle failed devices](failures.md).

## Campaign states

| State | RESTCONF `admin-state` | Meaning |
|---|---|---|
| planned | `plan` | The campaign did not run yet. It reads the version of each device, but it does not change the devices |
| running | `run` | The campaign upgrades the devices in their windows |
| paused | `plan` | The campaign ran before, and you paused it. `state/run-since` is set |
| over budget | `run` | More devices failed than the failure budget allows. No more devices start |
| complete | `run` or `plan` | All devices have a result. `state/completed` gives the time. The campaign no longer controls the devices. Another campaign can use them |

## Device statuses

A device is still waiting or working until it reports a final result.
The first four statuses below are temporary. **Upgraded**, **up to date**
and the four failure statuses are final for that attempt.

| Status | RESTCONF `status` | Meaning |
|---|---|---|
| not answered | `pending` | The device did not tell the campaign its version yet |
| unknown | `unknown` | Fleet Manager cannot read the status of the device, for example because the device is not connected |
| waiting | `upgrade-needed` | The device needs the upgrade. It waits for its window |
| in progress | `in-progress` | The device upgrades now |
| upgraded | `succeeded` | The device runs the new version |
| up to date | `up-to-date` | The device ran the new version before the campaign |
| failed | `failed` | Check the stage, reason and running release. A failed post-check without a commit window can leave the target running |
| rolled back | `rolled-back` | Fleet Manager restored the previous version after a post-check or commit problem |
| rollback failed | `failed`, at stage `rollback` | Rollback failed. [Verify the device manually](failures.md#recover-after-a-failed-rollback) |
| not started | `not-started` | An earlier attempt failed its rollback. [Check recovery](failures.md#recover-after-a-failed-rollback) before retrying |

The RESTCONF counter `state/succeeded` includes `up-to-date`. Subtract
`state/up-to-date` to count upgrades performed by this campaign.
`state/failed` includes **failed**, **rolled back**, **rollback failed**
and **not started**. All four count toward the [failure budget](failures.md#failure-budget).

## Upgrade steps

| Step | RESTCONF `stage` | What occurs |
|---|---|---|
| prepare | `prepare` | Stages the image and [checks it when possible](images.md#image-verification) |
| pre-check | `precheck` | The upgrade checks record the baseline of the device |
| install | `install` | The device installs the image and reloads |
| post-check | `postcheck` | The upgrade checks compare the device with its baseline |
| commit | `commit` | Makes an activated, uncommitted release permanent |
| rolling back | `rollback` | Attempts to restore the previous release |

With an [IOS XE commit window](../../reference/software-upgrade.md#what-an-install-does-to-the-device),
a post-check or commit failure can trigger a rollback. Without one,
verify the running release and service before deciding how to recover.

The verdict of a check is `not-run`, `running`, `pass` or `fail`. A
post-check that an operator [skipped](failures.md#skip-a-post-check) has
the verdict `skipped`.

## Prepare ahead states

| State | RESTCONF `prepare/state` | Meaning |
|---|---|---|
| scheduled | none | The copy starts at the time that the plan gives |
| preparing | `running` | The device copies the image now. The page shows the percentage |
| retrying | `retrying` | The copy failed for a short-term cause. The device tries again |
| prepared | `done` | The image is on the device |
| failed | `failed` | The advance copy failed. The upgrade tries preparation again in its window |

See [Prepare devices ahead](staging.md) for retry behavior and timing.

## Progress bar

![fleet-upgrade after its europe window. The progress bar shows 407 upgraded, 39 up to date, 26 failed, 23 rolled back and 305 waiting](../../images/fleet-manager/campaign-run.png)

| Part | Devices |
|---|---|
| upgraded | Upgraded by this campaign |
| up to date | On the new version before the campaign |
| in progress | Currently upgrading |
| failed | Failed, rollback failed or not started |
| rolled back | Rolled back to their old version |
| held | Cannot start now because of a [hold](#hold-reasons) |
| down | Held because Fleet Manager has no connection to them |
| not answered | Did not tell the campaign their version yet |
| waiting | Need the upgrade and wait for their turn |

The parts **up to date**, **rolled back**, **held**, **down** and **not
answered** show only if they have devices. The list of campaigns counts **rolled back** as
**failed**. It also counts **down** and **not answered** as **held**.

## Hold reasons

A held device cannot start now. It waits in its window until the cause stops.
If its window closes, it gets the next window of its schedule. The page of the
device shows the reason after "held:".

| Reason | RESTCONF `held` | How to clear the hold |
|---|---|---|
| not in the fleet | `not-in-fleet` | Add the missing device to the fleet or remove it from the campaign |
| platform not known yet | `no-platform` | Check connectivity and wait for the device to report its operating system |
| no software type for its platform | `no-software-type` | Verify the reported OS and that Fleet Manager supports it |
| device down | `down` | [Restore management connectivity](devices.md#check-the-connection) |
| flotilla-*n* down | `flotilla-down` | [Restore the top's connection to the flotilla](running.md#diagnose-a-disconnected-flotilla) |
| not answered yet | `not-answered` | Wait for the device to report its version |
| vetoed by *holder* | `vetoed` | Resolve the issue with the system holding the veto, such as a service health check |
| behind *device* (failed) | `group-failed` | Check the failed peer and the [group policy](groups.md#how-a-group-works) |
| behind *device* (down) | `group-down` | Restore the peer's connection |
| behind *device* (not answered) | `group-not-answered` | Wait for the peer to report its version |
| behind *device* (vetoed) | `group-vetoed` | Resolve the peer's veto with its holder |
| failure budget reached | `failure-budget` | [Investigate failures](failures.md#failure-budget) and bring the count within budget |

If a device has more than one cause, it shows only the first cause in the
table. In RESTCONF, `held-by` gives the name in the reason, for example the
device or the holder of the veto.

Before a device reports its connection, it can show **platform not known
yet** if its OS is missing, or **not answered yet** if its version is
pending.

## Plan alarms

Click the bell to see the alarms and holds for this campaign. Each alarm
lists the affected count and up to five device names. The bell also shows
each device whose [post-check is failing](failures.md#skip-a-post-check),
with the time until it rolls back.

| Alarm | Cause and what to do |
|---|---|
| *n* device(s) failed, more than the failure budget of *m*: no more devices start | Review [failures and the budget](failures.md#failure-budget) |
| *n* device(s) wait behind a failed redundancy group member | [Check the failed peer](failures.md#held-devices) before releasing the group |
| *n* device(s) are down | Fleet Manager has no connection to the devices |
| *n* device(s) wait while a redundancy group member is down | A member of their group is down |
| *n* device(s) have not answered the campaign's target | The devices did not tell their version. Make sure that they are connected |
| *n* device(s) are held by a veto of another holder | A different system holds the devices |
| *n* device(s) wait behind a redundancy group member that is held by a veto | A member of their group has a veto |
| *n* device(s) wait behind a redundancy group member that has not answered | A member of their group did not tell its version |
| *n* device(s) lost their promised window while held | The window closed while the devices were held. They get the next window |
| *n* device(s) in flight are down past their expected end | The devices did not connect again after their upgrade. Examine the devices |
| *n* device(s) in flight have no status past their expected end | Fleet Manager has no status for the devices after their upgrade. Examine the devices |
| *n* device(s) will miss the window they were promised | The campaign cannot start the devices in their window, also at the maximum pace. Increase **Max at once**, or make the window longer |
| *n* device(s) fit in no window: ... | The windows of the devices are too short for one upgrade and its margin. Make the windows longer, or decrease **Close margin (%)** |
| *n* device(s) wait behind a redundancy group member that starts in no window | A member of their group has no window |
| *n* device(s) cannot start before the deadline | The deadline is too early. Move the deadline, or increase **Max at once** |
| *n* device(s) cannot start in the 730 days ahead | The schedules have too few windows in the next two years |
| *n* device(s) are bound to no schedule | Other devices of the campaign have a schedule, but these devices do not. Bind the devices, or set a default schedule |
| *n* device(s) have no window left in their schedule | The schedule of the devices has no more windows |
| *n* device(s) cannot prepare before their window opens | Prepare ahead cannot copy the image to the devices in time |
| *n* device(s) failed to prepare and copy the image in their window | Advance preparation failed. [Investigate the cause](failures.md#recover-from-a-preparation-failure) before the in-window attempt |
| *n* device(s) are not in the fleet | Add the devices to the fleet, or remove them from the campaign |
| *n* device(s) have no platform yet | The devices did not report their operating system |
| *n* device(s) have no software type for their platform | Fleet Manager cannot upgrade the operating system of the devices |
| image *name* is not in the image list (*n* devices) | Add the image to the image list, or select a different image for the devices |
| image *name* has no version (*n* devices) | Set the version of the image in the image list |
| no url-base in the image list: devices cannot fetch images | Set the [image URL base](images.md#how-devices-get-the-images) |

## Campaign summary

The summary above the plan changes as devices report progress.

| Mode | Text |
|---|---|
| plan | "*placed* of *n* placed in *w* windows, *u* in no window, *d* already done" |
| run, before the first status | "No state reported yet." |
| run, no device upgrades and no window is open | "Next window opens *time*." |
| run, all devices have a result | "No work outstanding: *n* upgraded, *u* already up to date, *f* failed." |
