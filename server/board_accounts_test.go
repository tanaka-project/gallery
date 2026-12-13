package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"testing"
)

func TestBoardKey(t *testing.T) {
	cases := map[string]string{
		"https://danbooru.donmai.us":    "danbooru.donmai.us",
		"https://Example.com:443/booru": "example.com~booru",
		"http://example.com:8080/a/b":   "example.com:8080~a~b",
		"http://127.0.0.1:3000":         "127.0.0.1:3000",
	}
	for base, want := range cases {
		if got := boardKey(base); got != want {
			t.Errorf("boardKey(%q) = %q, want %q", base, got, want)
		}
	}
	for base, want := range map[string]bool{
		"https://konachan.net":      true,
		"http://example.com/booru":  true,
		"https://example.com/":      false,
		"https://example.com/~user": false,
		"https://user@example.com":  false,
		"ftp://example.com":         false,
		"https://example.com?x=1":   false,
	} {
		if got := validProfileBase(base); got != want {
			t.Errorf("validProfileBase(%q) = %v, want %v", base, got, want)
		}
	}
}

func allowLoopbackBoards(t *testing.T) {
	t.Helper()
	allowAddress = func(netip.Addr) bool { return true }
	boardProxyClient = newBoardProxyClient()
	t.Cleanup(func() {
		allowAddress = publicAddress
		boardProxyClient = newBoardProxyClient()
	})
}

func TestMoebooruAccount(t *testing.T) {
	votes := []string{}
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		query := r.URL.Query()
		switch r.Method + " " + r.URL.Path {
		case "GET /user.json":
			if query.Get("name") != "example" {
				_, _ = w.Write([]byte(`[]`))
				return
			}
			_, _ = w.Write([]byte(`[{"id":11,"name":"Example"}]`))
		case "GET /post.json":
			if query.Get("tags") != "vote:3:example order:vote" || query.Get("password_hash") != "hash" {
				http.Error(w, "unscoped", http.StatusBadRequest)
				return
			}
			_, _ = w.Write([]byte(`[{"id":30,"created_at":1700000300},{"id":20,"created_at":1700000200}]`))
		case "POST /post/vote.json":
			if query.Has("password_hash") || query.Has("login") {
				http.Error(w, "credentials in the URL", http.StatusBadRequest)
				return
			}
			if r.PostFormValue("login") != "example" || r.PostFormValue("password_hash") != "hash" {
				w.WriteHeader(http.StatusForbidden)
				return
			}
			votes = append(votes, r.PostFormValue("id")+":"+r.PostFormValue("score"))
			_, _ = w.Write([]byte(`{"success":true}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer upstream.Close()
	allowLoopbackBoards(t)

	ctx := context.Background()
	if id, name, err := moebooruUser(ctx, upstream.URL, "example"); err != nil || id != 11 || name != "Example" {
		t.Fatalf("moebooruUser = %d %q %v", id, name, err)
	}
	if id, name, err := moebooruUser(ctx, upstream.URL, "someone"); err != nil || id != 0 || name != "someone" {
		t.Fatalf("a name missing from the search was not kept as typed: %d %q %v", id, name, err)
	}
	account := boardAccount{board: profileBoard{Key: boardKey(upstream.URL), Base: upstream.URL, Family: "moebooru"}, username: "example", secret: "hash"}
	if items, more, err := account.favorites(ctx, 1, moebooruReadPages); err != nil || more || len(items) != 2 || items[1] != (favoriteItem{ID: 20, Posted: 1700000200000}) {
		t.Fatalf("favorites = %v, %v, %v", items, more, err)
	}
	if err := account.setFavorite(ctx, 7, true); err != nil {
		t.Fatal(err)
	}
	if err := account.setFavorite(ctx, 7, false); err != nil {
		t.Fatal(err)
	}
	if len(votes) != 2 || votes[0] != "7:3" || votes[1] != "7:0" {
		t.Fatalf("unexpected votes: %v", votes)
	}
	account.secret = "wrong"
	if err := account.setFavorite(ctx, 7, true); err == nil {
		t.Fatal("a rejected vote was reported as saved")
	}
}
