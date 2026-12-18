# Albums

## Shared albums: members, rating limit (2026-12-18)

Status: proposed, nothing implemented. The aim is albums several people write
to ("multiplayer albums" from the original plan), with the owner deciding who
may write, which ratings the album allows and whether it can be read without
signing in. [Webhooks](webhooks.md) build on this: an album can post to a
channel, so what gets in must be trustworthy.

**Observed (in the code).**
- `albums` has an owner (`user_id`) and a `share_token`. Reading by link is
  open to anyone with the token, and setting or clearing the token turns it
  on and off. There is no listing and no other form of public access.
- Every album route resolves the album with `ownedAlbum` (`server/albums.go`):
  only the owner reads their album list, and only the owner writes items.
- `album_items` holds `album_id`, `board`, `post_id`. It records neither who
  added an item nor its rating. Ratings and tags are saved by `savePostTags`
  for the user who sent them, not for the album.
- Album media is resolved through the boards' public reads, so membership
  does not change what a board lets a reader see.
- The client mirrors albums per account and replays offline writes through its
  outbox ([offline](offline.md)). A write the server refuses must not be
  replayed forever.

**Decision: roles.** An album has an owner and members.
- The owner can do everything: edit and delete the album, add and remove any
  item, invite and remove members, set the rating limit, turn the link on and
  off, manage the album's webhooks.
- A member can read the album, add items, and remove the items they added.
  They cannot remove other people's items, change settings or invite anyone.
- A reader with the link (no account needed) can read what the limit allows.
- Not now: a moderator who removes anyone's items, and an approval step where
  the owner accepts a member's addition before it shows (see Later).

Reading is always open to members, even when the link is off. The link is
independent of membership.

**Decision: membership.**
- `album_members` (`album_id`, `user_id`, `joined_at`), unique per pair. A
  member row means write access; the owner is not a row.
- `album_items.added_by` (nullable `user_id`). The migration is additive and
  leaves existing rows null, which reads as "added by the owner". Deleting
  an account sets it null and keeps the items.
- Invite by link: `album_invites` holds a token, the album, an expiry and an
  optional use count, and the owner can revoke it. Opening one while signed
  in makes the visitor a member; otherwise it carries them through sign-in.
  Inviting by email or username is out: it shows which accounts exist.
- The owner sees the members and can remove one. Removing a member keeps
  their items. A member can leave.
- Limits: members per album, items per album and a writes-per-minute throttle
  per member, so one account cannot flood an album.
- Every route that calls `ownedAlbum` today needs a decision about the role
  it requires; replace it with an access check that takes the minimum role,
  and review every album route when doing so. It is the security surface of
  this change, not a rename.

**Decision: rating limit.** The owner sets the ratings an album allows
(`albums.ratings`, a list; empty or null means all, as today). It is a
ceiling for the whole album: it applies to writes, to reading by members and
by link, and to everything the album sends out. The owner is bound by it too,
so "this album is safe for work" means the same to everyone. A hook's own
rating filter can only narrow it.
- Tightening the limit hides items above it. It does not delete them, so
  loosening it again brings them back.
- The album needs its own rating per item: `album_items.rating` and
  `rating_verified` (a flag, plus the time it was checked). The rating in the
  tag table belongs to one user and is not a source for the album.

**Trust in a rating.** The client sends a rating with an item, and a changed
client can send a false one, so the server cannot treat it as fact for
members. Two levels:
- *Verified*: the server read the post from the board itself and took the
  rating from that.
- *Claimed*: the rating came from the client.

The owner's client reads boards directly, as it must to show previews, and the
owner answers for the album, so the owner's additions are stored as claimed
and accepted. A member's addition into an album with a limit is accepted only
when the server can verify it; if it cannot, the write is refused with a
message that checking the rating is not possible right now, and the client
tells the user instead of retrying in silence. Albums without a limit verify
nothing. The check goes through the board relay with the existing request
pacing, in batches for several items.

**Relay constraint (observed 2026-12-13, see [boards](boards.md)).** The
relay does not work everywhere. Konachan refuses Render's address (verified
working from a local address, so it is the reputation of the egress address),
and Danbooru's Cloudflare check blocks it; a user agent made no difference.
Consequently, on these boards a member cannot add to a limited album yet. This
is the price of not letting a false rating through, and the rule loosens
by itself as the relay improves. Improving the relay (an egress address with a
better reputation, a Cloudflare Worker as the fetch point, whether a signed-in
Danbooru read passes the check) is a separate piece of work, to be measured
on both boards before anything is built on it.

**Later.**
- A `pending` state for items nobody has verified: not visible to readers and
  not sent to hooks. The server retries the check, or the owner's client
  confirms the rating when it opens the album and reads the post directly.
  The approval step ("the owner accepts a member's addition") uses the same
  state, so build them together.
- A moderator role with the right to remove any item.
- A switch for members removing any item, if someone asks for it.

**Check before shipping.**
- A member cannot add, remove another's item, change settings or invite; the
  owner can. A non-member signed-in user gets the same answer as a stranger.
- A revoked or expired invite, and one already used up, join nobody.
- Removing a member keeps their items; deleting an account keeps them too,
  and sets `added_by` to null.
- A changed client sending `rating: "g"` for an explicit post into a limited
  album is refused or verified, never accepted as claimed from a member.
- With a limit set, items above it are absent from the member view, the link
  view and what a hook sends; widening the limit shows them again.
- A refused offline write ends in a message and leaves the outbox.
- Run the first member write on Testbooru, before a real board.

**Open.**
- Whether the limit should hide items above it from the owner's own view, or
  show them dimmed with a note. The decision above only says the owner is
  bound for sending out and for the link.
- How boards without ratings behave in a limited album (probably refuse,
  since the rating cannot be known).
- Migration of existing albums: the limit starts empty (all ratings) and
  members empty, so nothing changes until the owner opts in.
