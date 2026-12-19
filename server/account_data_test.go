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
	"go.laravel.com/db"
)

func TestAccountData(t *testing.T) {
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
	password := rand.Text()
	defer cleanUpAccounts(app, email, other)

	call := func(client *browserClient, method, path, body string, status int) map[string]any {
		t.Helper()
		return client.call(t, server.URL, method, path, body, status)
	}
	signedIn := func(client *browserClient) bool {
		t.Helper()
		return call(client, "GET", accountPrefix, "", http.StatusOK)["user"] != nil
	}
	device := func(remember bool) *browserClient {
		t.Helper()
		client := newBrowserClient(t)
		call(client, "GET", accountPrefix, "", http.StatusOK)
		body, _ := json.Marshal(accountInput{Email: email, Password: password, Remember: remember})
		call(client, "POST", accountPrefix+"/login", string(body), http.StatusOK)
		return client
	}
	owner := newBrowserClient(t)
	call(owner, "GET", accountPrefix, "", http.StatusOK)
	body, _ := json.Marshal(accountInput{Name: "Devices demo", Email: email, Password: password})
	registerThroughMail(t, owner, server.URL, string(body))
	stranger := newBrowserClient(t)
	call(stranger, "GET", accountPrefix, "", http.StatusOK)
	body, _ = json.Marshal(accountInput{Name: "Stranger", Email: other, Password: password})
	registerThroughMail(t, stranger, server.URL, string(body))
	second := device(true)
	ctx := app.Context(t.Context())
	for _, q := range []string{
		"insert into board_connections (user_id,board,board_user_id,board_username,encrypted_key) select id,'test.example',42,'Example','test-hash' from users where email=?",
		"insert into albums (user_id,title) select id,'Owner album' from users where email=?",
	} {
		if _, err := db.Exec(ctx, q, email); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Exec(ctx, "insert into albums (user_id,title) select id,'Private album' from users where email=?", other); err != nil {
		t.Fatal(err)
	}
	archive := call(owner, "POST", accountPrefix+"/export", "", 200)
	raw, _ := json.Marshal(archive)
	if !strings.Contains(string(raw), "Owner album") || strings.Contains(string(raw), "Private album") || len(archive["connections"].([]any)) != 1 {
		t.Fatal("wrong account data")
	}
	if !strings.Contains(string(raw), email) || strings.Contains(string(raw), other) || strings.Contains(string(raw), "password") {
		t.Fatal("unexpected archive")
	}
	path := accountPrefix + "/data/" + fmt.Sprint(archive["profile"].(map[string]any)["id"])
	call(stranger, "DELETE", path, "", 409)
	call(owner, "DELETE", path, "", 400)
	call(owner, "DELETE", path, `{"password":"wrong"}`, 401)
	proof, _ := json.Marshal(map[string]string{"password": password})
	call(owner, "POST", accountPrefix+"/confirm-password", string(proof), 200)
	call(owner, "DELETE", path, "", 400)
	call(owner, "DELETE", path, string(proof), 200)
	remaining := call(stranger, "POST", accountPrefix+"/export", "", 200)
	if len(remaining["albums"].([]any)) != 1 {
		t.Fatal("unrelated album removed")
	}
	if signedIn(owner) || signedIn(second) || !signedIn(stranger) {
		t.Fatal("incorrect session invalidation")
	}
	row, err := db.SelectOne[struct{ Total int }](app.Context(t.Context()), "select count(*) as total from users where email = ?", email)
	if err != nil || row.Total != 0 {
		t.Fatal("account still exists", err)
	}
}
