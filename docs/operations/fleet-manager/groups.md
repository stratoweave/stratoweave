# Upgrade redundant devices

Put devices that back each other up in a redundancy group so a campaign
upgrades them one at a time.

!!! warning "Keep redundant peers in the same campaign"
    A campaign considers only its own members. A peer outside the campaign
    can be down or upgrading in another campaign without blocking a start.
    Include both peers in the same campaign or coordinate their maintenance
    separately.

## Before you start

- You need the `admin` role. An `operator` and a `viewer` can only read the
  groups.
- [Add the devices](devices.md) to the fleet first.

## How a group works

Within one campaign, the following rules apply to each group.

- The members upgrade in the order of their priority. The lowest priority
  goes first. Members with the same priority go in the order of their names.
- A member starts only after the member before it is done.
- A member does not start while a different member of its group upgrades or
  is down.
- After a member is done, the next member waits for the **Min separation**.
  The wait starts at the end of the upgrade, or at the last boot of the
  device, if the boot is later.

A device can belong to multiple groups. Its priority applies to all of them.

| Setting | Value | What it does |
|---|---|---|
| Separation | spread (default) | The campaign tries to put the members in different windows, as far apart as the windows allow. It does not move a device if a different device then misses its window |
| Separation | pack | Each member starts as soon as the member before it is done and the min separation is over |
| Min separation | 0 (default) | The minimum time between the upgrades of two members, for example `30m` or `2h`. Use it to give the network time to become stable after a reboot |
| On failure | continue (default) | A member that failed or rolled back stops the others only until it is done and up again |
| On failure | hold | If a member failed, the other members wait for an operator |

With either policy, **rollback failed** and **not started** hold the other
members until an operator intervenes. [Verify recovery](failures.md#recover-after-a-failed-rollback)
before retrying or removing the failed member. Removing it also removes
the protection it provided to its peers.

In the [large demo](get-started.md#large-fleet-demo), `hub` uses **pack**,
**continue** and a minimum separation of 60 seconds. `cpe-0005` has
priority 50 and goes first. After it rolls back and the separation time
passes, `cpe-0003` goes next, followed by `cpe-0004`. These last two
devices share priority 100, so their names determine their order.

![The page of the group hub. cpe-0005 has priority 50 and goes first. The policy is pack, with a min separation of 1m, and continue on failure](../../images/fleet-manager/group-hub.png)

## Create a group

1. Open **Redundancy groups**.
2. Click **New group**.
3. Type the **Name**, for example `site-0042`.
4. In **Members**, add two devices or more.
5. Select the **Separation**.
6. Type the **Min separation**, for example `30m`.
7. Select what occurs **On failure**.
8. Click **Create group**.

You can also add a device to a group on the page of the device. Type the
group in **Settings** › **Redundancy** › **Groups**, and click **Save**. If
you type a new group name, the new group gets the default policy.

## Change the order

1. Open **Redundancy groups**.
2. Click the name of the group.
3. In **Members**, type a new **Priority** for a device, and press Enter.
   You can also drag a row to a new position.

If the new priority also changes the order of a different group, click
**Change** in the dialog.

## Watch a group in a campaign

Open **Redundancy groups** on the campaign page and type the name in
**Find group**. Check the order, any “held: behind *device*” messages
and the count marked “not in this campaign”. Compare that count with
the full group in **Inventory** before starting upgrades.

## Delete a group

!!! warning
    When you delete a group, its members can upgrade at the same time.

1. Open the group.
2. Click **Delete**.
3. Click **Delete** in the dialog.
