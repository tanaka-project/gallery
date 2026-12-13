package main

import (
	"crypto/rand"
	"encoding/base64"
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

func TestRemoveLoginPassword(t *testing.T) {
	databaseURL := os.Getenv("TANAKA_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TANAKA_TEST_DATABASE_URL to run the Postgres account integration test")
	}
	app, err := newApp(config.NewEnv(map[string]string{
		"APP_KEY": crypt.GenerateKey(crypt.AES256GCM), "DATABASE_URL": databaseURL,
	}))
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(appHandler(app))
	defer func() { server.Close(); app.Close() }()
	email, password := strings.ToLower(rand.Text())+"@example.invalid", rand.Text()
	defer cleanUpAccounts(app, email)
	origin := strings.Replace(server.URL, "127.0.0.1", "localhost", 1)
	rp := virtualwebauthn.RelyingParty{ID: "localhost", Name: "Tanaka", Origin: origin}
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
	credentials, _ := json.Marshal(map[string]any{"email": email, "password": password})

	owner := browser()
	body, _ := json.Marshal(accountInput{Name: "Password demo", Email: email, Password: password})
	call(owner, "POST", accountPrefix+"/register", string(body), http.StatusCreated)
	other := browser()
	call(other, "POST", accountPrefix+"/login", string(credentials), http.StatusOK)

	// No passkey: the password is the only way in.
	call(owner, "DELETE", accountPrefix+"/password", "", http.StatusConflict)

	addPasskey := func() (virtualwebauthn.Authenticator, virtualwebauthn.Credential, string) {
		t.Helper()
		options, err := virtualwebauthn.ParseAttestationOptions(raw(call(owner, "POST", accountPrefix+"/passkeys/register/options", "", http.StatusOK)))
		if err != nil {
			t.Fatal(err)
		}
		authenticator := virtualwebauthn.NewAuthenticatorWithOptions(virtualwebauthn.AuthenticatorOptions{UserHandle: []byte(options.UserID)})
		credential := virtualwebauthn.NewCredential(virtualwebauthn.KeyTypeEC2)
		list := call(owner, "POST", accountPrefix+"/passkeys/register",
			fmt.Sprintf(`{"credential":%s,"name":"Key"}`, virtualwebauthn.CreateAttestationResponse(rp, authenticator, credential, *options)), http.StatusCreated)["passkeys"].([]any)
		authenticator.AddCredential(credential)
		return authenticator, credential, fmt.Sprint(list[len(list)-1].(map[string]any)["id"])
	}
	authenticator, credential, firstID := addPasskey()
	credentialID := base64.RawURLEncoding.EncodeToString(credential.ID)

	// A vault that only the password opens keeps the password.
	call(owner, "POST", "/tanaka-api/profile/vault/wraps", `{"kind":"password","params":"{}","wrapped":"v2.password.one"}`, http.StatusCreated)
	call(owner, "DELETE", accountPrefix+"/password", "", http.StatusConflict)
	// Setting a new vault password replaces the first; a plain add does not.
	call(owner, "POST", "/tanaka-api/profile/vault/wraps", `{"kind":"password","params":"{}","wrapped":"v2.password.two"}`, http.StatusConflict)
	replaced := call(owner, "POST", "/tanaka-api/profile/vault/wraps", `{"kind":"password","replace":true,"params":"{}","wrapped":"v2.password.two"}`, http.StatusCreated)
	if wraps := replaced["wraps"].([]any); len(wraps) != 1 || wraps[0].(map[string]any)["wrapped"] != "v2.password.two" {
		t.Fatalf("the vault password was not replaced: %v", wraps)
	}

	// Once the passkey opens the vault, the password can go.
	call(owner, "POST", "/tanaka-api/profile/vault/wraps", fmt.Sprintf(`{"kind":"prf","credential":%q,"params":"{}","wrapped":"v2.prf"}`, credentialID), http.StatusCreated)
	account := call(owner, "DELETE", accountPrefix+"/password", "", http.StatusOK)
	if user := account["user"].(map[string]any); user["hasPassword"] != false || user["email"] != email {
		t.Fatalf("unexpected account after removing the password: %v", user)
	}
	// This device stays signed in; the other is signed out.
	if call(owner, "GET", accountPrefix, "", http.StatusOK)["user"] == nil {
		t.Fatal("removing the password signed this device out")
	}
	if call(other, "GET", accountPrefix, "", http.StatusOK)["user"] != nil {
		t.Fatal("removing the password left another device signed in")
	}
	// The vault password went with it, and the password no longer signs in.
	if wraps := call(owner, "GET", "/tanaka-api/profile/vault", "", http.StatusOK)["wraps"].([]any); len(wraps) != 1 || wraps[0].(map[string]any)["kind"] != "prf" {
		t.Fatalf("unexpected wraps after removing the password: %v", wraps)
	}
	call(browser(), "POST", accountPrefix+"/login", string(credentials), http.StatusUnauthorized)
	call(owner, "DELETE", accountPrefix+"/password", "", http.StatusConflict)

	// The only passkey of an account without a password stays.
	call(owner, "DELETE", accountPrefix+"/passkeys/"+firstID, "", http.StatusConflict)
	// With a second passkey, the first still stays while it alone opens the vault.
	_, _, secondID := addPasskey()
	call(owner, "DELETE", accountPrefix+"/passkeys/"+firstID, "", http.StatusConflict)
	call(owner, "DELETE", accountPrefix+"/passkeys/"+secondID, "", http.StatusOK)

	// The passkey signs in.
	options, err := virtualwebauthn.ParseAssertionOptions(raw(call(other, "POST", accountPrefix+"/passkeys/login/options", "", http.StatusOK)))
	if err != nil {
		t.Fatal(err)
	}
	call(other, "POST", accountPrefix+"/passkeys/login",
		fmt.Sprintf(`{"credential":%s}`, virtualwebauthn.CreateAssertionResponse(rp, authenticator, credential, *options)), http.StatusOK)
}
