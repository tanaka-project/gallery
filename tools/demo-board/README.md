# Demo board

A tiny, zero-dependency Danbooru2-compatible board for screenshots and demos.
It serves 40 public-domain (CC0) Japanese woodblock prints from
[The Metropolitan Museum of Art Open Access](https://www.metmuseum.org/about-the-met/policies-and-procedures/image-and-data-resources)
collection, tagged in booru style (`mount_fuji`, `wave`, `rain`, `cat`, etc.).

No images are committed to the repository. See [CREDITS.md](CREDITS.md) for
the full list of artworks and museum links.

## Usage

```sh
node tools/demo-board/fetch.mjs    # downloads images into .cache/
node tools/demo-board/server.mjs   # listens on http://ukiyo.localhost:5190
```

Then in Tanaka, open **Preferences → Boards → Add board** and enter:

```
http://ukiyo.localhost:5190
```

Tanaka detects it as a Danbooru2 board automatically. Search, sorting,
autocomplete, artist commentary, pools, and wiki pages all work locally and
read-only.
