# YANG to Acton compilation

The YANG to Acton compilation phase turns a StratoWeave system specification
and its YANG models into the Acton modules used by transform code and the
runtime. It is part of the build. The build runs it after a change of the
system specification, a YANG model, a device type, or a device schema filter:

```bash title="Compile YANG to Acton"
acton build
```

The modules are
[derived modules](https://acton.guide/compilation/derived_modules.html) of
the project. An entry in the table `derived_modules` of `Build.act` names
them, with a function of the project and the YANG models as its input files.
The function, for example `derive_modules` in `minisys/src/spec.act`, takes
the YANG models for each transform layer and device type from its input
files, compiles the system specification, applies any schema filters, and
returns the source of each module. The build writes the source below
`out/derived/src/<project>/`. The modules have no file under `src/`, and
their source should not be edited by hand.
[System specification](../developer/system-spec.md#deriving-the-modules-of-the-system)
shows the entry and the function.

A project with a generator program makes the same modules with
`gen_app(...)`, which writes them as files below the project's source
package, where they are committed. Such a project runs its program after
each of these changes, usually with `make gen`.

## Transform layer modules

Each transform layer produces five modules below `<project>.layers`. The
number in the module name is the layer's position in the system specification,
starting with layer 0 at the top of the transform stack.

| Module | Purpose |
| --- | --- |
| `y_<N>` | Strict typed classes for transform input. Mandatory leaves and leaves with defaults are available as non-optional values. |
| `y_<N>_loose` | Loose typed classes for transform output. All fields except list keys are optional, so a transform can emit only the values it intends to change. |
| `y_<N>_oper` | Loose typed classes that include config-false state and generated subscription paths for the layer. |
| `base_<N>` | Base classes implemented by transforms, together with helpers such as `o_root()` for creating output for the next layer. |
| `t_<N>` | Runtime glue that connects transform implementations, target links, and the transform tree. |

Transform implementations normally import `base_<N>` and subclass one of its
generated base classes. The strict and loose `y_` types are then encountered
through the transform input and output objects. The `t_<N>` module is an
implementation detail of the generated application and does not normally need
to be imported directly.

For example, a mandatory `asn` leaf has different types in the input and output
modules:

```acton
# y_0: transform input
asn: u64

# y_0_loose: transform output
asn: ?u64
```

The loose output is intentional. Transform output is partial and is merged
with output from other transforms further down the stack.

## Device modules

Each device type produces three modules below `<project>.devices`:

| Module | Purpose |
| --- | --- |
| `<device>` | Typed, config-true device classes used to construct configuration, for example with `root()`, `create(...)`, and `to_gdata()`. |
| `<device>_oper` | Typed operational view that includes config-false state and generated subscription paths. |
| `<device>_schema` | The compiled YANG schema represented as Acton data. The config module imports it, and the runtime uses it when validating and serializing data. |

The schema module is not a backup copy of the generated API. Separating the
large schema data from the typed config classes keeps the generated modules
manageable while preserving the schema needed at runtime.

The operational module is used when reading state or declaring telemetry
subscriptions. See [Subscriptions](subscriptions.md) for the generated
subscription API.

## Application wiring

Compilation also creates the module that assembles the application. The
derived module `<project>.sysspec` imports each layer and device module,
builds the layer stack, and registers the config and operational schemas for
every device type.

`sysspec` imports the module `<project>.device_types`, which provides the
device type registry. Unlike the other modules, it is not made by the
compilation: it is the file `src/<project>/device_types.act`, which the
developer writes, so a project can extend the registry with device types
supplied by other packages. A build stops when the file is missing. A new
project writes the file with the text that
`stratoweave.build.device_types_source()` returns, an empty registry and the
platform probes of StratoWeave.
[Device platform](device-platform.md#choosing-the-probes-for-an-app) shows
the text. In a project with a generator program, `gen_app(...)` writes this
first version when the file is missing.
