package main

import (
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
)

func TestPoolReading(t *testing.T) {
	databaseURL := os.Getenv("TANAKA_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TANAKA_TEST_DATABASE_URL to run the Postgres account integration test")
	}
	app, err := newApp(config.NewEnv(map[string]string{
		"APP_KEY": crypt.GenerateKey(crypt.AES256GCM), "DATABASE_URL": databaseURL, "MAIL_MAILER": "memory",
	}))
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(appHandler(app))
	defer func() { server.Close(); app.Close() }()
	email, other := strings.ToLower(rand.Text())+"@example.invalid", strings.ToLower(rand.Text())+"@example.invalid"
	defer cleanUpAccounts(app, email, other)
	password := rand.Text()

	register := func(email string) (*browserClient, int64) {
		t.Helper()
		client := newBrowserClient(t)
		client.call(t, server.URL, "GET", accountPrefix, "", http.StatusOK)
		body, _ := json.Marshal(accountInput{Name: "Reading demo", Email: email, Password: password})
		user := registerThroughMail(t, client, server.URL, string(body))["user"].(map[string]any)
		return client, int64(user["id"].(float64))
	}
	owner, ownerID := register(email)
	stranger, otherID := register(other)
	phone := newBrowserClient(t)
	phone.call(t, server.URL, "GET", accountPrefix, "", http.StatusOK)
	phone.call(t, server.URL, "POST", accountPrefix+"/login", fmt.Sprintf(`{"email":%q,"password":%q}`, email, password), http.StatusOK)
	check := func(client *browserClient, method string, user int64, board string, pool, post, status, want int) {
		t.Helper()
		body := fmt.Sprintf(`{"owner":%d,"board":%q,"poolId":%d,"postId":%d}`, user, board, pool, post)
		got := client.call(t, server.URL, method, "/tanaka-api/activity/pool-reading", body, status)
		if status == 200 && got["postId"] != float64(want) {
			t.Fatalf("position %v, want %d", got, want)
		}
	}
	const board = "danbooru.donmai.us"
	check(owner, "PUT", ownerID, board, 12, 126, 200, 126)
	check(phone, "POST", ownerID, board, 12, 0, 200, 126)
	check(phone, "PUT", ownerID, board, 12, 130, 200, 130)
	check(owner, "POST", ownerID, board, 12, 0, 200, 130)
	check(owner, "POST", ownerID, board, 13, 0, 200, 0)
	check(owner, "POST", ownerID, "konachan.net", 12, 0, 200, 0)
	check(stranger, "POST", otherID, board, 12, 0, 200, 0)
	check(stranger, "PUT", ownerID, board, 12, 2, 409, 0)
	check(owner, "PUT", ownerID, board, 12, 0, 400, 0)
}
