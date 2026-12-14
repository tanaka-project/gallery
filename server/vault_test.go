package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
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

func TestVaultWraps(t *testing.T) {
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
	ctx := app.Context(context.Background())

	register := func(email string) (*browserClient, int64) {
		t.Helper()
		client := newBrowserClient(t)
		client.call(t, server.URL, "GET", accountPrefix, "", http.StatusOK)
		body, _ := json.Marshal(accountInput{Name: "Vault demo", Email: email, Password: rand.Text()})
		user := registerThroughMail(t, client, server.URL, string(body))["user"].(map[string]any)
		return client, int64(user["id"].(float64))
	}
	owner, ownerID := register(email)
	stranger, _ := register(other)
	call := func(client *browserClient, method, path, body string, status int) map[string]any {
		t.Helper()
		return client.call(t, server.URL, method, path, body, status)
	}

	// The first unlock makes the vault: its password wrap, once. A second
	// device that makes one at the same time keeps the first.
	for _, board := range []string{"alpha", "beta"} {
		if _, err := db.Exec(ctx, `insert into board_connections (user_id, board, board_user_id, board_username, encrypted_key)
			values (?, ?, 1, 'demo', 'v2.sealed.secret')`, ownerID, board); err != nil {
			t.Fatal(err)
		}
	}
	vault := call(owner, "GET", "/tanaka-api/profile/vault", "", http.StatusOK)
	if _, legacy := vault["vault"]; legacy || len(vault["wraps"].([]any)) != 0 || len(vault["secrets"].([]any)) != 2 {
		t.Fatalf("unexpected new vault: %v", vault)
	}
	call(owner, "POST", "/tanaka-api/profile/vault/wraps", `{"kind":"password","params":"{}","wrapped":"v2.k.w"}`, http.StatusCreated)
	call(owner, "POST", "/tanaka-api/profile/vault/wraps", `{"kind":"password","params":"{}","wrapped":"v2.other"}`, http.StatusConflict)
	// A wrap not in the v2 format is refused.
	call(owner, "POST", "/tanaka-api/profile/vault/wraps", `{"kind":"prf","credential":"x","params":"{}","wrapped":"v1.old"}`, http.StatusBadRequest)
	var wraps []any

	// A PRF wrap belongs to one of the account's own passkeys.
	credential := []byte("credential-" + rand.Text())
	if _, err := db.Exec(ctx, `insert into webauthn_credentials (user_id, credential_id, record, name, prf)
		values (?, ?, '{}', 'Test', true)`, ownerID, credential); err != nil {
		t.Fatal(err)
	}
	id := base64.RawURLEncoding.EncodeToString(credential)
	prf := fmt.Sprintf(`{"kind":"prf","credential":%q,"params":"{}","wrapped":"v2.prf.one"}`, id)
	call(stranger, "POST", "/tanaka-api/profile/vault/wraps", prf, http.StatusNotFound)
	call(owner, "POST", "/tanaka-api/profile/vault/wraps", prf, http.StatusCreated)
	replaced := call(owner, "POST", "/tanaka-api/profile/vault/wraps", strings.Replace(prf, "v2.prf.one", "v2.prf.two", 1), http.StatusCreated)
	wraps = replaced["wraps"].([]any)
	if len(wraps) != 2 || wraps[1].(map[string]any)["credential"] != id || wraps[1].(map[string]any)["wrapped"] != "v2.prf.two" {
		t.Fatalf("unexpected PRF wrap: %v", wraps)
	}
	// The other account sees none of it.
	if theirs := call(stranger, "GET", "/tanaka-api/profile/vault", "", http.StatusOK); len(theirs["wraps"].([]any)) != 0 || len(theirs["secrets"].([]any)) != 0 {
		t.Fatalf("another account sees the vault: %v", theirs)
	}
	// Removing the passkey removes its wrap.
	if _, err := db.Exec(ctx, "delete from webauthn_credentials where credential_id = ?", credential); err != nil {
		t.Fatal(err)
	}
	if wraps := call(owner, "GET", "/tanaka-api/profile/vault", "", http.StatusOK)["wraps"].([]any); len(wraps) != 1 {
		t.Fatalf("the passkey's wrap outlived it: %v", wraps)
	}
}
