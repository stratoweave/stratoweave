# Encrypted values

A leaf of type `sw:encrypted-string`, from the `stratoweave` module, holds a
secret that StratoWeave stores encrypted, such as a device password. The
northbound interfaces never return its plaintext.

```yang
import stratoweave {
  prefix sw;
}

leaf password {
  type sw:encrypted-string;
}
```

A type derived from `sw:encrypted-string` is encrypted too. For a password
that StratoWeave only checks logins against, and never needs to read back,
use a [hashed password](hashed-passwords.md) instead.

## Writing and reading

A client writes the value in plaintext, or in StratoWeave's encrypted form:

```text
$sw1$<key id>$<data>
```

StratoWeave stores the encrypted form, and NETCONF, RESTCONF and the web UI
return it. A value read from StratoWeave can be written back as it is, so a
backup taken over the northbound restores without the plaintext.

- **Plaintext** is encrypted with the active data key.
- **An encrypted value** must decrypt with one of StratoWeave's data keys, or
  the edit is rejected. A value encrypted by another StratoWeave with other
  keys does not decrypt.
- **The value that is already stored**, in plaintext or in any encrypted
  form, keeps the stored encrypted value. Writing the same configuration
  again changes nothing, though AES-GCM gives a different encrypted form
  each time it encrypts.

A list keyed by an encrypted leaf finds its entries by plaintext: an edit
with the key in plaintext, or in any encrypted form of it, reaches the stored
entry.

Only leaves are encrypted. Leaf-lists, members of a union, and leaves that
are not configuration keep their values as written.

## Where the plaintext is

StratoWeave decrypts where it needs the plaintext: when it logs in to a
device with the credentials of `stratoweave-rfs`, it decrypts the password
and private keys. Device models usually hold secrets as plain strings, so a
transform that writes a secret into a device model writes it in plaintext,
and the device layer holds it in plaintext.

A value stored before its leaf became encrypted stays in plaintext until it
is written again.

## Keys

Two kinds of keys protect the values:

- **Data keys** encrypt the values. They are stored in the database, each
  encrypted under the local key. One data key is active and encrypts; the
  others only decrypt.
- **The local key** encrypts the data keys. It is in the key file on each
  StratoWeave node, never in the database.

The database alone, such as a shared etcd cluster, does not reveal the
values. Every node that uses the database needs the same key file.

Set the key file with `--secrets.key-file`. By default it is next to an LMDB
database, as `<database path>.key`, and `stratoweave.key` in the working
directory for etcd. Without a database the keys live in memory only.

At startup StratoWeave:

1. reads the key file, if there is one
2. reads the data keys from the database
3. with no data keys in the database, generates a data key, and first the
   key file if there is none
4. with data keys in the database but no key file, or a key file with
   another key, refuses to start. Generating a new key would leave every
   stored value unreadable. Copy the key file from the node that set up the
   database.

Keep the key file as private as the database it protects, and back it up:
without it, the encrypted values in the database cannot be read. StratoWeave
writes the key file with the default file permissions of the process, so set
a restrictive umask or create the key file beforehand.

## Algorithms

Each data key has its own algorithm. StratoWeave generates AES-256-GCM data
keys, and decrypts with AES-256-GCM and AES-128-GCM keys. The local key is an
AES-256-GCM key.
