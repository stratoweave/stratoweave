# SNMP devices

An SNMP device type starts with its MIB modules. The system generator uses
[actsnmp](https://github.com/stratoweave/actsnmp) to resolve the MIBs and translate
them to YANG using [RFC 6643](https://www.rfc-editor.org/rfc/rfc6643.html). ActYang
then generates the same operational data classes and subscription paths used
for other device types.

## Build a device type

Use `DeviceType.from_mib_texts` in the function that makes the system
specification. It takes the name of the device type, the text of the MIB
files and the names of the MIB modules to translate. This example is from
the function `derive_modules` in `minisys/src/spec.act`:

```acton
mibs = []
for name in ["IANAifType-MIB", "IF-MIB", "SNMPv2-MIB"]:
    mibs.append(inputs["spec/mibs/ietf-snmp/" + name].read().decode())
snmp_device = swbuild.DeviceType.from_mib_texts("ietf_snmp", mibs, ["SNMPv2-MIB", "IF-MIB"])
```

`derive_modules` is the function of the `derived_modules` entry in
`minisys/Build.act`. The entry names the three MIB files among its input
files, and `inputs` holds the description of each input file by its path:

```acton
derived_modules = {
    {
        mini.devices.*,
        mini.layers.*,
        mini.sysspec
    }: (
        function=spec.derive_modules,
        inputs=["spec/yang/", "spec/mibs/ietf-snmp/IANAifType-MIB", "spec/mibs/ietf-snmp/IF-MIB", "spec/mibs/ietf-snmp/SNMPv2-MIB"]
    )
}
```

The MIB modules to translate and the MIB modules that they import are looked
up among the texts: `IF-MIB` imports `IANAifType-MIB`, so the function passes
its text too. The base SMI modules and textual conventions are bundled with
actsnmp. Missing modules, MIB errors, and failed translations stop the build.
The function translates the MIBs to YANG in memory and makes Acton code
directly from that translation, so only the source MIBs are committed. To
inspect the translated YANG, read the `SRC_YANG_` strings in the source of
the derived module `ietf_snmp_oper`,
`minisys/out/derived/src/mini/devices/ietf_snmp_oper.act`.

A generator program, which has a `FileCap`, calls
`DeviceType.from_mibs(fc, name, dirs, modules)` instead. Its directory list
is the MIB import search path, and with `yang_dir="out/snmp-yang"` it writes
the translated YANG there.

Alongside the modules `ietf_snmp`, `ietf_snmp_schema` and `ietf_snmp_oper`,
the device type gets the module `ietf_snmp_mib`. It holds the MIB metadata
that the adapter reads by: object OIDs, table index encodings, textual
conventions, and value conversions. It also defines the `adapter` function
that the derived module `mini.sysspec` uses for the device type. YANG and
metadata come from one translation, so their paths agree. An application
imports actsnmp through this module and needs the dependency:

```acton
"snmp": (
    follows="stratoweave.snmp"
),
```

The RFC mapping produces operational (`config false`) nodes. The adapter reads
over SNMPv2c; configuration writes, notifications, on-change subscriptions, and
SNMPv3 credentials are not exposed.

## Subscribe from a transform

Use the generated operational module's paths and a polling period in seconds:

```acton
import mini.devices.ietf_snmp_oper as snmp_oper
import yang.gdata as gdata

iface = snmp_oper.subs.IF_MIB.ifTable.ifEntry.entry(7)
want = {iface.subscribe(
    select=[iface.ifDescr, iface.ifOperStatus, iface.ifHCInOctets, iface.ifHCOutOctets],
    period=1.0,
)}
subs = gdata.SubscriptionManager(dev.tree_provider(), "interface-monitor")
subs.declare({snmp_oper.dst(on_state).deliver(want)})
```

The callback receives the typed tree rooted at the device data root. See
[Subscriptions](subscriptions.md) for destination signatures and subscription
lifetime.

## Reads

A row with a value for every INDEX key is read with GET, so the example above
reads four OIDs. Leading key values narrow the walk of their table, and other
tables are walked column by column in one pass. Scalars use the `.0` OID
suffix. Table indexes are decoded from each instance OID into YANG list keys,
including keys that the agent marks `not-accessible`.

Each poll replaces the previous snapshot, so removed rows disappear. A failed
poll reports an error and keeps the last successful tree. SNMP reads can span
several requests and do not give an atomic snapshot of the device. Equal
subscription declarations share a read, and reads never overlap within one
stream. The adapter waits the requested period after each read completes.
Each request waits 1 second and is retried twice. A table walk stops at
100,000 values and reports an error.

Configure an address, an optional port (default 161), and the SNMPv2c
community in `credentials/password`. The adapter ignores the username; use an
empty string because the shared schema requires it:

```json
{
  "name": "router1",
  "type": "ietf_snmp",
  "address": [{"name": "management", "address": "192.0.2.1"}],
  "credentials": {"username": "", "password": "your-community"}
}
```

Changing the password reconnects the client with the new community.

## Mini example

The mini system's `ietf_snmp` device type uses `SNMPv2-MIB` and `IF-MIB`, vendored
with the imported `IANAifType-MIB` in `minisys/spec/mibs/ietf-snmp`. The translated
model preserves the MIB structure and names: interface rows are at
`IF-MIB/ifTable/ifEntry`, and the `ifXEntry` augmentation adds the 64-bit
counters to those rows. This is a different schema from the `ietf-interfaces`
model of the mini `ietf` device type.

The RFS `snmp-interface` transform subscribes to the interface selected by
`if-index` and publishes `state/descr`, `state/oper-status`, `state/in-octets`
and `state/out-octets`. `period-ms` sets the polling period, and polling
failures set `state/error`.

With `mock/enabled`, the adapter serves the device from an in-process SNMP
agent that starts empty. Tests and scenarios seed it and change it between
polls:

```acton
import snmp.oid as oid
import snmp.values as values

mock = adapter.get_mock_server()!
await async mock.set_bindings([
    values.VarBind(oid.Oid.parse("1.3.6.1.2.1.2.2.1.2.7"), values.OctetString(b"Ethernet7")),
    values.VarBind(oid.Oid.parse("1.3.6.1.2.1.2.2.1.8.7"), values.Integer(1)),
])
await async mock.set_value(oid.Oid.parse("1.3.6.1.2.1.2.2.1.8.7"), values.Integer(2))
```

The suffix `7` becomes the `ifIndex` key, and the numeric status becomes the
YANG enumeration (`1` is `up`). Run the example from the repository root:

```sh
(cd minisys && acton test --module test_mini_snmp)
```
