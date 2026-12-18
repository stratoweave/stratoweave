# System specification

In a StratoWeave project, the **system specification** defines how many
layers the system has, their order, and what the schemas is for each layer.

The system specification is written in Acton, in a function of the project.
The function makes a `SysSpec` from the layers and the device types,
compiles it, and returns the source of the Acton modules that are made from
the system specification. `Build.act` names the function in an entry of its
table `derived_modules`, and `acton build` calls it to derive those modules.
The section
[Deriving the modules of the system](#deriving-the-modules-of-the-system)
shows the entry and the whole function.

The Acton examples on this page are from minisys and fleetmgr, two systems
in the StratoWeave repository, and from SORESPO where the text says so. The
YANG examples are from SORESPO.

The system specification definition for minisys looks as follows, where
`swbuild` is the module `stratoweave.build`:
```acton title="minisys/src/spec.act"
spec = swbuild.SysSpec("mini", [
    cfs_layer,
    rfs_layer,
], [
    swbuild.DeviceType("ietf", swbuild.yang_files(inputs, "spec/yang/dev-ietf")),
    snmp_device,
])
```

The resulting system has 3 layers:

1. **Layer 0**: customer-facing service intent
2. **Layer 1**: resource-facing services
3. **Layer 2**: device configuration

SORESPO has a third transform layer, for intermediate service decomposition,
between these two transform layers.

The `#!acton SysSpec` takes 3 arguments:

* The system name
* A list of [transform layers](#transform-layers) in the system, in descending order of abstraction
    * A StratoWeave system must have at least one layer, but can have
    as many as are needed to cleanly separate different levels of abstraction
    in the transform stack.
    * The top-most layer is the **customer-facing service (CFS)** layer, which
    defines the schema that users will interact with over the northbound APIs
    (e.g. NETCONF, RESTCONF, or TMF APIs).
    * The bottom-most layer is the **resource-facing service (RFS)** layer.
    Transforms at this layer are tied to a specific device entry. This
    layer is also responsible for maintaining the list of managed devices.
* A list of [device types](#device-layer-and-device-types) that can appear in the device layer.

## Transform layers
Each layer is an instance of the `#!acton Layer` class.

In minisys, the layer definitions look like this:
```acton title="minisys/src/spec.act"
cfs_layer = swbuild.Layer(swbuild.yang_files(inputs, "spec/yang/cfs"))
cfs_layer.models.extend([swyang.stratoweave, swyang.ietf_inet_types, swyang.images])
rfs_layer = swbuild.Layer(swbuild.yang_files(inputs, "spec/yang/rfs"))
rfs_layer.models.extend([swyang.stratoweave, swyang.rfs, swyang.ssh, swyang.ietf_inet_types, swyang.ietf_yang_types])
```

Each of these layers is built from a directory of YANG models, which define
the schema for that layer. `yang_files(inputs, dir)` returns the text of each
`.yang` file that is directly in the directory `dir`, from the input files
of the entry in `Build.act`. The `models.extend(...)` calls add extra YANG
modules that are shipped with StratoWeave:

* `swyang.stratoweave` includes the core StratoWeave schema and transform
 definitions, such as `sw:transform` and `sw:rfs-transform`.
* `swyang.ietf_inet_types` includes common IETF-defined types.
* `swyang.rfs` includes the StratoWeave-specific RFS schema, that is used in
 the RFS layer.
* `swyang.ssh` provides reusable SSH client types and the `ssh-client-config`
 grouping used by the RFS device model and application inventory models.
* `swyang.ietf_yang_types` supplies the date and time types used by RFS.
* `swyang.images` adds the image list, `/images`: software images by name,
 each with the path of its file in the image folder (`file`, such as
 `iosxe/c8000v-universalk9.17.18.03a.SPA.bin`, the name when absent), OS,
 version, family and hardware models. A family has at most
 one default image. The YANG says so with `must` statements, which are not
 checked yet, so clients keep to the rule. `url-base` says where devices
 fetch the images from: an image's URL is `url-base` followed by its file.
 Add it to the top layer. The
 files themselves go into the image folder (`--software.image-dir`) over
 `/image-file`, where `/image-folder` and `/image-move` keep them in folders.
* `swyang.users` adds the user list, `/users`: the users that log in to the
 NETCONF and HTTP servers; see [Users and logins](../operations/users.md).
 StratoWeave adds it to the top layer of every application itself, so the
 layer definitions need not list it.

SORESPO also adds YANG modules of the `tmf` package to its CFS layer. This is
its call, where `tmf_yang` is the module `tmf.tmf_yang`:
```acton title="src/spec.act"
cfs_layer.models.extend([
    swyang.stratoweave,
    swyang.ietf_inet_types,
    swyang.ietf_yang_types,
    tmf_yang.ietf_yang_tmf_map,
    tmf_yang.swtmf,
    tmf_yang.swtmf640
])
```

* `tmf_yang.ietf_yang_tmf_map` includes the TMF mapping schema, which is used
 to annotate YANG with TMF Service/Resource mapping instructions.
* `tmf_yang.swtmf` and `tmf_yang.swtmf640` define the TMF640 datastore.
 The `service` and `binding` lists use the shared `Tmf640Store` and
 `TmfBinding` transforms in `stratoweave.tmf_store`. These retain the service
 metadata and the mapping from YANG keys to UUIDs in the CFS layer without
 sending configuration to lower layers. Applications can include these
 modules directly.
* `swyang.ietf_yang_types` is in the call because `ietf-l3vpn-svc.yang` of
 SORESPO imports `ietf-yang-types`.

## Device layer and device types
The device layer contains a list of device types that the system can manage.

StratoWeave is designed to support various device types but at present,
SORESPO only contains NETCONF/YANG-based device types. Each YANG-based device
type is built from a directory of YANG models, as `DeviceType("ietf",
yang_files(inputs, "spec/yang/dev-ietf"))` above.

For SNMP devices, `DeviceType.from_mib_texts(...)` resolves the selected MIB
modules among the texts of MIB files, translates them to YANG, and keeps the
metadata needed to read their OIDs. See [SNMP devices](../reference/snmp.md)
for the build and subscription API.

### Schema transforms
Router vendors have made great efforts to model their entire devices with YANG,
every knob and feature is configurable and observable through YANG. As a result,
the full set of YANG models for some of these operating systems are several
hundred megabytes and include tens of thousands of nodes. To have access to
completely typed device models, StratoWeave transpiles the YANG to Acton types.

At present, this means that the full device models are too large to transpile
and subsequently compile in a reasonable time. The current recommendation for
developers is to prune the device models down to a manageable size by only
including the YANG nodes that you require for configuration and telemetry in
your use cases.

Pruning is only one of the schema transforms that can be applied to the device
schema, but it is arguably the most common. Transforms are listed on the device
type and applied to the compiled schema tree in the order given.

This device type of SORESPO has two transforms:

```acton
import stratoweave.device_schema as swds

crpd = swbuild.DeviceType("JuniperCRPD_24_4R1_9", swbuild.yang_files(inputs, "spec/yang/JuniperCRPD_24_4R1_9"),
    transforms=[
        swds.filter_schema(crpd_paths),
        swds.remove_list_user_order(crpd_order_paths),
    ])
```

The available transforms come from `stratoweave.device_schema`:

* `filter_schema(paths)` prunes the tree down to the listed YANG paths. A node
  is kept when its path is listed or when it is an ancestor of a listed path,
  so list keys have to be listed explicitly.
* `remove_list_user_order(paths)` rewrites `ordered-by user` (leaf-)lists to
  `ordered-by system`. JUNOS uses `ordered-by user` in many places where the
  order has no effect on the applied configuration, which otherwise shows up as
  spurious reordering whenever a transform writes the elements in a different
  order.

In SORESPO, all four device types are pruned this way, each with a list of the
YANG paths to retain.
```acton
# Keep only the XR nodes that sorespo actively uses.
xr_paths = [
"/um-hostname-cfg:hostname",
"/um-hostname-cfg:hostname/system-network-name",
"/um-interface-cfg:interfaces",
"/um-interface-cfg:interfaces/interface",
"/um-interface-cfg:interfaces/interface/interface-name",
"/um-interface-cfg:interfaces/interface/description",
"/um-interface-cfg:interfaces/interface/shutdown",
...
```

!!! info "Compiler performance improvements"
    The platform core developers are actively working on improving the
    performance of the YANG transpilation and compilation process. We are
    combining several strategies to achieve this, including generating total
    types during the YANG to Acton transpilation, improving the efficiency of
    the Acton compiler, and support for shipping binary type libraries that
    can be imported directly without needing to compile the device types
    locally.

    The goal of these improvements is to allow for the use of full device
    models without pruning, while still maintaining a fast development
    workflow.

## Defining transforms
For a StratoWeave system to store and act on data at each layer, the system
specification must include transform definitions. Create a transform by
annotating a list or container in any transform layer's YANG with the
`#!yang sw:transform` statement from the StratoWeave YANG extensions.

```yang title="spec/yang/cfs/netinfra.yang" hl_lines="8"
...
container netinfra {
  description "Network infrastructure";
  list router {
    description "Network Infrastructure Router";
    key name;

    sw:transform sorespo.cfs.Router;
    tmf:cfs-service "Router";

    leaf name {
      type string;
    }
...
```

The value of the `sw:transform` annotation should be the import path to a class
containing a `transform()` method. See the [transforms](transforms.md) section
for more details on how to write the transform logic.

### Defining RFS transforms
The lowest transform layer in the system is the RFS layer, StratoWeave expects
this layer to be modeled according to the RFS YANG schema shippped with the
platform.
Augment the `#!yang sw-rfs:rfs` list from that schema to define the RFS layer
transforms for your system.
The RFS transforms also use a special annotation, `#!yang sw:rfs-transform`,
which is a variant of `#!yang sw:transform` that supplies the transform with
device information together with the input data.

```yang title="spec/yang/rfs/sorespo-rfs.yang" hl_lines="11"
module sorespo-rfs {
...
  augment "/sw-rfs:rfs" {
    container base-config {
     sw:rfs-transform sorespo.rfs.BaseConfig;

    leaf role {
      type string;
    }
...
```

### Using YANG augmentation
StratoWeave also supports using YANG augmentations to define transforms on
schema nodes that are defined in other modules. This is especially useful for
applying transforms to standard models that you do not want to edit directly,
such as published IETF modules.

```yang title="spec/yang/cfs/sorespo-ietf-l3vpn-svc.yang" hl_lines="11"
...
augment "/l3vpn-svc:l3vpn-svc/l3vpn-svc:vpn-services/l3vpn-svc:vpn-service" {
  sw:transform sorespo.cfs.L3VpnVpnService;
  tmf:cfs-service "L3VPN VPN Service";
}
...
```

The added benefit of using YANG augmentation for transform definitions on the
YANG modules in the CFS layer is that it allows you to keep the original YANG
module clean of any StratoWeave-specific annotations. This can be desirable when
a northbound NETCONF client downloads the YANG schemas from the system.

## Defining TMF Service/Resource mappings
StratoWeave implements the YANG to TM Forum mapping defined in
[draft-lambrechts-onsen-yang-tmf-mapping-00](https://datatracker.ietf.org/doc/html/draft-lambrechts-onsen-yang-tmf-mapping-00).
To annotate your YANG models with TMF mapping instructions,
import the `ietf-yang-tmf-map` module from the StratoWeave YANG extensions
and use the `tmf:cfs-service` annotation to indicate which CFS service
each YANG node corresponds to.

```yang title="spec/yang/cfs/netinfra.yang" hl_lines="9"
...
container netinfra {
  description "Network infrastructure";
  list router {
    description "Network Infrastructure Router";
    key name;

    sw:transform sorespo.cfs.Router;
    tmf:cfs-service "Router";

    leaf name {
      type string;
    }
...
```

The TMF633 catalog derives a stable UUID from each resource kind and its
module-qualified schema path. The TMF633 server assigns a random UUID to
each service, including any inline supporting services. It also assigns a
UUID to each feature within the service.

## Deriving the modules of the system

The Acton modules that are made from the system specification are
`<app>.sysspec` and the modules below `<app>.layers` and `<app>.devices`.
They are
[derived modules](https://acton.guide/compilation/derived_modules.html):
modules that have no file under `src/`, whose source a function returns
while the build runs. The table `derived_modules` in `Build.act` has an
entry with the names of the modules, the function and its input files. This
is the entry of minisys:

```acton title="minisys/Build.act"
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

* The names to the left of the colon are the modules that the function
  returns. `mini.sysspec` is one module. `mini.layers.*` and
  `mini.devices.*` stand for every module below `mini.layers` and
  `mini.devices`, so a layer or a device type that is added to the system
  specification needs no change of `Build.act`. The project has no `.act`
  file under `src/mini/layers/` and `src/mini/devices/`.
* `function` is the function `derive_modules` in the module `spec` of the
  project, the file `src/spec.act`.
* `inputs` lists the input files of the function, as paths from the project
  root. `spec/yang/` names a directory and stands for the files below it.

`acton build` calls the function of the entry to derive the modules. The
function gets a description of each input file. It generates the Acton
source of each module and returns it by module name:

```acton title="minisys/src/spec.act"
import std.build.derive as derive

import stratoweave.build as swbuild
import stratoweave.swyang as swyang


def derive_modules(inputs: dict[str, derive.InputFile]) -> dict[str, str]:
    """Generate the source of the derived modules of minisys

    Compiles the system specification of minisys from the YANG files below
    spec/yang/ and the three MIB files below spec/mibs/ietf-snmp/, and
    returns the Acton source of each module by module name: mini.sysspec
    and every module below mini.layers and mini.devices. The layers also
    get YANG text of the stratoweave library, from constants of
    stratoweave.swyang.

    acton build calls this function to derive those modules. The entry of
    derived_modules in Build.act names the function and its input files.
    inputs holds each input file by its path from the project root.
    """
    cfs_layer = swbuild.Layer(swbuild.yang_files(inputs, "spec/yang/cfs"))
    cfs_layer.models.extend([swyang.stratoweave, swyang.ietf_inet_types, swyang.images])
    rfs_layer = swbuild.Layer(swbuild.yang_files(inputs, "spec/yang/rfs"))
    rfs_layer.models.extend([swyang.stratoweave, swyang.rfs, swyang.ssh, swyang.ietf_inet_types, swyang.ietf_yang_types])

    mibs = []
    for name in ["IANAifType-MIB", "IF-MIB", "SNMPv2-MIB"]:
        mibs.append(inputs["spec/mibs/ietf-snmp/" + name].read().decode())
    snmp_device = swbuild.DeviceType.from_mib_texts("ietf_snmp", mibs, ["SNMPv2-MIB", "IF-MIB"])

    spec = swbuild.SysSpec("mini", [
        cfs_layer,
        rfs_layer,
    ], [
        swbuild.DeviceType("ietf", swbuild.yang_files(inputs, "spec/yang/dev-ietf")),
        snmp_device,
    ])
    return spec.compile().modules()
```

* `inputs` holds the description of each input file by its path.
  `inputs[path].read()` returns the content of the file as `bytes`.
* `yang_files(inputs, dir)` returns the text of each `.yang` file that is
  directly in `dir`, in the order of the paths. It raises `ValueError` when
  no such file is among the input files, as for a directory that no input
  path of the entry names.
* `compile()` compiles the YANG models of the layers and of the device
  types. `modules()` returns the source of each module that is made from
  them, by module name, such as `mini.layers.y_0`.

The function gets no `Env`, so the input files are the only files that it
can read. It reports an error by raising an exception: the build then stops
and shows the exception.

A build runs the function when the modules are out of date: when an input
file is changed, added or removed, when the function or code that it uses
changes, in the project or in a dependency such as StratoWeave, and when the
compiler version changes. So there is no command to run after a change of
the system specification or of a YANG model. Build the project:
```sh
make build
```

The build writes the source of the modules below `out/derived/src/`, for
example `out/derived/src/mini/layers/y_0.act`. Do not commit these files,
and do not edit them. They are the place to read the classes that the
transform code uses.
[YANG to Acton compilation](../reference/yang-to-acton.md) describes each
module.

### More than one system

One function can return the modules of several system specifications.
`fleetmgr/src/spec.act` compiles the system specifications of
fleetmgr and of its flotilla, and returns the modules of both:

```acton title="fleetmgr/src/spec.act"
res = fleetmgr.compile().modules()
for name, source in flotilla.compile().modules().items():
    res[name] = source
return res
```

Its entry names the modules of both system specifications, and one input
path stands for the YANG files of both:

```acton title="fleetmgr/Build.act"
{
    fleetmgr.devices.*,
    fleetmgr.layers.*,
    fleetmgr.sysspec,
    flotilla.devices.*,
    flotilla.layers.*,
    flotilla.sysspec
}: (
    function=spec.derive_modules,
    inputs=["spec/yang/"]
)
```

### The device types module

The derived module `<app>.sysspec` imports the module `<app>.device_types`.
That module is not derived: it is the file `src/<app>/device_types.act`,
which the developer writes. It registers device types that other packages
supply, and it chooses the platform probes and the software types of the
app. A build stops when
the file is missing. For a new application, write the file with the text
that `stratoweave.build.device_types_source()` returns, which
[Device platform](../reference/device-platform.md#choosing-the-probes-for-an-app)
shows.
