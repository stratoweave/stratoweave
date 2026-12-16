# Access control
RESTCONF requests and NETCONF sessions read and write as the user who logs
in. NACM, the access control model of NETCONF
([RFC 8341](https://www.rfc-editor.org/rfc/rfc8341)), decides what that user
may read and write. The rules are configuration in `/nacm`, from the
`ietf-netconf-acm` module that StratoWeave adds to the top layer of every
application.

## Defaults
When the configuration has no `/nacm`, StratoWeave adds
`write-default permit` at start. So every user can read and write all data,
except these top-level nodes:

- `/nacm`: only a rule lets a user read or change it
- `/users`: only a rule lets a user change it
- `/stratoweave-api:devices`, `/stratoweave-api:device-logs` and
  `/stratoweave-api:layers`: only a rule gives a user access to them

The nodes of the `stratoweave-api` module hold no data. In rules,
`/stratoweave-api:devices` stands for the device managers,
`/stratoweave-api:device-logs` for the log files and debug dumps of the
devices, and `/stratoweave-api:layers` for the layers that
`GET /layer/<index>` shows.

NACM does not check the bootstrap user, from `auth.bootstrap_user` (see
[The first user](users.md#the-first-user)), so that user can always read and
fix `/nacm`. RFC 8341 calls this the recovery session. Without a bootstrap
user, put the first rules in a startup configuration file. NACM does not
check the startup configuration.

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
replaces data also needs `delete`.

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

## Answers
When NACM denies a RESTCONF write, the answer is `403`, with the top-level
node in the text, such as `Access denied to stratoweave-users:users`. A read
leaves out the top-level nodes that the user may not read, and a `GET` of
such a node gets `404`.

When NACM denies a TMF service `POST`, the answer is `403` with a JSON body,
such as `{"error":"Access denied to stratoweave-tmf:tmf-store"}`. The user
needs `create` and `update` on `/stratoweave-tmf:tmf-store` and on the
top-level node of the service.

When NACM denies a NETCONF `edit-config`, the answer is an `rpc-error` with
the `error-tag` `access-denied` and the same text. A `get` or `get-config`
leaves out the top-level nodes that the user may not read. NACM does not
check subscriptions, from `establish-subscription` or
`create-subscription`, or the notifications that they send.

The [audit log](audit.md) contains records of NACM checks.
