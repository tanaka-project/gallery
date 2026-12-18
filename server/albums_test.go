package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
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
