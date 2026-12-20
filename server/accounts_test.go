package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	laravel "go.laravel.com"
	"go.laravel.com/config"
	"go.laravel.com/crypt"
	"go.laravel.com/db"
)

func TestTrustedProxies(t *testing.T) {
	for _, tc := range []struct {
		name string
		env  map[string]string
		want []string
	}{
		{"local", nil, nil},
		{"render", map[string]string{"RENDER": "true"}, renderProxies},
		{"override", map[string]string{"RENDER": "true", "TANAKA_TRUSTED_PROXIES": " 10.0.0.0/8, ,127.0.0.1"}, []string{"10.0.0.0/8", "127.0.0.1"}},
	} {
		got := trustedProxies(config.NewEnv(tc.env))
		if strings.Join(got, "|") != strings.Join(tc.want, "|") {
			t.Errorf("%s: got %q, want %q", tc.name, got, tc.want)
		}
	}
}

// The session cookie must carry Secure on Render, where TLS ends at the proxy
// and the server itself sees plain HTTP.
func TestSessionCookieSecureBehindRender(t *testing.T) {
	for _, tc := range []struct {
		name   string
		env    map[string]string
		secure bool
	}{
		{"local", nil, false},
		{"render", map[string]string{"RENDER": "true"}, true},
	} {
		values := map[string]string{"APP_KEY": crypt.GenerateKey(crypt.AES256GCM)}
		for key, value := range tc.env {
			values[key] = value
		}
		app, err := newApp(config.NewEnv(values))
		if err != nil {
			t.Fatal(err)
		}
		server := httptest.NewServer(appHandler(app))
		res, err := http.Get(server.URL + accountPrefix)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		var found bool
		for _, cookie := range res.Cookies() {
			if cookie.Name == "tanaka_session" {
				found = true
				if cookie.Secure != tc.secure {
					t.Errorf("%s: session cookie Secure = %v, want %v", tc.name, cookie.Secure, tc.secure)
				}
			}
		}
		if !found {
			t.Errorf("%s: no session cookie", tc.name)
		}
		server.Close()
		app.Close()
	}
}

func TestLoginFailuresAreLimitedPerAccount(t *testing.T) {
	databaseURL := os.Getenv("TANAKA_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TANAKA_TEST_DATABASE_URL to run the Postgres account integration test")
	}
	// The test plays several visitors behind one trusted proxy.
	app, err := newApp(config.NewEnv(map[string]string{
		"APP_KEY": crypt.GenerateKey(crypt.AES256GCM), "DATABASE_URL": databaseURL, "MAIL_MAILER": "memory",
		"TANAKA_TRUSTED_PROXIES": "127.0.0.1,::1",
	}))
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(appHandler(app))
	defer func() { server.Close(); app.Close() }()
	email := strings.ToLower(rand.Text()) + "@example.invalid"
	password := rand.Text()
	defer cleanUpAccounts(app, email)

	owner := newBrowserClient(t)
	owner.call(t, server.URL, "GET", accountPrefix, "", http.StatusOK)
	body, _ := json.Marshal(accountInput{Name: "Throttle demo", Email: email, Password: password})
	registerThroughMail(t, owner, server.URL, string(body))

	right, _ := json.Marshal(accountInput{Email: email, Password: password})
	wrong, _ := json.Marshal(accountInput{Email: email, Password: "not the password"})
	visitor := func() *browserClient {
		client := newBrowserClient(t)
		client.call(t, server.URL, "GET", accountPrefix, "", http.StatusOK)
		return client
	}
	login := func(client *browserClient, address string, body []byte, status int) *http.Response {
		t.Helper()
		req, err := http.NewRequest("POST", server.URL+accountPrefix+"/login", bytes.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Accept", "application/json")
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-CSRF-TOKEN", client.csrf)
		req.Header.Set("X-Forwarded-For", address)
		res, err := client.http.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if res.StatusCode != status {
			t.Fatalf("login from %s: got %d, want %d", address, res.StatusCode, status)
		}
		// Signing in regenerates the session and its CSRF token.
		var session struct {
			CSRFToken string `json:"csrfToken"`
		}
		if json.NewDecoder(res.Body).Decode(&session) == nil && session.CSRFToken != "" {
			client.csrf = session.CSRFToken
		}
		return res
	}

	// Five failures from one address lock that address out, even with the
	// right password.
	guesser := visitor()
	for range 5 {
		login(guesser, "198.51.100.1", wrong, http.StatusUnauthorized)
	}
	if res := login(guesser, "198.51.100.1", right, http.StatusTooManyRequests); res.Header.Get("Retry-After") == "" {
		t.Fatal("a refused sign-in did not say when to retry")
	}
	// The owner, from another address, still signs in.
	login(visitor(), "198.51.100.2", right, http.StatusOK)

	// A successful sign-in clears the address's failures.
	forgetful := visitor()
	for range 4 {
		login(forgetful, "198.51.100.3", wrong, http.StatusUnauthorized)
	}
	login(forgetful, "198.51.100.3", right, http.StatusOK)
	for range 4 {
		login(forgetful, "198.51.100.3", wrong, http.StatusUnauthorized)
	}
	login(forgetful, "198.51.100.3", right, http.StatusOK)
}

func TestUpdateAccountNameRequiresLogin(t *testing.T) {
	app, err := newApp(config.NewEnv(map[string]string{"APP_KEY": crypt.GenerateKey(crypt.AES256GCM)}))
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(appHandler(app))
	defer func() { server.Close(); app.Close() }()

	guest := newBrowserClient(t)
	guest.call(t, server.URL, "GET", accountPrefix, "", http.StatusOK)
	guest.call(t, server.URL, "PUT", accountPrefix+"/name", `{"name":"Illya"}`, http.StatusUnauthorized)
}

func TestUpdateAccountName(t *testing.T) {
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
	email := strings.ToLower(rand.Text()) + "@example.invalid"
	password := rand.Text()
	defer cleanUpAccounts(app, email)

	owner := newBrowserClient(t)
	owner.call(t, server.URL, "GET", accountPrefix, "", http.StatusOK)
	body, _ := json.Marshal(accountInput{Name: "Old Name", Email: email, Password: password})
	registerThroughMail(t, owner, server.URL, string(body))

	owner.call(t, server.URL, "PUT", accountPrefix+"/name", `{"name":"   "}`, http.StatusBadRequest)
	owner.call(t, server.URL, "PUT", accountPrefix+"/name", `{"name":"`+strings.Repeat("a", 101)+`"}`, http.StatusBadRequest)

	got := owner.call(t, server.URL, "PUT", accountPrefix+"/name", `{"name":"  Tanaka  "}`, http.StatusOK)
	user, _ := got["user"].(map[string]any)
	if user["name"] != "Tanaka" {
		t.Fatalf("got name %v, want %q", user["name"], "Tanaka")
	}

	got = owner.call(t, server.URL, "GET", accountPrefix, "", http.StatusOK)
	user, _ = got["user"].(map[string]any)
	if user["name"] != "Tanaka" {
		t.Fatalf("after reload: got name %v, want %q", user["name"], "Tanaka")
	}
}

func cleanUpAccounts(app *laravel.App, emails ...string) {
	ctx := app.Context(context.Background())
	for _, email := range emails {
		_, _ = db.Exec(ctx, "delete from sessions where user_id in (select id from users where email = ?)", email)
		_, _ = db.Exec(ctx, "delete from users where email = ?", email)
	}
}
