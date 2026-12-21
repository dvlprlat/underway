# Security policy

> Leer en español: [SECURITY.es.md](SECURITY.es.md)

## Reporting a vulnerability

**Do not open a public issue or pull request** with the details of a vulnerability.

Use GitHub's private reporting:

1. Go to the **Security** tab of this repo.
2. Click **Report a vulnerability**.
3. Describe what you found, how to reproduce it and what impact you think it has. If you can, say which
   version or commit you saw it in.

You can write in English or Spanish. Only you and the maintainer see the report. If the button does not
appear, open an issue **without details** saying you want to report a security matter, and you will be
pointed to another channel.

Underway is maintained by one person, so there are no guaranteed response times; reports are reviewed as
soon as possible. Once there is a fix, it ships in a new version.

## Which version gets fixes

Only the **latest published version** in this repo (the `main` branch). Older versions do not get fixes:
update by copying the new version.

## What counts

Anything that helps protect the clients of whoever runs an instance, for example:

- Getting into a project that is not yours, or seeing or storing task text that the portal should discard.
- Bypassing the closed sign-up (receiving a code without being invited) or the admin authentication.
- An ingest token or a connected repo writing to a project that is not its own.
- Leaking secrets (keys, tokens) or a client's data.

This applies to the code in this repo, not to anyone else's instance.
