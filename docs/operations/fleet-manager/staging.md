# Prepare devices ahead

**Prepare ahead** lets a running campaign put images on devices before
their windows open. The install and reload still wait for the window.
In plan mode, the timeline shows proposed copy times only.

## What changes on the device

!!! warning "Review the device before you click Run"
    Preparation can change an IOS XE device outside its maintenance window.
    Save important logs and check its installation state and free space
    before enabling **Prepare ahead**. The same actions can occur inside
    the window when the upgrade prepares the image.

- **Uncommitted release.** If another release is active but uncommitted,
  preparation waits while its auto-abort timer runs. Without a running
  timer, the default is to **commit that release** and continue. To leave
  the decision to an operator, have an admin set `uncommitted-release`
  to `leave` in the device's `software` object under
  [Settings › JSON](devices.md#change-a-device). Preserve the other fields.
  Preparation then fails without changing that release.
- **Storage.** Preparation can remove inactive software. When the image is
  missing and the sizes are known, IOS XE needs room for the image and
  extracted packages. Fleet Manager checks for 2.2 times the image size
  in free space. If space is still short after removing inactive software,
  the CLI adapter can also delete logs and unused `.bin` files.

See the [IOS XE preparation steps](../../reference/software-upgrade.md#prepare)
for the exact file selection and verification rules.

## Before you start

- To change the settings of a campaign, you need the `admin` or the
  `operator` role.
- Check each [image's transfer path](images.md#how-devices-get-the-images)
  and size. Uploading an image records its size for bandwidth estimates.

## How prepare ahead works

The campaign schedules one preparation for each device that needs an
upgrade and has a window. In the window, IOS XE runs preparation again.
It can reuse a [verified image](images.md#image-verification) or transfer
it again if the file is missing, invalid or cannot be checked. The plan
still allows time for the transfer.

The planner reserves time before the window opens by multiplying the
expected transfer time by the close margin. For IOS XE, the initial
estimate is 130 seconds. At the default margin of 150%, the planner
schedules the copy to start at least 195 seconds before the window opens.

Devices in earlier windows copy first. The campaign spreads out transfers
and starts at most 30 copies together. A new device gets the largest gap
between planned copies. Other devices keep their times when a member
joins, leaves, disconnects or answers late. Changing **Prepare ahead**
settings reschedules the waiting devices.

## The bandwidth limit

**Max bandwidth (Mbit/s)** limits how many copies can start together in
one campaign. Fleet Manager estimates each copy's bandwidth from the image
size and expected transfer time. A copy that needs more than the limit
runs alone.

For example, an image of 962 MB needs approximately 59 Mbit/s in 130 seconds.
At the default limit of 1 Gbit/s, approximately 16 copies run at the same
time.

Fleet Manager does not limit the speed of a copy. It uses the limit only to
decide how many copies start. If you do not set a limit, the campaign uses
**Prepare bandwidth (Mbit/s)** on the **Images** page. Each campaign has its
own limit.

## Turn on prepare ahead

1. On the campaign page, open **Schedule, pace and limits**.
2. Select **Prepare ahead**.
3. Select the times when the copies can occur.
4. If necessary, type the **Max bandwidth (Mbit/s)**.
5. Click **Save**.

You can also select **Prepare ahead** when you create the campaign.

![Schedule, pace and limits with Prepare ahead selected. Before the first window is on, Between windows is automatic and During windows is off](../../images/fleet-manager/campaign-settings.png)

| Option | Default | The copies occur |
|---|---|---|
| Before the first window | On | Before the first window of the campaign opens |
| Between windows | Automatic | After the first window opens, between the windows. **Automatic** works as on. The text next to it shows if the plan copies between windows now |
| During windows | Off | While a window of the campaign is open. Each device still copies before its own window |

With **During windows** off, the campaign avoids starting copies during
open windows and reserves time for the longest expected copy before each
window. A transfer that takes longer than expected can still run into a
window.

If **Before the first window** is off, the devices of the first window cannot
copy ahead. The plan shows an alarm for them.

## Watch the copies

1. On the campaign page, click **Prepare** next to the zoom buttons of the
   plan. The button shows only when the campaign has prepare ahead on.
2. Read the bar above the timeline, for example "120 / 456 prepared · 2
   retrying · 1 failed".

Before a window opens, its label shows how many of its devices are ready. In
the timeline, the colors show which devices are ready, which copy now and
which failed. The **Devices** table has the column **Prepare**.

## When a copy fails

If a copy fails for a short-term cause, for example a lost connection, the
status of the copy is **retrying**. The device tries again after one minute,
then after two and four minutes, and then every five minutes. It also tries
again when it connects. It stops when its window opens.

Other failures raise a plan alarm. They do not count against the failure
budget. The upgrade tries preparation again in its window.

To retry before the window, [fix the cause](failures.md#recover-from-a-preparation-failure)
and open the waiting device from the campaign. Click **Prepare again**
and confirm **Prepare again**. Watch for **prepared**.

## What stops the copies

These events stop new copies. A copy that runs continues to the end.

- You pause the campaign.
- You turn off **Prepare ahead**.
- More devices fail than the failure budget allows.
- A window opens in which copies cannot occur.

When the cause stops, the devices that did not copy continue at their planned
times.

Allowing a device to prepare also [locks its image](planning.md#image-locks).
