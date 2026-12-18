# Tanaka technical notes

Start with the behavior you're changing. Each topic records constraints,
regression checks and outstanding questions. Paths beginning with
`modules/`, `components/` or `pages/` are relative to `client/src/`.

| Topic | Look here for |
| --- | --- |
| [Boards](technical/boards.md) | Board keys, adapters, relay failures, connected accounts, imports, ratings, aggregate searches, favorites and album search, and pools |
| [Gallery](technical/gallery.md) | Pagination, masonry, scroll restoration, Posts restart, blur and loading failures |
| [Navigation](technical/navigation.md) | Keyboard focus, search history, browser Back, grid transitions and stage zoom |
| [Viewer](technical/viewer.md) | Previews, wiki, removed posts, comments, related posts, preferences, swipes, animations and video |
| [Mobile](technical/mobile.md) | Pill and sheet gestures, Home, touch, iOS selects and safe areas |
| [Offline](technical/offline.md) | Outbox, worker updates, media caching, board request pacing and LAN testing |
| [Accounts](technical/accounts.md) | Verification and open checks for the [security plan](security.md) |
| [Albums](technical/albums.md) | Proposed shared albums: members, invites, rating limit and how a rating is trusted |
| [Webhooks](technical/webhooks.md) | Proposed outgoing webhooks for favorites and albums: events, per-hook options, delay and grouping, delivery and security |
| [Infrastructure](technical/infrastructure.md) | Database boundaries, CI and deployment |

Keep decisions in the topic that owns them and link across topics when needed.
The [design system](design-system.md) owns UI rules. The [security plan](security.md)
owns security decisions and its step-by-step verification requirements.
