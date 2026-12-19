# Webhooks

## Outgoing webhooks (2026-12-19)

Status: implemented on branch `webhooks` (pending live Discord test and final Preferences icon/animation). The aim is to let a user send a message
to Discord, or to an automation tool (n8n, Zapier, Home Assistant), when they
favorite a post or add it to an album. Tanaka does not grow a workflow engine:
a webhook is a fixed set of options, and the generic JSON format is the way
into any other tool.

**Observed (in the code).**
- A favorite always lands in `profile_favorites`, with or without board sync
  (`profileFavorite` in `server/boards.go`). With sync on a Moebooru board the
  server casts the vote first; on Danbooru2 the browser writes the board before
  calling Tanaka. The server therefore sees every favorite, and a failed sync
  does not decide whether the favorite exists.
- Album items are written by `addAlbumItem` and `removeAlbumItem`
  (`server/albums.go`) and today only the album's owner can write
  (`ownedAlbum`), so an album event is always the owner's own action. Members
  who write ([albums](albums.md)) change that.
- Both inserts use `on conflict do nothing`. Repeating a request or replaying
  the client outbox is harmless, and an event has to be emitted only when a
  row was actually inserted or deleted.
- Favorite imports from a board (`importBoardFavorites`) write the same table.
  Without a filter, the first sync of a large account would send one message
  per favorite.
- `gallery_activity` is the visit history (searches and posts opened), not an
  event log. It is not the event source.
- The client outbox (`outbox.ts`) replays offline writes later and in bursts,
  so an event reaches the server when the write does, not when the user acted.

**Decision.** There are two kinds of hook, and both fire after the write is
stored. Each event is a row in a delivery queue in Postgres, written in the
same transaction as the favorite or album change. Call the queue
`webhook_deliveries` and keep the word "outbox" for the client.
- A *personal hook* belongs to an account and fires only for that user's own
  actions, in any album they write to, as a member or owner.
- An *album hook* belongs to an album and is managed by its owner. It fires
  for the actions of any member in that album, with who added the item in the
  payload. It is the shared channel for a shared album.

Each message names the member who acted, so a member's display name reaches a
channel the owner chose. An album shows its members that it posts somewhere,
so they know before they add. A hook dies with its album or account, and a
removed member's later actions no longer reach album hooks.

**Events.** `favorite.added`, `album.item_added`, `album.created`. Removals
(`favorite.removed`, `album.item_removed`) are cancellations first (see Delay).
Sending them as messages is a separate option, off by default, because
a misclick would otherwise fill the channel with noise. Album hooks may also
send `album.member_joined`. Every event carries an origin: `user` or `sync`.
Webhooks fire for `user` only unless the hook sets otherwise.

**Hook configuration.** One row in `webhooks` per hook, with the user who owns it, an album for an
album hook (null for a personal hook), a name,
the target URL (encrypted with `APP_KEY`, like board credentials), a format
(`discord` or `json`), an enabled flag, a failure counter, and a `config`
`jsonb` column with a version number. Options inside it:

- Events, and an optional scope of one album or one board.
- Content toggles: preview, link to the source post on the board, link to the
  post in Tanaka, tags, album name, note. Discord builds an embed from them;
  JSON puts them in the payload.
- Delay in seconds, 0 to 3600 (see below).
- Filters: ratings to send (so explicit posts can stay out of a public
  channel) and origin. Tag filters can come later.
- A secret for the `json` format. Each request carries an HMAC signature of
  the body so the receiver can verify it came from Tanaka.

Adding options means adding keys to `config`, not a migration. Reading an
older version fills in defaults.

**Delay.** One setting covers both "I changed my mind" and "I added five
things". A delivery row has `deliver_after` (event time plus the hook's delay).
- Undo: removing the favorite or the album item while the row still waits
  deletes it. For the receiver, nothing happened. After sending, a message
  cannot be taken back, and the UI says so next to the field.
- Grouping: when a row comes due, the worker takes all due rows of the same
  hook, and sends them as one message with several previews. This also keeps a
  hook under Discord's rate limit (about 30 messages a minute per webhook).
- With delay 0 a hook sends at once, without grouping.

**Delivery.** A worker in the server process polls rows that are due, with
`for update skip locked`, so a second instance does not send twice. Failures
retry with a growing back-off for a day. A 4xx other than 429 counts as a
failure of the hook, not the message. After repeated failures the hook turns
itself off and the account page says why. The last deliveries of each hook
(time, status, a short response) are kept for a few days. "Send a test" posts
a sample event, using the real format.

**Security.**
- The server calls a URL the user chose, so block server-side request forgery:
  resolve the host once, refuse loopback, private, link-local and metadata
  addresses, connect to the checked address, and do not follow redirects.
  Allow `https` only. Limit time, redirects and response size.
- The URL of a Discord webhook is a credential. Store it encrypted and show
  it shortened in the UI. Never write it to logs or error messages.
- Payloads contain public data only: board key, post ID, source URL, a preview
  URL taken from the board's public read, and the user's own album name. They
  never contain board credentials, session data or private album contents.
  The user decides whether a preview belongs in the channel, and the rating
  filter helps with that.
- An album's rating policy is a hard ceiling on what its hook sends, whoever
  added the item (see [albums](albums.md)). The hook's own filter can only
  narrow it. A `pending` item sends nothing until the owner approves it; a
  member's item whose rating is not verified for the album sends nothing,
  while the owner's own additions (verified best-effort or claimed) are
  trusted. The rating is read again just before delivery, because the delay
  leaves room for the owner to tighten the policy: rows above it are dropped,
  not sent. Previews join a message only after that check.
- An album hook on an album without a limit says so in its settings: the
  owner answers for what members add.
- Limit hooks per account and events per hook per minute, and keep the settings
  endpoints under the existing session and CSRF flow.

**UI.** Webhooks live in their own **Preferences › Webhooks** section (`#webhooks`, with a temporary placeholder icon until the final anime icon and activation animation are added) and in an album's **Share & settings › Webhooks** tab (`albumManageDialog.vue`), sharing `webhookEditorDialog.vue`.
Defaults are cautious: previews set to `General only`, delay 10 seconds,
origin `user` (with an explicit warning on `Include board sync imports`).
Options other than URL, format and events sit in a collapsed `<details>`
section; removal events (`favorite.removed`, `album.item_removed`) are off by
default, shown inline for `JSON` and tucked into Options for `Discord`. A
Discord hook needs only the URL. Albums with an enabled hook show `posts to
webhook` in their subtitle and a notice in `Album info` for members.

**Check before shipping.**
- Favorite and album add/remove each queue exactly one row; a repeated request
  queues none.
- Removing within the delay drops the row; removing after delivery does not
  resend or retract.
- A board import queues nothing with the default origin filter.
- Five album adds within the delay produce one message with five previews.
- A URL resolving to a private address, and a redirect to one, are refused.
- Two instances never send one row twice; a failing hook turns itself off.
- An album hook sends a member's addition with their name; a member removed
  from the album, or an item above a tightened limit, sends nothing.
- A false rating sent by a changed client never reaches a limited album's
  channel.
- Run the first live delivery against a real Discord test channel, with a
  sample event, before the user tries it.

**Open.**
- Replace the temporary placeholder `client/src/icons/preferences/webhooks.svg`
  with the final anime icon and add its activation animation in
  `client/src/pages/profile/preferences.vue`.
- Live Discord channel verification with a real webhook URL.
- Custom message templates with placeholders. Not now: they need an
  escaping story, and the toggles cover the requests so far.
- Read-only API tokens or a per-album Atom feed as a polling alternative for
  tools that cannot receive webhooks.
