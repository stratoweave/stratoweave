# Hashed passwords

A leaf of type `sw:hashed-password`, from the `stratoweave` module, holds a
password that StratoWeave checks a login against, such as the password of a
[user](../operations/users.md). StratoWeave stores a hash of the password,
never the password itself.

```yang
import stratoweave {
  prefix sw;
}

list user {
  key name;
  leaf name {
    type string;
  }
  leaf password {
    type sw:hashed-password;
  }
}
```

A type derived from `sw:hashed-password` is hashed too. Unlike an
[encrypted value](encrypted-values.md), a hash cannot be turned back into
the password: use `sw:hashed-password` for passwords that StratoWeave checks,
and `sw:encrypted-string` for secrets that StratoWeave passes on, such as
the password it logs in to a device with.

## Writing and reading

The hashes are in the crypt(3) format of `/etc/shadow`. A client writes the
password, or a hash of it:

- **A password** is hashed with yescrypt, with a random salt, at libxcrypt's
  default cost, as `mkpasswd -m yescrypt` and `passwd` do. Writing the
  password of the stored hash again keeps the stored hash, so writing the
  same configuration again changes nothing, though each new hash of a
  password differs.
- **A yescrypt hash**, at any cost, is stored as it is:

    ```text
    $y$<params>$<salt>$<hash>
    ```

- **A bcrypt hash** of version `2b` or `2y`, at a cost of 10 to 12, as
  htpasswd writes it, is stored as it is:

    ```text
    $2b$10$<salt and hash>
    ```

- **Any other hash**, such as a SHA-512 crypt hash (`$6$...`), rejects the
  edit. The error message does not repeat the value.

Reads return the hash, so a backup taken over the northbound restores the
same hashes.

A value is a hash if it has the form `$<id>$...`. To write a password that
has that form itself, write it as `$0$<password>`, as in IETF's `crypt-hash`
type: `$0$$2b$secret` is the password `$2b$secret`.

A password cannot hold a NUL character: crypt(3) would hash only the part
before it.

A hashed leaf cannot be a list key. A password gets a new salt, and so a new
hash, each time it is hashed, so an edit could not find its entry.
StratoWeave refuses to start with a model that has one.

## Values stored before

A value stored before its leaf became `sw:hashed-password` stays as it is
until it is written again. A login is never checked against a value that is
not a hash that StratoWeave accepts.
