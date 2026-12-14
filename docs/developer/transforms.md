# Transforms

The definition of a transform is done in the [system specification](system-spec.md)
through the StratoWeave [`sw:transform`](system-spec.md#defining-transforms)
and [`sw:rfs-transform`](system-spec.md#defining-rfs-transforms) YANG extensions.
Once the system specification includes the necessary transform definitions,
it is up to a service developer to implement the `transform()` method
and/or `Transform` Actor.

## The transform function
Each transform is implemented as a class that inherits from a generated base
class and implements a `transform()` function which is a pure function that
takes input data and returns output data.

* The **input data** is typed according to YANG schema for the node
  (i.e., the list element or container) on which the transform is defined.
* The **output data** should be typed according to the YANG schema for the next
  layer's input.

The `transform()` function computes its output from the inputs StratoWeave
passes to it. It can return modeled memory along with its output when the
transform declares `sw:memory`. Put device RPCs, subscriptions and other side
effects in a [Transform Actor](#the-transform-actor).

The transform function should always produce the same output for a given input.
You should not perform any non-deterministic operations such as generating
random numbers or allocating new IDs in the transform function.

Because the `#!acton transform()` function is a **pure function**, the StratoWeave transaction
engine can call it at any time, e.g. when the input data changes or when the system
is restarted and needs to recompute the desired device configuration.

In its simplest form, the `transform()` function can just return an empty output
object:
```acton
class Router(base.Router):
    def transform(self, i):
        o = base.o_root()

        return o
```

!!! tip "No-op transform functions"
    The only way for a StratoWeave system to persist input (e.g. configuration)
    received on its northbound interfaces is to write it to a part of the YANG
    schema that is located inside of a transform. If you want to persist some
    input data but not use it (yet), a no-op transform function that returns an
    empty output root object is a valid way to do that.

### Accessing transform function input
The input data is available as the first argument to the `transform()` method,
usually named `i`. The input is typed according to the YANG schema for the
node on which the transform is defined.

Consider this YANG snippet:

```yang title="spec/yang/cfs/fridge.yang"
list fridge {
  key name;

  sw:transform dummy.foo.Fridge;

  leaf name {
    type string;
  }
  leaf manufacturer {
    type enum {
      enum "Fridgetech";
      enum "FrostCorp";
      enum "ChillMasters";
      enum "IceBox Inc.";
    }
  }
  list shelf {
    key id;
    leaf id {
      type uint32;
    }
    leaf capacity {
      type uint32;
      mandatory true;
    }
  }
```

In the `transform()` function, the input `i` will provide access to the
`name`, `manufacturer`, and `shelf` nodes according to that schema:
```acton title="src/dummy/foo.act"
class Fridge(base.Fridge):
    def transform(self, i):
        o = base.o_root()

        print(i.name.upper())
        manufacturer = i.manufacturer
        if manufacturer is not None:
            print(manufacturer.upper())
        for shelf in i.shelf:
            print("Shelf {shelf.id} has capacity {shelf.capacity}")

        return o
```

!!! info "Accessing optional input"
    In this example, the `manufacturer` leaf is optional, in many cases
    you must perform a ` is not None` check before using it.
    See the [optional types](acton.md#optional-types) section for more details on how
    to work with optional input data.

### Writing transform output
The output data should be typed according to the YANG schema for the next
layer's input. The output is constructed by starting with a call to
`base.o_root()` to get an empty output object and then populating it with data
from the input or derived values.

If the next layer's YANG schema also has a list of fridges and we wanted to
simply copy the input fridge to an output fridge with some minor modifications,
the transform function might look like this:
```acton title="src/dummy/foo.act"
class Fridge(base.Fridge):
    def transform(self, i):
        o = base.o_root()
        fridge = o.fridge.create(
            i.name.upper(),  # use the same name but uppercase it
            manufacturer=i.manufacturer,
        )
        for shelf in i.shelf:
            fridge.shelf.create(
                shelf.id + 500,  # assign new id to shelf
                capacity=shelf.capacity,
            )
        return o
```

### The RFS transform function
The RFS layer in a StratoWeave system has a specific pattern, as outlined in the
[system specification](system-spec.md#defining-rfs-transforms) documentation.

The input data `i` is still typed according to the YANG schema for the node on
which the transform is defined, but the transform can also use the `di` argument
to access information about the device such as its capabilities, modules, and other metadata.
```acton title="src/sorespo/rfs.act"
class IbgpNeighbor(base.IbgpNeighbor):
    def transform(self, i, di):
        if "Cisco-IOS-XR-um-hostname-cfg" in di.modules:
            dev = xr25.root()
            bgp_as = dev.um_router_bgp_cfg_router.bgp.as_.create(i.asn)
            nb = bgp_as.neighbors.neighbor.create(i.address, description=i.description)
            nb.use.neighbor_group = "IPV4-IBGP"
            return dev
        elif "http://xml.juniper.net/netconf/junos/1.0" in di.modules or "junos-conf-root" in di.modules:
            dev = crpd24.root()
            bgp = dev.configuration.protocols.bgp
            g = bgp.group.create("IPV4-IBGP")
            g.neighbor.create(i.address, description=i.description)
            return dev

        raise UnsupportedDevice()
```

## The Transform Actor

Use a Transform Actor when your service needs to react to device or service
state. Suppose you want to configure an interface now and enable routing the
first time the link comes up. In this reactive RFS transform, the actor watches
the link and the transform function decides which configuration to return.

### Model the link status and the routing decision

Add a `sw:dynstate` container directly under the YANG node that declares your
transform. Give it the value your actor will report, here `healthy`. To keep
routing enabled after the link goes down, add a `sw:memory` container with a
`protocols-enabled` flag. Each interface gets its own values.

```yang
list interface {
  key name;
  sw:rfs-transform example.rfs.Interface;

  leaf name { type string; }
  container dynstate {
    sw:dynstate;
    leaf healthy { type boolean; }
  }
  container memory {
    sw:memory;
    leaf protocols-enabled { type boolean; }
  }
}
```

Rebuild after editing the YANG. Import the generated types for the list entry,
dynstate and memory from your layer's `y_<N>` module. The code below uses the
aliases `InterfaceEntry`, `InterfaceDynstate` and `InterfaceMemory`.
See [Generated layer modules](../reference/yang-to-acton.md#transform-layer-modules).

### Watch the interface from your actor

Append `Transform` to the class name in your YANG declaration and define the
actor in the same module. Here that means putting `InterfaceTransform` beside
`Interface` in `example.rfs`. Inherit the corresponding generated actor,
`base.InterfaceTransform`. It inherits the abstract `ttt.TransformActor` and
converts TTT's generic configuration and memory into your modeled types before
calling `configured` or `shutdown`. The generated factory returns your actor
directly. In `configured`, subscribe to the interface named by
the committed configuration. Here `ietf_oper` refers to the generated device
module that exposes `ietf-interfaces` operational data.

```acton
import stratoweave.device as swdev
import stratoweave.ttt as ttt
import yang.gdata as gdata

actor InterfaceTransform(path: ttt.Path,
                         transaction: ttt.TransformTransactionBase,
                         dynstate: ?InterfaceDynstate,
                         dev: swdev.DeviceMgr) < base.InterfaceTransform(transaction):
    subs = gdata.SubscriptionManager(swdev.DeviceTreeProvider(dev), str(path))
    interfaces = ietf_oper.subs.interfaces.interface
    var closed = False

    def status_received(keys, iface, err):
        if closed:
            return
        if err is not None or iface is None or iface.oper_status is None:
            async update_dynstate(None)
            return
        state = InterfaceDynstate()
        state.healthy = iface.oper_status == "up"
        async update_dynstate(state)

    def configured(conf: InterfaceEntry, memory: ?InterfaceMemory):
        iface = interfaces.entry(conf.name)
        subs.declare({interfaces.dst(status_received).deliver({
            iface.subscribe(select=[iface.oper_status], period=5.0)
        })})

    def shutdown(memory: ?InterfaceMemory):
        closed = True
        subs.close()
```

Send the whole observation with `async update_dynstate(...)`, or pass `None`
when the status is unknown. The generated base actor converts the modeled
value to gdata and keeps the previous tree for reuse on the next update.
A changed value reruns your transform. Keep the subscription manager in the
actor so repeated `configured` calls update
the existing subscription. Close it in `shutdown` when the interface configuration
is deleted. See [Declaring subscriptions](../reference/subscriptions.md#declaring-subscriptions).

For a hand-written transform using generic `gdata.Node` values, inherit
`ttt.TransformActor(transaction)` directly and implement
`on_conf(conf, linked, memory)` and `on_shutdown(memory)`. Obtain the transaction
from `TransformActorParams.transaction`; send raw updates with
`transaction.update_dynstate(...)` and `transaction.update_oper(...)`, and use
the inherited `write_output(...)` to replace output. Return that actor from
the factory passed to `ttt.Transform` or `ttt.RFSTransform`. TTT creates it lazily, after restored
state is available; its initial dynstate is supplied through
`TransformActorParams.dynstate`.

Modeled actors inherit `update_dynstate(data)` when the model declares
`sw:dynstate`, and `update_oper(data, done=None)` when it declares operational
state. Send these as `async` calls so conversion and publication run as separate
messages on the transform actor. Passing `None` clears the state and conversion
cache. An operational update's optional `done` action runs after the transaction
has processed the update, or after conversion or forwarding fails, so an actor
can coalesce further changes while a publication is in flight. Configuration and shutdown
messages remain free to run while that update awaits its transaction.

### Use the observation to build configuration

Start with the interface configuration you would normally return. Add routing
if the latest observation says the link is up or the saved decision says you
already enabled it. Handle `None` for both inputs on the first call. Replace
`interface_config` and `configure_protocols` with your device-specific code.

```acton
class Interface(base.Interface):
    def transform(self, i, di, memory, dynstate):
        output = interface_config(i, di)
        enabled = memory is not None and memory.protocols_enabled == True
        if dynstate is not None and dynstate.healthy == True:
            enabled = True
        if enabled:
            configure_protocols(output, i.name)

        next_memory = InterfaceMemory()
        next_memory.protocols_enabled = enabled
        return output, next_memory
```

Return the memory you want the next call to receive. StratoWeave commits it
with the output and restores it on restart when persistence is enabled.
Return `None` alongside the output to clear memory. If you want routing to
follow every link change, omit `sw:memory` and return just the output.

To test the decision, call the transform with no observation, then with the
link up, then down. Pass the memory returned by each call into the next.
Expect only interface configuration on the first call and routing on both
later calls. See [Device-aware RFS tests](testing.md#device-aware-rfs-tests).

### Adapt the actor to your service

- **React to another service.** In a regular transform, subscribe to the
  lower layer through its tree provider. Pass observations to your transform
  with `update_dynstate` just as you would for device state.
- **Run an RPC between configuration steps.** For a multi-stage transform,
  run the RPC from the actor when the device is ready. Pass the result through
  dynstate and use memory to record a completed step. Keep pending RPCs and
  timers in actor variables.
- **Publish status for clients.** Add a `config false` subtree to your YANG
  model and publish the values with `update_oper`. If you publish status,
  clear it in `shutdown` by passing `None` to `update_oper`.
