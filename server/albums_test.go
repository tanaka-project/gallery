package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"slices"
	"strings"
	"testing"

	"go.laravel.com/config"
	"go.laravel.com/crypt"
	"go.laravel.com/db"
)

func TestSharedAlbumsRolesInvitesAndBoards(t *testing.T) {
	databaseURL := os.Getenv("TANAKA_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TANAKA_TEST_DATABASE_URL to run the shared albums integration test")
	}

	env := config.NewEnv(map[string]string{
		"APP_KEY": crypt.GenerateKey(crypt.AES256GCM), "DATABASE_URL": databaseURL, "MAIL_MAILER": "memory",
	})
	app, err := newApp(env)
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()
	server := httptest.NewServer(appHandler(app))
	defer server.Close()

	owner := newBrowserClient(t)
	member := newBrowserClient(t)
	stranger := newBrowserClient(t)

	emailOwner := strings.ToLower(rand.Text()) + "@example.invalid"
	emailMember := strings.ToLower(rand.Text()) + "@example.invalid"
	emailStranger := strings.ToLower(rand.Text()) + "@example.invalid"
	password := rand.Text()
	defer func() {
		ctx := app.Context(context.Background())
		_, _ = db.Exec(ctx, "delete from sessions where user_id in (select id from users where email in (?, ?, ?))", emailOwner, emailMember, emailStranger)
		_, _ = db.Exec(ctx, "delete from users where email in (?, ?, ?)", emailOwner, emailMember, emailStranger)
	}()

	for _, reg := range []struct {
		client *browserClient
		name   string
		email  string
	}{
		{owner, "Illya", emailOwner},
		{member, "Miyu", emailMember},
		{stranger, "Chloe", emailStranger},
	} {
		reg.client.call(t, server.URL, "GET", accountPrefix, "", http.StatusOK)
		body, _ := json.Marshal(accountInput{Name: reg.name, Email: reg.email, Password: password})
		registerThroughMail(t, reg.client, server.URL, string(body))
	}

	// Owner creates and renames an album.
	created := owner.call(t, server.URL, "POST", "/tanaka-api/albums", `{"title":"First"}`, http.StatusCreated)
	albumID := int64(created["id"].(float64))
	albumPath := fmt.Sprintf("/tanaka-api/albums/%d", albumID)

	renamed := owner.call(t, server.URL, "PATCH", albumPath, `{"title":"Shared picks"}`, http.StatusOK)
	if renamed["title"] != "Shared picks" {
		t.Fatalf("expected renamed title, got %+v", renamed)
	}

	// Owner adds an item with rating.
	owner.call(t, server.URL, "POST", albumPath+"/items",
		`{"board":"danbooru.donmai.us","postId":101,"rating":"g","tags":{"board":"danbooru.donmai.us","postId":101,"rating":"g","tags":"sky"}}`,
		http.StatusOK)

	// Non-member gets 404.
	stranger.call(t, server.URL, "GET", albumPath, "", http.StatusNotFound)
	stranger.call(t, server.URL, "POST", albumPath+"/items", `{"board":"danbooru.donmai.us","postId":102}`, http.StatusNotFound)

	// Owner creates a single-use invite.
	invite := owner.call(t, server.URL, "POST", albumPath+"/access/invites", `{"expiresInHours":24,"maxUses":1}`, http.StatusCreated)
	token := invite["token"].(string)

	// Preview via GET does not join or consume the invite.
	preview := member.call(t, server.URL, "GET", "/tanaka-api/album-invites/"+token, "", http.StatusOK)
	if preview["albumTitle"] != "Shared picks" || preview["alreadyMember"] != false {
		t.Fatalf("unexpected invite preview: %+v", preview)
	}
	member.call(t, server.URL, "GET", albumPath, "", http.StatusNotFound)

	// Member joins via POST.
	joined := member.call(t, server.URL, "POST", "/tanaka-api/album-invites/"+token+"/join", "", http.StatusOK)
	if int64(joined["albumId"].(float64)) != albumID || joined["joined"] != true {
		t.Fatalf("unexpected join response: %+v", joined)
	}

	// Single-use invite is now exhausted for a third user.
	stranger.call(t, server.URL, "GET", "/tanaka-api/album-invites/"+token, "", http.StatusNotFound)
	stranger.call(t, server.URL, "POST", "/tanaka-api/album-invites/"+token+"/join", "", http.StatusNotFound)

	// Member can view, search, add their own item, and remove their own item.
	detail := member.call(t, server.URL, "GET", albumPath, "", http.StatusOK)
	if detail["role"] != "member" || detail["shareToken"] != nil {
		t.Fatalf("unexpected member album detail: %+v", detail)
	}
	member.call(t, server.URL, "POST", albumPath+"/items",
		`{"board":"danbooru.donmai.us","postId":202,"rating":"s","tags":{"board":"danbooru.donmai.us","postId":202,"rating":"s","tags":"ocean"}}`,
		http.StatusOK)
	search := member.call(t, server.URL, "GET", albumPath+"/items/search?tags=ocean", "", http.StatusOK)
	if items, _ := search["items"].([]any); len(items) != 1 {
		t.Fatalf("expected member search to find 1 item, got %+v", search)
	}

	// Member cannot remove owner's item or change owner settings (permanent 403).
	refused := member.call(t, server.URL, "DELETE", albumPath+"/items?board=danbooru.donmai.us&postId=101", "", http.StatusForbidden)
	if refused["permanent"] != true {
		t.Fatalf("expected permanent=true on member delete refusal, got %+v", refused)
	}
	member.call(t, server.URL, "PATCH", albumPath, `{"title":"Hacked"}`, http.StatusForbidden)
	member.call(t, server.URL, "DELETE", albumPath, "", http.StatusForbidden)
	member.call(t, server.URL, "PUT", albumPath+"/share", "", http.StatusForbidden)
	member.call(t, server.URL, "POST", albumPath+"/access/invites", `{}`, http.StatusForbidden)

	// Member can remove their own item.
	member.call(t, server.URL, "DELETE", albumPath+"/items?board=danbooru.donmai.us&postId=202", "", http.StatusOK)

	// Member adds another item, then is removed by owner -> item stays.
	member.call(t, server.URL, "POST", albumPath+"/items", `{"board":"danbooru.donmai.us","postId":303,"rating":"g"}`, http.StatusOK)
	membersResp := owner.call(t, server.URL, "GET", albumPath+"/access/members", "", http.StatusOK)
	membersList := membersResp["members"].([]any)
	if len(membersList) != 1 {
		t.Fatalf("expected 1 member, got %+v", membersResp)
	}
	memberID := int64(membersList[0].(map[string]any)["userId"].(float64))
	owner.call(t, server.URL, "DELETE", fmt.Sprintf("%s/access/members/%d", albumPath, memberID), "", http.StatusOK)
	member.call(t, server.URL, "GET", albumPath, "", http.StatusNotFound)

	afterRemoval := owner.call(t, server.URL, "GET", albumPath, "", http.StatusOK)
	if items := afterRemoval["items"].([]any); len(items) != 2 {
		t.Fatalf("expected member's item to remain after removal, got %d items", len(items))
	}

	// Owner can enable, reset, and disable share link, and delete the album.
	shared1 := owner.call(t, server.URL, "PUT", albumPath+"/share", "", http.StatusOK)
	shared2 := owner.call(t, server.URL, "PUT", albumPath+"/share", `{"reset":true}`, http.StatusOK)
	if shared1["shareToken"] == shared2["shareToken"] {
		t.Fatalf("expected reset share token to differ")
	}
	owner.call(t, server.URL, "DELETE", albumPath, "", http.StatusOK)
	owner.call(t, server.URL, "GET", albumPath, "", http.StatusNotFound)
}

func TestRatingPolicyMoebooruGS(t *testing.T) {
	p := ratingPolicy{"safe": "allow", "sensitive": "approve", "questionable": "block", "explicit": "block"}
	if got := p.ruleFor("g"); got != "allow" {
		t.Fatalf("g = %q, want allow", got)
	}
	if got := p.ruleFor("gs"); got != "approve" {
		t.Fatalf("gs = %q, want approve (stricter of safe/sensitive)", got)
	}
	p["sensitive"] = "block"
	if got := p.ruleFor("gs"); got != "block" {
		t.Fatalf("gs = %q, want block when sensitive is blocked", got)
	}
	if got := p.ruleFor(""); got != "block" {
		t.Fatalf("empty rating under restricted policy = %q, want block", got)
	}
}

func TestSharedAlbumsRatingPolicyVerificationAndApproval(t *testing.T) {
	databaseURL := os.Getenv("TANAKA_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TANAKA_TEST_DATABASE_URL to run the rating policy integration test")
	}
	allowLoopbackBoards(t)

	// Mock Danbooru2 board: post 1 = g, post 2 = s, post 3 = e.
	danbooru := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/posts/1.json":
			_, _ = w.Write([]byte(`{"id":1,"rating":"g"}`))
		case "/posts/2.json":
			_, _ = w.Write([]byte(`{"id":2,"rating":"s"}`))
		case "/posts/3.json":
			_, _ = w.Write([]byte(`{"id":3,"rating":"e"}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer danbooru.Close()

	// Mock Moebooru board: post 10 = s (combined gs).
	moebooru := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.URL.Path == "/post.json" && r.URL.Query().Get("tags") == "id:10" {
			_, _ = w.Write([]byte(`[{"id":10,"rating":"s"}]`))
			return
		}
		_, _ = w.Write([]byte(`[]`))
	}))
	defer moebooru.Close()

	// Mock blocked board (simulates Konachan 403 Cloudflare block).
	blocked := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		w.WriteHeader(http.StatusForbidden)
		_, _ = w.Write([]byte(`<html><title>Attention Required! | Cloudflare</title></html>`))
	}))
	defer blocked.Close()

	env := config.NewEnv(map[string]string{
		"APP_KEY": crypt.GenerateKey(crypt.AES256GCM), "DATABASE_URL": databaseURL, "MAIL_MAILER": "memory",
	})
	app, err := newApp(env)
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()
	server := httptest.NewServer(appHandler(app))
	defer server.Close()

	danKey := boardKey(danbooru.URL)
	moeKey := boardKey(moebooru.URL)
	blkKey := boardKey(blocked.URL)

	ctx := app.Context(context.Background())
	rememberBoard(ctx, danbooru.URL, "danbooru2", true)
	rememberBoard(ctx, moebooru.URL, "moebooru", true)
	rememberBoard(ctx, blocked.URL, "moebooru", true)
	defer func() {
		_, _ = db.Exec(ctx, "delete from boards where key in (?, ?, ?)", danKey, moeKey, blkKey)
	}()

	owner := newBrowserClient(t)
	member := newBrowserClient(t)
	emailOwner := strings.ToLower(rand.Text()) + "@example.invalid"
	emailMember := strings.ToLower(rand.Text()) + "@example.invalid"
	password := rand.Text()
	defer func() {
		_, _ = db.Exec(ctx, "delete from sessions where user_id in (select id from users where email in (?, ?))", emailOwner, emailMember)
		_, _ = db.Exec(ctx, "delete from users where email in (?, ?)", emailOwner, emailMember)
	}()

	for _, reg := range []struct {
		client *browserClient
		name   string
		email  string
	}{
		{owner, "Owner", emailOwner},
		{member, "Member", emailMember},
	} {
		reg.client.call(t, server.URL, "GET", accountPrefix, "", http.StatusOK)
		body, _ := json.Marshal(accountInput{Name: reg.name, Email: reg.email, Password: password})
		registerThroughMail(t, reg.client, server.URL, string(body))
	}

	created := owner.call(t, server.URL, "POST", "/tanaka-api/albums", `{"title":"SFW club"}`, http.StatusCreated)
	albumID := int64(created["id"].(float64))
	albumPath := fmt.Sprintf("/tanaka-api/albums/%d", albumID)

	// Set policy: safe=allow, sensitive=approve, questionable=block, explicit=block.
	owner.call(t, server.URL, "PATCH", albumPath,
		`{"ratings":{"safe":"allow","sensitive":"approve","questionable":"block","explicit":"block"}}`, http.StatusOK)
	shared := owner.call(t, server.URL, "PUT", albumPath+"/share", "", http.StatusOK)
	shareToken := shared["shareToken"].(string)

	// Invite and join member.
	inv := owner.call(t, server.URL, "POST", albumPath+"/access/invites", `{}`, http.StatusCreated)
	member.call(t, server.URL, "POST", "/tanaka-api/album-invites/"+inv["token"].(string)+"/join", "", http.StatusOK)

	// 1. Spoofed explicit post claimed as "g" is verified and refused (422 permanent).
	spoof := member.call(t, server.URL, "POST", albumPath+"/items",
		fmt.Sprintf(`{"board":%q,"postId":3,"rating":"g"}`, danKey), http.StatusUnprocessableEntity)
	if spoof["permanent"] != true {
		t.Fatalf("expected permanent=true on spoofed explicit post, got %+v", spoof)
	}

	// 2. General post is verified and immediately visible.
	okAdd := member.call(t, server.URL, "POST", albumPath+"/items",
		fmt.Sprintf(`{"board":%q,"postId":1,"rating":"g"}`, danKey), http.StatusOK)
	if okAdd["status"] != "visible" || okAdd["ratingVerified"] != true {
		t.Fatalf("expected visible verified general post, got %+v", okAdd)
	}

	// 3. Moebooru Safe ("gs") goes to pending because sensitive=approve.
	gsAdd := member.call(t, server.URL, "POST", albumPath+"/items",
		fmt.Sprintf(`{"board":%q,"postId":10,"rating":"gs"}`, moeKey), http.StatusOK)
	if gsAdd["status"] != "pending" || gsAdd["ratingVerified"] != true {
		t.Fatalf("expected pending verified gs post, got %+v", gsAdd)
	}

	// 4. Unreachable/blocked board goes to pending as unverified instead of failing.
	blkAdd := member.call(t, server.URL, "POST", albumPath+"/items",
		fmt.Sprintf(`{"board":%q,"postId":99,"rating":"g"}`, blkKey), http.StatusOK)
	if blkAdd["status"] != "pending" || blkAdd["unverified"] != true {
		t.Fatalf("expected pending unverified post from blocked board, got %+v", blkAdd)
	}

	// Shared link sees only the 1 visible post.
	pub := strangerGet(t, server.URL+"/tanaka-api/albums/shared/"+shareToken)
	if items := pub["items"].([]any); len(items) != 1 {
		t.Fatalf("shared link should see 1 visible item, got %d", len(items))
	}

	// Anonymous shared-album relay reads the visible post and refuses pending, missing, or arbitrary queries.
	relayPrefix := server.URL + "/tanaka-api/albums/shared/" + shareToken + "/relay/"
	if status := strangerStatus(t, relayPrefix+url.PathEscape(danKey)+"/posts/1.json"); status != http.StatusOK {
		t.Fatalf("expected 200 for visible Danbooru post via shared relay, got %d", status)
	}
	if status := strangerStatus(t, relayPrefix+url.PathEscape(danKey)+"/posts/2.json"); status != http.StatusNotFound {
		t.Fatalf("expected 404 for post outside album, got %d", status)
	}
	if status := strangerStatus(t, relayPrefix+url.PathEscape(danKey)+"/posts.json?tags=sky"); status != http.StatusNotFound {
		t.Fatalf("expected 404 for arbitrary tag search on shared relay, got %d", status)
	}
	if status := strangerStatus(t, relayPrefix+url.PathEscape(moeKey)+"/post.json?tags=id:10"); status != http.StatusNotFound {
		t.Fatalf("expected 404 for pending Moebooru post on shared relay, got %d", status)
	}

	// Owner sees 2 pending items; approves gs post and rejects blocked post.
	ownerView := owner.call(t, server.URL, "GET", albumPath, "", http.StatusOK)
	if pending := ownerView["pendingItems"].([]any); len(pending) != 2 {
		t.Fatalf("expected 2 pending items for owner, got %d", len(pending))
	}
	owner.call(t, server.URL, "POST", albumPath+"/access/pending/approve",
		fmt.Sprintf(`{"items":[{"board":%q,"postId":10}]}`, moeKey), http.StatusOK)
	owner.call(t, server.URL, "POST", albumPath+"/access/pending/reject",
		fmt.Sprintf(`{"items":[{"board":%q,"postId":99}]}`, blkKey), http.StatusOK)

	// Shared link now sees 2 visible items, and the Moebooru post is readable through the shared relay.
	pubAfter := strangerGet(t, server.URL+"/tanaka-api/albums/shared/"+shareToken)
	if items := pubAfter["items"].([]any); len(items) != 2 {
		t.Fatalf("shared link should see 2 visible items after approval, got %d", len(items))
	}
	if status := strangerStatus(t, relayPrefix+url.PathEscape(moeKey)+"/post.json?tags=id:10"); status != http.StatusOK {
		t.Fatalf("expected 200 for approved Moebooru post via shared relay, got %d", status)
	}

	// Tightening policy to block sensitive hides the gs item from shared link and moves it to owner's hiddenItems.
	owner.call(t, server.URL, "PATCH", albumPath,
		`{"ratings":{"safe":"allow","sensitive":"block","questionable":"block","explicit":"block"}}`, http.StatusOK)
	pubTight := strangerGet(t, server.URL+"/tanaka-api/albums/shared/"+shareToken)
	if items := pubTight["items"].([]any); len(items) != 1 {
		t.Fatalf("shared link should hide gs item when sensitive is blocked, got %d", len(items))
	}
	if status := strangerStatus(t, relayPrefix+url.PathEscape(moeKey)+"/post.json?tags=id:10"); status != http.StatusNotFound {
		t.Fatalf("expected 404 for policy-blocked post on shared relay, got %d", status)
	}
	ownerTight := owner.call(t, server.URL, "GET", albumPath, "", http.StatusOK)
	if hidden := ownerTight["hiddenItems"].([]any); len(hidden) != 1 {
		t.Fatalf("owner should see 1 hidden item, got %+v", ownerTight["hiddenItems"])
	}
}

func strangerStatus(t *testing.T, target string) int {
	t.Helper()
	res, err := http.Get(target)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	return res.StatusCode
}

func TestParseSharedAlbumBoardRequest(t *testing.T) {
	t.Run("danbooru single post", func(t *testing.T) {
		ids, path, q, ok := parseSharedAlbumBoardRequest("danbooru2", "/posts/42.json", url.Values{"ignored": {"1"}})
		if !ok || !slices.Equal(ids, []int64{42}) || path != "/posts/42.json" || q != nil {
			t.Fatalf("got ids=%v path=%q q=%v ok=%v", ids, path, q, ok)
		}
	})

	t.Run("danbooru batch with status:any", func(t *testing.T) {
		ids, path, q, ok := parseSharedAlbumBoardRequest("danbooru2", "/posts.json", url.Values{
			"tags":  {"id:10,20,10 status:any"},
			"limit": {"999"},
			"login": {"evil"},
		})
		if !ok || !slices.Equal(ids, []int64{10, 20}) || path != "/posts.json" {
			t.Fatalf("got ids=%v path=%q ok=%v", ids, path, ok)
		}
		if q.Get("tags") != "id:10,20 status:any" || q.Get("limit") != "2" || q.Get("login") != "" {
			t.Fatalf("unexpected reconstructed query: %v", q)
		}
	})

	t.Run("moebooru batch reconstructs v2 params", func(t *testing.T) {
		ids, path, q, ok := parseSharedAlbumBoardRequest("moebooru", "/post.json", url.Values{
			"tags": {"id:5,6"},
		})
		if !ok || !slices.Equal(ids, []int64{5, 6}) || path != "/post.json" {
			t.Fatalf("got ids=%v path=%q ok=%v", ids, path, ok)
		}
		if q.Get("api_version") != "2" || q.Get("include_pools") != "1" || q.Get("include_tags") != "1" || q.Get("tags") != "id:5,6" || q.Get("limit") != "2" {
			t.Fatalf("unexpected moebooru query: %v", q)
		}
	})

	t.Run("rejects arbitrary searches and unsupported paths", func(t *testing.T) {
		bad := []struct {
			family string
			path   string
			query  url.Values
		}{
			{"danbooru2", "/posts.json", url.Values{"tags": {"sky"}}},
			{"danbooru2", "/posts.json", url.Values{"tags": {"id:1 sky"}}},
			{"danbooru2", "/posts.json", url.Values{"tags": {"id:0"}}},
			{"danbooru2", "/posts.json", url.Values{"tags": {"id:1,abc"}}},
			{"danbooru2", "/comments.json", url.Values{"tags": {"id:1"}}},
			{"moebooru", "/post.json", url.Values{"tags": {"id:1 status:any"}}},
			{"moebooru", "/post.json", url.Values{"tags": {"rating:s"}}},
			{"moebooru", "/pool.json", url.Values{"tags": {"id:1"}}},
			{"unknown", "/posts/1.json", nil},
		}
		for _, tc := range bad {
			if _, _, _, ok := parseSharedAlbumBoardRequest(tc.family, tc.path, tc.query); ok {
				t.Fatalf("expected rejection for %+v", tc)
			}
		}
	})

	t.Run("rejects more than 100 ids", func(t *testing.T) {
		parts := make([]string, 101)
		for i := range parts {
			parts[i] = fmt.Sprintf("%d", i+1)
		}
		if _, _, _, ok := parseSharedAlbumBoardRequest("danbooru2", "/posts.json", url.Values{"tags": {"id:" + strings.Join(parts, ",")}}); ok {
			t.Fatal("expected rejection for 101 ids")
		}
	})
}

func strangerGet(t *testing.T, url string) map[string]any {
	t.Helper()
	res, err := http.Get(url)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		t.Fatalf("GET %s -> %s", url, res.Status)
	}
	var out map[string]any
	if err := json.NewDecoder(res.Body).Decode(&out); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestAlbumEventHub(t *testing.T) {
	hub := &albumEventHub{subs: make(map[int64]map[*albumSubscriber]struct{})}
	subA, unsubA := hub.subscribe(42, 1)
	defer unsubA()
	subB, unsubB := hub.subscribe(42, 2)
	defer unsubB()

	hub.publish(42, "items", 0, 0)
	if ev := <-subA.ch; ev.Kind != "items" || ev.AlbumID != 42 {
		t.Fatalf("subA got %+v", ev)
	}
	if ev := <-subB.ch; ev.Kind != "items" {
		t.Fatalf("subB got %+v", ev)
	}

	hub.publish(42, "removed", 2, 0)
	if ev := <-subB.ch; ev.Kind != "removed" {
		t.Fatalf("subB got %+v", ev)
	}
	select {
	case ev := <-subA.ch:
		t.Fatalf("subA should not receive targeted event, got %+v", ev)
	default:
	}

	unsubA()
	unsubB()
	if len(hub.subs) != 0 {
		t.Fatalf("expected empty hub after unsubscribe, got %d groups", len(hub.subs))
	}
}
