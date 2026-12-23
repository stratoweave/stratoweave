# Handle failed devices

A **failed** device has a result for this attempt. A [held device](#held-devices)
is waiting and can start automatically when the hold clears. An `operator`
or `admin` can pause a campaign, retry an upgrade or remove a member.

## Find the failed devices

1. Open the campaign and look under **Failed or rolled back**. Select a
   device to see the last step and the reason. You can also open a red
   square on the timeline.
2. Check the [status and stage](reference.md#device-statuses) together.
   For **rollback failed** or **not started**, go straight to
   [recovery after a failed rollback](#recover-after-a-failed-rollback).
3. If other devices could have the same problem, **Pause** the campaign.
   Upgrades already at or past install continue. Check those devices too.

## Examine a failed device

Compare the pre-check baseline with the post-check and the messages in
**Log**. For example, “missing GigabitEthernet0/0/1” means that an interface
recorded as up before installation did not come back up in time.

![The page of cpe-0005 after a rollback. It shows the steps, the pre-check that passed and the post-check that failed](../../images/fleet-manager/member-rolled-back.png)

Click **Download** in **Log** and, if available, **Download debug dump**.
Save the [debug dump](../../reference/software-upgrade.md#debug-dump) before
retrying. A later failure overwrites it. Depending on the failure, it
includes one or two snapshots and the device log. Treat these files as
sensitive operational data.

!!! warning "Verify the running version"
    **Failed** alone does not tell you which version is running. An install
    error ends the attempt without an automatic rollback. A post-check
    failure after an [install without a commit window](../../reference/software-upgrade.md#what-an-install-does-to-the-device)
    can leave the target version running.

## Recover from a preparation failure

### Insufficient bootflash space

1. Find the message `bootflash: has … bytes free, the image and its
   packages need …` in the log. Compare it with `dir bootflash:` on the
   device. Allow for both the image and extracted packages.
2. Check `show version`, `show bootvar` and `show install summary` where
   supported. Preserve files needed to boot or recover the device and
   save logs before any [cleanup](staging.md#what-changes-on-the-device).
3. Free space using the site's maintenance procedure. Verify the new
   free byte count against the log's required count before retrying.

### Image transfer or verification failed

1. Read the transfer error in **Log**. For SCP from Fleet Manager, check
   the file in **Images**, the device's SSH credentials and SCP server.
   For a device fetching its image, check the URL base, relative path,
   server permissions and reachability through the configured VRF.
2. For a verification error, check the source file against the publisher's
   digest, confirm the model and version and review the
   [verification method](images.md#image-verification).
3. If **Prepare** says **retrying**, watch the next automatic attempt.
   For an advance copy that failed, use [Prepare again](staging.md#when-a-copy-fails)
   and confirm **prepared**. For a final **failed** upgrade, use
   [Try again](#try-again) and check that the prepare step passes.

## Skip a post-check

While the post-check of a device runs, you can keep the new version even
if a check does not pass. For example, a BGP peer is down for a reason
that has nothing to do with the upgrade.

When half of the time of a post-check has passed, the web UI warns that it
is failing and counts down to the rollback. The warning is on the page of
the device, in **Devices** of the campaign and behind the bell next to the
campaign status.

1. Open the device from the campaign. Read what each check last saw and
   verify the service yourself.
2. Click **Skip post-check** and confirm. The device commits the new
   version, and the verdict of the post-check is **skipped**.

After a post-check failed, you cannot skip it: the device rolls back. In
RESTCONF, set `skip-postcheck` of the campaign's device to the `attempt`
that runs.

## Recover from a failed post-check

### BGP sessions or prefixes missing

1. Compare the BGP baseline with the last post-check. Identify the
   missing sessions or lower advertised prefix counts. Check the
   running release and whether a rollback completed.
2. On IOS XE, use `show bgp all summary` to check session state. Verify
   advertised routes for the affected peers separately. Check interface
   reachability, peer configuration and the logs around the reload.
3. Restore the expected sessions and prefix counts before retrying.
   If a healthy device consistently needs longer to converge, review
   [post-check timing](#upgrade-checks) and the available commit window.
   After the next attempt, verify both the new version and the service.

## Recover after a failed rollback

A **rollback failed** result means Fleet Manager could not confirm the
return to the previous version. **Not started** can indicate that an
earlier rollback failed.

1. Pause the campaign. Leave peers held and save the log and debug dump.
   Check the device directly, using a console if necessary.
2. Check `show version` and `show bootvar` for the running release and next
   boot. In install mode, check `show install summary` for the committed
   release, any activated but uncommitted release and the auto-abort timer.
3. If the state is unexpected or uncertain, follow the site's IOS XE
   recovery procedure. Resolve any pending activation before starting
   another attempt. [Preparation can commit a different release](staging.md#what-changes-on-the-device).
4. Confirm the intended release will survive a reload, management access
   is stable and routing and interfaces match the baseline. Only then
   retry the device or [remove it from the campaign](campaigns.md#remove-devices).
   Removing it can release its [redundancy group](groups.md#how-a-group-works).

## Upgrade checks

Fleet Manager does these checks on each device before and after the install
step. Each pre-check records a baseline. The post-check then compares the
device with this baseline.

| Check | Pre-check | Post-check |
|---|---|---|
| bgp | Waits until a BGP session is established. If the device has no BGP neighbors, the check passes | As many established sessions and advertised prefixes as before |
| interfaces | Records the interfaces that are up | The same interfaces are up again |
| ospf | Records the OSPF neighbors and their states | The same neighbors are in the same states |
| secrets | Stops an upgrade to a version before 17 if the configuration has a type 9 secret | No post-check |

By default, pre-checks wait up to 45 seconds. A failed pre-check stops
installation. Post-checks wait up to 10 minutes for recovery. The
[commit window](../../reference/software-upgrade.md#upgrade-steps) can shorten
that wait. A failed post-check triggers a rollback attempt when the
installation mode supports it.

An `admin` can change the wait times for a device.

1. Open the device from the campaign page.
2. Click **Device settings**.
3. Under **Upgrade checks**, set **Pre-check wait (s)** and **Post-check
   wait (s)**.
4. Click **Save**.

Checks read fresh data every two seconds by default. While a check is
waiting, its details show the last reading that did not pass.

| Check | Data that the check reads |
|---|---|
| bgp | The BGP neighbors, their state and the number of advertised prefixes, from `Cisco-IOS-XE-bgp-oper` |
| interfaces | The interfaces whose admin status and line protocol are up, from `Cisco-IOS-XE-interfaces-oper` |
| ospf | The OSPF neighbors on each interface and their states, from `Cisco-IOS-XE-ospf-oper` |
| secrets | The types of the user and enable secrets in the running configuration, from the IOS XE CLI |

The interfaces check ignores NVI and individual Virtual-Access interface
names, but the number of active Virtual-Access interfaces must recover.

The secrets check passes without reading secrets when the IOS XE CLI
adapter is absent. Before downgrading to a release before 17, check for
type 9 secrets. Users with these secrets could lose access.

On a CLI-only device, Fleet Manager can read BGP data but cannot read the
interface and OSPF data needed for the pre-checks. Check NETCONF access
and model support first. Clearing **Enabled** under **Upgrade checks**
disables all these checks, including the secrets check. Arrange equivalent
checks before proceeding without them.

### Ignore an interface

An interface can change state between versions for an expected reason,
such as a `Cellular` interface on an LTE module without a SIM card. An
admin can exclude those interfaces from the recovery check.

1. Open the page of the device.
2. In **Settings**, click **JSON**.
3. Add `"upgrade-checks": {"excluded-interface": ["Cellular.*"]}`. If
   `upgrade-checks` is there, add only `excluded-interface` to it.
4. Click **Save**.
5. Click **Save** in the dialog.

Each value is a regular expression for the full name of an interface. The
checks show excluded interfaces in parentheses and skip them when waiting
for recovery.

To turn off only the secrets check, set `secrets-check` to `false` in
`upgrade-checks` in the same way.

## Try again

Correct the cause and verify recovery first. A retry clears the previous
result, which can bring a campaign back within budget and let other devices
start. Pause first if you need to review the plan.

1. Open the affected device from the campaign.
2. Click **Try again** and confirm **Try again**.
3. Check the new attempt and window. If paused, click **Run** and confirm.
   The device reads its version again. It can report **up to date** if
   the target is already running. Otherwise it retries with the same image.
4. Verify the final version and checks. Confirm that any held peers now
   have a suitable window.

The **Try again** button on **Failed or rolled back** retries all eligible
failures, including failed rollbacks. Use it only after checking every
affected device. Pausing and resuming, or removing and re-adding a member,
does not start a new attempt.

## Held devices

Click the bell next to the campaign status, then a reason to filter
**Devices**. The device page also shows the reason. Once the hold clears,
the device can start if its window still has enough time.

- For **device down**, [check the management connection](devices.md#check-the-connection).
  For **flotilla down**, [diagnose the local connection](running.md#diagnose-a-disconnected-flotilla)
  before restarting Fleet Manager.
- For **behind *device***, inspect the named peer and the
  [group's failure policy](groups.md#how-a-group-works). Removing a peer
  changes the protection for the rest of the group.
- For **failure budget reached**, review the failures together before
  changing the budget.

See [Hold reasons](reference.md#hold-reasons) for all causes and RESTCONF values.

## Failure budget

The budget is a percentage of the campaign's **current** membership,
rounded down to whole devices. At 2% of 100 devices, two failures are
allowed and the third stops new upgrades and preparations. At 2% of 99,
the second failure already exceeds the budget. Work in progress continues.

Investigate the failures first. Retrying clears a failure from the count.
Removing a member also changes the size of the budget. If the remaining
risk is acceptable, an operator can adjust **Failure budget (%)** in
[Schedule, pace and limits](campaigns.md#settings). Clearing the field
allows unlimited failures. Setting it to 0 stops new starts after the
first failure.
