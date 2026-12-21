# Albums

## Link previews

Share & settings keeps Copy independent of Preview. The owner can publish
a separate snapshot for the read-only link and for each invitation. The
first picture fills the left panel of a collage. Choosing a new selection
or changing the album title never silently replaces a published snapshot.
Use default removes it. Messaging clients may retain their own copies.

Migration 26 stores one draft and one published JPEG per link. The server
accepts one to three distinct visible items, verifies General on the public
board and uses the same bounded JPEG/PNG decoder and cropper as avatars.
Moebooru's combined rating cannot establish General. Verification happens
when making the snapshot. Later changes on the external board do not
refresh it. Drafts are owner-only and may be published for 15 minutes.
The public /og/ path uses an independent random image identifier. Every
HTML and JPEG read checks the current link, invite quota/expiry, visibility
and policy. Removing an item cascades to its cards. Expired drafts and
obsolete cards are pruned hourly. No board calls happen on crawler reads.

Check both link types with TestLinkCard and the two collage layouts with
TestCardLayout. A rejected picture names its one-based selection number,
board and post ID. Check that the matching thumbnail is marked until the
selection changes. On narrow screens verify Copy, Preview, editing a draft,
publishing, restoring the default and opening a second invitation. Use
synthetic pictures and verify stale image URLs stop working after reset.

## Shared albums: members, rating policy, approval (2026-12-18)

Status: Stage 1 and Stage 2 implemented on `shared-albums` (roles, invites,
board registry, 3-state rating policy, server verification, approval queue).
The aim is albums several people write to ("multiplayer albums" from the
original plan), with the owner deciding who may write, which ratings the album
allows or holds for approval, and whether it can be read without signing in.
[Webhooks](webhooks.md) build on this: an album can post to a channel, so what
gets in must be trustworthy.

**Observed (in the code).**
- `albums` has an owner (`user_id`) and a `share_token`. Reading by link is
  open to anyone with the token, and setting or clearing the token turns it
  on and off. There is no listing and no other form of public access.
- Every album route previously resolved the album with `ownedAlbum`
  (`server/albums.go`): only the owner read their album list, searched it,
  and wrote items.
- `album_items` held `album_id`, `board`, `post_id` without who added an item
  or its rating. Ratings and tags were saved only in `profile_post_tags` for
  the user who sent them.
- Album media is resolved through the boards' public reads, so membership
  does not change what a board lets a reader see.
- The client mirrors albums per account and replays offline writes through its
  outbox ([offline](offline.md)). A write the server refuses must not be
  replayed forever; `outbox.ts` must distinguish permanent 403/422 refusals
  from session/CSRF retries and reconcile the local mirror on refusal.

**Decision: roles.** An album has an owner and members.
- The owner can do everything: rename and delete the album, add and remove any
  item, approve or reject pending items, invite and remove members, set the
  rating policy, turn the read-only link on and off, manage the album's
  webhooks.
- A member can read the album, search it, add items, and remove the items they
  added (and withdraw their own pending items). They cannot remove other
  people's items, change settings or invite anyone.
- A reader with the link (no account needed) can read visible items the rating
  policy allows.
- Not now: a moderator role who removes anyone's items, and a switch allowing
  members to remove any item.

Reading is always open to members, even when the link is off. The link is
independent of membership.

**Decision: shared board registry (`boards`).**
- `boards` (`key` PK, `base`, `family`, `verified_at`) holds known boards so
  both the server (for rating verification) and clients (for shared albums and
  links to custom boards) can resolve a board key without guessing `https://`
  or re-running live detection.
- Seeded with the built-in catalog and updated on verified detections. An
  unverified user entry never overwrites a verified row, and `https://` is
  never downgraded to `http://`.
- No public listing endpoint: album responses (`GET /albums/{id}`,
  `GET /albums/shared/{token}`) include a `boards` map only for non-catalog
  boards referenced by items in that album.

**Decision: membership & invites.**
- `album_members` (`album_id`, `user_id`, `joined_at`), unique per pair. A
  member row means write access; the owner is not a row.
- `album_items.added_by` (nullable `user_id`, `on delete set null`). The
  migration backfills existing rows to `albums.user_id`, so `null`
  unambiguously means a deleted account. Deleting an account keeps its items.
- `album_items.rating` (nullable `varchar(2)`) is stored on every add (even
  solo albums without a policy yet), and existing rows are backfilled from the
  owner's `profile_post_tags` where present.
- Invite by link: `album_invites` holds a token, `album_id`, optional
  `expires_at`, optional `max_uses`, `uses`, `revoked_at`, `created_at`.
  Inviting by email or username is out: it shows which accounts exist.
- Opening `/albums/invite/:token` (`GET`) never mutates state (protects
  against link-preview bots and accidental clicks): it shows an album preview
  and joins only on an explicit `POST` button click, or sends guests through
  sign-in first. Expired, revoked, used-up and unknown invites return the same
  error.
- The owner sees members (with join time and item count, since `users.name` is
  not unique) and can remove one. Removing a member keeps their items. A member
  can leave.
- Limits: members per album, items per album, pending items per album/member,
  and a writes-per-minute throttle per member.
- Replace `ownedAlbum` with an access check (`albumAccess(minRole)`), and
  update `favorite_search.go` (`savePostTags`, `unindexedSQL`, `searchAlbum`,
  `suggestAlbumTags`) and album cover queries to respect both membership and
  the rating policy.

**Decision: 3-state rating policy and approval (Stage 2).**
- The owner sets a rule per rating (`safe`, `sensitive`, `questionable`,
  `explicit`) in `albums.ratings`: `allow`, `approve`, or `block` (default:
  all `allow`).
- `album_items.status` (`visible` | `pending`), `rating_verified` (bool),
  `rating_checked_at` (timestamp).
- `block` refuses new writes and hides existing items above the policy without
  deleting them (loosening brings them back). Hidden items are absent from
  member views, search/facets, covers, shared links and webhooks; the owner
  sees a notice with a toggle to inspect or remove them.
- `approve` puts a member's addition into `pending`: visible only to the owner
  (for Approve/Reject) and to the member who added it (with Withdraw), never
  to other members, shared links, or webhooks until approved.
- **Moebooru `"gs"` (combined Safe):** evaluated by the stricter of `safe` and
  `sensitive` (`block` > `approve` > `allow`). In an album that allows
  `safe` and holds `sensitive` for approval, a Moebooru Safe post goes to
  `pending` for the owner.
- **Trust in a rating:**
  - *Verified*: the server read the post from the board itself (using `boards`
    with per-board pacing and a short in-memory cache) and took its rating.
  - *Claimed*: the rating came from the client.
  - The owner answers for the album: owner additions attempt best-effort
    verification and otherwise store as `claimed` and `visible`, and count as
    trusted for the album and its webhooks.
  - A member's addition into an album with any `approve` or `block` rule is
    verified by the server. If the server cannot verify the board (e.g.
    Konachan refusing Render's address), the item lands in `pending`
    (`rating_verified = false`) so the owner's browser can read the post
    directly and approve or reject it, instead of dead-ending.
  - Boards returning no known rating are refused/held in limited albums.

**Relay constraint (measured 2026-12-18, see [boards](boards.md)).** From
Render the relay reads Danbooru, Safebooru, Testbooru and yande.re, so a member
can add to a limited album on them directly. Konachan refuses Render's address
with a Cloudflare block page (a home address is not refused), so Konachan
additions by members into restricted albums fall into the owner's `pending`
queue until production hosting or a Worker fetch point resolves it.

**Shared-album relay for guests.** Boards that omit CORS headers or serve plain
HTTP cannot be read directly by an unsigned browser. `GET /tanaka-api/albums/shared/{token}/relay/{board}/{path...}`
(`server/board_proxy.go`) lets an anonymous reader of a shared album fall back
through the server without an account. It accepts only post-by-ID reads (up to
100 IDs), reconstructs a clean upstream query, resolves the board from the
server's `boards` registry (falling back to the owner's `profile_boards`),
checks that every requested post is a `visible`, policy-allowed item in that
album, and caches responses briefly in memory (5 min, bounded). Requests that
still fail in `AlbumItems` name the failing board and offer **Sign in** instead
of **Try again** whenever `needsSignInToRead` applies. Speculative note lookups
in `PostNotes` stay quiet when `hasNotes` is unknown or `needsSignInToRead`
applies. Boards that refuse the server's egress address still fail until
hosting or a Worker fetch point resolves it.

**Potential follow-up.** Extending the shared-album relay to allow `/notes.json`
and `/note.json` (and optionally post comments/commentary) scoped to visible
items of that album so guests opening a post from a shared album on a
relay-only board can also read its notes without signing in.

**Check before shipping.**
- In the album grid and filtered results, the post menu offers Remove from
  album for editable items only. It removes just that board/post pair.
  Keep Add to album available and omit removal on public share links.
- A member can add and remove their own item, and cannot remove another's
  item, change settings, delete the album or invite; the owner can. A
  non-member signed-in user gets the same answer as a stranger.
- Opening an invite link with `GET` does not join; `POST` joins. A revoked,
  expired, or used-up invite joins nobody.
- Removing a member keeps their items; deleting an account keeps them too,
  and sets `added_by` to null.
- Album search, tag suggestions and album covers work for members and never
  leak blocked or pending items.
- A changed client sending `rating: "g"` for an explicit post into a limited
  album is verified or held pending, never accepted as claimed from a member.
- Blocked and pending items are absent from other members, shared links and
  webhooks; widening the policy or approving shows them again.
- A refused offline write ends in a message, reconciles the local mirror and
  leaves the outbox.
- Run the first member write on Testbooru, before a real board.
