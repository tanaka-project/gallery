package main

import (
	"crypto/rand"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"go.laravel.com/config"
	"go.laravel.com/crypt"
	"go.laravel.com/db"
)

func TestSignOutOtherDevices(t *testing.T) {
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
	sessions := func(client *browserClient) []any {
		t.Helper()
		return call(client, "GET", accountPrefix+"/sessions", "", http.StatusOK)["sessions"].([]any)
	}
	handle := func(client *browserClient) string {
		t.Helper()
		for _, entry := range sessions(client) {
			if entry := entry.(map[string]any); entry["current"] == true {
				return entry["id"].(string)
			}
		}
		t.Fatal("the list has no current session")
		return ""
	}
	// endSession removes a device's session as if it had expired, leaving
	// only its remember cookie.
	endSession := func(client *browserClient) {
		t.Helper()
		rows, err := db.Select[struct{ ID string }](app.Context(t.Context()), "select id from sessions where user_id = (select id from users where email = ?)", email)
		if err != nil {
			t.Fatal(err)
		}
		for _, row := range rows {
			if sessionHandle(row.ID) == handle(client) {
				if _, err := db.Exec(app.Context(t.Context()), "delete from sessions where id = ?", row.ID); err != nil {
					t.Fatal(err)
				}
				return
			}
		}
		t.Fatal("the session was not found")
	}

	owner := newBrowserClient(t)
	call(owner, "GET", accountPrefix, "", http.StatusOK)
	body, _ := json.Marshal(accountInput{Name: "Devices demo", Email: email, Password: password})
	registerThroughMail(t, owner, server.URL, string(body))
	stranger := newBrowserClient(t)
	call(stranger, "GET", accountPrefix, "", http.StatusOK)
	body, _ = json.Marshal(accountInput{Name: "Stranger", Email: other, Password: password})
	registerThroughMail(t, stranger, server.URL, string(body))

	remembered, plain := device(true), device(false)
	if list := sessions(owner); len(list) != 3 {
		t.Fatalf("want 3 sessions, got %v", list)
	}
	if sessions(stranger)[0].(map[string]any)["id"] == handle(owner) {
		t.Fatal("another account sees this account's session")
	}

	// Signing out one device ends its session and stops remember cookies.
	call(stranger, "DELETE", accountPrefix+"/sessions/"+handle(plain), "", http.StatusNotFound)
	call(owner, "DELETE", accountPrefix+"/sessions/"+handle(owner), "", http.StatusBadRequest)
	call(owner, "DELETE", accountPrefix+"/sessions/"+handle(plain), "", http.StatusOK)
	if signedIn(plain) {
		t.Fatal("the signed-out device is still signed in")
	}
	if !signedIn(remembered) {
		t.Fatal("another device lost its current session")
	}
	endSession(remembered)
	if signedIn(remembered) {
		t.Fatal("a remember cookie outlived the rotated token")
	}

	// Signing out every other device keeps this device's remember cookie.
	keeper, other1, other2 := device(true), device(true), device(false)
	call(keeper, "DELETE", accountPrefix+"/sessions/others", "", http.StatusOK)
	if signedIn(other1) || signedIn(other2) || signedIn(owner) {
		t.Fatal("another device is still signed in")
	}
	if !signedIn(keeper) || len(sessions(keeper)) != 1 {
		t.Fatal("this device was signed out")
	}
	endSession(keeper)
	if !signedIn(keeper) {
		t.Fatal("this device's remember cookie was not issued again")
	}

	// A session restored from a remember cookie has no recent proof, so
	// signing devices out asks for the password first.
	device(false)
	for _, action := range []struct{ method, path string }{{"POST", "/export"}, {"DELETE", "/data/0"}} {
		if call(keeper, action.method, accountPrefix+action.path, "", http.StatusForbidden)["reauthenticate"] != true {
			t.Fatal("account data requires recent authentication")
		}
	}
	if refused := call(keeper, "DELETE", accountPrefix+"/sessions/others", "", http.StatusForbidden); refused["reauthenticate"] != true {
		t.Fatalf("the refusal does not ask to reauthenticate: %v", refused)
	}
	call(keeper, "POST", accountPrefix+"/confirm-password", `{"password":"wrong"}`, http.StatusUnauthorized)
	call(keeper, "DELETE", accountPrefix+"/sessions/others", "", http.StatusForbidden)
	confirm, _ := json.Marshal(map[string]string{"password": password})
	call(keeper, "POST", accountPrefix+"/confirm-password", string(confirm), http.StatusOK)
	call(keeper, "DELETE", accountPrefix+"/sessions/others", "", http.StatusOK)
	// The proof survives the session that signing out issued again.
	call(keeper, "DELETE", accountPrefix+"/sessions/others", "", http.StatusOK)
	if len(sessions(keeper)) != 1 {
		t.Fatal("another device is still signed in")
	}
	if !signedIn(stranger) {
		t.Fatal("another account was signed out")
	}
}

// The chain seen on Render staging: the visitor's own (forgeable) entries,
// the visitor as Cloudflare saw them, Cloudflare, an internal proxy, and a
// proxy on loopback calling Tanaka.
func TestVisitorAddressBehindRender(t *testing.T) {
	databaseURL := os.Getenv("TANAKA_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TANAKA_TEST_DATABASE_URL to run the Postgres account integration test")
	}
	// RENDER itself would make the cookie Secure, which the test client does
	// not send over plain HTTP, so the same proxies are given explicitly.
	app, err := newApp(config.NewEnv(map[string]string{
		"APP_KEY": crypt.GenerateKey(crypt.AES256GCM), "DATABASE_URL": databaseURL, "MAIL_MAILER": "memory",
		"TANAKA_TRUSTED_PROXIES": strings.Join(renderProxies, ","),
	}))
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(appHandler(app))
	defer func() { server.Close(); app.Close() }()
	email := strings.ToLower(rand.Text()) + "@example.invalid"
	defer cleanUpAccounts(app, email)

	client := newBrowserClient(t)
	client.http.Transport = forwardedFor{"198.51.100.66, 203.0.113.9, 172.68.213.200, 10.27.102.5"}
	client.call(t, server.URL, "GET", accountPrefix, "", http.StatusOK)
	body, _ := json.Marshal(accountInput{Name: "Address demo", Email: email, Password: rand.Text()})
	registerThroughMail(t, client, server.URL, string(body))
	list := client.call(t, server.URL, "GET", accountPrefix+"/sessions", "", http.StatusOK)["sessions"].([]any)
	if got := list[0].(map[string]any)["ipAddress"]; got != "203.0.113.9" {
		t.Fatalf("visitor address: got %v, want 203.0.113.9", got)
	}
}

type forwardedFor struct{ chain string }

func (f forwardedFor) RoundTrip(req *http.Request) (*http.Response, error) {
	req = req.Clone(req.Context())
	req.Header.Set("X-Forwarded-For", f.chain)
	return http.DefaultTransport.RoundTrip(req)
}
