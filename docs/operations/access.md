# Access control
Requests to the HTTP API, RESTCONF included, and NETCONF sessions read and
write as the user who logs in. The rules for what that user may read and
write follow NACM, the access control model of NETCONF
([RFC 8341](https://www.rfc-editor.org/rfc/rfc8341)). They are configuration
in `/nacm`, from the `ietf-netconf-acm` module that StratoWeave adds to the
top layer of every application.

## Defaults
When the configuration has no `/nacm`, StratoWeave adds
`write-default permit` at start. So every user can read and write all data,
except these top-level nodes:

- `/nacm`: only a rule lets a user read or change it
- `/users`: only a rule lets a user change it
- `/stratoweave-api:devices`, `/stratoweave-api:device-logs` and
  `/stratoweave-api:layers`: only a rule gives a user access to them

When `/nacm` has no `write-default`, every write that no rule permits is
denied. So set `write-default` to `permit` along with your first rules, to
keep the writes of other users.

To turn the checks off, set `enable-nacm` to `false`. Every user can then
read and write everything.

The bootstrap user, from `auth.bootstrap_user` (see
[The first user](users.md#the-first-user)), is not checked, so that user can
always read and fix `/nacm`. RFC 8341 calls this the recovery session.
Without a bootstrap user, put the first rules in a startup configuration
file, which is not checked either.

Note: The module `stratoweave-api` exists to provide a means of expressing NACM
rules for the REST API routes that are not yet part of RESTCONF.

## Rules
A user is a member of each group in `/nacm/groups` that lists the user's
name. A rule list applies to the user when it names one of these groups, or
`*`. The rule lists apply in the order of the configuration, and the first
rule that matches decides: `permit` or `deny`. No rule applies to a user who
is in no group.

When no rule matches, `nacm:default-deny-all` in a module denies every
operation, `exec` included, as for `/nacm`. `nacm:default-deny-write`
denies `create`, `update` and `delete`, as for `/users`. Otherwise
`read-default`, `write-default` or `exec-default` decides.

A read needs the `read` operation. A write needs both `create` and `update`,
because a write can add data or change it. A write that deletes, removes or
replaces data also needs `delete`. An action, such as the resync of a
device, needs `read` and `exec`; see [HTTP API](#http-api).

A rule matches a top-level node and an operation when:

- `module-name` is `*` or the module of the node
- `path` is absent, or names the node as `/module:name` or `/prefix:name`
- `access-operations` is `*` or includes the operation

StratoWeave checks access to top-level nodes only. Some rules have a `path`
that points further down, for example at one list entry with
`/l3vpn:l3vpn[l3vpn:name='blue']`. If such a rule denies, it denies the
whole top-level node. If it permits, StratoWeave skips it. StratoWeave also
skips rules with an `rpc-name` or a `notification-name`, because they are
not about data.

A startup configuration file that lets the group `ops` add and change the
L3VPNs of an application with the `l3vpn` module, but not delete them:

```xml title="nacm.xml"
<data>
    <nacm xmlns="urn:ietf:params:xml:ns:yang:ietf-netconf-acm">
        <write-default>deny</write-default>
        <groups>
            <group>
                <name>ops</name>
                <user-name>alice</user-name>
            </group>
        </groups>
        <rule-list>
            <name>ops</name>
            <group>ops</group>
            <rule>
                <name>l3vpn</name>
                <path>/l3vpn:l3vpn</path>
                <access-operations>create update</access-operations>
                <action>permit</action>
            </rule>
        </rule-list>
    </nacm>
</data>
```

## HTTP API
Each route of the HTTP API needs these access operations on these
top-level nodes:

| Route | Top-level nodes | Access operations |
|---|---|---|
| `GET /login`, `POST /login`, `POST /logout` | none, and no login | |
| `GET /access`, the files of the web UI, `GET /.well-known/host-meta`, `GET /restconf/yang-library-version` | none | |
| `/restconf/data` and the paths below it | the nodes of the request | see [Rules](#rules) |
| `GET /device`, `GET /config-queue`, and `GET` of `/device/<name>/info`, `/capabilities`, `/modules`, `/target`, `/running`, `/diff`, `/log`, `/q` and `/q/<id>` | `/stratoweave-api:devices` | `read` |
| `POST /device/<name>/resync`, `POST /device/<name>/q/<id>/set_approval` | as for `GET /device` | `read`, `exec` |
| `GET /device/<name>/log-entries`, `GET /device/<name>/log-file`, `GET /device/<name>/debug-dump` | `/stratoweave-api:device-logs` | `read` |
| `GET /layer/<index>` | `/stratoweave-api:layers` | `read` |
| `GET /image-file` | `/stratoweave-images:images` | `read` |
| `PUT /image-file/<path>`, `PUT /image-folder/<path>` | `/stratoweave-images:images` | `create`, `update` |
| `DELETE /image-file/<path>`, `DELETE /image-folder/<path>` | `/stratoweave-images:images` | `delete` |
| `POST /image-move` | `/stratoweave-images:images` | `create`, `update`, `delete` |
| `GET` and `POST` of `/tmf-api/ServiceActivationAndConfiguration/v4/service`, and `GET .../service/<id>` | `/stratoweave-tmf:tmf-store` and each top-level node that holds a `tmf:cfs-service` or `tmf:rfs-service` node | `read` |
| Other requests under `/tmf-api`, such as the service catalog under `/tmf-api/serviceCatalogManagement` | none | |

A `POST` of a TMF service is also a write to `tmf-store` and to the
top-level node of the service.

A request is checked before the server looks for its device or layer. So
without `read`, a name that is no device and an index that has no layer get
`403` too.

A startup configuration file that lets the group `operators` use the device
routes, resync and approval included. Other users keep their write access:

```xml title="operators.xml"
<data>
    <nacm xmlns="urn:ietf:params:xml:ns:yang:ietf-netconf-acm">
        <write-default>permit</write-default>
        <groups>
            <group>
                <name>operators</name>
                <user-name>alice</user-name>
            </group>
        </groups>
        <rule-list>
            <name>operators</name>
            <group>operators</group>
            <rule>
                <name>devices</name>
                <path>/stratoweave-api:devices</path>
                <access-operations>read exec</access-operations>
                <action>permit</action>
            </rule>
        </rule-list>
    </nacm>
</data>
```

## Answers
When a RESTCONF write is denied, the answer is `403`, with the top-level
node in the text, such as `Access denied to stratoweave-users:users`. A read
leaves out the top-level nodes that the user may not read, and a `GET` of
such a node gets `404`.

When another HTTP API request is denied, the answer is `403` with a JSON
body, such as `{"error":"Access denied to stratoweave-api:devices"}`.

When a NETCONF `edit-config` is denied, the answer is an `rpc-error` with
the `error-tag` `access-denied` and the same text as over RESTCONF. A `get`
or `get-config` leaves out the top-level nodes that the user may not read.
Subscriptions, from `establish-subscription` or `create-subscription`, and
the notifications that they send are not checked.

The [audit log](audit.md) contains records of NACM checks.
