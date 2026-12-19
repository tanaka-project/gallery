# Security policy

Tanaka keeps people's board accounts: API keys and password hashes for
Danbooru, Moebooru and similar boards. A security bug here can cost someone an
account somewhere else, so reports are very welcome.

## Reporting a vulnerability

Please don't open a public issue. Report it privately through
[GitHub's private vulnerability reporting](https://github.com/tanaka-project/gallery/security/advisories/new).

Include what you found, how to reproduce it, and what an attacker could do
with it. A proof of concept helps, but a clear description is enough.

Tanaka is a small project. You should get a first reply within a week. Once
the fix is released, the advisory is published with credit to you unless you
would rather stay anonymous.

## Supported versions

Only the latest `neoslop` branch is supported, and that is what the hosted
instance runs. Self-hosted instances should update to it.

## Scope

In scope:

- Taking over or reading another Tanaka account: sign-in, sessions,
  passkeys, recovery codes, email recovery, CSRF.
- Anything that lets the server, a third party or another user read board
  credentials, which the browser encrypts before the server stores them.
  How that works is described in the [security model](docs/security-model.md).
- Reaching private albums, history or connections of another account.
- Using the board relay to reach internal addresses (SSRF) or to send
  requests with someone else's credentials.
- XSS or content injection through board data such as tags, wiki text,
  comments or notes.

Out of scope:

- Bugs in the boards themselves. Report those to the board.
- Risks the security model already accepts, such as Danbooru API keys in
  request URLs and credentials sent to `http://` boards after a warning.
- Volumetric denial of service, missing headers without a concrete impact,
  and findings that need a compromised device or browser.
- Misconfigured self-hosted instances.

## Testing

- Use accounts you own. Never access or change other people's data.
- Write only to [Testbooru](https://testbooru.donmai.us) when a test needs a
  board account. Don't send automated traffic to real boards through Tanaka;
  their rate limits apply to everyone using the hosted instance.
- Prefer a local instance (see [CONTRIBUTING.md](CONTRIBUTING.md)) to testing
  against the hosted one.

Research that follows these rules in good faith won't lead to legal action
from the project.
