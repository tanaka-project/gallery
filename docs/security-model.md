# Tanaka security model

This document describes how Tanaka protects accounts, sessions and board
credentials, and which risks it accepts. Change it first when a decision here
changes. Verification records and open browser checks live in
[technical/accounts.md](technical/accounts.md). To report a vulnerability, see
[SECURITY.md](../SECURITY.md).

Every write to a board is tested on Testbooru first, and each test write needs
the maintainer's approval.

## Goals

- **The server cannot read board credentials.** The browser encrypts them
  before they are saved, and no key the server holds can open them.
- **One stolen factor is not enough.** A stolen session cannot change how the
  account signs in, and an email inbox recovers the account but not its board
  credentials.
- **Passkeys first.** Passkeys are the preferred sign-in, and an account can
  exist without a password or an email.

## Accounts and sign-in

- An account signs in with a passkey, a password, or both. Display names are
  labels and need not be unique: a password sign-in is identified by the
  email, and a passkey sign-in by the credential.
- `User.Email` and `User.Password` may be empty. A passkey-only account has
  neither, and recovery codes are its way back.
- **No TOTP (decided 2026-12-13).** Passkeys are the stronger way in, and TOTP
  would only half-protect the password: it stops a leaked or reused password
  but not phishing. Instead an account can drop its password, and a password
  sign-in offers to create a passkey (`upgradeToPasskey`, a conditional
  creation that a password manager can complete without a dialog). If TOTP is
  ever added, it needs a pending sign-in state, so the remember cookie is
  issued only after the second step.
- **Lockout guards.** The server refuses to remove the last sign-in method
  and the last vault wrapper other than a recovery code. It enforces this
  from its records of which wrappers exist; it cannot check the cryptography.

### Registration

- Registering with an email and password answers 202 and creates nothing. A
  new address gets a one-time link (`registrations`, the password already
  hashed, an hour, one a minute), and the link's page creates the account,
  verified, and signs it in. A taken address gets "You already have a Tanaka
  account" instead. The response does not reveal whether the email is taken.
- Changing the email of a signed-in account still says when an address is
  taken: that needs an account and a recent proof, and is throttled.
- Registering with a passkey (`server/signup.go`) creates the users row only
  after the attestation verifies, so an abandoned registration leaves no
  account. The browser then creates the vault and recovery codes, which must
  be confirmed as saved.

### Passkeys

- Ceremonies use `go-webauthn/webauthn`. The relying party is the request's
  trusted host and the page's origin, with plain HTTP allowed only on
  localhost. The RP ID cannot be an IP address, so LAN development cannot use
  passkeys, and a passkey made on one host does not work on another.
- Registration asks for a discoverable credential with user verification and
  no attestation, and excludes the account's existing passkeys. The
  authenticator gets a random 64-byte `webauthn_handle`, never the user ID.
- A ceremony lasts five minutes and is kept once in the encrypted session.
  A sign count that went backwards (a possibly cloned authenticator) is
  refused.
- An unknown passkey gets 404, and the client asks the provider to forget it
  (`signalUnknownCredential`). The list and removals keep the provider in step
  (`signalAllAcceptedCredentials`).
- Browsers without the WebAuthn JSON helpers and `getClientCapabilities`
  (before Safari 18.4, Chrome 133, Firefox 135) are offered no passkeys and
  keep the password; no polyfill is loaded.

### Passwords

- Passwords are checked with `auth.Validate` and the session starts with
  `auth.Login`, which regenerates the session ID.
- An account with a passkey that can open the vault may remove its login
  password (`DELETE /tanaka-api/account/password`). This clears the hash and
  the password wrapper in one transaction, signs the other devices out and
  signs this one in again.
- The vault password is separate from the login password. It starts as the
  login password and changes on its own. The server never checks it and it
  cannot sign in, so adding one does not weaken a passwordless account.

## Sessions and devices

- Sessions are stored in Postgres, encrypted under `APP_KEY`, and the cookie
  is SameSite=Lax. Writes need the CSRF token and pass
  `http.CrossOriginProtection`.
- Session and remember cookies carry a fingerprint of the password hash, so a
  password change signs out other devices.
- `credentialsChanged` (`server/sessions.go`) signs out every other session
  and its remember cookie and keeps the current device signed in. It runs when
  a passkey is removed, a recovery code is used, the password is removed, the
  account is recovered by email, and on "Sign out other devices". A
  passwordless account's fingerprint never changes, so invalidation relies on
  deleting the other sessions and rotating the remember token.
- The framework keeps one remember token per user, not per device. Signing
  out one device rotates it, so other remembered devices sign in again when
  their current session ends.
- Preferences › Privacy & security lists signed-in devices. A session is
  named by a hash of its ID, never the ID itself.
- When `GET /account` reports no user for someone who was signed in on this
  device, the client locks the vault.

### Re-authentication

- `auth.confirmed_at` in the session records the last proof of identity:
  sign-in, registration, confirming the password, or a passkey assertion. The
  `recentAuth` middleware (`server/reauth.go`) accepts proofs up to 10 minutes
  old and otherwise answers 403 with `reauthenticate: true`; the client asks
  and retries once.
- Every route that changes how the account signs in, its email, its vault
  wrappers or its devices needs a recent proof, so a stolen session cannot
  lock the owner out. A session restored from a remember cookie must confirm
  first.
- Deleting the account always verifies the password or a deletion-specific
  passkey assertion in the request itself; a recent proof is not enough.

### Proxies and limits

- Laravel Go trusts `X-Forwarded-*` only from the proxies in `m.Proxies`.
  `TANAKA_TRUSTED_PROXIES` (addresses or networks) names them. When `RENDER`
  is set, the Render preset trusts loopback, the private networks and
  Cloudflare's ranges, and the session cookie is always `Secure`.
- Behind any other TLS-terminating proxy, `TANAKA_TRUSTED_PROXIES` must name
  that proxy. Otherwise the server sees plain HTTP from the proxy's address:
  the cookie may lose `Secure`, and per-address limits are shared by every
  visitor.
- A request through a Cloudflare Worker can forge `X-Forwarded-For`, so only
  the per-address sign-in limit and the device list rely on the address.
- Sign-in is limited per address (10 a minute), per email and address (5
  failures in 5 minutes, cleared on success) and per email (50 an hour). The
  last limit can block password sign-in for an hour; a passkey avoids it.
  WebAuthn option endpoints are limited per address.
- Counters live in the in-memory cache. Tanaka runs one instance, and a
  database store would add a write to every throttled request, including the
  board relay.

## The board vault

- A random data key (DEK, AES-GCM) encrypts board secrets in the browser,
  bound to the account and board (`board:${user}:${board}` as additional
  data), and optional external service keys such as a personal SauceNAO API
  key (`service:${user}:${service}`, stored in `profile_service_secrets`). The
  format is `v2`.
- Wrappers encrypt the DEK, one per unlock method, in `vault_wraps`:
  - the vault password, through PBKDF2-SHA256 with 600,000 iterations;
  - each PRF-capable passkey, through the PRF output and HKDF bound to the
    account;
  - each recovery code, through HKDF.

  The server stores only the wrapped DEKs and cannot open any of them.
- PRF runs between the browser and the authenticator. The client adds
  `prf.eval` to the options itself and strips the output from what it sends;
  the server learns only that PRF is available, which affects the UI and no
  security decision. The PRF input is one constant for every account, so a
  discoverable sign-in can ask for it before the account is known.
- After an unlock, the DEK's raw bytes stay in memory for ten minutes, so a
  passkey added then can wrap it without another prompt. IndexedDB keeps only
  a non-extractable copy.
- When no wrapper is left that the user can open, Preferences › Privacy &
  security › "Start over" deletes the wrappers, recovery codes, board
  accounts and saved service keys.

## Recovery

### Recovery codes

- The browser makes ten codes of 128 random bits (Crockford base32 in groups
  of four). HKDF gives each code a proof, whose SHA-256 the server keeps in
  `recovery_codes`, and the key that wraps the DEK. The server never sees the
  wrapping key, even while a code is used.
- A code names its account, so sign-in takes the code alone. Using it spends
  the code, hands back its wrapper once and deletes it, signs out every other
  device, counts as a recent proof and opens Passkeys to add a new one.
- Passkey-only accounts must have recovery codes. New codes need a recent
  proof.

### Email

- **A verified email gets the account back (decided 2026-12-13).** People
  keep their inbox and lose recovery codes. Whoever controls the inbox can
  take the Tanaka account, but not the board accounts, because the email
  cannot open the vault. A reset restores the vault only if a wrapper other
  than the password remains, and the UI says so.
- Mail links are one-time tokens (SHA-256 in `account_links`, an hour, one a
  minute per kind) in the fragment of a client page. Opening the page changes
  nothing; a button posts the token, because some mail scanners open links
  with scripts running. The link's origin is checked against the trusted host.
- Mail goes out in the background, so response timing does not reveal
  whether an account exists. Only a verified address (`email_verifications`)
  gets recovery links or notices.
- The verified address is told when a passkey is added or removed, the
  password is removed, a recovery code is used, new codes are made, the email
  changes or is removed, the account is recovered by email, or the vault is
  reset. Notices name the change, the time and the device, with no location.
- "This was not me": a changed email sends the old address a link valid for a
  week. It restores the address, ends every unused link, signs this device in
  and every other out, and opens Passkeys, since whoever changed the email may
  have added one.

## Board credentials

- Each board connection belongs to one Tanaka account. Album sharing never
  shares the owner's credentials or grants access to restricted posts.
- **Danbooru credentials in URLs (decided 2026-12-13).** Danbooru requests go
  straight from the browser with `login` and `api_key` in the query, reads and
  writes. This is an accepted risk:
  - Cloudflare ends TLS and the board owns the credential, so an
    `Authorization` header would hide the key only from their logs, from
    parties who receive it anyway.
  - A cross-origin request with that header needs a preflight, which fails
    under a Cloudflare challenge. A form body does not work either: Danbooru
    treats it as a cookie session without a CSRF token.
  - Relaying through the server would let it see every key in plaintext,
    against the vault's model, break keys restricted to the user's IP, and
    share one address for Danbooru's rate limits.
  - The user's lever is the key itself: only the permissions Tanaka lists,
    and an IP restriction where it suits them.
- A Moebooru account is an API key or the password hash (SHA-1 with the
  board's static salt, as good as the password). Writes go through the server
  with the credentials in a form body. Signed reads carry them in the query,
  like Danbooru's.
- **Optional signed read relay (decided 2026-12-23).** When an instance cannot
  be read directly from the browser (no CORS headers or plain HTTP), the board
  owner may explicitly opt in per board (`allow_relay_reads`, off by default)
  to let Tanaka send read-only requests with the unlocked credential via
  `POST /tanaka-api/profile/boards/{board}/api/{path...}`. The credential is
  sent in the request body (never the URL), requires CSRF, is used only for
  that single request in memory, is never stored or logged, and never applies
  to shared albums. Upstream error bodies are not echoed for signed relay
  calls. Direct CORS-capable boards never use this path.
- Signed URLs do not leak through the client's own surfaces: errors carry
  only the status and body, the client has no `console` calls, the service
  worker caches only unsigned reads, signed reads never use the unsigned `GET`
  relay, and the server neither logs nor returns board errors. A `url.Error` is
  reduced to its cause, because its text quotes the whole URL.
- **HTTP boards stay allowed, at the user's own risk.** Connecting an account
  on an `http://` board warns that the details travel unencrypted.
- The board relay refuses loopback, private, link-local and other non-public
  addresses after DNS resolution, so a hostname cannot rebind to one.
- **Reverse image search (SauceNAO BYOK and image URL fetch).** SauceNAO omits
  CORS headers, so `POST /tanaka-api/reverse-search/saucenao` forwards the
  uploaded image and the unlocked personal `api_key` from the multipart form
  body (never in the URL). For non-CORS image URLs,
  `POST /tanaka-api/reverse-search/fetch-image` downloads the image through an
  SSRF-protected client (refusing loopback, private, link-local, and other
  non-public addresses after DNS resolution across up to three HTTP/HTTPS
  redirects), caps responses at 12 MB, and validates JPEG/PNG/WebP/GIF magic
  bytes. Both routes require a signed-in session and CSRF, are throttled, keep
  keys and images in memory for that single request only, never store or log
  either, and never echo upstream error details.

## Account data

- Export and deletion are scoped to the session's own account and need CSRF.
  The export excludes credentials, session handles, sharing tokens and webhook
  destinations. Details are in [technical/accounts.md](technical/accounts.md).
