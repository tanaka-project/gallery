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

	"github.com/descope/virtualwebauthn"
	"go.laravel.com/config"
	"go.laravel.com/crypt"
)

// sameOrigin adds the Origin header a page sends with its POST requests.
type sameOrigin struct{ origin string }

func (s sameOrigin) RoundTrip(req *http.Request) (*http.Response, error) {
	req = req.Clone(req.Context())
	if s.origin != "" {
		req.Header.Set("Origin", s.origin)
	}
	return http.DefaultTransport.RoundTrip(req)
}

func TestPasskeys(t *testing.T) {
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
	// The RP ID must be a domain, so the test uses localhost, not 127.0.0.1.
	origin := strings.Replace(server.URL, "127.0.0.1", "localhost", 1)
	rp := virtualwebauthn.RelyingParty{ID: "localhost", Name: "Tanaka", Origin: origin}
	email, other := strings.ToLower(rand.Text())+"@example.invalid", strings.ToLower(rand.Text())+"@example.invalid"
	password := rand.Text()
	defer cleanUpAccounts(app, email, other)

	browser := func() *browserClient {
		client := newBrowserClient(t)
		client.http.Transport = sameOrigin{origin}
		client.call(t, origin, "GET", accountPrefix, "", http.StatusOK)
		return client
	}
	call := func(client *browserClient, method, path, body string, status int) map[string]any {
		t.Helper()
		return client.call(t, origin, method, path, body, status)
	}
	raw := func(value any) string {
		data, _ := json.Marshal(value)
		return string(data)
	}
	register := func(client *browserClient, email string) {
		body, _ := json.Marshal(accountInput{Name: "Passkey demo", Email: email, Password: password})
		registerThroughMail(t, client, origin, string(body))
	}
	passkeys := func(client *browserClient) []any {
		t.Helper()
		return call(client, "GET", accountPrefix+"/passkeys", "", http.StatusOK)["passkeys"].([]any)
	}
	signedIn := func(client *browserClient) bool {
		t.Helper()
		return call(client, "GET", accountPrefix, "", http.StatusOK)["user"] != nil
	}

	owner := browser()
	register(owner, email)
	stranger := browser()
	register(stranger, other)

	// Registration: a synced passkey that reports PRF.
	authenticator := virtualwebauthn.NewAuthenticatorWithOptions(virtualwebauthn.AuthenticatorOptions{
		BackupEligible: true, BackupState: true,
		ClientExtensionResults: map[string]any{"prf": map[string]any{"enabled": true}},
	})
	credential := virtualwebauthn.NewCredential(virtualwebauthn.KeyTypeEC2)
	options, err := virtualwebauthn.ParseAttestationOptions(raw(call(owner, "POST", accountPrefix+"/passkeys/register/options", "", http.StatusOK)))
	if err != nil {
		t.Fatal(err)
	}
	authenticator.Options.UserHandle = []byte(options.UserID)
	if len(authenticator.Options.UserHandle) != 64 || strings.Contains(options.UserID, email) {
		t.Fatalf("the user handle is not the random 64 bytes: %q", options.UserID)
	}
	attestation := virtualwebauthn.CreateAttestationResponse(rp, authenticator, credential, *options)
	created := fmt.Sprintf(`{"credential":%s,"name":"Safari on Mac"}`, attestation)
	list := call(owner, "POST", accountPrefix+"/passkeys/register", created, http.StatusCreated)["passkeys"].([]any)
	entry := list[0].(map[string]any)
	if len(list) != 1 || entry["name"] != "Safari on Mac" || entry["prf"] != true || entry["synced"] != true {
		t.Fatalf("unexpected passkey list: %v", list)
	}
	authenticator.AddCredential(credential)
	// A browser returns extension outputs only when they were asked for; the
	// sign-in ceremonies here ask for none.
	authenticator.Options.ClientExtensionResults = nil
	// A finished ceremony cannot be replayed.
	call(owner, "POST", accountPrefix+"/passkeys/register", created, http.StatusBadRequest)
	// Another account does not see it.
	if len(passkeys(stranger)) != 0 {
		t.Fatal("another account sees the passkey")
	}

	// Sign-in without a name, on a new device.
	signIn := func(client *browserClient, authenticator virtualwebauthn.Authenticator, rp virtualwebauthn.RelyingParty, status int) {
		t.Helper()
		options, err := virtualwebauthn.ParseAssertionOptions(raw(call(client, "POST", accountPrefix+"/passkeys/login/options", "", http.StatusOK)))
		if err != nil {
			t.Fatal(err)
		}
		if len(options.AllowCredentials) != 0 {
			t.Fatal("a sign-in without a name lists credentials")
		}
		assertion := virtualwebauthn.CreateAssertionResponse(rp, authenticator, credential, *options)
		call(client, "POST", accountPrefix+"/passkeys/login", fmt.Sprintf(`{"credential":%s}`, assertion), status)
	}
	laptop := browser()
	signIn(laptop, authenticator, rp, http.StatusOK)
	if !signedIn(laptop) {
		t.Fatal("the passkey did not sign in")
	}
	// The sign-in counts as a recent proof.
	call(laptop, "POST", accountPrefix+"/passkeys/register/options", "", http.StatusOK)

	// Refusals: another origin, no user verification.
	phishing := virtualwebauthn.RelyingParty{ID: "localhost", Name: "Tanaka", Origin: "https://evil.example"}
	guest := browser()
	signIn(guest, authenticator, phishing, http.StatusUnauthorized)
	unverified := authenticator
	unverified.Options.UserNotVerified = true
	signIn(guest, unverified, rp, http.StatusUnauthorized)
	if signedIn(guest) {
		t.Fatal("a refused passkey signed in")
	}
	// Without the page's Origin header, nothing starts.
	bare := newBrowserClient(t)
	bare.bare = true
	call(bare, "GET", accountPrefix, "", http.StatusOK)
	call(bare, "POST", accountPrefix+"/passkeys/login/options", "", http.StatusBadRequest)

	// "Confirm it's you" with the passkey.
	options2, err := virtualwebauthn.ParseAssertionOptions(raw(call(laptop, "POST", accountPrefix+"/passkeys/confirm/options", "", http.StatusOK)))
	if err != nil || len(options2.AllowCredentials) != 1 {
		t.Fatalf("confirm options: %v %v", options2, err)
	}
	confirmation := virtualwebauthn.CreateAssertionResponse(rp, authenticator, credential, *options2)
	call(laptop, "POST", accountPrefix+"/passkeys/confirm", fmt.Sprintf(`{"credential":%s}`, confirmation), http.StatusOK)
	call(stranger, "POST", accountPrefix+"/passkeys/confirm/options", "", http.StatusNotFound)

	// Rename and remove, only on the owner's account.
	id := fmt.Sprint(entry["id"])
	call(stranger, "PATCH", accountPrefix+"/passkeys/"+id, `{"name":"Mine now"}`, http.StatusNotFound)
	renamed := call(owner, "PATCH", accountPrefix+"/passkeys/"+id, `{"name":"Work laptop"}`, http.StatusOK)["passkeys"].([]any)
	if renamed[0].(map[string]any)["name"] != "Work laptop" {
		t.Fatalf("the passkey was not renamed: %v", renamed)
	}
	call(stranger, "DELETE", accountPrefix+"/passkeys/"+id, "", http.StatusNotFound)
	if left := call(owner, "DELETE", accountPrefix+"/passkeys/"+id, "", http.StatusOK)["passkeys"].([]any); len(left) != 0 {
		t.Fatalf("the passkey was not removed: %v", left)
	}
	if signedIn(laptop) {
		t.Fatal("removing a passkey left another device signed in")
	}
	signIn(browser(), authenticator, rp, http.StatusNotFound)

	// Re-enroll and require an assertion made specifically for deletion.
	options, err = virtualwebauthn.ParseAttestationOptions(raw(call(owner, "POST", accountPrefix+"/passkeys/register/options", "", 200)))
	if err != nil {
		t.Fatal(err)
	}
	authenticator.Options.UserHandle = []byte(options.UserID)
	credential = virtualwebauthn.NewCredential(virtualwebauthn.KeyTypeEC2)
	attestation = virtualwebauthn.CreateAttestationResponse(rp, authenticator, credential, *options)
	call(owner, "POST", accountPrefix+"/passkeys/register", fmt.Sprintf(`{"credential":%s,"name":"Delete test"}`, attestation), 201)
	user := call(owner, "GET", accountPrefix, "", 200)["user"].(map[string]any)
	path := accountPrefix + "/data/" + fmt.Sprint(user["id"]) + "/passkey"
	for _, purpose := range []string{"confirm", "delete"} {
		opts, err := virtualwebauthn.ParseAssertionOptions(raw(call(owner, "POST", accountPrefix+"/passkeys/"+purpose+"/options", "", 200)))
		if err != nil {
			t.Fatal(err)
		}
		answer := virtualwebauthn.CreateAssertionResponse(rp, authenticator, credential, *opts)
		status := 400
		if purpose == "delete" {
			status = 200
		}
		call(owner, "DELETE", path, fmt.Sprintf(`{"credential":%s}`, answer), status)
	}
	if signedIn(owner) {
		t.Fatal("passkey deletion did not sign out")
	}
}
