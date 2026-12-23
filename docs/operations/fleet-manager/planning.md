# How Fleet Manager plans a campaign

Fleet Manager uses maintenance windows, upgrade times, redundancy groups
and concurrency limits to calculate when each device can start. It updates
the timeline as devices report their progress.

## How a campaign reserves devices

Creating a campaign reserves its devices immediately, even in plan mode.
The campaign sets the target version and image URL and places a veto
named `campaign:NAME` on each device. The veto prevents installation
while the device reads its version and reports whether an upgrade is
needed. The same steps apply to devices added during a run.

A device can be in only one campaign at a time. If you add a device to a
second campaign, the change fails with "Cannot merge leaves with different
values at /software/upgrade-campaign". To move a device, remove it from its
campaign first. Then add it to the other campaign in a different change.

## How the plan places the devices

Fleet Manager simulates the run using the expected duration of each
upgrade and the following rules.

- The planner considers the next 730 days of maintenance windows, or
  fewer if the campaign has a deadline. It skips windows that open before
  the [notice period](#notice-period) ends.
- Devices start in name order within a window. Those already
  [promised that window](#promises) have priority.
- To start, the window must have at least the close margin multiplied by
  the slow upgrade time left. With the default margin of 150% and the
  initial IOS XE estimate of 395 seconds, this is 593 seconds.
- A device that does not fit moves to the next window of its own schedule.
- A device already on target counts as done and needs no window.
- Members of the same [redundancy group](groups.md) in this campaign
  upgrade one at a time.

![The fleet-upgrade plan with window times and one square for each device](../../images/fleet-manager/campaign-plan.png)

If no window fits, a [plan alarm](reference.md#plan-alarms) explains why.
The close margin controls starts. An upgrade can finish after the window closes.

## Upgrade times

The initial IOS XE estimate is 395 seconds, including 130 seconds for
image transfer. As upgrades finish, the planner uses the mean duration
of recent upgrades.

For the close margin, the planner uses the 98th percentile of the last
50 upgrades or twice **Max at once**, whichever sample is larger. If the
mean exceeds that percentile, the mean becomes the slow upgrade time.

If a device is overdue by 20% of its expected duration without a report,
the plan allows another full upgrade period.

## Pace

The campaign starts with one device. Each successful upgrade lets three
more devices start, up to **At once**. Failures do not increase the pace.

The campaign can go above **At once** to keep a promised window or meet
a deadline. It then keeps the higher pace for the rest of the run unless
you change the settings. **Max at once** caps that increase. If you enter
a maximum below the target, the target serves as the maximum.

**Stagger** spaces starts by a fraction of the expected upgrade duration
divided by the pace. At 25% of 395 seconds and 10 upgrades at once, the
campaign waits about 10 seconds between starts.

With a deadline, the campaign uses the lowest pace that places all devices
before the deadline. If the campaign cannot do this at **Max at once**, the
plan raises an alarm.

## Promises

When the campaign runs, it reserves each device's planned window. This
reservation is called a **promise**. The campaign prioritizes earlier
promises, even for windows months away.

Before the first run, the plan assumes you start now. Creating a campaign
directly in run mode assigns windows in the order devices answer. To
start in name order, create the plan and wait for the devices to answer
before clicking **Run**.

Changing a promised window can move devices.

- Devices move to the window on their schedule nearest the original start
  that has yet to close. A tie goes to the later window.
- For daily windows, moving the start by less than 12 hours usually
  keeps devices on the same day.
- If you freeze a promised window, devices move to the first window after
  the freeze.
- A device that cannot start in its promised window keeps the promise in
  the plan. Look for the alarm “will miss the window they were promised”.

These rules also apply when you change the schedule's time zone, the
deadline or the notice period.

## Notice period

**Notice (days)** sets the minimum time between the first run and the
opening of an eligible window. Before the first run, the plan measures
notice from now. Pausing or restarting with a database preserves the
original start time.

- A window that opens too early is skipped even if it closes after the
  notice period ends.
- With no schedule, the continuous window opens at the end of the period.
- A member added later uses the campaign's original notice period.
- Extending notice can remove windows from a running campaign. Devices
  already upgrading keep their windows. The others move to eligible windows.

## When the plan changes

In plan mode the timeline updates when you change the campaign, devices,
schedules, groups or images, and when devices report their status. During
a run, upgrades finishing and windows opening or closing also trigger a
new plan.

- A higher **At once** increases the pace. A lower **At once** starts the
  ramp again at the new value.
- A new **Max at once** keeps the pace, but not above the new maximum.
- A device that started its upgrade keeps its window and its slot.

## Image locks

The campaign locks a device's image when it allows preparation or starts
an upgrade. The lock prevents the following changes.

- Assigning a different image to the device. The error is "upgrade-campaign NAME
  keeps the image and the release of DEVICES".
- Changing or clearing the version in the image list.
- Moving or renaming the image file. The error is "upgrade-campaign NAME
  keeps the image file of DEVICES".

Before the lock, you can change the image of a device. The device keeps its
window, and the campaign holds it until it answers the new target. A pause
keeps the lock. With a database, a restart of Fleet Manager also keeps it.
You can change the URL base of the image list at any time.

## Down devices and vetoes

When Fleet Manager loses contact with a device, the campaign holds that
device and can continue with unrelated devices. If the connection returns
in time, the device can still start in its window. A device that disconnects
during an upgrade, for example during reload, keeps its slot. If it remains
down past the expected end, the plan raises an alarm.

A transient transfer error during the window leaves the upgrade **in
progress** at **prepare** while it retries. It does not count against the
failure budget. If too little time remains for another attempt, the
campaign stops before installation and waits for the next window.

Another system, such as a service health check, can also veto an upgrade.
The device shows **vetoed** and its peers in the campaign wait behind it.
A veto cannot interrupt an installation already in progress.

## Pause and run again

Pausing stops upgrades before install and lets those at or past install
finish. The campaign preserves its promises, pace and duration estimates.

When you resume, waiting devices keep their order and use their original
window if it is still open. If it closed, they get the next window of
their schedule. The campaign can increase the pace up to **Max at once**
to keep its promises.

Resuming leaves failures in place. Use [Try again](failures.md#try-again)
to start a new attempt.

## Results

The campaign records the last [final status](reference.md#device-statuses)
of each attempt. A later, nonfinal status leaves that result in place.
Removing a device clears its result in the campaign, but the device
retains its attempt. Adding it back can immediately restore the same
failure, which counts toward the failure budget and can hold its peers.
A new attempt clears the previous result.

## Completion

Only a running campaign can complete. All members must have a result and
no upgrade can still be running. A member held by the failure budget,
missing from the fleet or without a window before the deadline can block
completion. Resolve the cause or remove the member after checking its
impact on the group.

On completion, the campaign records `state/completed`, retains the results
and releases its devices together. A [retry](failures.md#try-again) after
completion reserves the failed device again and reopens the campaign.
If another campaign has reserved the device, the retry is rejected.

Each result keeps the device's model, its version before the upgrade
(`previous-version`) and its version at the end. Upgrades by other
campaigns do not change it.
