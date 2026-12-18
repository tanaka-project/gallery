# Tanaka account security

This document is the plan for passkeys, two-factor sign-in and the related
work on the vault, sessions and board credentials. Work through it from top to
bottom. Each step lists its scope and its acceptance criteria. When a step
ships, mark it done in the [Plan](#plan) and record the observed behavior and
verification in [technical/accounts.md](technical/accounts.md), as AGENTS.md asks.
If a step changes a decision recorded here, update this document first.

Every write to a board is tested on Testbooru first, and each test write needs
the user's approval.

## Decisions

- **Display names are labels.** `users.name` is not unique: a password
  sign-in is identified by the email, and a passkey sign-in by the
  credential.
- **Passkeys on a phone are tested on staging only.** The RP ID cannot be
  an IP address, and LAN dev runs on one.

- **Passkeys are the preferred sign-in.** An account can be created with a
  passkey alone, choosing a display name, or with an email and password as it
  is today. Tanaka offers passkeys first.
- **The board vault is unlocked by any of several wrappers.** A random data key
  (DEK) encrypts board secrets. A wrapper encrypts the DEK, and there can be one
  for each unlock method: a vault password, each PRF-capable passkey, and each
  recovery code. The server stores only the wrapped DEKs and cannot open any of
  them.
- **The vault password is separate from the login password.** If a passkey or
  its provider does not support PRF, a passwordless user adds a vault password.
  It wraps the DEK only. The server never checks it and it cannot be used to
  sign in, so adding it does not weaken a passwordless account. When an
  account is created with a password, that password also becomes the account's
  first vault password, as it is today. Each still has its own wrapper.
- **Removing the password is optional.** A user who signed up with a password
  and now has a PRF passkey can remove the login password, and the vault
  password with it, to make the account passwordless.
- **Lockout guards.** The server refuses to remove the last sign-in method
  (password or passkey), and the last vault wrapper other than a recovery
  code. It enforces this from its records of which wrappers exist; it cannot
  check the cryptography itself.
- **Recovery codes are mandatory for passkey-only accounts.** Such an account
  has no email, so recovery codes are its only recovery path. Each code also
  wraps the DEK, so a recovery restores the vault as well as the account.
- **No TOTP for now (decided 2026-12-13).** Passkeys are the stronger way
  in, and TOTP would only half-protect the password: it stops a leaked or
  reused password but not phishing. Instead an account can drop its
  password (step 9), and a password sign-in offers a passkey. Step 8 and the
  TOTP parts of this plan (`login.pending`, `totp_*` columns,
  `pquerna/otp`) are deferred, kept here in case TOTP is asked for later.
- **HTTP boards stay allowed, at the user's own risk.** Connecting an account
  on an `http://` board shows a one-time warning that the password or key
  travels unencrypted.
- **Board credentials in URLs (decided 2026-12-13).** Danbooru requests keep
  `login`/`api_key` in the query, reads and writes, sent straight from the
  browser. This is an accepted risk:
  - Cloudflare ends TLS and the board is the credential's owner, so an
    `Authorization` header would hide the key only from their access logs,
    from parties who receive it anyway.
  - The client's own surfaces are audited (step 3).
  - The alternatives cost more. Danbooru reads credentials only from the query
    or the header, and a cross-origin header needs a preflight that fails
    under a Cloudflare challenge.
  - Sending account requests through the server with Basic auth would work
    for danbooru and testbooru from Render (checked on staging), but not for
    safebooru, which challenged every non-browser client on 2026-12-13
    (Render's relay reached it on 2026-12-18, see the board probe in
    [boards](technical/boards.md)). It would let the
    server see every key in plaintext, against the vault's model. It would
    break keys restricted to the user's IP addresses, share Render's address
    for Danbooru's rate limits, and leave two request modes.
  - The user's lever is the key itself: only the permissions Tanaka lists,
    and an IP restriction where it suits them.

  Moebooru account requests already go through the server, which sends
  writes as a form body.

## Findings in the current code

These were found on 2026-12-13 against `neoslop` at `d0f9fc1`. The plan
addresses each one.

| # | Finding | Where | Step |
|---|---------|-------|------|
| F1 | No proxy is trusted, so `X-Forwarded-*` is stripped. Behind Render's TLS termination, `SecureAuto` probably leaves the session cookie without `Secure` (not yet checked on production). | `server/main.go` `newApp`; framework `web/proxy.go`, `config.Secure` | 1 |
| F2 | Throttles key on `r.IP()`, which is Render's proxy, so `login 10/min` is shared by all users. Limiters are in memory (`CACHE_STORE=memory`) and a deploy resets them. | `server/main.go` routes | 1 |
| F3 | Sign-in has no per-account throttle. (`confirm-password` already has one: a route throttle keys on the user ID once signed in.) | `server/main.go` | 1 |
| F4 | The vault key is derived from the login password with PBKDF2, so a passkey sign-in cannot open it. | `client/src/modules/vault.ts` | 6 |
| F5 | The 400-day remember cookie starts a session straight from `guard.load`. If 2FA were only checked in `loginAccount`, the cookie would skip it. | framework `auth/guard.go` | 4 |
| F6 | No re-authentication window: `confirmPassword` answers `{confirmed: true}` and records nothing. | `server/accounts.go` | 4 |
| F7 | No way to sign out other devices, change or reset the password, or verify an email. Done: devices (2), reset and verification by mail (10). | — | 2, 10 |
| F8 | The Danbooru `api_key` goes in the query string on every signed read and write. Accepted; see Decisions. | `client/src/modules/boardAccounts.ts` `danbooruUrl`, `safebooru.ts` `DanbooruBoard.requestPath` | 3 |
| F9 | The Moebooru `password_hash` goes in the query string, on the server and on the client. It is SHA-1 with the board's static salt, so it works like the password. | `server/board_accounts.go` `boardAccount.call`, `safebooru.ts` `MoebooruBoard.requestPath` | 3 |
| F10 | The vault key stays in IndexedDB after the session expires or the server invalidates it. Only an explicit sign-out deletes it. | `client/src/modules/vault.ts`, `stores/auth.ts` | 2 |
| F11 | Registration reveals whether an email is taken (409). Done: registration by mail link answers the same (11). | `server/registration.go` | 11 |
| F12 | HTTP boards send credentials in plaintext. | `validProfileBase`, CSP `connect-src http:` | 3 (warning) |

Already in place: `auth.Login` regenerates the session ID. Session and
remember cookies carry a fingerprint of the password hash, so a password change
signs out other devices. The session payload is encrypted and SameSite=Lax.
`http.CrossOriginProtection` and CSRF guard writes. The board proxy refuses
private addresses after DNS resolution.

## Server architecture

### What Laravel Go provides (v0.2.0)

- `auth.Validate[U](r, login, password)` checks a password without signing in.
  It is meant for multi-step sign-in.
- `auth.Login(r, user, remember)` signs in without a password. Passkey
  sign-in, and the last step after TOTP, both use it.
- `r.Session().DestroyOtherSessions(userID)` deletes the user's other rows in
  `sessions`. The database store's `Write` with `Existing` only updates, so a
  request that overlaps the deletion cannot bring a session back.
- `auth.UpdatePassword` already signs out other sessions and remember cookies.
- Password reset (`auth.SendResetLink`, `auth.ResetPassword`), email
  verification (`auth.SendVerificationLink`, `auth.VerifyEmail`) and `mail`.

It has no passkey or 2FA support. Tanaka adds:

- `github.com/go-webauthn/webauthn` for ceremonies, challenges, sign counts
  and backup flags (BE/BS).
- `github.com/pquerna/otp` for TOTP.
- `github.com/descope/virtualwebauthn` (or similar) in tests, so `go test`
  runs whole ceremonies.

PRF runs between the browser and the authenticator only. The server never
sees its output. It records the client's report that PRF works, which affects
the UX only and makes no security decision.

### Data model

All migrations are additive and run on the Neon `dev` branch first.

- `users`
  - `email` and `password` become nullable. A passkey-only account has
    neither. Postgres allows several NULLs under the unique email index.
  - `webauthn_handle` bytea, unique: 64 random bytes. The authenticator gets
    this handle, never the user ID.
  - `totp_secret` text, encrypted with `crypt` under APP_KEY, because the
    server must read it. Also `totp_confirmed_at` timestamp, and
    `totp_last_step` bigint, which refuses a code that was already used.
- `webauthn_credentials`: `id`, `user_id` (cascade), `credential_id` bytea
  unique, `public_key` bytea, `sign_count`, `aaguid`, `transports`,
  `backup_eligible`, `backup_state`, `prf` bool, `name`, `created_at`,
  `last_used_at`.
- `recovery_codes`: `id`, `user_id` (cascade), `hash` (SHA-256 is enough,
  because the codes carry 128 random bits), `used_at`.
- `vault_wraps`: `id`, `user_id` (cascade), `kind` (`password` | `prf` |
  `recovery`), `credential_id` or `recovery_code_id` (nullable, cascade),
  `params` (salt, iterations, PRF salt), `wrapped` (an opaque blob). It
  replaces `account_vaults` once every client has migrated.

### State in the session

The session uses the database driver and is encrypted, so ceremonies need no
tables of their own.

- `webauthn.ceremony` holds go-webauthn's `SessionData`: the challenge, its
  kind and its expiry. A guest registration also keeps the chosen name and the
  generated handle here. A session runs one ceremony at a time, and the value
  is cleared on success or failure.
- `login.pending` holds `{user_id, remember, since, attempts}`. It is set after
  `auth.Validate` when the account has TOTP. It lasts 5 minutes and allows at
  most 5 attempts. The second step (TOTP, a recovery code or a passkey) calls
  `auth.Login(remember)`, so the remember cookie is issued only at that point.
- `auth.confirmed_at` is the re-authentication stamp. Sign-in sets it, and so
  does confirming a password, a passkey or a TOTP code. The middleware
  `recentAuth(10 * time.Minute)` guards every route that changes credentials.

### Sign-in flows

- **Passkey**: a discoverable credential with `userVerification: required` →
  `auth.Login`. It sets `auth.confirmed_at` and skips TOTP.
- **Password**: `auth.Validate`. With TOTP, set `login.pending`. Without it,
  call `auth.Login`.
- **Register with a passkey**: the server creates the `users` row only after a
  successful attestation, so an abandoned registration leaves no empty account.
  Recovery codes are generated immediately after.
- **Register with a password**: works as it does today, then offers to add a
  passkey.

### Invalidation

There is one helper:

```go
// credentialsChanged signs out every other device and its remember cookie,
// and keeps the current device signed in.
func credentialsChanged(r *web.Request, user *User) error
// new remember_token in the database
// + auth.Login(r, user, true) when this device sent a remember cookie, to
//   issue it again with the new token
// + r.Session().DestroyOtherSessions(id)
```

Call it when a passkey is removed, when TOTP is enabled or disabled, when a
recovery code is used, when the password is removed, and on "Sign out other
devices". Do not call it when a passkey is added. A password change already
goes through `auth.UpdatePassword`.

The framework's fingerprint is an HMAC of the `Password` field. Removing the
password changes it from HMAC(hash) to HMAC(""), so the framework also signs
out the current session; the final `auth.Login` covers that. For passwordless
accounts the fingerprint never changes, so invalidation relies on
`DestroyOtherSessions` and on rotating the remember token, not on the
fingerprint. No separate security stamp is needed.

The framework keeps one remember token per user, not one per device. Signing
out a single device therefore also rotates the token: every other remembered
device keeps its current session but signs in again once that session ends.
Per-device remember tokens would need Tanaka's own remember cookie in place
of the framework's. Revisit this if the trade-off bothers anyone in use.

### Throttles

- Behind Render, `m.Proxies` trusts loopback (the proxy that calls Tanaka),
  the private networks of Render's internal proxies and Cloudflare's ranges,
  so `r.IP()` is the address Cloudflare added to `X-Forwarded-For` (F1/F2).
  Trusting only the calling proxy (`*`) left an internal address. A request
  through a Cloudflare Worker can forge it, so no decision beyond the
  per-address sign-in limit relies on the address. `TANAKA_TRUSTED_PROXIES` overrides it.
- Sign-in: per IP as before (route, 10/min), plus failed sign-ins counted in
  the handler, because `Throttle.By` is a fixed string and cannot hold the
  email: `login:<email>|<ip>` 5 per 5 min, cleared by a successful sign-in,
  and `login:<email>` 50 per hour. The second limit can keep the owner from
  signing in with a password for up to an hour; a passkey sign-in avoids it.
- Second factor: `.WithKey("2fa:" + userID)`, together with the attempt count
  in `login.pending`.
- WebAuthn options endpoints: per IP, so a client cannot drain challenges.
- Counters stay in the in-memory cache. Tanaka runs one instance, a deploy
  that resets them is not something a visitor can trigger, and the database
  store would add a write to every throttled request, including the board
  proxy (decided in step 1).

### Relying party and hosts

- The RP ID must be a domain; **an IP address is not allowed**. Passkeys work
  on `localhost`, but LAN dev over `https://192.168.x.x` does not. Testing on a
  phone needs a hostname, for example `tanaka.local` with an mkcert certificate,
  or a tunnel.
- The RP ID and the allowed origins come from configuration, following
  `TANAKA_HOSTS` and `RENDER_EXTERNAL_HOSTNAME`.
- A passkey created on the dev host does not work on production, and the
  reverse is also true.

## Client: vault v2

- The DEK is a random AES-GCM key. When the vault is unlocked, the client keeps
  it in memory and in IndexedDB, non-extractable, as it keeps the
  password-derived key today.
- Wrapping needs an extractable DEK for a moment: either when the DEK is
  generated, or when another wrapper unwraps it in order to add a new wrapper.
  `wrapKey`/`unwrapKey` with AES-KW, or AES-GCM with the context as AAD.
  Immediately after, only the non-extractable copy is kept.
- Wrapping keys:
  - Vault password: PBKDF2-SHA256, 600,000 iterations, as today.
  - PRF: `prf.eval.first = salt` (a constant per account, stored in `params`)
    → HKDF → AES key.
  - Recovery code: HKDF from the code, which already has full entropy.
- The secret format becomes `v2` and keeps the same AAD `board:${user}:${board}`.
- **Migration from v1.** On the next unlock with the password, the client:
  1. generates the DEK,
  2. writes its password wrapper,
  3. decrypts every `board_connections.encrypted_key` with the old key,
  4. re-seals them with the DEK and saves them.

  The server keeps `account_vaults` until no v1 secret remains.
- **Lock on lost session (F10).** When `GET /account` returns `user: null` for
  a user who had been signed in on this device, the client calls `lockVault`
  for that user.

## Plan

Each step can be merged on its own. The checks from AGENTS.md apply to every
step: `npm run typecheck`, `npm run build` and `go test ./...`.

1. **Proxy, cookie and throttles** (F1, F2, F3). *Implemented on
   `account-security`, verified on staging and on production (2026-12-16).*
   - `m.Proxies` for Render; `cfg.Session.Secure = SecureAlways` in production.
   - Per-account throttles for sign-in; the limiter store stays in memory.
   - Done when `curl -I` against production shows `Secure` on
     `tanaka_session`, and a test shows two clients behind one proxy have
     separate limits. The tests pass. On production (2026-12-16) the cookie
     is `Secure` and sign-in works behind Render. Which address Render's
     `X-Forwarded-For` yields is not recorded separately (Render does not
     document the chain, and a Cloudflare edge in front of it could appear
     as the last entry).
2. **Sign out other devices, lock the vault on a lost session** (F7 in part,
   F10). *Implemented on `account-security`.*
   - `credentialsChanged` (`server/sessions.go`), `GET /account/sessions`,
     `DELETE /account/sessions/{id}` and `DELETE /account/sessions/others`,
     and the list under Preferences › Privacy & security › Signed-in devices.
     A session is named by a hash of its ID, which is the cookie value.
   - The client locks the vault when the session is lost.
   - Done when a test shows that after the request another session and its
     remember cookie stop working while this one keeps going.
3. **Board credentials** (F8, F9, F12). *Implemented on `account-security`,
   verified on Testbooru and, locally, on Konachan.*
   - Danbooru keeps `login`/`api_key` in the query, writes included. Danbooru
     reads API credentials only from the query string or an `Authorization`
     header (`SessionLoader` uses `request.query_parameters`). With them in a
     form body, Testbooru refused a favorite with 403 (2026-12-13): the
     request counts as a cookie session without a CSRF token.
   - The server's Moebooru `/post/vote.json` sends everything in a form body.
     A `url.Error` from the board client is reduced to its cause, because its
     text quotes the whole URL.
   - Moebooru reads `params`, which merge the query and the form body
     (`ApplicationController`, `params[:login] && params[:password_hash]`).
     A favorite vote on Konachan with the password hash in the form body
     works (locally; Konachan refuses Render's address).
   - `Authorization: Basic` on GET is not used. A cross-origin GET with the
     header needs a preflight, which carries no cookies and so cannot pass a
     Cloudflare challenge. A probe from a page on another origin (2026-12-13)
     read a plain `/posts.json` but failed with an invalid key both in the
     query and in the header, so the header case could not be told apart
     without a real key. Danbooru requests keep the credentials in the query.
   - Leaks of signed URLs: none found. zen-bridge errors carry only the status
     and body. The client has no `console` calls. The service worker caches
     only `/posts.json` with `tags`, `limit` and `page`, and `/posts/{id}.json`
     without a query. Signed reads never go through the relay. The server
     neither logs nor returns board errors.
   - Connecting an account on an `http://` board shows a note that its
     details travel unencrypted.

4. **Re-authentication** (F6). *Implemented on `account-security`.*
   - `server/reauth.go`: `auth.confirmed_at` in the session, set by sign-in,
     registration and `confirm-password`. The `recentAuth` middleware
     (10 minutes) answers 403 with `reauthenticate: true`.
   - Signing devices out needs it, so a stolen session cannot sign the owner
     out everywhere else. Every later credential route uses it too.
   - The client's `withConfirmation` asks for the password in the vault
     dialog, which also unlocks board accounts, and retries once.
   - Sign-in already goes through `auth.Validate` + `auth.Login` (step 1).
     `login.pending` moved to step 8: without a second factor nothing would
     use it or could test it.
   - Done when a test shows that a session restored from a remember cookie
     must confirm the password before signing devices out, that a wrong
     password does not count, and that the proof survives the session issued
     again. The test passes.
5. **Passkeys** (server + client). *Implemented on `account-security`;
   browser checks open.*
   - `webauthn_credentials` and `webauthn_handle`. `email` and `password`
     become nullable in step 7, when passkey-only accounts arrive.
   - Add a passkey to an existing account (`recentAuth`), sign in with a
     discoverable credential, and rename or remove one (`recentAuth`;
     removing calls `credentialsChanged` and keeps the last sign-in method).
   - "Confirm it's you" accepts a passkey as well as the password.
   - The client sends the PRF hint. A passkey's name starts as the browser
     and system ("Safari on iPhone") and can be changed; no AAGUID lookup.
   - After a passkey sign-in the vault stays locked until step 6; Unlock
     with the password opens it.
   - Registering with a passkey alone waits for step 7: without the PRF
     wrapper (step 6) and recovery codes (step 7), such an account could
     neither open its vault nor be recovered.
   - Done when go tests run every ceremony against a virtual authenticator,
     and the client works on localhost in Safari and Chromium. A phone is
     tested on staging only, where the RP ID is a real domain.
   - As built: the relying party is the request's host and the page's
     origin (HTTP only on localhost). Ceremonies last five minutes and wait
     in the session once. Registration asks for a discoverable credential
     with user verification, no attestation, and excludes the account's
     passkeys. A sign-in or confirmation that a cloned authenticator could
     have made (a sign count that went backwards) is refused. An unknown
     passkey gets 404, and the client then tells the provider to forget it
     (`signalUnknownCredential`); the list and removals keep the provider in
     step (`signalAllAcceptedCredentials`).
   - The client uses the browser's own JSON helpers
     (`parseCreationOptionsFromJSON`, `toJSON`) and `getClientCapabilities`.
     Browsers without them (before Safari 18.4, Chrome 133, Firefox 135)
     are offered no passkeys and keep the password; no polyfill is loaded.
6. **Vault v2** (F4). *Implemented on `account-security`; passkeys opening
   the vault checked OK (2026-12-16).*
   - `vault_wraps`, the DEK, wrappers for the password and PRF, and the v1
     migration.
   - Unlock after a passkey sign-in through PRF. Without PRF, offer a vault
     password.
   - Done when one test account goes through password sign-in, migration,
     passkey sign-in with PRF on another device, and opening the secrets.
     Record a physical iPhone separately from simulation.
   - As built: `vault_wraps` (`server/vault.go`) holds one password wrap
     per account and one PRF wrap per passkey (removed with the passkey).
     `POST /profile/vault/migrate` stores the password wrap and every
     re-sealed secret in one transaction, and refuses when another device
     migrated first or a v1 secret would remain. Writing wraps needs a
     recent proof.
   - The server never sees PRF: the client adds `prf.eval` to the options
     itself and strips the output from what it sends. At registration the
     server gets only `prf.enabled`. The PRF input is one constant for every
     account, so a discoverable sign-in can ask for it before the account is
     known; HKDF binds the derived key to the account.
   - The DEK's raw bytes stay in memory for ten minutes after an unlock (the
     recent-proof window), so a passkey added then wraps it without another
     prompt. Later, "Unlock board accounts" on the passkey's row asks to
     unlock first. IndexedDB holds only the non-extractable key; a v1 key
     there is not restored, so each device unlocks once after the update.
7. **Recovery codes and passkey-only accounts**. *Implemented on
   `account-security`; browser checks open.*
   - `email` and `password` become nullable; registering with a passkey and
     a display name, followed by the recovery codes.
   - Generate 10 codes after a passkey registration and on request
     (`recentAuth`); each code wraps the DEK.
   - Sign in with a code calls `credentialsChanged` and prompts for a new
     passkey.
   - Done when a test shows a used code fails a second time, and recovery
     restores the vault.
   - As built: the browser makes the codes (128 random bits, Crockford
     base32 in groups of four). HKDF gives each code two keys: a proof, whose
     SHA-256 the server keeps in `recovery_codes`, and the key that wraps the
     DEK (`vault_wraps`, kind `recovery`). The server sees only the proof, so
     it cannot open the vault even while a code is used. A code names its
     account, so sign-in takes the code alone; it is spent, its wrap is
     handed back once and deleted, every other device is signed out
     (`credentialsChanged`), and the sign-in counts as a recent proof.
   - Passkey sign-up (`server/signup.go`) creates the users row with a name,
     no email and no password, only after the attestation verifies, and adds
     the default boards. The browser starts a DEK, wraps it with the passkey
     when the provider returns PRF at creation, then makes and shows the
     codes, which must be confirmed as saved.
   - `User.Email` and `User.Password` are `*string`; the account JSON carries
     `hasPassword`, and an account without one confirms and unlocks with a
     passkey only.
8. **TOTP** (F5). *Deferred (see "No TOTP for now"); F5 is answered by
   passkeys and a password that can be removed.*
   - Enable it with a QR code and one confirming code, disable it with
     `recentAuth`.
   - `login.pending`: after `auth.Validate`, an account with TOTP gets the
     pending state instead of `auth.Login`. The second step (TOTP or a
     recovery code) signs in and issues the remember cookie.
   - Done when tests cover a replayed step, clock drift of ±1 step, the
     throttle, an expired `pending`, the attempt limit, and a remember cookie
     issued only after the second step.
9. **Vault password and removing the login password**. *Implemented on
   `account-security`; browser checks open.*
   - Add or change the vault password independently of sign-in.
   - Remove the login password, under the lockout guards and with
     `credentialsChanged`.
   - Done when tests show the guard refuses the last sign-in method and the
     last vault wrapper.
   - As built: `DELETE /tanaka-api/account/password` (`recentAuth`,
     `server/password.go`) needs a passkey, and, when the account has a
     vault, a passkey wrap (`prf`); a v1 vault must migrate first. It clears
     the hash and the password wrap in one transaction, signs the other
     devices out and signs this one in again, since the session fingerprint
     changes with the hash. A passkey whose wrap is the vault's only opener
     besides recovery codes cannot be removed.
   - The vault password starts as the login password (the first unlock
     wraps the DEK with it) and changes on its own: `POST
     /profile/vault/wraps` with `replace: true` replaces the password wrap.
     The unlock dialog asks for the vault password; confirming identity
     still asks for the login password.
10. **Mail**. *Implemented on `account-security`; browser checks open.*
    - Choose a provider and configure `mail`.
    - Email verification, then password reset. A reset does not restore the
      vault unless a wrapper other than the password remains, and the UI says
      so.
    - As built (`server/mail.go`): Resend from `tanaka@ovi.moe`, chosen when
      `RESEND_API_KEY` is set, the log otherwise. Mails go out in the
      background, so a response's timing does not tell whether an account
      exists, and plain text only.
    - Links are one-time tokens (SHA-256 in `account_links`, an hour, one a
      minute per kind) in the fragment of a client page (`/account/verify`,
      `/account/recover`). Opening the page changes nothing; it posts the
      token. The link's origin is the page's own, checked against the
      request's trusted host, so a forged Origin cannot send a token
      elsewhere (Go's cross-origin protection refuses it first).
    - Verification lives in `email_verifications` (user, address), not in
      `users`: see the pooler note in the technical notes. Only a verified
      address gets a recovery link or notices.
    - **Decision (2026-12-13): a verified email gets the account back.**
      People keep their inbox and lose recovery codes. So whoever controls
      the inbox can take the Tanaka account, but not the board accounts:
      the email cannot open the vault. Recovery codes stay the stronger way
      back. A recovery link sets a new password on a password account, or
      signs a passkey-only account in to add a passkey; either way every
      other device is signed out and the sign-in counts as a recent proof.
    - Notices to the verified address: passkey added or removed, password
      removed, recovery code used, new recovery codes, email changed (to the
      old address) or removed, account recovered by email, vault reset.
    - When nothing opens the vault, Preferences › Privacy & security ›
      "Start over" deletes its wraps, recovery codes and board accounts.
    - "This was not me": a changed email sends the old, verified address a
      link (a week, `account_links` kind `revert`). It puts the address back
      verified, ends every unused link, signs this device in and every other
      one out, and opens Passkeys: whoever changed the email held a recent
      proof and may have added a passkey.
    - The mails are HTML in Tanaka's voice (`server/mail_views.go`, one
      table layout with the logo from `/icon-192.png`); the framework makes
      the text part. Notices name the change, the time (UTC) and the device
      from the user agent, as the devices list does; no location, which would
      need a GeoIP service.
11. **Cleanup** (F11). *Done; the migration `drop_account_vaults` removes
    the table in this release.*
    - Registration that does not reveal a taken email (once verification is
      in place).
    - Remove `account_vaults` and v1 support after migration.
    - As built (`server/registration.go`): an email-and-password
      registration answers 202 and makes nothing. A new address gets a link
      (`registrations`, the password already hashed, an hour, one a minute);
      the link's page makes the account, verified, and signs it in. A taken
      address gets "You already have a Tanaka account" instead, once a
      minute. Changing the email of a signed-in account still says when an
      address is taken: that needs an account and a recent proof, and is
      throttled.
    - Pages opened from mail links (`/account/register`, `/account/verify`,
      `/account/recover`, `/account/revert`) act only on a button, since some
      mail scanners open links with scripts running.
    - After a password sign-in, `upgradeToPasskey` asks the browser for a
      conditional passkey creation (`mediation: 'conditional'`) for an
      account without passkeys: a password manager that supports it adds one
      without a dialog. This replaces TOTP as the nudge towards passkeys.
    - v1 can go once no account still needs it. On production, this counts
      the accounts whose board accounts are still sealed with v1:
      `select count(*) from account_vaults v where exists (select 1 from
      board_connections c where c.user_id = v.user_id and c.encrypted_key
      not like 'v2.%')`. At 0, remove the v1 code in `vault.ts` and
      `migrateVault`, then drop `account_vaults` in a later release. Before
      that, an account that has not signed in with its password since step 6
      still opens its board accounts.
    - Done 2026-12-14: the query returned 0 on production, and the v1 code
      is gone (the v1 unlock and migration in `vault.ts`, `migrateVault`,
      `PUT /profile/vault`, the `vault` field of `GET /profile/vault`).
      `account_vaults` stayed one more release, so an instance still running
      the old code during the deploy found it; migration
      `2026_12_16_000016_drop_account_vaults` drops it.

## Open questions

- Which mail provider?
