# Set maintenance windows

Schedules control when upgrades may start. Set recurring windows in the
site's time zone and use freezes to skip holidays and other blackout dates.

## Before you start

- To create, change or delete a schedule or a freeze, you need the `admin` or
  the `operator` role.
- To bind devices to a schedule, you need the `admin` role.

## How schedules work

A schedule has a time zone and one or more windows. A window opens at a local
time and stays open for a duration. It can occur one time, each day, on some
days of the week or on some days of the month.

| Device schedule | Campaign default | Which windows apply |
|---|---|---|
| Assigned | Any | The device's own schedule |
| None | Set | The campaign default |
| None | None, but another member has a schedule | No window. The plan raises an alarm |
| None | None for any member | One continuous window, subject to the [notice period](planning.md#notice-period) and deadline |

!!! note "Check the offset when clocks change"
    Schedules use a fixed UTC offset throughout the year. If the site
    observes daylight saving time, review the offset and upcoming windows
    when the clocks change. The calendar uses your browser's time zone.

## Create a schedule

1. Open **Schedules**.
2. Click **New schedule**.
3. Type a **Name**, for example `europe`. You cannot change the name later.
4. Select the **Time zone**.
5. In **Window 1**, set **Starts** and **Ends**.
6. Select how the window repeats in **Repeat**.
7. To add a window, click **Add window**.
8. Click **Create schedule**.

A new schedule has one window from 22:00 to 02:00, each day. If **Ends** is
before **Starts**, the window ends on the next day. To make a window longer
than one day, select a later day next to **Ends**.

| Option | The window opens |
|---|---|
| Does not repeat | One time, on the date that you set |
| Every day | Each day |
| Every weekday | Monday to Friday |
| Every weekend | Saturday and Sunday |
| Weekly | On the days of the week that you select |
| Monthly | On the dates that you select, for example 1 and 15. Or on a day in a week of the month, for example the second Tuesday |

A monthly window on day 31 does not open in a month with fewer days. To use
the last days of each month, select **Last** and a day of the week.

To limit a window to a period, set **From** and **until**. **Label** is
optional.

## Use the calendar

The calendar updates as you edit the schedule. Drag across an empty part
of a day to add a window, drag a window to move it or drag its edges to
adjust the start or end. Check **Upcoming windows** below the calendar
to confirm the resulting times.

![The americas schedule. Its window is 00:00 to 04:00 at UTC-05:00. The calendar shows the window at 05:00 to 09:00, in the time zone of the browser](../../images/fleet-manager/schedule-editor.png)

## Freeze dates

A freeze excludes **every window that overlaps a frozen date**. For
example, freezing Tuesday excludes both Monday 22:00–Tuesday 02:00 and
Tuesday 22:00–Wednesday 02:00. Neither window opens.

### Freeze one schedule

1. Open the schedule.
2. Under **Freeze dates**, click **Add freeze**.
3. Set **From** and **To**.
4. Click **Save schedule**.
5. If campaigns or devices use the schedule, click **Save** in the dialog.

### Freeze all schedules

1. Open **Schedules**.
2. Click **Freeze dates**.
3. Under **All schedules**, click **Add freeze**.
4. Set **From** and **To**.
5. Click **Save freeze dates**.
6. Click **Save** in the dialog.

A freeze of all schedules uses the time zone of each schedule. It does not
stop a campaign that has no schedule.

## Bind devices to a schedule

1. Open **Devices**.
2. Select the devices.
3. In **Schedule**, select the schedule.
4. Click **Apply**.
5. Click **Bind** in the dialog.

To bind one device, you can also open its page. Select the schedule in
**Settings** › **Schedule**, and click **Save**.

To unbind devices, select **none (campaign default)** in step 3. The devices
then use the default schedule of their campaign.

Set the campaign default in [Schedule, pace and limits](campaigns.md#settings).

## Change a schedule that a campaign uses

1. Open the schedule.
2. Change the windows.
3. Click **Save schedule**.
4. Click **Save** in the dialog. The dialog gives the campaigns and the
   number of devices that use the schedule.

The campaigns that use the schedule then plan again. A running campaign can
start a device as soon as its new window opens.

Before saving, review how the change affects
[windows already promised to devices](planning.md#promises).

## Delete a schedule

!!! warning
    Make sure that no device and no campaign uses the schedule. The devices
    that use a deleted schedule get no window.

1. Open the schedule.
2. Click **Delete**.
3. Click **Delete** in the dialog.
