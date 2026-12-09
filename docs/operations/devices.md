# Device management

StratoWeave keeps managed devices in the intent tree rather than in a separate
out-of-band inventory. The transform layer immediately above the RFS layer owns
that intent: it decides which devices exist, which generated device type each
device uses, how the orchestrator reaches it, and which RFS transforms should
be created for it.

## Build-time: device adapters come from the system spec

Each supported vendor OS version is declared as a separate device type in the
system specification. Every `DeviceType` is made from one specific directory
of YANG modules, and the generated application builds a typed device adapter
for that exact module set. The function that makes the system specification
lists the device types, where `swbuild` is the module `stratoweave.build` and
`yang_files` returns the YANG modules of a directory from the input files of
the function:

```acton
spec = swbuild.SysSpec("sorespo", [
		cfs_layer,
		rfs_layer,
], [
		swbuild.DeviceType("CiscoIosXr_25_3_1", swbuild.yang_files(inputs, "spec/yang/CiscoIosXr_25_3_1")),
		swbuild.DeviceType("CiscoIosXr_25_4_1", swbuild.yang_files(inputs, "spec/yang/CiscoIosXr_25_4_1")),
		swbuild.DeviceType("JuniperCRPD_24_4R1_9", swbuild.yang_files(inputs, "spec/yang/JuniperCRPD_24_4R1_9")),
])

return spec.compile().modules()
```

When a vendor ships a new release with a different set of YANG modules or
revisions, add a new directory and a new `DeviceType` to the list, and
rebuild the application. The build makes the modules of the new device type:
see
[System specification](../developer/system-spec.md#deriving-the-modules-of-the-system).
At runtime, the value written into `device.type` must match one of these
device type names exactly.

## Operations-time: device entries are part of intent

Operators do not create `DeviceMgr` instances directly. Instead, they submit
northbound intent, and the layer above RFS emits two related outputs for each
managed device:

- a `device` entry that selects the generated adapter and supplies connection
	details
- an `rfs` entry that carries the resource-facing service data for that same
	device

In a two-layer system this is the CFS transform. In a three-layer system it
would be the intermediate layer.

## Running configuration

StratoWeave reads the running configuration of a device when it first has
configuration for the device, or at a resync, like
`POST /device/<name>/resync`. From then on it reads it again on every
connect, on every `netconf-config-change` from the device and after a
software upgrade. A device that StratoWeave only reads data from or
subscribes to gets no configuration reads.

## Exposing device inputs on the northbound

If device address, credentials, or adapter selection should be operator
provided, those inputs must exist in the northbound YANG model.

```yang title="spec/yang/cfs/netinfra.yang"
...
	container netinfra {
		list router {
			key name;

			sw:transform sorespo.cfs.Router;

			leaf name {
				type string;
			}
			leaf device-type {
				type string;
			}
			leaf mgmt-address {
				type inet:host;
			}
			leaf device-username {
				type string;
			}
			leaf device-password {
				type string;
			}
		}
	}
```

If your northbound model exposes these leaves, operators can provide them in a
startup XML file or over a northbound API such as NETCONF:

```xml title="SORESPO-style northbound intent"
<netinfra xmlns="...">
	<router>
		<name>pe1</name>
		<device-type>CiscoIosXr_25_3_1</device-type>
		<mgmt-address>192.0.2.10</mgmt-address>
		<device-username>netops</device-username>
		<device-password>netops-password</device-password>
	</router>
</netinfra>
```

In other scenarios, the northbound model may not expose these leaves,
and the transform layer above RFS may instead look up the device type and
credentials from an internal database or a secrets manager. In that case,
the northbound intent would only need to provide e.g. the device name,
and the transform would fill in the rest.

## Creating device and RFS entries in the transform

The transform above RFS creates the device entry and the matching RFS subtree
together. The important pattern is:

```acton title="src/sorespo/cfs.act"
class Router(base.Router):
		def transform(self, i, linked, dynstate):
				o = base.o_root()

				dev = o.device.create(i.name)
				dev.type = i.device_type

				oob = dev.address.create("oob")
				oob.address = i.mgmt_address

				dev.credentials.username = i.device_username
				dev.credentials.password = i.device_password

				rfs = o.rfs.create(i.name)
				rfs.base_config.name = i.name

				return o
```

Here, `o.device.create(i.name)` adds the managed device entry consumed by the
generated device layer. `dev.type` selects one of the build-time device types,
for example `CiscoIosXr_25_3_1`. `o.rfs.create(i.name)` creates the RFS object
bound to that same device.

If credentials should not be operator supplied, keep them out of the
northbound YANG and set the same `dev.credentials` fields from an internal
lookup instead.

## SSH transport parameters

Every SSH-based adapter -- NETCONF over SSH, the IOS XE CLI adapter and the
SCP adapter -- reads
its transport settings from the device's `ssh` container, or from the `ssh`
container of its `extra-adapter` entry. Leave it out and StratoWeave offers
each algorithm that the SSH library supports, except `none`. The library
defaults come first, so a device that has one of them uses it, and a device
that has only older algorithms, such as `ssh-rsa`, also connects. Set it to
narrow or reorder what is offered.

To expose these settings in another model, import `stratoweave-ssh` and use
its `ssh-client-config` grouping inside an `ssh` container:

```yang
import stratoweave-ssh {
  prefix sw-ssh;
}

container ssh {
  uses sw-ssh:ssh-client-config;
}
```

Include `swyang.ssh` in the layer's models when generating the application,
and copy the settings to `dev.ssh` in its transform.

```acton title="src/sorespo/cfs.act"
dev.ssh.cipher = ["aes256-gcm@openssh.com", "aes256-ctr"]
dev.ssh.key_exchange = ["curve25519-sha256"]
dev.ssh.host_key_algorithm = ["ssh-ed25519"]
dev.ssh.minimum_rsa_bits = u64(2048)
```

The algorithm leaf-lists (`cipher`, `mac`, `key-exchange`,
`host-key-algorithm`, `public-key-algorithm`, `compression-algorithm`) are
ordered preference lists, most preferred first. An empty one offers the
algorithms above, and an empty `compression-algorithm` offers the library
defaults. `host-key-algorithm` is what decides which host key type the
device presents. The remaining leaves are `compression-level` (1-9, default 7),
`rekey-after-bytes`, `rekey-after-seconds` and `minimum-rsa-bits`; absent
`rekey-after-bytes` uses the negotiated cipher's RFC 4344 volume limit, and
absent `rekey-after-seconds` disables time-based rekeying.

Changing the `ssh` container reconnects the device. An algorithm name the SSH
library does not support is rejected by the YANG enumeration; anything that
slips past is logged and leaves the device disconnected rather than retrying a
connection that can never come up.

The northbound NETCONF server has its own equivalent settings, configured as
system settings rather than as intent; see [Running StratoWeave](run.md).

## Extra adapters

A device can run more adapters beside the adapter of its device type, for what
that adapter does not have. For example, a C8000V has no verify RPC over
NETCONF, and a CLI adapter can give it. An extra adapter is a device type too,
and the device entry lists it in `extra-adapter`:

```acton title="src/sorespo/cfs.act"
cli = dev.extra_adapter.create("CiscoIosXe_cli")
cli.port = u64(22)
```

Each adapter reports the modules it serves. A module belongs to the first
connected adapter that has it: the adapter of the device type, then the extra
adapters in their order. While no adapter that has it is connected, it belongs
to the first that has it. Oper reads, subscriptions, RPCs and event
notification subscriptions go to the adapters of the modules that their
top-level nodes name, and move when a connection comes or goes. A module that
no adapter has goes to the adapter of the device type, and so does all
configuration.

The IOS XE CLI adapter also reads the BGP neighbors, into `bgp-state-data` of
`Cisco-IOS-XE-bgp-oper`, as NETCONF gives them. A device whose NETCONF does not
start, such as IOS XE 16.8 on a C1111, has them from the CLI; when NETCONF
connects, NETCONF serves them. The CLI adapter realizes a subscription by
reading again at each period, and has no on-change subscriptions.

An extra adapter connects to the address that its `address` leaf names, or to
the first address. It uses its own `port`, or its default port when `port` is
not set: the port of the address is for the adapter of the device type. Its
`credentials` and its `ssh` settings, when set, replace the device's. Two SSH
servers on one device can need different settings. `state/adapter` shows
whether each adapter is connected.

The device manager remembers which adapters have had a connection with their
present address, credentials and SSH settings, and expects those back after
a lost connection, as after a reload: `DeviceMgr.get_expected_adapters()`. An
adapter is no longer expected when it is built again, removed, or its
connection settings change. A software adapter waits longer for an expected
adapter than for one that has never connected; the IOS XE adapter waits 10
minutes instead of 2.

An adapter runs as an extra adapter when it reports its device type with its
modules, `dev.adapter_connected(modules, schema_key, dmc.type)`, and a
lost connection with `dev.adapter_disconnected(dmc.type)`. A report without
the device type is the one of the adapter of the device type.

### SCP adapter

`adapters.scp.ScpAdapter` copies files from the image folder
(`software.image_dir`) to a device over SCP. Its module, `stratoweave-scp`,
has one RPC, `put`, with the file's path in the image folder, `local-file`,
and where the device writes it, `remote-file`, in the form that the device's
SCP server takes: `bootflash:x.bin` on IOS XE, `/harddisk:/x.bin` on IOS XR,
`/var/tmp/x.bin` on Junos. Register it as a device type, and list it in
`extra-adapter`:

```acton title="src/myapp/device_types.act"
"scp": swdev.DeviceType(
    name="scp",
    adapter_type=scp.ScpAdapter,
    src_dnode=scp_data.SRC_DNODE,
    oper_src_dnode=scp_data.SRC_DNODE)
```

The adapter logs in to the SSH server of the device's CLI, port 22 by
default. The NETCONF SSH servers of IOS XE, IOS XR and Junos take no SCP on
port 830: IOS XE answers the `scp` command with a NETCONF hello, IOS XR
refuses it, and Junos runs NETCONF on any channel of that port. IOS XE takes
SCP on port 22 once it has `ip scp server enable`.

Each transfer has an SSH connection of its own, so a transfer does not hold
up the commands of a CLI adapter on the same SSH server. The adapter logs in
once when it gets its configuration and shows as connected when the login
works. It stays connected until a transfer cannot log in. The RPC returns
when the device has written the file. A device that refuses the file, such
as IOS XE for a file system that it does not have, says so only after all
of the file is sent; that error is a `PermanentError`. A connection that
ends the transfer gives a `TransientError`. Transfers of one file at the
same time share one copy of it in memory.

While a `put` sends its file, the `transfer` list of `stratoweave-scp`
(config false, keyed by `remote-file`) has it, with the `size` of the file
and the bytes `sent` so far. The adapter answers a read of the list without
a command to the device, so a software adapter can show the progress of a
transfer on any platform. A byte counts as sent when the SSH connection has
taken it; the device may not have written it yet. How the IOS XE software
adapter picks a transfer and follows it is in
[Image transfer](../reference/software-upgrade.md#image-transfer).

## Device logs

Every device writes its own log file, `devices/<name>.log` in the log
directory; see [Running StratoWeave](run.md#logging). The device logs at the
level of the `log.device.level` setting, unless its `debug/log-level` leaf
sets another level. With `debug/connection` set, the device logs at `trace`
and the file also holds every NETCONF message to and from the device,
configuration data included.

Like the other device settings, both leaves come from the transform that
creates the device entry. To let operators change the level of one device at
run time, expose the leaves in the northbound model and copy them, as the
fleetmgr example does:

```acton title="fleetmgr/src/fleetmgr/cfs.act"
dev.debug.connection = i.debug.connection
dev.debug.log_level = i.debug.log_level
```

A new level applies without a reconnect.

`GET /device/<name>/log-entries` reads the file over HTTP, filtered by level
and text, and follows what the device writes, and
`GET /device/<name>/log-file` sends the whole file; see the
[HTTP inspection API](http-api.md). The Fleet Manager web UI shows the log
on the device page, where the level can be set and the file downloaded.

When an upgrade fails or rolls back, the device writes a debug dump,
`devices/<name>.debug.txt`, with what StratoWeave and the device tell about
it; see [Debug dump](../reference/software-upgrade.md#debug-dump). The
`debug/dump` leaf turns it off for one device.

## RFS models still define the service-specific southbound data

The built-in device list already comes from the StratoWeave RFS schema. Your
project-specific RFS YANG augments that schema with the service-specific nodes
that your RFS transforms need.

```yang title="spec/yang/rfs/sorespo-rfs.yang"
module sorespo-rfs {
	...
	augment "/sw-rfs:rfs" {
		container base-config {
			sw:rfs-transform sorespo.rfs.BaseConfig;

			leaf name {
				type string;
			}
		}
	}
}
```

In other words, the layer above RFS creates both the `device` entry and the
matching `rfs` subtree as part of the same overall intent. The generated device
layer then uses the `device` entry to select the correct per-version adapter
and reconcile the rendered configuration against the target device.

