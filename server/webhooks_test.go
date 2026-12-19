package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"go.laravel.com/config"
	"go.laravel.com/crypt"
	"go.laravel.com/db"
)

func TestWebhookURLValidationAndMasking(t *testing.T) {
	if _, err := validateWebhookURL("http://example.com/hook"); err == nil {
		t.Fatal("expected http URL to be rejected")
	}
	if _, err := validateWebhookURL("https://user:pass@example.com/hook"); err == nil {
		t.Fatal("expected URL with userinfo to be rejected")
	}
	if _, err := validateWebhookURL("not-a-url"); err == nil {
		t.Fatal("expected invalid URL to be rejected")
	}
	valid, err := validateWebhookURL("https://discord.com/api/webhooks/123456789012345678/super-secret-token")
	if err != nil {
		t.Fatalf("expected discord URL to be valid: %v", err)
	}
	mask := maskWebhookURL(valid)
	if strings.Contains(mask, "super-secret-token") {
		t.Fatalf("mask leaked webhook token: %q", mask)
	}
	if !strings.HasPrefix(mask, "discord.com/api/webhooks/123456…/••••") {
		t.Fatalf("unexpected discord mask: %q", mask)
	}
	genericMask := maskWebhookURL("https://hooks.example.com/triggers/secret-path-123")
	if strings.Contains(genericMask, "secret-path-123") {
		t.Fatalf("generic mask leaked path: %q", genericMask)
	}
}

func TestWebhookConfigFiltering(t *testing.T) {
	cfg := defaultWebhookConfig(false)
	if !cfg.hasOrigin("user") || cfg.hasOrigin("sync") {
		t.Fatalf("default config should allow user origin only: %+v", cfg.Origins)
	}
	if !cfg.allowsPreview("g") || !cfg.allowsPreview("gs") {
		t.Fatal("general preview mode should allow general/safe ratings")
	}
	if cfg.allowsPreview("s") || cfg.allowsPreview("q") || cfg.allowsPreview("e") {
		t.Fatal("general preview mode should hide non-general ratings")
	}
	cfg.PreviewMode = "off"
	if cfg.allowsPreview("g") {
		t.Fatal("off preview mode should hide all previews")
	}
	cfg.PreviewMode = "all"
	if !cfg.allowsPreview("e") {
		t.Fatal("all preview mode should allow previews")
	}

	cfg.Ratings = []string{"safe", "sensitive"}
	if !cfg.allowsRating("g") || !cfg.allowsRating("s") || !cfg.allowsRating("gs") {
		t.Fatal("expected safe and sensitive ratings to be allowed")
	}
	if cfg.allowsRating("q") || cfg.allowsRating("e") {
		t.Fatal("expected questionable and explicit ratings to be filtered")
	}
}

func TestWebhookSSRFAndRedirectRefusal(t *testing.T) {
	receiver := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/redirect" {
			http.Redirect(w, r, "/target", http.StatusFound)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	defer receiver.Close()

	// Default client must refuse loopback addresses.
	allowAddress = publicAddress
	webhookHTTPClient = newWebhookHTTPClient()
	outcome := postWebhookHTTP(context.Background(), receiver.URL+"/target", "application/json", "webhook.test", 1, "", []byte(`{}`))
	if outcome.OK || !strings.Contains(outcome.Error, "private or local") {
		t.Fatalf("expected private address refusal, got %+v", outcome)
	}

	// Even when loopback is allowed, redirects must be refused.
	allowAddress = func(netip.Addr) bool { return true }
	defer func() {
		allowAddress = publicAddress
		webhookHTTPClient = newWebhookHTTPClient()
	}()
	webhookHTTPClient = newWebhookHTTPClient()
	redirectOutcome := postWebhookHTTP(context.Background(), receiver.URL+"/redirect", "application/json", "webhook.test", 2, "", []byte(`{}`))
	if redirectOutcome.OK || !strings.Contains(redirectOutcome.Error, "Redirects are not allowed") {
		t.Fatalf("expected redirect refusal, got %+v", redirectOutcome)
	}
}

func TestWebhookHMACSignatureAndPayloads(t *testing.T) {
	hook := webhookRow{ID: 7, Name: "Art Feed", Format: "discord"}
	cfg := defaultWebhookConfig(false)
	cfg.Content.Tags = true
	now := time.Now().UTC()
	items := []resolvedDeliveryItem{
		{
			Row:        deliveryRow{ID: 1, Event: "album.item_added", Origin: "user", ActorName: "Illya", Board: "danbooru.donmai.us", PostID: 42, CreatedAt: now},
			Payload:    webhookEventPayload{AlbumTitle: "Yuko Fuyu"},
			Rating:     "g",
			SourceURL:  "https://danbooru.donmai.us/posts/42",
			TanakaURL:  "https://tanaka.example/posts/danbooru.donmai.us/42",
			AlbumURL:   "https://tanaka.example/albums/shared/tok123",
			PreviewURL: "https://cdn.example/preview.jpg",
			Tags:       []string{"sky", "clouds"},
		},
		{
			Row:       deliveryRow{ID: 2, Event: "favorite.added", Origin: "user", ActorName: "Illya", Board: "danbooru.donmai.us", PostID: 43, CreatedAt: now},
			Rating:    "q",
			SourceURL: "https://danbooru.donmai.us/posts/43",
		},
	}

	discordBody, err := buildDiscordPayload(hook, cfg, items)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(discordBody), "**[Yuko Fuyu](https://tanaka.example/albums/shared/tok123)**") {
		t.Fatalf("expected clickable album link in discord embed, got %s", discordBody)
	}
	var parsedDiscord struct {
		Content string `json:"content"`
		Embeds  []struct {
			Title string `json:"title"`
			Image *struct {
				URL string `json:"url"`
			} `json:"image"`
		} `json:"embeds"`
	}
	if err := json.Unmarshal(discordBody, &parsedDiscord); err != nil {
		t.Fatal(err)
	}
	if len(parsedDiscord.Embeds) != 2 || parsedDiscord.Content == "" {
		t.Fatalf("expected grouped discord payload with 2 embeds, got %s", discordBody)
	}
	if parsedDiscord.Embeds[0].Image == nil || parsedDiscord.Embeds[1].Image != nil {
		t.Fatalf("unexpected embed images: %+v", parsedDiscord.Embeds)
	}

	hook.Format = "json"
	jsonBody, err := buildJSONPayload(hook, cfg, items)
	if err != nil {
		t.Fatal(err)
	}
	sig := signWebhookBody("whsec_test", jsonBody)
	if !strings.HasPrefix(sig, "sha256=") || len(sig) != len("sha256=")+64 {
		t.Fatalf("unexpected HMAC signature: %q", sig)
	}
}

func TestWebhooksEndToEnd(t *testing.T) {
	databaseURL := os.Getenv("TANAKA_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TANAKA_TEST_DATABASE_URL to run the webhooks integration test")
	}

	var (
		mu       sync.Mutex
		received []struct {
			Path      string
			Event     string
			Signature string
			Body      []byte
		}
		fail404 bool
	)
	receiver := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		mu.Lock()
		shouldFail := fail404
		received = append(received, struct {
			Path      string
			Event     string
			Signature string
			Body      []byte
		}{
			Path:      r.URL.Path,
			Event:     r.Header.Get("X-Tanaka-Event"),
			Signature: r.Header.Get("X-Tanaka-Signature"),
			Body:      body,
		})
		mu.Unlock()
		if shouldFail {
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte("Unknown Webhook"))
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	defer receiver.Close()

	prevAllow := allowAddress
	prevInsecure := allowInsecureWebhookURLs
	allowAddress = func(netip.Addr) bool { return true }
	allowInsecureWebhookURLs = true
	webhookHTTPClient = newWebhookHTTPClient()
	defer func() {
		allowAddress = prevAllow
		allowInsecureWebhookURLs = prevInsecure
		webhookHTTPClient = newWebhookHTTPClient()
	}()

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
	emailOwner := strings.ToLower(rand.Text()) + "@example.invalid"
	emailMember := strings.ToLower(rand.Text()) + "@example.invalid"
	password := rand.Text()
	defer func() {
		ctx := app.Context(context.Background())
		_, _ = db.Exec(ctx, "delete from sessions where user_id in (select id from users where email in (?, ?))", emailOwner, emailMember)
		_, _ = db.Exec(ctx, "delete from users where email in (?, ?)", emailOwner, emailMember)
	}()

	for _, reg := range []struct {
		client *browserClient
		name   string
		email  string
	}{
		{owner, "Illya", emailOwner},
		{member, "Miyu", emailMember},
	} {
		reg.client.call(t, server.URL, "GET", accountPrefix, "", http.StatusOK)
		body, _ := json.Marshal(accountInput{Name: reg.name, Email: reg.email, Password: password})
		registerThroughMail(t, reg.client, server.URL, string(body))
	}

	// 1. Create a personal JSON hook with 60s delay (to test undo + HMAC + sync filter).
	personalHook := owner.call(t, server.URL, "POST", "/tanaka-api/webhooks", fmt.Sprintf(`{
		"name": "My Automation",
		"url": %q,
		"format": "json",
		"config": {
			"events": ["favorite.added", "favorite.removed"],
			"delaySeconds": 60,
			"ratings": ["safe", "sensitive", "questionable", "explicit"],
			"previewMode": "general",
			"content": {"boardLink": true, "tanakaLink": true, "tags": false, "albumName": true, "note": true},
			"origins": ["user"]
		}
	}`, receiver.URL+"/personal"), http.StatusCreated)
	personalID := int64(personalHook["id"].(float64))
	secret := personalHook["secret"].(string)
	if !strings.HasPrefix(secret, "whsec_") {
		t.Fatalf("expected one-time secret, got %q", secret)
	}

	// 2. Send a test event and verify HMAC signature.
	testRes := owner.call(t, server.URL, "POST", fmt.Sprintf("/tanaka-api/webhooks/%d/test", personalID), `{}`, http.StatusOK)
	if testRes["ok"] != true {
		t.Fatalf("expected test webhook to succeed, got %+v", testRes)
	}
	mu.Lock()
	if len(received) != 1 || received[0].Signature != signWebhookBody(secret, received[0].Body) {
		mu.Unlock()
		t.Fatalf("test webhook HMAC verification failed")
	}
	received = nil
	mu.Unlock()

	// 3. Favorite + repeat + undo within delay -> cancels pending row, queues nothing.
	owner.call(t, server.URL, "PUT", "/tanaka-api/profile/boards/danbooru.donmai.us/favorites/1001", `{"favorite":true}`, http.StatusOK)
	owner.call(t, server.URL, "PUT", "/tanaka-api/profile/boards/danbooru.donmai.us/favorites/1001", `{"favorite":true}`, http.StatusOK)

	ctx := app.Context(context.Background())
	pendingCount, err := db.SelectOne[struct{ Count int }](ctx, "select count(*) as count from webhook_deliveries where webhook_id = ? and status = 'pending'", personalID)
	if err != nil || pendingCount.Count != 1 {
		t.Fatalf("expected exactly 1 pending delivery after repeated favorite, got %d (%v)", pendingCount.Count, err)
	}

	owner.call(t, server.URL, "PUT", "/tanaka-api/profile/boards/danbooru.donmai.us/favorites/1001", `{"favorite":false}`, http.StatusOK)
	pendingCount, err = db.SelectOne[struct{ Count int }](ctx, "select count(*) as count from webhook_deliveries where webhook_id = ? and status = 'pending'", personalID)
	if err != nil || pendingCount.Count != 0 {
		t.Fatalf("expected undo within delay to cancel pending row, got %d (%v)", pendingCount.Count, err)
	}

	// 4. Create an album, add a Discord album hook with delay 5s, group 3 adds into 1 message.
	album := owner.call(t, server.URL, "POST", "/tanaka-api/albums", `{"title":"Wallpaper Club"}`, http.StatusCreated)
	albumID := int64(album["id"].(float64))
	albumHook := owner.call(t, server.URL, "POST", "/tanaka-api/webhooks", fmt.Sprintf(`{
		"albumId": %d,
		"name": "Club Discord",
		"url": %q,
		"format": "discord",
		"config": {
			"events": ["album.item_added"],
			"delaySeconds": 5,
			"ratings": ["safe", "sensitive", "questionable", "explicit"],
			"previewMode": "general",
			"content": {"boardLink": true, "tanakaLink": true, "tags": false, "albumName": true, "note": true}
		}
	}`, albumID, receiver.URL+"/discord"), http.StatusCreated)
	albumHookID := int64(albumHook["id"].(float64))

	for _, postID := range []int64{201, 202, 203} {
		owner.call(t, server.URL, "POST", fmt.Sprintf("/tanaka-api/albums/%d/items", albumID),
			fmt.Sprintf(`{"board":"danbooru.donmai.us","postId":%d,"rating":"g"}`, postID), http.StatusOK)
	}
	// Make rows due immediately and run one worker batch.
	if _, err := db.Exec(ctx, "update webhook_deliveries set deliver_after = now() - interval '1 second' where webhook_id = ?", albumHookID); err != nil {
		t.Fatal(err)
	}
	if processed, err := processNextWebhookBatch(ctx); err != nil || !processed {
		t.Fatalf("expected worker to process grouped batch: processed=%v err=%v", processed, err)
	}
	mu.Lock()
	if len(received) != 1 {
		mu.Unlock()
		t.Fatalf("expected 1 grouped message for 3 album adds, got %d", len(received))
	}
	var grouped struct {
		Embeds []json.RawMessage `json:"embeds"`
	}
	_ = json.Unmarshal(received[0].Body, &grouped)
	mu.Unlock()
	if len(grouped.Embeds) != 3 {
		t.Fatalf("expected 3 embeds in grouped discord message, got %d", len(grouped.Embeds))
	}

	// 5. Failing hook auto-disables after maxWebhookFailures (5) permanent 404s.
	mu.Lock()
	fail404 = true
	mu.Unlock()
	for i := 0; i < maxWebhookFailures; i++ {
		if _, err := db.Exec(ctx, `
			insert into webhook_deliveries (webhook_id, event, origin, actor_name, album_id, board, post_id, payload, status, deliver_after)
			values (?, 'album.created', 'user', 'Illya', ?, '', 0, '{"albumTitle":"Test"}'::jsonb, 'pending', now() - interval '1 second')
		`, personalID, albumID); err != nil {
			t.Fatal(err)
		}
		if _, err := processNextWebhookBatch(ctx); err != nil {
			t.Fatal(err)
		}
	}
	hookState, err := db.SelectOne[struct {
		Enabled        bool    `db:"enabled"`
		FailureCount   int     `db:"failure_count"`
		DisabledReason *string `db:"disabled_reason"`
	}](ctx, "select enabled, failure_count, disabled_reason from webhooks where id = ?", personalID)
	if err != nil {
		t.Fatal(err)
	}
	if hookState.Enabled || hookState.FailureCount != maxWebhookFailures || hookState.DisabledReason == nil {
		t.Fatalf("expected hook to auto-disable after %d failures, got %+v", maxWebhookFailures, hookState)
	}
}
