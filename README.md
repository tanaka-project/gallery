<p align="center">
  <img src="docs/repo-images/BloomerLogo.svg" alt="Tanaka Gallery" width="640">
</p>

<p align="center">
  <em>Tanaka is Tanaka’s gallery!</em> An installable app for image boards such as
  Danbooru, Safebooru, Konachan and yande.re. Browse and search several boards
  in one place, on your phone or desktop, and keep your favorites, history and
  albums with you.
</p>

<p align="center">
  <strong><a href="https://tanaka.ovi.moe">Open Tanaka</a></strong> · No account needed*
</p>

![Gallery grid browsing public-domain ukiyo-e prints](docs/repo-images/gallery.avif)

|          Post viewer and wiki card           |                  History timeline                   |                    Mobile                    |
| :------------------------------------------: | :-------------------------------------------------: | :------------------------------------------: |
| ![Post viewer](docs/repo-images/viewer.avif) | ![History timeline](docs/repo-images/timeline.avif) | ![Mobile view](docs/repo-images/mobile.avif) |

<sub>Screenshots show public-domain (CC0) woodblock prints from The Metropolitan Museum of Art via the [demo board](tools/demo-board/CREDITS.md).</sub><br>
<sub>\* Boards that block cross-site browser requests (such as Konachan and yande.re) need an account so Tanaka can relay them through its server.</sub>

## Features

- **Several boards, one app.** Search one board or all of them at once. Add
  any Danbooru2 or Moebooru instance by its URL.
- **Endless doomscrolling.** Scroll straight through posts without flipping
  between pages, with original aspect ratios or square tiles sized to your liking.
  Tanaka remembers your place in the list.
- **Timeline and margin notes.** Drag along the right edge to browse by date
  on supported searches. Pull left to zoom in. Click or hold the left margin
  to bookmark a spot in that search. Adjust the notes or switch back to the
  regular scrollbar in Appearance.
- **Search without the underscores.** Type tags with spaces like a normal
  human. Sorting and filters are translated into each board's syntax.
- **Use your board accounts.** Connect a board to see what your account can
  see, and keep favorites in sync in both directions.
- **Albums across boards.** Collect posts from any board, share an album by
  link, or invite others to add to it.
- **Pools, wiki cards and post notes.** Read series in order, peek at tag wiki
  entries, check artist commentary, read translations and comments right
  beside the post.
- **Peek without losing your place.** Hover previews let you inspect posts
  before opening them, and the **History timeline** keeps your viewed posts
  and pinned searches on every device.
- **Blur what you don't want on screen.** Hide specific ratings in the grid
  until you're ready to unblur them. (Tanaka will not peek.)
- **Works like an app.** Install Tanaka to your home screen. It opens offline
  and shows what it has already loaded. Touch gestures, mouse controls and a
  fully customizable set of [keyboard shortcuts](docs/keyboard-shortcuts.md).
- **Webhooks and portability.** Send new favorites and album changes to
  Discord or your own services, and export your account data as JSON anytime.

## Privacy

Board credentials are encrypted in your browser before they're saved. The
server stores them, but can't decrypt them — not even Tanaka! You can sign in
with a passkey, and an account doesn't need an email address or even a
password. The [security model](docs/security-model.md) explains the details and
the trade-offs.

Images and most board requests go straight from your browser to the board.
For boards that block cross-site requests, such as Konachan and yande.re,
Tanaka relays them through its server for signed-in users.

## Self-hosting

Tanaka ships as one Docker image that serves the app and its API. It needs
Postgres and a reverse proxy that terminates HTTPS.

```sh
docker build -t tanaka .
docker run -d --name tanaka --restart unless-stopped \
  --env-file /etc/tanaka.env -p 127.0.0.1:8080:8080 tanaka
```

The environment file sets `DATABASE_URL`, `APP_KEY`, `TANAKA_HOSTS` (your
public hostname) and `TANAKA_TRUSTED_PROXIES` (your reverse proxy). Keep
`APP_KEY` safe and never change it: it protects sessions and stored data.
Migrations run when the container starts. See [Deployment](docs/deployment.md)
for the details.

## Development

You need Node.js 20.19 or 22.12+, Go (the version in
[server/go.mod](server/go.mod)) and a Postgres database you can throw away.

1. Copy `server/.env.example` to `server/.env`. Set `DATABASE_URL` and
   generate an `APP_KEY` as the comment there shows. Without
   `RESEND_API_KEY`, mail is written to the server log.
2. Run `./dev` from the repository root. It installs dependencies, runs
   migrations, and starts the server on `127.0.0.1:8081` and the client on
   [127.0.0.1:5180](http://127.0.0.1:5180). Ctrl+C stops both.

`./dev start`, `./dev status`, `./dev logs` and `./dev stop` run the same in
the background. `./dev --lan` serves the client over HTTPS to a phone on the
same network; `./dev status` prints its address.

Before you send a change, run the checks CI runs:

```sh
cd client && npm run typecheck && npm run build
cd server && go test ./...
```

Set `TANAKA_TEST_DATABASE_URL` to a migrated database to include the
integration tests. To try the production service worker, run
`npm run build && npm run preview` in `client/`.

### Layout

| Path                    | What's there                                                                                                                                                           |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client/`               | The Vue and TypeScript PWA, built with Vite. Board adapters come from [zen-bridge](https://github.com/OviOvocny/zen-bridge).                                           |
| `server/`               | The Go server on [Laravel Go](https://go.laravel.com): accounts, sessions, board connections, albums and the board relay.                                              |
| `docs/`                 | The [technical notes](docs/technical-notes.md), [design system](docs/design-system.md), [security model](docs/security-model.md) and [deployment](docs/deployment.md). |
| `deploy/`, `Dockerfile` | The production image and its start script.                                                                                                                             |

## About the slop

Tanaka started as a hand-written hobby project before coding agents were a
thing, then spent a long time buried in the snow — hungry, but thankfully
indestructible. Digging her back out and actually finishing the app only
happened with heavy help from coding agents; without them, there simply
wouldn't have been the time.

That doesn't make Tanaka a soulless one-shot. The design, feature set,
hand-crafted icons, references and easter eggs took real human care and
iteration. Still, agent-written code comes with its own quirks and blind
spots. The default branch is called `neoslop` for a reason. Tanaka
doesn't hide how she's made: the project is open source so anyone can
read the code, check the [security model](docs/security-model.md), or
help make it better.

## Contributing

Found a bug or have an idea? Tell Tanaka! Issues and pull requests are
welcome — start with [CONTRIBUTING.md](CONTRIBUTING.md). Please report
vulnerabilities privately as described in [SECURITY.md](SECURITY.md). (No
public issues for those — that makes Tanaka do the serious face.)

## License

Tanaka is licensed under the [GNU Affero General Public License v3.0](LICENSE).
If you run a modified version for other people, you must offer them its
source.
