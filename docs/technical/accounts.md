# Accounts

## Account security: proxy, cookie and sign-in limits

The decisions live in "Proxies and limits" in the [security model](../security-model.md).

**Observed (in the code).** The server trusted no proxy, so Laravel Go stripped
`X-Forwarded-*`. On Render, TLS ends at the proxy, so `SecureAuto` saw plain
HTTP and the session cookie most likely went out without `Secure`. Every
route throttle keyed on the proxy's address, which made the sign-in limit of
10 per minute shared by all visitors.

**Implemented.** `server/main.go` trusts the calling proxy when `RENDER` is
set (`TANAKA_TRUSTED_PROXIES` overrides it) and then always marks the session
cookie `Secure`. `loginAccount` uses `auth.Validate` and `auth.Login` and
counts failed sign-ins per email and address (5 per 5 minutes, cleared on
success) and per email (50 per hour). A refusal is a 429 with `Retry-After`.
Counters stay in the in-memory cache.

**Verified.** `go test ./...` with `TANAKA_TEST_DATABASE_URL` on the Neon
`dev` branch: proxy configuration, `Secure` with and without `RENDER`, and
login limits for several addresses behind one trusted proxy (one address is
locked out, another still signs in, success clears the failures).

**Staging (2026-12-13).** On the Render staging service the session cookie
carries `Secure`, so `RENDER` is set there. Trusting only the calling proxy
(`*`) showed the visitor as `10.27.102.5`: a request passes several internal
Render proxies. Trusting only the private networks then showed `::1`: the
proxy that calls Tanaka is on loopback inside the service, and its headers
were dropped. Trusting loopback as well showed `172.68.213.200`, a Cloudflare
address: Cloudflare sits in front of Render. Tanaka now trusts loopback, the
private networks and Cloudflare's published ranges on Render, so the visitor
is the last address in `X-Forwarded-For` outside them, the one Cloudflare
added. A test replays the staging chain. A Cloudflare Worker can forge the
address; only the per-address sign-in limit and the device list rely on it.
Cloudflare's ranges are copied into `server/main.go` and need refreshing if
Cloudflare changes them.

Verified on staging: the signed-in devices list shows the visitor's public
address.

**Open.** Repeat both checks on production after the release.

## Account security: signed-in devices

See "Sessions and devices" in the [security model](../security-model.md).

**Implemented.** `server/sessions.go` lists the user's unexpired rows in
`sessions` under a hash of the session ID. It signs out one device (deleting
its row) or all others (`DestroyOtherSessions`). Both rotate the user's
remember token and issue this device's remember cookie again when it had one.
Preferences › Account & security shows the devices by browser and system,
with the last activity and address. `readAccount` locks the vault when the
server no longer knows the user this device had signed in, so the key does
not outlive the session.

**Verified.** `go test ./...` on the Neon `dev` branch: one device signed out
while the others keep their sessions, a remember cookie fails after the
rotation, "Sign out all" keeps this device and its remember cookie, the
current device cannot be removed by its ID, and another account's ID is not
found. `npm run typecheck` and `npm run build` pass.

**Open.** UI check in two browsers. No test covers the vault locking on a
lost session.

## Account security: board credentials out of URLs

See "Board credentials" in the [security model](../security-model.md).

**Implemented.** The server's Moebooru favorite vote sends `id`, `score`,
`login` and `password_hash` as a form body; Moebooru reads them from `params`,
which merge the query and the body. Danbooru requests keep `login` and
`api_key` in the query, writes included. With the credentials in a form body,
Testbooru refused a favorite with 403, while the same favorite with them in
the query was saved: Danbooru's `SessionLoader` reads API credentials only
from `request.query_parameters` or an `Authorization` header, and a POST
without them is a cookie session that needs a CSRF token. A cross-origin
`Authorization` header needs a preflight, and a preflight carries no cookies,
so it cannot pass a Cloudflare challenge. The board client on the server
drops the URL from a transport error. The account form warns on `http://`
boards.

**Verified.** `go test ./...` on the Neon `dev` branch, with fixtures that
refuse a vote whose credentials are in the URL. `npm run typecheck` and
`npm run build` pass.

**Relay and User-Agent (2026-12-13).** Danbooru answers API clients with a
custom User-Agent (danbooru/danbooru#5455). Tanaka's server sends
`Tanaka/1.0 (image board browser)`. From a residential address, `/posts.json`
returned JSON on danbooru and testbooru for that agent and for
`Go-http-client`, a challenge for a browser agent on danbooru, and a
challenge on safebooru for every agent. On Render staging the relay returned
JSON for danbooru and testbooru and was refused by safebooru. Account
requests still go straight from the browser (see "Board credentials" in the
[security model](../security-model.md)).

*Update (2026-12-18).* The board probe ([boards](boards.md#board-probe-why-a-board-refuses-the-server))
found Danbooru, Safebooru and Testbooru answering JSON from Render staging for
this agent, for the contact form of it and over HTTP/2, so the refusals above
no longer hold for them. Konachan refuses Render's address.

Verified (2026-12-13): favorites and comments on Testbooru with the
credentials in the query, and a Konachan favorite vote with the form body,
locally (Konachan refuses Render's address).

## Account security: confirming it's the owner

See "Re-authentication" in the [security model](../security-model.md).

**Implemented.** Sign-in, registration and `confirm-password` record
`auth.confirmed_at` in the session (`server/reauth.go`). Routes behind
`recentAuth` refuse with 403 and `reauthenticate: true` once the proof is
older than 10 minutes. Signing devices out is behind it. The client's
`withConfirmation` opens the password dialog (the vault unlock dialog in a
"Confirm it's you" mode, which also unlocks board accounts) and retries once.

**Verified.** `go test ./...` on the Neon `dev` branch: a session restored
from a remember cookie gets 403 with `reauthenticate`, a wrong password keeps
it refused, the right one lets it sign devices out, and the proof survives
the session that signing out issues again. `npm run typecheck` and
`npm run build` pass.

**Open.** UI check of the dialog in confirm mode.

## Account security: passkeys

See "Passkeys" in the [security model](../security-model.md).

**Implemented.** `server/passkeys.go` with `go-webauthn/webauthn`: the
`webauthn_credentials` table and a random 64-byte `users.webauthn_handle`
(migration `2026_12_13_000010_passkeys`). Adding, renaming and removing a
passkey need a recent proof; removing one signs the account's other devices
out (`credentialsChanged`). Sign-in takes a discoverable credential and
counts as a recent proof; "Confirm it's you" accepts the account's own
passkeys. On the client, `modules/passkeys.ts`, a "Sign in with a passkey"
button and passkeys in the email field's autofill (renewed every four
minutes, before the five-minute ceremony ends), a "Use a passkey" choice in
the confirm dialog when the account has one, and a Passkeys panel in
Preferences › Account & security. A new passkey is named after the browser
and system and can be renamed. After a passkey sign-in, board accounts stay
locked until the password unlocks them; a PRF wrapper now opens them too.

**Provider compatibility.** Run `node --test tests/passkeyResponse.test.mjs`
in `client/` to simulate a credential whose native `toJSON` rejects its
receiver. Only the PRF availability flag may leave the browser at registration.
Retest with the original Zen profile and provider on the same host, including
autofill. The form handles exceptions, so response conversion failures report
a fixed message to Bugsink without attaching the credential or original error.

**Verified.** `go test ./...` on the Neon `dev` branch runs every ceremony
against `descope/virtualwebauthn`: registration (64-byte handle, PRF and
synced flags kept), a replayed registration refused, sign-in on a new
device, refusals for another origin and for no user verification, a
request without the page's Origin refused, confirmation, and renaming and
removal limited to the owner. Removal signs other devices out, and the
removed passkey then gets 404. `npm run typecheck` and `npm run build` pass.

**Open.** Browser checks: Safari and Chromium on `http://localhost:5180`, a
phone on staging. The LAN address cannot hold passkeys (the RP ID cannot be
an IP).

## Account security: vault v2

See "The board vault" in the [security model](../security-model.md).

**Implemented.** A random DEK seals board secrets (`v2.` format, same AAD).
The vault password and each PRF passkey wrap the DEK; the wraps live in
`vault_wraps` (migration `2026_12_13_000011_vault_wraps`). A password unlock
of a v1 account migrates it: new DEK, every secret re-sealed, the password
wrap and the secrets stored in one transaction. Passkey sign-in and "Confirm
it's you" ask the passkey for PRF and open the vault when it has a wrap; the
unlock dialog offers a passkey that has one. A passkey added within ten
minutes of an unlock gets a wrap at once if its provider returns PRF at
creation; otherwise its row offers "Unlock board accounts". The PRF output
never reaches the server.

**Verified.** `go test ./...` on the Neon `dev` branch: a partial migration
is refused and leaves nothing, a v1 secret in a migration is refused, a
second device's migration and password wrap get 409, a PRF wrap needs one of
the account's own passkeys, replaces its earlier wrap and goes with the
passkey, and another account sees none of it. In Yab on localhost the real
`vault.ts` ran against an in-memory server: a wrong password migrates
nothing; migration re-seals both secrets and they open; a blob moved to
another board does not open; neither the password nor a secret reached the
server; a PRF wrap opens only with its own output and credential; a second
password unlock does not migrate again; the key restores from IndexedDB and
not after a lock (simulated, no authenticator).

**Open.** With a real authenticator: PRF at sign-in and at creation in
Safari and Chromium on localhost, and on a physical iPhone on staging.
Each device unlocks once after the update, since a v1 key is not restored.

## Account security: registration by mail link

See "Registration" in the [security model](../security-model.md).

**Implemented.** Registering with an email and a password mails a link and
makes nothing until the link's page is confirmed; a taken address gets a
"you already have an account" mail and the same answer. The new account's
email is verified. Pages opened from mail links act only on their button.
A password sign-in asks the browser to add a passkey without a dialog when
it supports conditional creation and the account has none.

**Verified.** `go test ./...` on the Neon `dev` branch. Every integration
test now registers through the mail (`registerThroughMail`, with the test
client sending the page's Origin on writes, as a browser does). The mail
test covers: no account and no sign-in before the link; one link a minute;
the link makes a verified account once; a taken address, in any case, gets
the same answer and one mail without a link. `npm run typecheck` and
`npm run build` pass.

**Open.** In a browser: registration end to end, and the conditional
passkey creation in Safari and Chrome with a saved password (it only
happens there, and silently).

## Account security: mail, and the shape of the users table

See "Email" in the [security model](../security-model.md).

**Constraint found.** `DATABASE_URL` goes through Neon's pooler, which
keeps prepared statements on its server connections. Laravel Go reads the
signed-in user with `select "users".* … limit 1`. After a migration added a
column to `users`, every such query failed with "cached plan must not
change result type" (SQLSTATE 0A000) until the pooler dropped those
connections; a new server process did not help. On Render this would sign
everyone out with a 500 after the deploy. So: **do not add or drop columns
of `users`** (or of another table read with `select *` through the pooler);
keep new account data in tables of its own, as `email_verifications` does.
Changing a column's nullability keeps the result type and is safe.
On the Neon `dev` branch the column from the first try of
`2026_12_13_000013_account_mail` was dropped by hand.

**Implemented.** Resend mail (log without a key). A verification link
after registration and on "Verify" or a changed email in Preferences ›
Account & security › Account; a passkey-only account can add or
remove an email. "Can’t sign in?" on the sign-in card offers a recovery code
or "Email me a link". `/account/recover` sets a new password (password
account) or signs in (passkey-only), signs other devices out and opens
Passkeys. Security notices go to the verified address. "Start over" under
Board credentials resets a vault nothing opens.

**Verified.** `go test ./...` on the Neon `dev` branch
(`TestMailVerificationRecoveryAndNotices`, mail captured in memory):
registration sends a link to the page's origin; an unverified address gets
no recovery link; the link verifies once, from another browser too; a
forged origin is refused; unknown and known addresses get the same answer;
a second link within a minute is not sent; checking a link does not spend
it; a short password is refused without spending it; recovery signs in,
signs the other device out, the old password stops working and the new
one works; a used link fails; a notice goes out; a changed email is
unverified, the old address hears of it, a link for the old address does
nothing; a password account keeps its email; the vault reset clears the
wraps and sends a notice. `npm run typecheck` and `npm run build` pass.

**Update.** Mails are HTML in Tanaka's voice; recovery says "Set a new
password" or "Add a new passkey" by the account. "This was not me" in the
email-change notice puts the old address back (`/account/revert`). The test
also covers the revert: the old address returns verified, the link works
once, other devices are signed out and links to the replaced address end.
`MAIL_PREVIEW_DIR` makes the test keep the mails it sends as HTML files;
they were checked in Yab.

**Open.** The pages in a browser and the HTML mails in real mail clients
(Gmail, Apple Mail, Outlook), light and dark.

## Account security: no TOTP, removing the password, the vault password

See "Passwords" in the [security model](../security-model.md); TOTP is deferred.

**Implemented.** Preferences › Account & security › Account. "Remove" the
login password once a passkey signs in and opens board accounts; the server
refuses otherwise and says why. Removal signs other devices out and keeps
this one signed in. In Board connections › Vault security, set or change the vault password, which only opens
board accounts. A passkey that alone opens the vault cannot be removed.

**Verified.** `go test ./...` on the Neon `dev` branch
(`TestRemoveLoginPassword`): refused without a passkey and while only the
password opens the vault; a vault password is replaced only on request;
after a passkey wrap the password goes, this device stays signed in, the
other is signed out, the password no longer signs in and its wrap is gone;
the only passkey and the only vault-opening passkey stay; the passkey still
signs in. `npm run typecheck` and `npm run build` pass.

**Open.** In a browser: remove the password, change the vault password and
unlock with it, and a passkey-only account setting a vault password.

## Account security: recovery codes and passkey-only accounts

See "Recovery codes" in the [security model](../security-model.md).

**Implemented.** Migration `2026_12_13_000012_recovery_codes`: `users.email`
and `users.password` nullable, `recovery_codes`, and recovery wraps in
`vault_wraps`. Sign-up offers "Create with a passkey" with the name alone;
the account gets a vault, a PRF wrap when the provider returns PRF at
creation, and ten codes shown once (copy, download, "I saved these codes").
Sign-in offers "Use a recovery code"; it spends the code, opens the vault
with the code's wrap, signs other devices out and opens Passkeys with a
prompt to add one. Preferences › Account & security shows how many codes
are left and makes new ones, which end the old ones. Accounts without a
password confirm and unlock with a passkey only.

**Verified.** `go test ./...` on the Neon `dev` branch: passkey sign-up with
a name only (no email, `hasPassword` false, default boards), a second
sign-up refused while signed in, the only passkey of such an account kept,
no password confirmation, exactly ten codes, sign-in on a new device with a
code alone (its wrap returned, nine left, the other device signed out, the
sign-in counts as a recent proof), a used code refused, new codes ending
the old ones, and the passkey still signing in. In Yab on localhost the real
`vault.ts`: ten distinct 26-character codes, a code typed in lower case
with spaces and "o" for "0" reads back, its proof matches only its own,
and its wrap opens the vault only for its own account (simulated, no
authenticator).

**Open.** Passkey sign-up in Safari and Chromium on localhost and on a
phone on staging; a recovery sign-in that opens board accounts.

## Account data and beta contact

Preferences → Account & security uses POST /tanaka-api/account/export and
DELETE /tanaka-api/account/data/{user} (append /passkey for WebAuthn).
Both require CSRF. Export accepts recentAuth for ten minutes. Deletion
always verifies the login password or a user-verified assertion in the
DELETE request itself. Only /passkeys/delete/options starts a deletion
ceremony. Sign-in, vault unlock and generic confirmation cannot replace it.
The path ID must match the session so an old confirmation cannot delete a
different account. Export uses a single PostgreSQL snapshot of the saved
library, profile, avatar, connections, history, pins, webhook settings and
devices. Keep the column list explicit and exclude credentials, session
handles, sharing tokens and webhook destinations. Local caches, unsent
changes and derived tag indexes are outside the export.

Deletion removes sessions and webhook deliveries naming the actor in the
same transaction as the user. Foreign keys remove owned data including
shared albums and clear attribution on contributions to other albums.
Publish album events only after commit. Sign-out clears the local identity,
vault key and mirror. Discard pending writes only for the deleted account.
Other offline devices, cached media, external board accounts and previously
sent webhooks are outside the server's control.

Run TestAccountData, TestPasskeys and TestSignOutOtherDevices against a migrated disposable
PostgreSQL database. Check account isolation, remembered sessions, credential
exclusion and a stale account ID. On mobile, verify the JSON download and
Cancel before testing permanent deletion on a disposable account.

About links to GitHub Issues by default. A build-time VITE_FEEDBACK_URL
overrides only the public feedback link. Security reports always go to
GitHub private vulnerability reporting. Before publishing this build,
check that the repository and linked files on neoslop are public and
that Issues and private vulnerability reporting are enabled. Verify the
private report form as a signed-in non-maintainer without submitting it.

## SauceNAO uploads

Laravel Go parses multipart input before the handler runs. Bind the API key
and `*web.Upload` from that input. Reading the raw body again returns EOF.
The route allows one file and 5 MiB total, including multipart overhead.
The proxy checks the image signature and enforces the 4 MiB image limit.
Keep `ParseInput` in `TestSauceNAOProxyMock` to reproduce the router's behavior.
