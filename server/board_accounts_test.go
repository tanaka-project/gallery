package main

import (
	"context"
	"encoding/json"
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

func TestDanbooruAccount(t *testing.T) {
	writes := []string{}
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if name, key, _ := r.BasicAuth(); name != "example" || key != "test-key" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.Method + " " + r.URL.Path {
		case "GET /profile.json":
			_, _ = w.Write([]byte(`{"id":73,"name":"example"}`))
		case "GET /favorites.json":
			if r.URL.Query().Get("search[user_id]") != "73" {
				http.Error(w, "unscoped", http.StatusBadRequest)
				return
			}
			_, _ = w.Write([]byte(`[{"post_id":9},{"post_id":4}]`))
		case "POST /favorites.json":
			var body map[string]int64
			_ = json.NewDecoder(r.Body).Decode(&body)
			writes = append(writes, "add", string(rune('0'+body["post_id"])))
			w.WriteHeader(http.StatusUnprocessableEntity)
			_, _ = w.Write([]byte(`{"message":"You have already favorited this post"}`))
		case "DELETE /favorites/5.json":
			writes = append(writes, "remove")
			w.WriteHeader(http.StatusNoContent)
		default:
			http.NotFound(w, r)
		}
	}))
	defer upstream.Close()
	allowLoopbackBoards(t)

	ctx := context.Background()
	account := boardAccount{board: profileBoard{Key: boardKey(upstream.URL), Base: upstream.URL, Family: "danbooru2"}, username: "example", secret: "wrong"}
	if _, _, err := account.verify(ctx); err == nil {
		t.Fatal("a wrong API key was accepted")
	}
	account.secret = "test-key"
	id, name, err := account.verify(ctx)
	if err != nil || id != 73 || name != "example" {
		t.Fatalf("verify = %d %q %v", id, name, err)
	}
	account.userID = id
	if ids, err := account.favorites(ctx); err != nil || len(ids) != 2 || ids[0] != 9 {
		t.Fatalf("favorites = %v, %v", ids, err)
	}
	if err := account.setFavorite(ctx, 5, true); err != nil {
		t.Fatalf("an existing favorite was reported as a failure: %v", err)
	}
	if err := account.setFavorite(ctx, 5, false); err != nil {
		t.Fatal(err)
	}
	if len(writes) != 3 || writes[0] != "add" || writes[2] != "remove" {
		t.Fatalf("unexpected board writes: %v", writes)
	}
}

func TestMoebooruAccount(t *testing.T) {
	votes := []string{}
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		query := r.URL.Query()
		switch r.Method + " " + r.URL.Path {
		case "GET /user.json":
			_, _ = w.Write([]byte(`[{"id":11,"name":"Example"}]`))
		case "GET /post.json":
			if query.Get("tags") != "vote:3:example order:vote" || query.Get("password_hash") != "hash" {
				http.Error(w, "unscoped", http.StatusBadRequest)
				return
			}
			_, _ = w.Write([]byte(`[{"id":30},{"id":20}]`))
		case "POST /post/vote.json":
			if query.Get("login") != "example" || query.Get("password_hash") != "hash" {
				w.WriteHeader(http.StatusForbidden)
				return
			}
			votes = append(votes, query.Get("id")+":"+query.Get("score"))
			_, _ = w.Write([]byte(`{"success":true}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer upstream.Close()
	allowLoopbackBoards(t)

	ctx := context.Background()
	account := boardAccount{board: profileBoard{Key: boardKey(upstream.URL), Base: upstream.URL, Family: "moebooru"}, username: "example", secret: "hash"}
	if id, name, err := account.verify(ctx); err != nil || id != 11 || name != "Example" {
		t.Fatalf("verify = %d %q %v", id, name, err)
	}
	if ids, err := account.favorites(ctx); err != nil || len(ids) != 2 || ids[1] != 20 {
		t.Fatalf("favorites = %v, %v", ids, err)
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
