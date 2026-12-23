# Add devices

Add one device or import a list, then verify the reported model and
version before selecting an image.

## Before you start

- To add, change or remove a device, you need the `admin` role. An
  `operator` and a `viewer` can only read the devices.
- For a real device, gather its management address, username and password
  or private key. The steps below use NETCONF over SSH. On CLI-only
  devices, review the [limits on upgrade checks](failures.md#upgrade-checks).
- For [SCP from Fleet Manager](images.md#how-devices-get-the-images),
  enable `ip scp server enable` on the device.

## Add a device

1. Open **Devices**.
2. Click **Add device**.
3. Type the **Name** of the device. You cannot change the name later.
4. Keep **Type** as `iosxe`.
5. In **Management address**, type the host name or IP address. Leaving
   this field blank creates a mock device that simulates upgrades locally.
6. If the NETCONF port is not 830, type the **NETCONF port**.
7. Type the **Username**.
8. Type the **Password**, or click **Choose file…** in **Private key**.
9. Under **Over SSH**, select the connections that the device has.
10. Click **Add device**.

![The Add device form with the values for edge-01. Under it, the device list shows the connection, model, version, schedule and groups of each device](../../images/fleet-manager/devices-add.png)

The connections under **Over SSH** use port 22 by default.

| Box | Default | What it does |
|---|---|---|
| SCP | Selected | Fleet Manager sends the images to the device over SCP. The device then needs no image server |
| IOS XE CLI | Clear | Fleet Manager uses the CLI of the device for the install steps, the secrets check and the debug dump. Without it, the install steps use NETCONF |

## Import devices

1. Open **Devices**.
2. Click **Import**.
3. In **Username**, type the user name for all devices.
4. Type the **Password**, or click **Choose file…** in **Private key**.
5. Under **Over SSH**, select the connections that the devices have.
6. In **Devices, one per line**, paste one line for each device.
7. Click **Import**.

Each line has the name, the address and the port of a device, with a comma
between them. The port is optional. All the devices get the type in **Type
for all imported devices**, by default `iosxe`.

```text
# Branch office devices
edge-0101,192.0.2.11
edge-0102,192.0.2.12,8300
```

- It ignores empty lines and lines that start with `#`.
- It does not change a device that is already in the fleet. It skips the
  line and counts it.
- A line with no address adds a mock device.
- If a line has an error, the import does not start. The message shows the
  first five errors.

To give the devices different user names, import each group of devices
separately.

## Check the connection

After you add a device, Fleet Manager connects to it. The **Devices** page
then shows the model, the version and the serial number of the device. The
dot next to the name shows the connection.

| Dot | Connection | Meaning |
|---|---|---|
| Green | connected | Fleet Manager is connected to the device |
| Red | device down | Fleet Manager cannot connect to the device. Make sure that the address, the port and the credentials are correct |
| Amber | flotilla down | The top lost contact with the flotilla. [Check the local connection and logs](running.md#diagnose-a-disconnected-flotilla) before restarting |
| Ring | never connected | The device did not connect since Fleet Manager started |

To find devices, type a part of the name, the address, the serial number or
the description in the search box. You can also use `*` and `?`, for example
`edge-01*`. The menus filter by type, model, version, connection, schedule
and redundancy group.

## Change a device

1. On the **Devices** page, click the name of the device.
2. In **Settings**, change the fields.
3. Click **Save**.

| Section | What you set |
|---|---|
| General | The type and a description |
| Addresses | The addresses and ports of the device |
| Credentials | The user name, the password and the keys |
| Extra adapters | The SCP and IOS XE CLI connections |
| File transfer | The VRF the device uses to [fetch images](images.md#how-devices-get-the-images) |
| Software | The protocol of the install steps, in **Install over** |
| Schedule | The [maintenance schedule](schedules.md) |
| Redundancy | The [redundancy groups](groups.md) and priority |
| Upgrade checks | Enable or disable [checks](failures.md#upgrade-checks) and set their wait times |
| Configuration changes | **Approval required** and **Sync check** |
| Logging | The log level of the device, and the debug dump |
| Mock | The settings of a mock device |

Some settings are only in the **JSON** view, for example the interfaces that
the upgrade checks ignore. To open it, click **JSON** at the top of
**Settings**. When you save the JSON view, it replaces all the settings of
the device.

## Remove a device

!!! warning
    Do not remove a device while it upgrades. Fleet Manager disconnects from
    the device. It cannot complete the upgrade or roll it back. Before you
    remove a device that is in a campaign, remove it from the campaign.

1. Open **Devices**.
2. Click **Remove** in the row of the device.
3. Click **Remove** in the dialog.

You can also click **Delete** on the page of the device.

If you remove a device that is still in a campaign, the campaign keeps it.
The campaign cannot upgrade it. It shows the device as held, with the reason
"not in the fleet".
