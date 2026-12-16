package main

import (
	"context"
	"errors"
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
			// Moebooru refuses a wrong API key outright.
			if query.Has("api_key") && (query.Get("username") != "Example" || query.Get("api_key") != "key") {
				w.WriteHeader(http.StatusForbidden)
				return
			}
			if query.Get("limit") == "1" && query.Has("api_key") {
				_, _ = w.Write([]byte(`[{"id":1}]`))
				return
			}
			if query.Get("tags") != "vote:3:example order:vote" || query.Get("password_hash") != "hash" {
				http.Error(w, "unscoped", http.StatusBadRequest)
				return
			}
			_, _ = w.Write([]byte(`[{"id":30,"created_at":1700000300,"rating":"s","tags":"hatsune_miku 1girl"},{"id":20,"created_at":1700000200,"rating":"e","tags":""}]`))
		case "POST /post/vote.json":
			if query.Has("password_hash") || query.Has("login") || query.Has("api_key") {
				http.Error(w, "credentials in the URL", http.StatusBadRequest)
				return
			}
			byKey := r.PostFormValue("username") == "Example" && r.PostFormValue("api_key") == "key"
			if !byKey && (r.PostFormValue("login") != "example" || r.PostFormValue("password_hash") != "hash") {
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
	items, posts, more, err := account.favorites(ctx, 1, moebooruReadPages)
	if err != nil || more || len(items) != 2 || items[1] != (favoriteItem{ID: 20, Posted: 1700000200000}) {
		t.Fatalf("favorites = %v, %v, %v", items, more, err)
	}
	// Moebooru's "s" covers both General and Sensitive.
	if len(posts) != 2 || posts[0] != (postTagsInput{Board: account.board.Key, PostID: 30, Rating: "gs", Tags: "hatsune_miku 1girl", Posted: 1700000300000}) || posts[1].Rating != "e" {
		t.Fatalf("favorite tags = %+v", posts)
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

	// An API key is checked when the account is connected, and signs votes.
	if err := checkMoebooruKey(ctx, upstream.URL, "Example", "key"); err != nil {
		t.Fatalf("the right API key was refused: %v", err)
	}
	if err := checkMoebooruKey(ctx, upstream.URL, "Example", "nope"); !errors.Is(err, errMoebooruKey) {
		t.Fatalf("a wrong API key was not reported: %v", err)
	}
	keyed := boardAccount{board: account.board, username: "Example", secret: moebooruKeyPrefix + "key"}
	if err := keyed.setFavorite(ctx, 8, true); err != nil {
		t.Fatalf("a vote with the API key failed: %v", err)
	}
	if votes[len(votes)-1] != "8:3" {
		t.Fatalf("unexpected votes: %v", votes)
	}
}
