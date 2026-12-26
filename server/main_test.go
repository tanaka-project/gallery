package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"

	laravel "go.laravel.com"
	"go.laravel.com/config"
	"go.laravel.com/crypt"
	"go.laravel.com/db"
)

func TestBoardAccountsAlbumsAndActivityRoundTrip(t *testing.T) {
	databaseURL := os.Getenv("TANAKA_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TANAKA_TEST_DATABASE_URL to run the Postgres account integration test")
	}
	var mu sync.Mutex
	writes := 0
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		query := r.URL.Query()
		mu.Lock()
		defer mu.Unlock()
		switch r.Method + " " + r.URL.Path {
		case "GET /user.json":
			_, _ = w.Write([]byte(`[{"id":73,"name":"example"}]`))
		case "GET /post.json":
			if query.Get("password_hash") != "test-hash" {
				w.WriteHeader(http.StatusForbidden)
				return
			}
			_, _ = w.Write([]byte(`[{"id":41}]`))
		case "POST /post/vote.json":
			if query.Has("password_hash") || r.PostFormValue("password_hash") != "test-hash" || r.PostFormValue("id") != "123" {
				w.WriteHeader(http.StatusForbidden)
				return
			}
			writes++
			_, _ = w.Write([]byte(`{"success":true}`))
		default:
			t.Errorf("unexpected board endpoint: %s %s", r.Method, r.URL)
			http.NotFound(w, r)
		}
	}))
	defer upstream.Close()
	allowLoopbackBoards(t)

	env := config.NewEnv(map[string]string{
		"APP_KEY": crypt.GenerateKey(crypt.AES256GCM), "DATABASE_URL": databaseURL, "MAIL_MAILER": "memory",
	})
	start := func() (*laravel.App, *httptest.Server) {
		t.Helper()
		app, err := newApp(env)
		if err != nil {
			t.Fatal(err)
		}
		return app, httptest.NewServer(appHandler(app))
	}
	app, server := start()
	defer func() { server.Close(); app.Close() }()
	first, second := newBrowserClient(t), newBrowserClient(t)
	emailA := strings.ToLower(rand.Text()) + "@example.invalid"
	emailB := strings.ToLower(rand.Text()) + "@example.invalid"
	password := rand.Text()
	defer func() {
		ctx := app.Context(context.Background())
		_, _ = db.Exec(ctx, "delete from sessions where user_id in (select id from users where email in (?, ?))", emailA, emailB)
		_, _ = db.Exec(ctx, "delete from users where email in (?, ?)", emailA, emailB)
	}()

	const profile = "/tanaka-api/profile"
	key := boardKey(upstream.URL)
	boardPath := profile + "/boards/" + key
	favoritePath := profile + "/favorites/" + key + "/123"
	call := func(client *browserClient, method, path, body string, status int) map[string]any {
		t.Helper()
		return client.call(t, server.URL, method, path, body, status)
	}
	listBoards := func(client *browserClient) []boardListEntry {
		t.Helper()
		res, err := client.http.Get(server.URL + profile + "/boards")
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var boards []boardListEntry
		if err := json.NewDecoder(res.Body).Decode(&boards); err != nil || res.StatusCode != http.StatusOK {
			t.Fatalf("board list: %s %v", res.Status, err)
		}
		return boards
	}
	call(first, "GET", favoritePath, "", http.StatusUnauthorized)
	for _, registration := range []struct {
		client *browserClient
		email  string
	}{
		{first, emailA}, {second, emailB},
	} {
		call(registration.client, "GET", accountPrefix, "", http.StatusOK)
		body, _ := json.Marshal(accountInput{Name: "Integration demo", Email: registration.email, Password: password})
		registerThroughMail(t, registration.client, server.URL, string(body))
	}
	if boards := listBoards(first); len(boards) != len(defaultBoards) || boards[0].Key != "danbooru.donmai.us" {
		t.Fatalf("a new account did not start with the default boards: %+v", boards)
	}

	boardInput := fmt.Sprintf(`{"base":%q,"family":"moebooru"}`, upstream.URL)
	if board := call(first, "POST", profile+"/boards", boardInput, http.StatusOK); board["key"] != key {
		t.Fatalf("the board was saved under another key: %v", board)
	}
	call(first, "POST", profile+"/boards", fmt.Sprintf(`{"base":%q,"family":"danbooru2"}`, upstream.URL), http.StatusConflict)
	call(first, "POST", accountPrefix+"/confirm-password", `{"password":"wrong"}`, http.StatusUnauthorized)
	call(first, "POST", accountPrefix+"/confirm-password", fmt.Sprintf(`{"password":%q}`, password), http.StatusOK)
	call(first, "POST", profile+"/vault/wraps", `{"kind":"password","params":"{}","wrapped":"v2.sealed"}`, http.StatusCreated)
	if data := call(second, "GET", profile+"/vault", "", http.StatusOK); len(data["wraps"].([]any)) != 0 {
		t.Fatalf("second user sees the first user's vault: %v", data)
	}
	call(second, "PUT", boardPath+"/account", `{"username":"example","secret":"sealed-hash"}`, http.StatusNotFound)
	if data := call(first, "PUT", boardPath+"/account", `{"username":"example","secret":"sealed-hash"}`, http.StatusOK); data["username"] != "example" || data["secret"] != "sealed-hash" {
		t.Fatalf("wrong connected user: %v", data)
	}
	call(first, "PUT", favoritePath, `{"favorite":true}`, http.StatusOK)
	if writes != 0 {
		t.Fatal("a favorite was written to a board without sync")
	}
	call(first, "PUT", favoritePath, `{"favorite":false}`, http.StatusOK)
	call(first, "PUT", boardPath+"/account/sync", `{"enabled":true}`, http.StatusOK)
	call(first, "POST", boardPath+"/account/favorites", `{"secret":"wrong","page":1,"pages":5}`, http.StatusUnauthorized)
	read := call(first, "POST", boardPath+"/account/favorites", `{"secret":"test-hash","page":1,"pages":5}`, http.StatusOK)
	if items := read["items"].([]any); len(items) != 1 || items[0].(map[string]any)["id"] != float64(41) || read["next"] != float64(0) {
		t.Fatalf("board favorites were not read: %v", read)
	}
	if data := call(first, "POST", boardPath+"/account/sync", `{"items":[{"id":41,"posted":1700000000000}],"final":true}`, http.StatusOK); data["imported"] != float64(1) || data["floor"] != float64(1700000000000) {
		t.Fatalf("board favorites were not imported: %v", data)
	}
	if data := call(first, "POST", boardPath+"/account/sync", `{"items":[{"id":41,"posted":1700000000000}],"final":true}`, http.StatusOK); data["imported"] != float64(0) {
		t.Fatalf("a second import added the favorite again: %v", data)
	}
	call(first, "PUT", favoritePath, `{"favorite":true,"secret":"test-hash"}`, http.StatusOK)
	call(first, "PUT", favoritePath, `{"favorite":true,"secret":"test-hash"}`, http.StatusOK)
	if data := call(second, "GET", favoritePath, "", http.StatusOK); data["favorite"] != false {
		t.Fatalf("second user sees the first user's favorite: %v", data)
	}

	const albums = "/tanaka-api/albums"
	private := call(first, "POST", albums, `{"title":"Mixed album"}`, http.StatusCreated)
	ownerPath := fmt.Sprintf("%s/%.0f", albums, private["id"])
	safeItem := `{"board":"safebooru.donmai.us","postId":357}`
	testItem := `{"board":"testbooru.donmai.us","postId":357}`
	call(first, "POST", ownerPath+"/items", safeItem, http.StatusOK)
	call(first, "POST", ownerPath+"/items", testItem, http.StatusOK)
	call(first, "POST", ownerPath+"/items", testItem, http.StatusOK)
	albumsRequest, err := first.http.Get(server.URL + albums)
	if err != nil {
		t.Fatal(err)
	}
	var summaries []albumSummary
	decodeError := json.NewDecoder(albumsRequest.Body).Decode(&summaries)
	albumsRequest.Body.Close()
	if decodeError != nil || len(summaries) != 1 || len(summaries[0].Covers) != 2 || summaries[0].Covers[0].Board != "testbooru.donmai.us" {
		t.Fatalf("the newest album items were not returned as covers: %+v (%v)", summaries, decodeError)
	}
	call(first, "POST", ownerPath+"/items", `{"board":"https://invalid.example","postId":357}`, http.StatusBadRequest)
	call(second, "GET", ownerPath, "", http.StatusNotFound)
	call(second, "POST", ownerPath+"/items", testItem, http.StatusNotFound)
	call(second, "PUT", ownerPath+"/share", "", http.StatusNotFound)
	shared := call(first, "PUT", ownerPath+"/share", "", http.StatusOK)
	sharedPath := albums + "/shared/" + shared["shareToken"].(string)
	anonymous := newBrowserClient(t)
	call(anonymous, "GET", ownerPath, "", http.StatusUnauthorized)
	call(anonymous, "GET", sharedPath, "", http.StatusOK)

	const activityPath = "/tanaka-api/activity"
	const marksPath = activityPath + "/bookmarks"
	owner := call(first, "GET", accountPrefix, "", http.StatusOK)["user"].(map[string]any)["id"]
	other := call(second, "GET", accountPrefix, "", http.StatusOK)["user"].(map[string]any)["id"]
	markBody := func(user any, tag string, n int) string {
		query := fmt.Sprintf(`["testbooru.donmai.us",[%q],{},null]`, tag)
		return fmt.Sprintf(`{"owner":%.0f,"query":%q,"mark":{"key":"11111111-2222-4333-8444-%012d","id":%d,"board":"testbooru.donmai.us","within":0.5,"page":1,"offset":35,"time":1640995200000}}`, user, query, n, n)
	}
	checkMarks := func(client *browserClient, method, body string, want int) {
		t.Helper()
		if got := call(client, method, marksPath, body, http.StatusOK)["marks"].([]any); len(got) != want {
			t.Fatalf("%s bookmarks: %v, want %d", method, got, want)
		}
	}
	markA := markBody(owner, "cat", 1)
	call(anonymous, "POST", marksPath, markA, 419)
	call(anonymous, "GET", accountPrefix, "", http.StatusOK)
	call(anonymous, "POST", marksPath, markA, http.StatusUnauthorized)
	call(first, "PUT", marksPath, markBody(owner, "cat", 0), http.StatusBadRequest)
	checkMarks(first, "PUT", markA, 1)
	checkMarks(first, "PUT", markA, 1)
	checkMarks(first, "PUT", markBody(owner, "cat", 2), 2)
	checkMarks(first, "POST", markBody(owner, "dog", 1), 0)
	call(second, "DELETE", marksPath, markA, http.StatusConflict)
	checkMarks(second, "DELETE", markBody(other, "cat", 1), 0)
	const search = `{"kind":"search","board":"testbooru.donmai.us","tags":"hair_ribbon -blue_eyes","sort":"score","width":900}`
	const pin = `{"kind":"search","board":"testbooru.donmai.us","tags":"hair_ribbon -blue_eyes","sort":"score","width":900,"pinned":true}`
	const unpin = `{"kind":"search","board":"testbooru.donmai.us","tags":"hair_ribbon -blue_eyes","sort":"score","width":900,"pinned":false}`
	call(anonymous, "GET", activityPath, "", http.StatusUnauthorized)
	call(first, "POST", activityPath, `{"kind":"search","board":"https://safebooru.donmai.us","tags":"cat"}`, http.StatusBadRequest)
	call(first, "POST", activityPath, `{"kind":"post","board":"all","postId":1}`, http.StatusBadRequest)
	call(first, "POST", activityPath, search, http.StatusOK)
	call(first, "POST", activityPath, search, http.StatusOK)
	call(first, "POST", activityPath, `{"kind":"post","board":"testbooru.donmai.us","postId":357}`, http.StatusOK)
	call(first, "POST", activityPath, `{"kind":"post","board":"safebooru.donmai.us","postId":357}`, http.StatusOK)
	call(first, "PUT", activityPath+"/pin", pin, http.StatusOK)
	call(second, "PUT", activityPath+"/pin", unpin, http.StatusOK)
	if data := call(second, "GET", activityPath, "", http.StatusOK); len(data["searches"].([]any))+len(data["posts"].([]any))+len(data["pinned"].([]any)) != 0 {
		t.Fatalf("the second account sees private activity: %v", data)
	}

	server.Close()
	app.Close()
	app, server = start()

	fresh := newBrowserClient(t)
	call(fresh, "GET", accountPrefix, "", http.StatusOK)
	login, _ := json.Marshal(accountInput{Email: emailA, Password: password})
	call(fresh, "POST", accountPrefix+"/login", string(login), http.StatusOK)
	checkMarks(fresh, "POST", markA, 2)
	checkMarks(fresh, "DELETE", markA, 1)
	checkMarks(fresh, "POST", markA, 1)
	boards := listBoards(fresh)
	last := boards[len(boards)-1]
	if len(boards) != len(defaultBoards)+1 || last.Key != key || last.Account == nil || last.Account.Username != "example" ||
		!last.Account.SyncFavorites || last.Account.Secret != "sealed-hash" || last.Account.UserID != 73 {
		t.Fatalf("the board account did not survive a fresh session: %+v", boards)
	}
	if data := call(fresh, "GET", favoritePath, "", http.StatusOK); data["favorite"] != true {
		t.Fatalf("favorite did not survive a fresh session: %v", data)
	}
	if data := call(fresh, "GET", profile+"/favorites/"+key+"/41", "", http.StatusOK); data["favorite"] != true {
		t.Fatalf("imported favorite is missing: %v", data)
	}
	data := call(first, "GET", activityPath, "", http.StatusOK)
	pinned := data["pinned"].([]any)
	if len(pinned) != 1 || pinned[0].(map[string]any)["tags"] != "hair_ribbon -blue_eyes" ||
		pinned[0].(map[string]any)["width"] != float64(900) || len(data["searches"].([]any)) != 1 || len(data["posts"].([]any)) != 2 {
		t.Fatalf("activity after restart was incorrect: %v", data)
	}
	remove := activityPath + "/remove"
	undo := activityPath + "/undo"
	call(anonymous, "GET", accountPrefix, "", http.StatusOK)
	call(anonymous, "POST", remove, `{"clear":"post"}`, http.StatusUnauthorized)
	call(first, "POST", remove, `{}`, http.StatusBadRequest)
	call(first, "POST", remove, `{"clear":"all"}`, http.StatusBadRequest)
	ids := fmt.Sprintf(`{"ids":[%.0f,%.0f]}`, data["searches"].([]any)[0].(map[string]any)["id"], data["posts"].([]any)[0].(map[string]any)["id"])
	call(second, "POST", remove, ids, http.StatusConflict)
	deleted := call(first, "POST", remove, ids, http.StatusOK)
	left := call(first, "GET", activityPath, "", http.StatusOK)
	if deleted["count"] != float64(2) || len(left["posts"].([]any)) != 1 || len(left["searches"].([]any)) != 0 || len(left["pinned"].([]any)) != 1 {
		t.Fatalf("unexpected remaining history: %v", left)
	}
	restore := fmt.Sprintf(`{"token":%q}`, deleted["token"])
	call(second, "POST", undo, restore, http.StatusConflict)
	call(first, "POST", undo, restore, http.StatusOK)
	call(first, "POST", undo, restore, http.StatusConflict)
	before, _ := json.Marshal(data)
	after, _ := json.Marshal(call(first, "GET", activityPath, "", http.StatusOK))
	if !bytes.Equal(before, after) {
		t.Fatalf("undo changed history: %s vs %s", before, after)
	}
	// Clear includes history older than the 100 displayed posts; alternating
	// sources also creates distinct visits for timeline pagination below.
	for i := 1; i <= 100; i++ {
		source := "direct"
		if i%2 == 0 {
			source = "favorites"
		}
		call(first, "POST", activityPath, fmt.Sprintf(`{"kind":"post","board":"testbooru.donmai.us","postId":%d,"source":%q}`, i, source), http.StatusOK)
	}
	cleared := call(first, "POST", remove, `{"clear":"post"}`, http.StatusOK)
	if cleared["count"] != float64(102) {
		t.Fatalf("clear missed older entries: %v", cleared)
	}
	left = call(first, "GET", activityPath, "", http.StatusOK)
	if len(left["posts"].([]any)) != 0 || len(left["searches"].([]any)) != 1 {
		t.Fatalf("wrong scope: %v", left)
	}
	call(first, "POST", activityPath, `{"kind":"post","board":"testbooru.donmai.us","postId":1}`, http.StatusOK)
	call(first, "POST", undo, fmt.Sprintf(`{"token":%q}`, cleared["token"]), http.StatusOK)
	restored := call(first, "GET", activityPath, "", http.StatusOK)["posts"].([]any)
	if len(restored) != 100 || restored[0].(map[string]any)["postId"] != float64(1) {
		t.Fatalf("undo overwrote a newer view: %v", restored)
	}
	call(first, "PUT", activityPath+"/pin", unpin, http.StatusOK)
	call(first, "PUT", favoritePath, `{"favorite":false,"secret":"test-hash"}`, http.StatusOK)
	mu.Lock()
	count := writes
	mu.Unlock()
	if count != 2 {
		t.Fatalf("expected one board vote and one removal, got %d writes", count)
	}
	publicView := call(anonymous, "GET", sharedPath, "", http.StatusOK)
	if items := publicView["items"].([]any); len(items) != 2 || publicView["shareToken"] != nil || publicView["id"] != nil {
		t.Fatalf("shared album did not expose exactly its two references: %v", publicView)
	}
	removePath := ownerPath + "/items?board=testbooru.donmai.us&postId=357"
	call(second, "DELETE", removePath, "", http.StatusNotFound)
	call(first, "DELETE", removePath, "", http.StatusOK)
	if updated := call(anonymous, "GET", sharedPath, "", http.StatusOK); len(updated["items"].([]any)) != 1 {
		t.Fatalf("shared album still contains the removed item: %v", updated)
	}
	call(first, "DELETE", boardPath, "", http.StatusOK)
	call(first, "PUT", boardPath+"/account/sync", `{"enabled":true}`, http.StatusNotFound)
	call(first, "POST", boardPath+"/account/sync", `{"items":[{"id":41}],"final":true}`, http.StatusNotFound)
	call(first, "POST", boardPath+"/account/favorites", `{"secret":"test-hash","page":1,"pages":1}`, http.StatusNotFound)
	if data := call(first, "GET", favoritePath, "", http.StatusOK); data["favorite"] != false {
		t.Fatalf("favorite state changed after removing the board: %v", data)
	}
	// A search the tab is still tuning is replaced in place until it is sealed.
	call(first, "POST", remove, `{"clear":"search"}`, http.StatusOK)
	searchBody := func(tags string, replace any) string {
		body, _ := json.Marshal(map[string]any{"kind": "search", "board": "testbooru.donmai.us", "tags": tags, "replace": replace})
		return string(body)
	}
	searchTags := func() []string {
		var tags []string
		for _, entry := range call(first, "GET", activityPath, "", http.StatusOK)["searches"].([]any) {
			tags = append(tags, entry.(map[string]any)["tags"].(string))
		}
		return tags
	}
	draft := call(first, "POST", activityPath, searchBody("draft_a", nil), http.StatusOK)
	tuned := call(first, "POST", activityPath, searchBody("draft_a draft_b", draft["id"]), http.StatusOK)
	if draft["draft"] != true || tuned["draft"] != true || tuned["id"] != draft["id"] || fmt.Sprint(searchTags()) != "[draft_a draft_b]" {
		t.Fatalf("tuning did not replace the draft: %v %v %v", draft, tuned, searchTags())
	}
	call(second, "POST", activityPath, searchBody("other", draft["id"]), http.StatusOK)
	if fmt.Sprint(searchTags()) != "[draft_a draft_b]" {
		t.Fatalf("another account replaced the draft: %v", searchTags())
	}
	sealed := call(first, "POST", activityPath, searchBody("draft_c", nil), http.StatusOK)
	merged := call(first, "POST", activityPath, searchBody("draft_a draft_b", sealed["id"]), http.StatusOK)
	if merged["id"] != sealed["id"] || merged["draft"] != true || fmt.Sprint(searchTags()) != "[draft_a draft_b]" {
		t.Fatalf("repeat search lost its visit: %v %v", merged, searchTags())
	}
	view := func(client *browserClient, visit any, id int) map[string]any {
		return call(client, "POST", activityPath, fmt.Sprintf(`{"kind":"post","board":"testbooru.donmai.us","postId":%d,"visit":%q}`, id, visit), http.StatusOK)
	}
	view(first, draft["visit"], 101)
	view(first, draft["visit"], 101)
	view(first, merged["visit"], 101)
	if view(second, merged["visit"], 102)["visit"] == merged["visit"] {
		t.Fatal("cross-account visit")
	}
	path := activityPath + "/timeline"
	visits := call(first, "GET", path, "", http.StatusOK)["visits"].([]any)
	for i, visit := range []any{merged["visit"], draft["visit"]} {
		v := visits[i].(map[string]any)
		if v["visit"] != visit || v["search"] == nil || len(v["posts"].([]any)) != 1 {
			t.Fatalf("bad visit: %v", v)
		}
	}
	call(anonymous, "GET", path, "", http.StatusUnauthorized)
	call(second, "POST", remove, fmt.Sprintf(`{"visits":[%q]}`, merged["visit"]), http.StatusConflict)
	earlier := call(first, "GET", path+"?offset=20", "", http.StatusOK)
	if len(visits) != 20 || len(earlier["visits"].([]any)) == 0 {
		t.Fatal("timeline pages did not contain complete visits")
	}
	// Removing a search from the deduplicated list leaves its viewed posts,
	// without moving them under a different search. Undo rejoins both visits.
	flat := call(first, "POST", remove, fmt.Sprintf(`{"ids":[%.0f]}`, merged["id"]), http.StatusOK)
	orphaned := call(first, "GET", path, "", http.StatusOK)["visits"].([]any)
	for _, item := range orphaned[:2] {
		v := item.(map[string]any)
		if v["search"] != nil || len(v["posts"].([]any)) != 1 {
			t.Fatalf("search removal affected post history: %v", v)
		}
	}
	call(first, "POST", undo, fmt.Sprintf(`{"token":%q}`, flat["token"]), http.StatusOK)
	removed := call(first, "POST", remove, fmt.Sprintf(`{"visits":[%q]}`, merged["visit"]), http.StatusOK)
	if head := call(first, "GET", path, "", http.StatusOK)["visits"].([]any)[0].(map[string]any); head["visit"] != draft["visit"] {
		t.Fatal("visit removal")
	}
	call(first, "POST", undo, fmt.Sprintf(`{"token":%q}`, removed["token"]), http.StatusOK)
	// Several visits go in one removal, and one Undo brings them all back.
	both := call(first, "POST", remove, fmt.Sprintf(`{"visits":[%q,%q]}`, merged["visit"], draft["visit"]), http.StatusOK)
	for _, item := range call(first, "GET", path, "", http.StatusOK)["visits"].([]any)[:1] {
		if v := item.(map[string]any)["visit"]; v == merged["visit"] || v == draft["visit"] {
			t.Fatal("visits removal left a visit")
		}
	}
	call(first, "POST", undo, fmt.Sprintf(`{"token":%q}`, both["token"]), http.StatusOK)
	if head := call(first, "GET", path, "", http.StatusOK)["visits"].([]any)[0].(map[string]any); head["visit"] != merged["visit"] {
		t.Fatal("visits undo")
	}
	call(first, "POST", remove, `{"visits":["a"],"ids":[1]}`, http.StatusBadRequest)
	if changed := call(first, "POST", activityPath, searchBody("sealed", merged["id"]), http.StatusOK); changed["id"] == merged["id"] {
		t.Fatal("post did not seal search")
	}
	pinDraft := call(first, "POST", activityPath, searchBody("pin_me", nil), http.StatusOK)
	call(first, "PUT", activityPath+"/pin", `{"kind":"search","board":"testbooru.donmai.us","tags":"pin_me","pinned":true}`, http.StatusOK)
	kept := call(first, "POST", activityPath, searchBody("draft_d", pinDraft["id"]), http.StatusOK)
	if kept["id"] == pinDraft["id"] || kept["draft"] != true || fmt.Sprint(searchTags()) != "[draft_d pin_me sealed draft_a draft_b]" {
		t.Fatalf("a pinned search was replaced: %v %v", kept, searchTags())
	}
	// A visit may link only to its owner's album or the exact public
	// share that was open. Re-sharing must not grant access through history.
	origin := func(client *browserClient, fields string) map[string]any {
		call(client, "POST", activityPath, `{"kind":"post","board":"testbooru.donmai.us","postId":921,`+fields+"}", http.StatusOK)
		return call(client, "GET", path, "", http.StatusOK)["visits"].([]any)[0].(map[string]any)
	}
	albumRef := fmt.Sprintf(`"source":"album","sourceId":%.0f`, private["id"])
	if v := origin(first, albumRef); v["title"] != "Mixed album" || v["sourceId"] != private["id"] || v["shareToken"] != nil {
		t.Fatalf("album: %v", v)
	}
	if v := origin(second, albumRef); v["title"] != nil || v["sourceId"] != nil {
		t.Fatalf("private album reference: title %v id %v", v["title"], v["sourceId"])
	}
	if v := origin(first, `"source":"pool","sourceId":77,"poolTitle":"Moon"`); v["title"] != "Moon" || v["sourceId"] != float64(77) {
		t.Fatalf("pool: %v", v)
	}
	v := origin(second, fmt.Sprintf(`"source":"shared-album","shareToken":%q`, shared["shareToken"]))
	if v["title"] != "Mixed album" || v["shareToken"] != shared["shareToken"] || v["sourceId"] != nil {
		t.Fatalf("shared album: %v", v)
	}
	call(first, "DELETE", ownerPath+"/share", "", http.StatusOK)
	call(first, "PUT", ownerPath+"/share", "", http.StatusOK)
	v = call(second, "GET", path, "", http.StatusOK)["visits"].([]any)[0].(map[string]any)
	if v["title"] != nil || v["shareToken"] != nil {
		t.Fatal("revoked link revealed a new share")
	}
	call(first, "POST", accountPrefix+"/logout", "", http.StatusOK)
	call(first, "GET", favoritePath, "", http.StatusUnauthorized)
}

type browserClient struct {
	http *http.Client
	csrf string
	// bare leaves out the Origin header a browser sends on writes.
	bare bool
}

func newBrowserClient(t *testing.T) *browserClient {
	t.Helper()
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatal(err)
	}
	return &browserClient{http: &http.Client{Jar: jar}}
}

func (c *browserClient) call(t *testing.T, origin, method, path, body string, status int) map[string]any {
	t.Helper()
	req, err := http.NewRequest(method, origin+path, bytes.NewBufferString(body))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Accept", "application/json")
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if c.csrf != "" {
		req.Header.Set("X-CSRF-TOKEN", c.csrf)
	}
	// A browser names the page's origin on every write.
	if method != http.MethodGet && !c.bare {
		req.Header.Set("Origin", origin)
	}
	res, err := c.http.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(raw, []byte("test-hash")) {
		t.Fatal("a board password hash escaped the server")
	}
	var payload map[string]any
	if err := json.Unmarshal(raw, &payload); err != nil {
		t.Fatalf("%s %s: %s: %v", method, path, res.Status, err)
	}
	if res.StatusCode != status {
		t.Fatalf("%s %s: wanted HTTP %d, got %s (%v)", method, path, status, res.Status, payload)
	}
	if csrf, ok := payload["csrfToken"].(string); ok {
		c.csrf = csrf
	}
	return payload
}
