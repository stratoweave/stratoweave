# Audit log
`audit.log` contains records of logins to the NETCONF and HTTP servers, of
their sessions, and of NACM checks on reads, writes and actions. See
[Logging](run.md#logging) for its directory, level and line format.

## Records

| Message | Level | When |
|---|---|---|
| `Login accepted` | `info` | A user logs in with a password or a key |
| `Login refused` | `warning` | A password is refused |
| `Login refused` | `info` | A key is refused. Clients try their keys before a password |
| `Session started` | `info` | A NETCONF session starts, or a user logs in on the login page of a web UI |
| `Session ended` | `info` | A NETCONF session closes, or a web UI session ends |
| `Access permitted` | `info` | A read, a write or an action is permitted, which it always is in the recovery session and when `enable-nacm` is false |
| `Access denied` | `warning` | A write over NETCONF or RESTCONF is denied, or another HTTP request |

Each read or write over NETCONF or RESTCONF has one access record, and so
does each other HTTP request that needs access to a top-level node; see
[HTTP API](access.md#http-api). A `POST` of a TMF service has two, one for
the read and one for the write, unless the read is denied.

### Keys

| Key | Records | Content |
|---|---|---|
| `server` | All | `netconf` or `http` |
| `user` | All | The user name |
| `address`, `port` | All | The client address and port |
| `method` | Logins | `password` or `publickey` |
| `reason` | `Session ended` over HTTP | `logout`, `expired` or `user-removed` |
| `method` | Access | `nacm`, `nacm-disabled` when `enable-nacm` is false, or `recovery-session` for the [recovery session](access.md#defaults) |
| `operation` | Access | `read`, `write`, or `exec` for a resync or an approval |
| `nodes` | Access | The top-level nodes in the request, as `module:name` |
| `node` | `Access denied` | The first denied top-level node, as named in the error |
| `access_operation` | `Access denied` | The denied NACM access operation: `read`, `create`, `update`, `delete` or `exec` |
| `rule_list`, `rule` | `Access denied` | The names of the matching rule list and rule in `/nacm` |
| `default` | `Access denied` | The default that applies when no rule matches: `default-deny-all`, `default-deny-write`, `read-default`, `write-default` or `exec-default` |

For a write, `nodes` lists the top-level nodes in the edit. For a read, it
lists the top-level nodes in the NETCONF filter or the RESTCONF path. A read
of the whole datastore, or with an empty filter, has no `nodes`. For another
HTTP request, it lists the nodes that the route needs access to.

All records of a NETCONF session, from login to session end, have the
address and port of its SSH connection. One SSH connection can carry several
NETCONF sessions, and their records cannot be told apart. In a web UI
session, `Session started` and `Session ended` have the address and port
that the user logged in from. Each access record has the address and port
of its own request.

Each key always has the same type of value: a string, a number or a list of
strings. Key names never come from the data.

## Examples
In this NETCONF session, `alice` works with the NACM
[defaults](access.md#defaults). Her SSH client first tries a key that is not
in her `/users` entry, then logs in with a password. Her `get` returns
everything except `/nacm`, and her `edit-config` of `/users` is denied:

```text
2026-12-14T10:15:02.104331582+01:00 INFO   audit: stratoweave.auth.LocalAuth[-815]: Login refused server=netconf user=alice address=::ffff:192.0.2.10 port=51344 method=publickey
2026-12-14T10:15:04.551902117+01:00 INFO   audit: stratoweave.auth.LocalAuth[-815]: Login accepted server=netconf user=alice address=::ffff:192.0.2.10 port=51344 method=password
2026-12-14T10:15:04.553117940+01:00 INFO   audit: stratoweave.netconf_server.NetconfServer[-812]: Session started server=netconf user=alice address=::ffff:192.0.2.10 port=51344
2026-12-14T10:15:04.731870206+01:00 INFO   audit: stratoweave.northbound.Session[-830]: Access permitted server=netconf user=alice address=::ffff:192.0.2.10 port=51344 method=nacm operation=read
2026-12-14T10:15:05.418202553+01:00 WARN   audit: stratoweave.northbound.Session[-830]: Access denied server=netconf user=alice address=::ffff:192.0.2.10 port=51344 method=nacm operation=write nodes=['stratoweave-users:users'] node=stratoweave-users:users access_operation=create default=default-deny-write
2026-12-14T10:15:05.502117390+01:00 INFO   audit: stratoweave.netconf_server.NetconfServer[-812]: Session ended server=netconf user=alice address=::ffff:192.0.2.10 port=51344
```


## Never logged
The records never contain:

- passwords, whether from SSH, HTTP Basic or the login form
- the `Authorization` header
- the session cookie
- data, including the password hashes in `/users`. Only the names of
  top-level nodes are logged.

## Sessions
The HTTP server notices that a web UI session has expired only at the
session's next request, or at the next login on the login page. The
`Session ended` record with `reason=expired` is written then, not when the
session expires.

Sessions that a restart ends have no `Session ended` record.

## Missing records
These attempts have no login record:

- SSH attempts that the SSH library refuses before StratoWeave sees them:
  the `none` method, keyboard-interactive, and keys with a bad signature.
- Connections that close before a login, and connections that the SSH
  library refuses because the NETCONF server already has 128 sessions.
- HTTP requests without credentials, or with a cookie from an unknown or
  ended session.
- HTTP Basic requests and logins on the login page that the server refuses
  because they come from a page of another origin, see [HTTP](users.md#http).

These HTTP requests still have an `HTTP response` line in `http.log`.
