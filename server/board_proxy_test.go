package main

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"testing"
)

func TestPublicAddress(t *testing.T) {
	cases := map[string]bool{
		"104.16.0.1":       true,
		"2606:4700::1":     true,
		"127.0.0.1":        false,
		"10.1.2.3":         false,
		"172.16.0.1":       false,
		"192.168.1.1":      false,
		"169.254.169.254":  false,
		"100.64.0.1":       false,
		"0.0.0.0":          false,
		"::1":              false,
		"fd00::1":          false,
		"fe80::1":          false,
		"::ffff:127.0.0.1": false,
		"::ffff:10.0.0.1":  false,
	}
	for address, want := range cases {
		if got := publicAddress(netip.MustParseAddr(address)); got != want {
			t.Errorf("publicAddress(%s) = %v, want %v", address, got, want)
		}
	}
}

func TestAllowedBoardPath(t *testing.T) {
	cases := []struct {
		family, path string
		want         bool
	}{
		{"danbooru2", "/posts.json", true},
		{"danbooru2", "/posts/123.json", true},
		{"danbooru2", "/autocomplete.json", true},
		{"danbooru2", "/wiki_pages.json", true},
		{"danbooru2", "/media_assets.json", true},
		{"danbooru2", "/media_assets/1.json", false},
		{"danbooru2", "/tags.json", true},
		{"danbooru2", "/artists.json", true},
		{"danbooru2", "/post_flags.json", true},
		{"danbooru2", "/artist_commentaries.json", true},
		{"moebooru", "/artist_commentaries.json", false},
		{"danbooru2", "/comments.json", true},
		{"danbooru2", "/notes.json", true},
		{"danbooru2", "/comments/1.json", false},
		{"moebooru", "/comment.json", true},
		{"moebooru", "/note.json", true},
		{"moebooru", "/comments.json", false},
		{"moebooru", "/post_flags.json", false},
		{"danbooru2", "/artists/1.json", false},
		{"danbooru2", "/wiki_pages/1.json", false},
		{"danbooru2", "/posts/../users.json", false},
		{"danbooru2", "/favorites.json", false},
		{"danbooru2", "/post.json", false},
		{"moebooru", "/post.json", true},
		{"moebooru", "/wiki.json", true},
		{"moebooru", "/tag.json", true},
		{"moebooru", "/artist.json", true},
		{"moebooru", "/wiki_pages.json", false},
		{"moebooru", "/post/vote.json", false},
		{"moebooru", "/user.json", false},
		{"danbooru2", "/pools.json", true},
		{"danbooru2", "/pools/15.json", false},
		{"danbooru2", "/pools/15/versions.json", false},
		{"moebooru", "/pool/show.json", true},
		{"moebooru", "/pool.json", true},
		{"unknown", "/post.json", false},
	}
	for _, c := range cases {
		if got := allowedBoardPath(c.family, c.path); got != c.want {
			t.Errorf("allowedBoardPath(%q, %q) = %v, want %v", c.family, c.path, got, c.want)
		}
	}
}

func TestFetchBoardJSON(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/post.json":
			if r.URL.Query().Get("tags") != "cat ears" || r.Header.Get("Cookie") != "" {
				http.Error(w, "unexpected request", http.StatusBadRequest)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[{"id":1}]`))
		case "/challenge":
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte("<html>challenge</html>"))
		case "/tag-limit":
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnprocessableEntity)
			_, _ = w.Write([]byte(`{"success":false,"message":"You cannot search for more than 2 tags at a time."}`))
		case "/cf-forbidden":
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("cf-mitigated", "challenge")
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"message":"challenge body"}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer upstream.Close()

	if _, err := fetchBoardJSON(context.Background(), upstream.URL, "/post.json", url.Values{"tags": {"cat ears"}}); !errors.Is(err, errPrivateAddress) {
		t.Fatalf("loopback board was not refused: %v", err)
	}

	allowAddress = func(netip.Addr) bool { return true }
	boardProxyClient = newBoardProxyClient()
	defer func() {
		allowAddress = publicAddress
		boardProxyClient = newBoardProxyClient()
	}()

	body, err := fetchBoardJSON(context.Background(), upstream.URL, "/post.json", url.Values{"tags": {"cat ears"}})
	if err != nil || string(body) != `[{"id":1}]` {
		t.Fatalf("fetchBoardJSON = %s, %v", body, err)
	}
	if _, err := fetchBoardJSON(context.Background(), upstream.URL, "/challenge", nil); err == nil {
		t.Fatal("an HTML challenge was accepted as board JSON")
	}
	var rejection boardFetchError
	if _, err := fetchBoardJSON(context.Background(), upstream.URL, "/missing.json", nil); !errors.As(err, &rejection) || rejection.status != http.StatusNotFound {
		t.Fatalf("missing item error = %v", err)
	}
	if _, err := fetchBoardJSON(context.Background(), upstream.URL, "/tag-limit", nil); !errors.As(err, &rejection) || rejection.status != http.StatusUnprocessableEntity || rejection.message != "You cannot search for more than 2 tags at a time." {
		t.Fatalf("tag limit error = %+v", err)
	}
	if _, err := fetchBoardJSON(context.Background(), upstream.URL, "/cf-forbidden", nil); !errors.As(err, &rejection) || !rejection.challenge || rejection.message != "" {
		t.Fatalf("challenge error leaked message = %+v", err)
	}
	if _, err := callBoard(context.Background(), upstream.URL, boardCall{path: "/tag-limit", username: "u", apiKey: "k"}); !errors.As(err, &rejection) || rejection.message != "" {
		t.Fatalf("authenticated error leaked message = %+v", err)
	}
}
