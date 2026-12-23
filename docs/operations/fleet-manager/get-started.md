# Get started

Run a campaign on mock IOS XE devices, inspect a failed upgrade and
release two devices that are waiting for their peer. Both demos run on
your computer without a lab or real image files.

- **[Quick tutorial](#quick-tutorial)** runs 80 of 100 devices. All three
  windows open within 2½ minutes. Upgrades take about eight seconds each.
- **[Large fleet demo](#large-fleet-demo)** runs 800 of 1000 devices.
  Use it to follow the screenshots and RESTCONF examples. Allow about
  two hours for the Europe window alone.

## Before you start

- Install [Acton](../../introduction/index.md#development-environment) and
  [just](https://github.com/casey/just).
- Use a host with TCP ports 18200–18210 and 12900–12910 free. Allow about
  2 GB of free memory for the large demo.
- Keep the demo ports inaccessible from other hosts. The demo uses
  predictable passwords.

Build Fleet Manager once. Run the remaining commands from `fleetmgr`.

```sh
git clone https://github.com/stratoweave/stratoweave.git
cd stratoweave/fleetmgr
just build
```

## Quick tutorial

### Start the demo

```sh
just demo-fleet 100 8 16 10
```

Leave this terminal running. Open <http://localhost:18200/> and log in
with `admin` as both username and password. To explore the other
[roles](running.md#users-and-roles), log in as `operator` or `viewer`, each
with its username as its password.

### Read the plan

1. Open **Campaigns** and select **fleet-upgrade**.
2. Wait for the devices to report their versions. The status is **planned**.
   Of the 80 members, `cpe-0017` and `cpe-0031` already run the target
   version, 17.18.03a. The mock reports this as `17.18.3a` because IOS XE
   drops leading zeros. The other 78 need an upgrade.
3. Find the three bands on the timeline. The `europe`, `americas` and
   `asia` windows open about 30, 90 and 150 seconds after startup. Each
   stays open for an hour. Each square represents a device at its planned
   start time. Use the arrow keys to move and Enter to open a device.

### Run, pause and continue

1. Click **Run**, check the first start time and confirm **Run**.
   The status changes to **running**. The first upgrade starts when its
   window opens. Successful upgrades let the campaign work up to its target
   of eight at once.
2. Click **Pause** and confirm **Pause**. The status changes to **paused**.
   Upgrades that have reached the install step finish. Earlier ones stop
   before installation.
3. Click **Run** and confirm **Run** to continue. Watch the progress bar
   and the colors of the squares change as devices finish.

### Inspect a failure

Once the Americas window opens, wait for `cpe-0009` to appear in
**Failed or rolled back** and open it. Its pre-check recorded
`GigabitEthernet0/0/1` as up. The post-check found it down after the
reload. Look for **rolled back** and compare the version with the
original 17.15.4.

### Release the held devices

1. Open **Redundancy groups** on the campaign page and find `hub`.
   Its first device, `cpe-0005`, simulated an expired abort timer. The
   mock reverted before the commit, so the subsequent rollback attempt
   failed. The campaign holds `cpe-0003` and `cpe-0004`.
2. Open `cpe-0005` and check its version and log. In this demo the mock
   is back on 17.15.4. On a real device,
   [verify recovery](failures.md#recover-after-a-failed-rollback) before
   releasing its peers.
3. For this exercise, click **Remove from campaign** and confirm **Remove**.
   The campaign can now upgrade the two remaining members one at a time,
   with at least a minute between the end of one upgrade and the next start.

Once the other upgrades finish, expect **complete** with 70 upgraded,
2 already up to date and 7 failed. Removing `cpe-0005` left 79 members.
The failures are intentional. Press Ctrl-C in the demo terminal to stop.

## Large fleet demo

Stop the quick tutorial first. Both demos use the same ports. From
`fleetmgr`, start the larger fleet.

```sh
just demo-big
```

Log in at <http://localhost:18200/> as `admin` with password `admin`.
Open **Campaigns** › **fleet-upgrade**. The 1000 devices span five models
and 35 redundancy groups. The campaign targets 17.18.03a on 800 devices.
The remaining 200 are available for [your own campaign](campaigns.md).
If you are refreshing screenshots, leave `fleet-upgrade` in plan mode.

![The large demo plan with 761 upgrades and 39 devices already on the target version](../../images/fleet-manager/campaign-plan.png)

After all devices report, 39 already run the target version. Of the 761
that need an upgrade, 456 use `europe`, 225 use `americas` and 80 use
`asia`. The screenshot shows one start time. Your window order and the
number of windows can differ.

- Each window lasts four hours. Europe opens about 30 seconds after
  startup. The Americas and Asia windows start at midnight at UTC−05:00
  and UTC+08:00 respectively. Either may already be open.
- Click **Run** and confirm **Run**. Most upgrades take a few minutes.
  The campaign aims for 10 devices at once and can increase to 20.
- Of the 83 campaign members configured to fail, two already run the
  target and skip the upgrade. The table shows examples in Europe.

| Device | Simulated failure | Result |
|---|---|---|
| `cpe-0005` | BGP session missing after reload | rolled back |
| `cpe-0012` | Image transfer failed | failed |
| `cpe-0014` | Abort timer expired before commit | rollback failed |
| `cpe-0032` | Commit failed | rolled back |
| `cpe-0102` | Activation refused | failed |
| `cpe-0112` | Could not add the image | failed |
| `cpe-0291` | OSPF post-check failed | rolled back |
| `cpe-0446` | Interfaces post-check failed | rolled back |
| `cpe-0563` | No established BGP session at pre-check | failed |

Open `cpe-0005` in **Failed or rolled back** and compare its BGP baseline
with the post-check. In this fleet the rollback succeeds. Watch the
[hub group](groups.md#how-a-group-works) continue with `cpe-0003` and
then `cpe-0004` once the separation time has elapsed.

## Stop the demo

Press Ctrl-C in the demo terminal. Restarting either demo regenerates
the configuration. Files you upload to `out/images` remain on disk.

## Next steps

- [Set up a persistent server](running.md) and [add devices](devices.md).
- [Check a production plan](campaigns.md#before-you-run-a-production-campaign)
  and [review recovery procedures](failures.md).
