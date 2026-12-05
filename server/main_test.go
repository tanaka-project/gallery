package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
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

func TestTestbooruConnectionAndFavoriteRoundTrip(t *testing.T) {
	databaseURL := os.Getenv("TANAKA_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TANAKA_TEST_DATABASE_URL to run the Postgres account integration test")
	}
	var mu sync.Mutex
	favorited := false
	writes := 0
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name, key, _ := r.BasicAuth()
		if name != "example" || key != "test-key" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		mu.Lock()
		defer mu.Unlock()
		switch r.Method + " " + r.URL.Path {
		case "GET /profile.json":
			json.NewEncoder(w).Encode(boardUser{ID: 73, Name: "example"})
		case "GET /favorites.json":
			if r.URL.Query().Get("post_id") != "123" || r.URL.Query().Get("user_id") != "73" {
				t.Errorf("favorite wasn't scoped to the connected user and post: %s", r.URL)
				http.Error(w, "bad filters", http.StatusBadRequest)
				return
			}
			if favorited {
				json.NewEncoder(w).Encode([]map[string]int{{"post_id": 123, "user_id": 73}})
			} else {
				json.NewEncoder(w).Encode([]any{})
			}
		case "POST /favorites.json":
			var body map[string]int
			if json.NewDecoder(r.Body).Decode(&body) != nil || body["post_id"] != 123 {
				t.Error("favorite wasn't sent for the requested Testbooru post")
				http.Error(w, "bad post ID", http.StatusBadRequest)
				return
			}
			favorited = true
			writes++
			w.WriteHeader(http.StatusCreated)
		case "DELETE /favorites/123.json":
			favorited = false
			writes++
			w.WriteHeader(http.StatusNoContent)
		default:
			t.Errorf("unexpected Testbooru endpoint: %s %s", r.Method, r.URL)
			http.NotFound(w, r)
		}
	}))
	defer upstream.Close()

	env := config.NewEnv(map[string]string{
		"APP_KEY": crypt.GenerateKey(crypt.AES256GCM), "DATABASE_URL": databaseURL,
	})
	start := func() (*laravel.App, *httptest.Server) {
		t.Helper()
		app, err := newApp(newTestbooruClient(upstream.URL), env)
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

	const favoritePath = apiPrefix + "/posts/123/favorite"
	const connections = apiPrefix + "/connection"
	call := func(client *browserClient, method, path, body string, status int) map[string]any {
		t.Helper()
		return client.call(t, server.URL, method, path, body, status)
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
		call(registration.client, "POST", accountPrefix+"/register", string(body), http.StatusCreated)
	}
	call(first, "POST", connections, `{"username":"example","apiKey":"wrong"}`, http.StatusUnauthorized)
	if data := call(first, "POST", connections, `{"username":"example","apiKey":"test-key"}`, http.StatusOK); data["username"] != "example" {
		t.Fatalf("wrong connected user: %v", data)
	}
	call(first, "PUT", favoritePath, `{"favorited":true}`, http.StatusOK)
	call(first, "PUT", favoritePath, `{"favorited":true}`, http.StatusOK)
	if data := call(second, "GET", connections, "", http.StatusOK); data["connected"] != false {
		t.Fatalf("second user sees the first user's connection: %v", data)
	}
	call(second, "GET", favoritePath, "", http.StatusForbidden)
	call(second, "PUT", favoritePath, `{"favorited":false}`, http.StatusForbidden)
	call(second, "DELETE", connections, "", http.StatusOK)

	const albums = "/tanaka-api/albums"
	private := call(first, "POST", albums, `{"title":"Mixed album"}`, http.StatusCreated)
	ownerPath := fmt.Sprintf("%s/%.0f", albums, private["id"])
	safeItem := `{"board":"https://safebooru.donmai.us","postId":357}`
	testItem := `{"board":"https://testbooru.donmai.us","postId":357}`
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
	if decodeError != nil || len(summaries) != 1 || summaries[0].CoverBoard == nil ||
		*summaries[0].CoverBoard != testbooruURL || summaries[0].CoverPostID == nil || *summaries[0].CoverPostID != 357 {
		t.Fatalf("the latest public album reference was not returned as the cover: %v (%v)", summaries, decodeError)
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
	const profile = "/tanaka-api/profile"
	boardInput := `{"base":"http://private-board.example/subpath","family":"moebooru"}`
	board := call(first, "POST", profile+"/boards", boardInput, http.StatusOK)
	boardID := board["id"].(string)
	if again := call(first, "POST", profile+"/boards", boardInput, http.StatusOK); again["id"] != boardID {
		t.Fatalf("re-adding the same board changed its ID: %v", again)
	}
	customItem := fmt.Sprintf(`{"board":%q,"postId":357}`, boardID)
	call(first, "POST", ownerPath+"/items", customItem, http.StatusOK)
	customFavorite := profile + "/favorites/357?board=" + boardID
	call(first, "PUT", customFavorite, `{"favorite":true}`, http.StatusOK)
	call(second, "GET", customFavorite, "", http.StatusNotFound)
	call(second, "PUT", profile+"/boards/"+boardID, `{"archived":true}`, http.StatusNotFound)
	otherAlbum := call(second, "POST", albums, `{"title":"Another account"}`, http.StatusCreated)
	call(second, "POST", fmt.Sprintf("%s/%.0f/items", albums, otherAlbum["id"]), customItem, http.StatusBadRequest)
	call(first, "PUT", profile+"/boards/"+boardID, `{"archived":true}`, http.StatusOK)

	const activityPath = "/tanaka-api/activity"
	const search = `{"kind":"search","board":"testbooru","tags":"hair_ribbon -blue_eyes","sort":"score","width":900}`
	const pin = `{"kind":"search","board":"testbooru","tags":"hair_ribbon -blue_eyes","sort":"score","width":900,"pinned":true}`
	const unpin = `{"kind":"search","board":"testbooru","tags":"hair_ribbon -blue_eyes","sort":"score","width":900,"pinned":false}`
	call(anonymous, "GET", activityPath, "", http.StatusUnauthorized)
	call(first, "POST", activityPath, `{"kind":"search","board":"safebooru","sort":"newest"}`, http.StatusBadRequest)
	call(first, "POST", activityPath, `{"kind":"search","board":"profile-AAAAAAAAAAAAAAAAAAAAAAAAAA","tags":"cat"}`, http.StatusBadRequest)
	call(first, "POST", activityPath, `{"kind":"post","board":"all","postId":1}`, http.StatusBadRequest)
	call(first, "POST", activityPath, search, http.StatusOK)
	call(first, "POST", activityPath, search, http.StatusOK)
	call(first, "POST", activityPath, `{"kind":"post","board":"testbooru","postId":357}`, http.StatusOK)
	call(first, "POST", activityPath, `{"kind":"post","board":"safebooru","postId":357}`, http.StatusOK)
	call(first, "PUT", activityPath+"/pin", pin, http.StatusOK)
	call(second, "PUT", activityPath+"/pin", unpin, http.StatusOK)
	if data := call(second, "GET", activityPath, "", http.StatusOK); len(data["searches"].([]any))+len(data["posts"].([]any))+len(data["pinned"].([]any)) != 0 {
		t.Fatalf("the second account sees private activity: %v", data)
	}

	server.Close()
	app.Close()
	app, server = start()

	for _, session := range []struct {
		client *browserClient
		email  string
	}{
		{first, emailA}, {second, emailB},
	} {
		data := call(session.client, "GET", accountPrefix, "", http.StatusOK)
		user, ok := data["user"].(map[string]any)
		if !ok || user["email"] != session.email {
			t.Fatalf("account session was not retained across restart: %v", data)
		}
	}

	fresh := newBrowserClient(t)
	call(fresh, "GET", accountPrefix, "", http.StatusOK)
	login, _ := json.Marshal(accountInput{Email: emailA, Password: password})
	call(fresh, "POST", accountPrefix+"/login", string(login), http.StatusOK)
	var boards []profileBoard
	res, err := fresh.http.Get(server.URL + profile + "/boards")
	if err != nil {
		t.Fatal(err)
	}
	decodeErr := json.NewDecoder(res.Body).Decode(&boards)
	res.Body.Close()
	if res.StatusCode != http.StatusOK || decodeErr != nil || len(boards) != 1 ||
		boards[0].ID != boardID || !boards[0].Archived || boards[0].Family != "moebooru" {
		t.Fatalf("profile board did not survive a fresh session: %+v (%v)", boards, decodeErr)
	}
	if data := call(fresh, "GET", customFavorite, "", http.StatusOK); data["favorite"] != true {
		t.Fatalf("custom favorite did not survive a fresh session: %v", data)
	}
	if items := call(fresh, "GET", ownerPath, "", http.StatusOK)["items"].([]any); len(items) != 3 ||
		items[2].(map[string]any)["board"] != boardID {
		t.Fatalf("custom album item did not survive a fresh session: %v", items)
	}
	if data := call(second, "GET", connections, "", http.StatusOK); data["connected"] != false {
		t.Fatalf("second user sees a connection after restart: %v", data)
	}
	data := call(first, "GET", activityPath, "", http.StatusOK)
	pinned := data["pinned"].([]any)
	if len(pinned) != 1 || pinned[0].(map[string]any)["tags"] != "hair_ribbon -blue_eyes" ||
		pinned[0].(map[string]any)["width"] != float64(900) || len(data["searches"].([]any)) != 1 || len(data["posts"].([]any)) != 2 {
		t.Fatalf("activity after restart was incorrect: %v", data)
	}
	call(first, "PUT", activityPath+"/pin", unpin, http.StatusOK)
	if data := call(first, "GET", activityPath, "", http.StatusOK); len(data["pinned"].([]any)) != 0 || len(data["searches"].([]any)) != 1 {
		t.Fatalf("unpinning removed the search history or kept the pin: %v", data)
	}
	call(second, "GET", favoritePath, "", http.StatusForbidden)
	if data := call(first, "GET", favoritePath, "", http.StatusOK); data["favorited"] != true {
		t.Fatalf("favorite was not observed on Testbooru after restart: %v", data)
	}
	call(first, "PUT", favoritePath, `{"favorited":false}`, http.StatusOK)
	if data := call(first, "GET", favoritePath, "", http.StatusOK); data["favorited"] != false {
		t.Fatalf("removed favorite was still observed on Testbooru: %v", data)
	}
	mu.Lock()
	count := writes
	mu.Unlock()
	if count != 2 {
		t.Fatalf("expected one add and one removal, got %d upstream writes", count)
	}
	publicView := call(anonymous, "GET", sharedPath, "", http.StatusOK)
	items := publicView["items"].([]any)
	if len(items) != 2 || items[0].(map[string]any)["board"] != safebooruURL || items[1].(map[string]any)["board"] != testbooruURL ||
		publicView["shareToken"] != nil || publicView["id"] != nil {
		t.Fatalf("shared album did not expose exactly its two public references: %v", publicView)
	}
	call(second, "DELETE", ownerPath+"/share", "", http.StatusNotFound)
	removePath := ownerPath + "/items?board=https%3A%2F%2Ftestbooru.donmai.us&postId=357"
	call(second, "DELETE", removePath, "", http.StatusNotFound)
	call(first, "DELETE", removePath, "", http.StatusOK)
	if updated := call(anonymous, "GET", sharedPath, "", http.StatusOK); len(updated["items"].([]any)) != 1 {
		t.Fatalf("shared album still contains the removed item: %v", updated)
	}
	call(first, "DELETE", ownerPath+"/share", "", http.StatusOK)
	call(anonymous, "GET", sharedPath, "", http.StatusNotFound)
	call(first, "POST", accountPrefix+"/logout", "", http.StatusOK)
	call(first, "GET", favoritePath, "", http.StatusUnauthorized)
}

type browserClient struct {
	http *http.Client
	csrf string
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
	res, err := c.http.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	var payload map[string]any
	if err := json.NewDecoder(res.Body).Decode(&payload); err != nil {
		t.Fatalf("%s %s: %s: %v", method, path, res.Status, err)
	}
	if res.StatusCode != status {
		t.Fatalf("%s %s: wanted HTTP %d, got %s (%v)", method, path, status, res.Status, payload)
	}
	if strings.Contains(res.Header.Get("Set-Cookie"), "test-key") || payload["apiKey"] != nil {
		t.Fatal("API key escaped the server")
	}
	if csrf, ok := payload["csrfToken"].(string); ok {
		c.csrf = csrf
	}
	return payload
}
