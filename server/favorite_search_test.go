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

func TestPgArrayQuotesEveryTag(t *testing.T) {
	if got := pgArray([]string{`a,b`, `say_"hi"`, `back\slash`, `{x}`}); got != `{"a,b","say_\"hi\"","back\\slash","{x}"}` {
		t.Fatalf("array literal: %s", got)
	}
	if got := pgArray(nil); got != "{}" {
		t.Fatalf("empty array literal: %s", got)
	}
	if got := splitTags("  Hatsune_Miku hatsune_miku  1girl " + strings.Repeat("x", postTagLength+1)); !slices.Equal(got, []string{"hatsune_miku", "1girl"}) {
		t.Fatalf("split tags: %v", got)
	}
}

func TestFavoriteSearch(t *testing.T) {
	databaseURL := os.Getenv("TANAKA_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TANAKA_TEST_DATABASE_URL to run the favorites search test")
	}
	env := config.NewEnv(map[string]string{
		"APP_KEY": crypt.GenerateKey(crypt.AES256GCM), "DATABASE_URL": databaseURL, "MAIL_MAILER": "memory",
	})
	app, err := newApp(env)
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(appHandler(app))
	defer func() { server.Close(); app.Close() }()
	first, second := newBrowserClient(t), newBrowserClient(t)
	emailA := strings.ToLower(rand.Text()) + "@example.invalid"
	emailB := strings.ToLower(rand.Text()) + "@example.invalid"
	defer func() {
		ctx := app.Context(context.Background())
		_, _ = db.Exec(ctx, "delete from sessions where user_id in (select id from users where email in (?, ?))", emailA, emailB)
		_, _ = db.Exec(ctx, "delete from users where email in (?, ?)", emailA, emailB)
	}()
	for _, registration := range []struct {
		client *browserClient
		email  string
	}{{first, emailA}, {second, emailB}} {
		registration.client.call(t, server.URL, "GET", accountPrefix, "", http.StatusOK)
		body, _ := json.Marshal(accountInput{Name: "Search demo", Email: registration.email, Password: rand.Text()})
		registerThroughMail(t, registration.client, server.URL, string(body))
	}
	call := func(client *browserClient, method, path, body string, status int) map[string]any {
		t.Helper()
		return client.call(t, server.URL, method, path, body, status)
	}
	list := func(client *browserClient, path string, into any) {
		t.Helper()
		res, err := client.http.Get(server.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if res.StatusCode != http.StatusOK {
			t.Fatalf("GET %s: %s", path, res.Status)
		}
		if err := json.NewDecoder(res.Body).Decode(into); err != nil {
			t.Fatal(err)
		}
	}
	type result struct {
		Items   []albumItem    `json:"items"`
		Waiting int            `json:"waiting"`
		Facets  favoriteFacets `json:"facets"`
		Boards  []boardCount   `json:"boards"`
	}
	search := func(client *browserClient, query url.Values) result {
		t.Helper()
		var found result
		list(client, "/tanaka-api/profile/favorites/search?"+query.Encode(), &found)
		return found
	}
	ids := func(found result) []string {
		out := []string{}
		for _, item := range found.Items {
			out = append(out, fmt.Sprintf("%s:%d", strings.Split(item.Board, ".")[0], item.PostID))
		}
		return out
	}

	const dan, moe = "danbooru.donmai.us", "konachan.net"
	favorite := func(client *browserClient, board string, post int) {
		t.Helper()
		call(client, "PUT", fmt.Sprintf("/tanaka-api/profile/favorites/%s/%d", board, post), `{"favorite":true}`, http.StatusOK)
	}
	// Oldest favorite first, so the newest is the last one here.
	favorite(first, dan, 1)
	favorite(first, dan, 2)
	favorite(first, moe, 3)
	favorite(first, dan, 4)
	favorite(second, dan, 1)

	var waiting struct {
		Items     []albumItem `json:"items"`
		Waiting   int         `json:"waiting"`
		Favorites int         `json:"favorites"`
	}
	list(first, "/tanaka-api/profile/favorites/unindexed?limit=3", &waiting)
	if len(waiting.Items) != 3 || waiting.Items[0].PostID != 4 || waiting.Waiting != 4 {
		t.Fatalf("favorites without tags, newest first: %+v", waiting)
	}
	posts, _ := json.Marshal(map[string]any{"posts": []postTagsInput{
		{Board: dan, PostID: 1, Rating: "g", Tags: "1girl hatsune_miku vocaloid kei_(artist) smile highres", Artists: "kei_(artist)", Characters: "hatsune_miku", Copyrights: "vocaloid", Metas: "highres", Posted: 1_700_000_000_000},
		{Board: dan, PostID: 2, Rating: "e", Tags: "1girl hatsune_miku vocaloid", Characters: "hatsune_miku", Copyrights: "vocaloid", Posted: 1_600_000_000_000},
		{Board: moe, PostID: 3, Rating: "gs", Tags: "hatsune_miku kagamine_rin re:zero", Posted: 1_800_000_000_000},
		// Not a favorite: skipped.
		{Board: dan, PostID: 99, Rating: "g", Tags: "1girl"},
		{Board: "not a board", PostID: 5, Tags: "1girl"},
	}})
	if stored := call(first, "PUT", "/tanaka-api/profile/post-tags", string(posts), http.StatusOK); stored["stored"] != float64(3) {
		t.Fatalf("stored post tags: %v", stored)
	}
	// Another account's tags never reach the first account's search.
	call(second, "PUT", "/tanaka-api/profile/post-tags", `{"posts":[{"board":"danbooru.donmai.us","postId":1,"rating":"q","tags":"cat"}]}`, http.StatusOK)

	all := search(first, url.Values{})
	if got := ids(all); !slices.Equal(got, []string{"danbooru:4", "konachan:3", "danbooru:2", "danbooru:1"}) || all.Waiting != 1 {
		t.Fatalf("unfiltered search: %v waiting %d", got, all.Waiting)
	}
	if all.Facets.Character[0].Tag != "hatsune_miku" || all.Facets.Character[0].Count != 3 || all.Facets.Artist[0].Tag != "kei_(artist)" {
		t.Fatalf("facets by category: %+v", all.Facets)
	}
	if slices.ContainsFunc(all.Facets.General, func(f favoriteFacet) bool { return f.Tag == "hatsune_miku" || f.Tag == "highres" }) {
		t.Fatalf("a character listed as a general tag: %+v", all.Facets.General)
	}
	for query, want := range map[string][]string{
		"hatsune_miku":             {"konachan:3", "danbooru:2", "danbooru:1"},
		"hatsune_miku -1girl":      {"konachan:3"},
		"HATSUNE_MIKU vocaloid":    {"danbooru:2", "danbooru:1"},
		"kagamine*":                {"konachan:3"},
		"hatsune_miku -kagamine*":  {"danbooru:2", "danbooru:1"},
		"re:zero":                  {"konachan:3"},
		"rating:e":                 {"danbooru:2"},
		"hatsune_miku -rating:e":   {"konachan:3", "danbooru:1"},
		"rating:s":                 {"konachan:3"},
		"rating:general":           {"konachan:3", "danbooru:1"},
		"cat":                      {},
		"smile hatsune_miku 1girl": {"danbooru:1"},
	} {
		if got := ids(search(first, url.Values{"tags": {query}})); !slices.Equal(got, want) {
			t.Errorf("search %q: got %v, want %v", query, got, want)
		}
	}
	if got := ids(search(first, url.Values{"rating": {"safe,sensitive"}})); !slices.Equal(got, []string{"konachan:3", "danbooru:1"}) {
		t.Errorf("rating filter: %v", got)
	}
	// A board filter alone keeps favorites without tags.
	onDanbooru := search(first, url.Values{"board": {dan}})
	if got := ids(onDanbooru); !slices.Equal(got, []string{"danbooru:4", "danbooru:2", "danbooru:1"}) {
		t.Errorf("board filter: %v", got)
	}
	// Boards are counted as if no board were chosen.
	if !slices.Equal(onDanbooru.Boards, []boardCount{{Board: dan, Count: 3}, {Board: moe, Count: 1}}) {
		t.Errorf("board counts: %+v", onDanbooru.Boards)
	}
	if miku := search(first, url.Values{"tags": {"hatsune_miku"}, "board": {moe}}); !slices.Equal(miku.Boards, []boardCount{{Board: dan, Count: 2}, {Board: moe, Count: 1}}) {
		t.Errorf("board counts of a tag search: %+v", miku.Boards)
	}
	posted := search(first, url.Values{"sort": {"posted"}})
	if len(posted.Items) != 4 || posted.Items[0].TimelineAt == nil || *posted.Items[0].TimelineAt != 1_800_000_000_000 || posted.Items[3].TimelineAt != nil || all.Items[0].TimelineAt == nil {
		t.Fatalf("timeline must follow sort and preserve missing post dates: %+v", posted.Items)
	}
	if got := ids(posted); !slices.Equal(got, []string{"konachan:3", "danbooru:1", "danbooru:2", "danbooru:4"}) {
		t.Errorf("post date order: %v", got)
	}
	if got := ids(search(first, url.Values{"sort": {"oldest"}})); !slices.Equal(got, []string{"danbooru:1", "danbooru:2", "konachan:3", "danbooru:4"}) {
		t.Errorf("oldest first: %v", got)
	}
	narrowed := search(first, url.Values{"tags": {"vocaloid"}})
	if slices.ContainsFunc(narrowed.Facets.Copyright, func(f favoriteFacet) bool { return f.Tag == "vocaloid" }) ||
		narrowed.Facets.Character[0].Count != 2 {
		t.Errorf("facets of a narrowed search: %+v", narrowed.Facets)
	}
	if other := search(second, url.Values{"tags": {"cat"}}); !slices.Equal(ids(other), []string{"danbooru:1"}) {
		t.Errorf("second account's own tags: %v", ids(other))
	}
	if other := search(second, url.Values{"tags": {"hatsune_miku"}}); len(other.Items) != 0 {
		t.Errorf("second account matched the first account's tags: %v", ids(other))
	}
	call(first, "GET", "/tanaka-api/profile/favorites/search?tags=order:score", "", http.StatusUnprocessableEntity)
	call(first, "GET", "/tanaka-api/profile/favorites/search?tags=mi*ku", "", http.StatusUnprocessableEntity)
	call(first, "GET", "/tanaka-api/profile/favorites/search?sort=score", "", http.StatusUnprocessableEntity)

	var suggestions []favoriteSuggestion
	list(first, "/tanaka-api/profile/favorites/tags?q=miku", &suggestions)
	if len(suggestions) != 1 || suggestions[0].Value != "hatsune_miku" || suggestions[0].Category != 4 || suggestions[0].Count != 3 {
		t.Errorf("suggestions for miku: %+v", suggestions)
	}
	list(first, "/tanaka-api/profile/favorites/tags?q=ka&tags=-1girl", &suggestions)
	if len(suggestions) != 1 || suggestions[0].Value != "kagamine_rin" {
		t.Errorf("suggestions start with the typed text and follow the search: %+v", suggestions)
	}
	list(first, "/tanaka-api/profile/favorites/tags?q=r", &suggestions)
	if len(suggestions) != 0 {
		t.Errorf("one letter suggested tags: %+v", suggestions)
	}

	// Removing a favorite takes it out of the search; its tags stay for an album.
	call(first, "PUT", "/tanaka-api/profile/favorites/"+dan+"/1", `{"favorite":false}`, http.StatusOK)
	if got := ids(search(first, url.Values{"tags": {"smile"}})); len(got) != 0 {
		t.Errorf("a removed favorite still matched: %v", got)
	}
	album := call(first, "POST", "/tanaka-api/albums", `{"title":"Kept"}`, http.StatusCreated)
	call(first, "POST", fmt.Sprintf("/tanaka-api/albums/%.0f/items", album["id"]), `{"board":"danbooru.donmai.us","postId":99}`, http.StatusOK)
	if stored := call(first, "PUT", "/tanaka-api/profile/post-tags", `{"posts":[{"board":"danbooru.donmai.us","postId":99,"tags":"1girl"}]}`, http.StatusOK); stored["stored"] != float64(1) {
		t.Errorf("tags of an album post were not stored: %v", stored)
	}
	// An album searches its own posts, in the album's order.
	albumPath := fmt.Sprintf("/tanaka-api/albums/%.0f", album["id"])
	for _, item := range []string{`{"board":"konachan.net","postId":3}`, `{"board":"danbooru.donmai.us","postId":2}`, `{"board":"danbooru.donmai.us","postId":77}`} {
		call(first, "POST", albumPath+"/items", item, http.StatusOK)
	}
	inAlbum := func(client *browserClient, query url.Values) result {
		t.Helper()
		var found result
		list(client, albumPath+"/items/search?"+query.Encode(), &found)
		return found
	}
	if got := inAlbum(first, url.Values{}); !slices.Equal(ids(got), []string{"danbooru:99", "konachan:3", "danbooru:2", "danbooru:77"}) || got.Waiting != 1 {
		t.Errorf("album in its order: %v waiting %d", ids(got), got.Waiting)
	}
	if got := ids(inAlbum(first, url.Values{"tags": {"hatsune_miku"}})); !slices.Equal(got, []string{"konachan:3", "danbooru:2"}) {
		t.Errorf("album search: %v", got)
	}
	if facets := inAlbum(first, url.Values{"tags": {"1girl"}}).Facets; len(facets.Character) != 1 || facets.Character[0].Count != 1 {
		t.Errorf("album facets: %+v", facets)
	}
	list(first, albumPath+"/items/tags?q=miku", &suggestions)
	if len(suggestions) != 1 || suggestions[0].Value != "hatsune_miku" || suggestions[0].Count != 2 {
		t.Errorf("album suggestions count the album's posts: %+v", suggestions)
	}
	for _, path := range []string{"/items/search", "/items/tags?q=miku"} {
		res, err := second.http.Get(server.URL + albumPath + path)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != http.StatusNotFound {
			t.Errorf("another account read the album at %s: %s", path, res.Status)
		}
	}
	// Posts that wait for tags: favorites first, then album posts, each once.
	list(first, "/tanaka-api/profile/favorites/unindexed", &waiting)
	if len(waiting.Items) != 2 || waiting.Items[0] != (albumItem{Board: dan, PostID: 4}) || waiting.Items[1] != (albumItem{Board: dan, PostID: 77}) || waiting.Waiting != 2 || waiting.Favorites != 1 {
		t.Errorf("posts without tags: %+v", waiting)
	}

	// Tags sent with a favorite or an album item are stored with it; the path names the post.
	call(first, "PUT", "/tanaka-api/profile/favorites/danbooru.donmai.us/50", `{"favorite":true,"tags":{"board":"konachan.net","postId":3,"rating":"g","tags":"sent_with_favorite"}}`, http.StatusOK)
	if got := ids(search(first, url.Values{"tags": {"sent_with_favorite"}})); !slices.Equal(got, []string{"danbooru:50"}) {
		t.Errorf("favorite sent with tags: %v", got)
	}
	call(first, "PUT", "/tanaka-api/profile/favorites/danbooru.donmai.us/51", `{"favorite":false,"tags":{"tags":"not_kept"}}`, http.StatusOK)
	call(first, "POST", albumPath+"/items", `{"board":"danbooru.donmai.us","postId":52,"tags":{"rating":"g","tags":"sent_with_item"}}`, http.StatusOK)
	if got := ids(inAlbum(first, url.Values{"tags": {"sent_with_item"}})); !slices.Equal(got, []string{"danbooru:52"}) {
		t.Errorf("album item sent with tags: %v", got)
	}
	kept, err := db.SelectOne[struct{ Count int64 }](app.Context(context.Background()), `select count(*) as count from profile_post_tags t
		join users u on u.id = t.user_id where u.email = ? and (t.post_id = 51 or 'sent_with_favorite' = any(t.tags) and t.board = ?)`, emailA, moe)
	if err != nil || kept.Count != 0 {
		t.Errorf("tags stored for a post not saved or another post: %d %v", kept.Count, err)
	}

	call(first, "PUT", "/tanaka-api/profile/post-tags", `{"posts":[`+strings.Repeat(`{"board":"x","postId":1},`, postTagsChunk)+`{"board":"x","postId":1}]}`, http.StatusBadRequest)
}
