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

	"github.com/descope/virtualwebauthn"
	"go.laravel.com/config"
	"go.laravel.com/crypt"
	"go.laravel.com/db"
)

func TestPasskeyOnlyAccountAndRecoveryCodes(t *testing.T) {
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
	ctx := app.Context(context.Background())
	name := "Passkey only " + rand.Text()
	defer func() {
		_, _ = db.Exec(ctx, "delete from users where name = ?", name)
		server.Close()
		app.Close()
	}()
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

	// Sign up with a passkey and a name only.
	phone := browser()
	call(phone, "POST", accountPrefix+"/passkeys/signup/options", `{"name":""}`, http.StatusBadRequest)
	options, err := virtualwebauthn.ParseAttestationOptions(raw(call(phone, "POST", accountPrefix+"/passkeys/signup/options",
		fmt.Sprintf(`{"name":%q}`, name), http.StatusOK)))
	if err != nil {
		t.Fatal(err)
	}
	authenticator := virtualwebauthn.NewAuthenticatorWithOptions(virtualwebauthn.AuthenticatorOptions{UserHandle: []byte(options.UserID)})
	credential := virtualwebauthn.NewCredential(virtualwebauthn.KeyTypeEC2)
	attestation := virtualwebauthn.CreateAttestationResponse(rp, authenticator, credential, *options)
	account := call(phone, "POST", accountPrefix+"/passkeys/signup", fmt.Sprintf(`{"credential":%s,"name":"Phone"}`, attestation), http.StatusCreated)
	user := account["user"].(map[string]any)
	if user["name"] != name || user["email"] != nil || user["hasPassword"] != false {
		t.Fatalf("unexpected passkey-only account: %v", user)
	}
	authenticator.AddCredential(credential)
	// Signed in, another sign-up is refused; the default boards were added.
	call(phone, "POST", accountPrefix+"/passkeys/signup/options", fmt.Sprintf(`{"name":%q}`, name), http.StatusConflict)
	var boards struct{ Count int64 }
	if boards, err = db.SelectOne[struct{ Count int64 }](ctx, "select count(*) as count from profile_boards where user_id = ?", int64(user["id"].(float64))); err != nil || boards.Count == 0 {
		t.Fatalf("the new account has no boards: %v %v", boards, err)
	}
	// The only passkey of an account without a password stays.
	id := fmt.Sprint(call(phone, "GET", accountPrefix+"/passkeys", "", http.StatusOK)["passkeys"].([]any)[0].(map[string]any)["id"])
	call(phone, "DELETE", accountPrefix+"/passkeys/"+id, "", http.StatusConflict)
	// No password to confirm with.
	call(phone, "POST", accountPrefix+"/confirm-password", `{"password":"anything at all"}`, http.StatusBadRequest)

	// Ten recovery codes, each with a vault wrap.
	proofs := make([]string, recoveryCodeCount)
	codes := make([]string, recoveryCodeCount)
	for i := range proofs {
		bytes := make([]byte, 32)
		_, _ = rand.Read(bytes)
		proofs[i] = base64.RawURLEncoding.EncodeToString(bytes)
		codes[i] = fmt.Sprintf(`{"proof":%q,"wrapped":"v2.wrap.%d"}`, proofs[i], i)
	}
	call(phone, "POST", accountPrefix+"/recovery-codes", `{"codes":[`+strings.Join(codes[:9], ",")+`]}`, http.StatusBadRequest)
	if left := call(phone, "POST", accountPrefix+"/recovery-codes", `{"codes":[`+strings.Join(codes, ",")+`]}`, http.StatusCreated)["remaining"]; left != float64(10) {
		t.Fatalf("expected 10 codes, got %v", left)
	}
	// The vault lists the recovery wraps, so a browser knows the vault exists.
	if wraps := call(phone, "GET", "/tanaka-api/profile/vault", "", http.StatusOK)["wraps"].([]any); len(wraps) != recoveryCodeCount {
		t.Fatalf("expected the recovery wraps: %v", wraps)
	}

	// A new device signs in with a code alone and gets that code's wrap.
	laptop := browser()
	call(laptop, "POST", accountPrefix+"/recovery/login", `{"proof":"bm90LWEtY29kZQ"}`, http.StatusBadRequest)
	recovered := call(laptop, "POST", accountPrefix+"/recovery/login", fmt.Sprintf(`{"proof":%q}`, proofs[3]), http.StatusOK)
	if recovered["wrapped"] != "v2.wrap.3" || recovered["remaining"] != float64(9) || recovered["user"].(map[string]any)["name"] != name {
		t.Fatalf("unexpected recovery: %v", recovered)
	}
	// The phone, which may be the lost device, is signed out.
	if call(phone, "GET", accountPrefix, "", http.StatusOK)["user"] != nil {
		t.Fatal("a recovery left the other device signed in")
	}
	// A used code fails a second time.
	call(browser(), "POST", accountPrefix+"/recovery/login", fmt.Sprintf(`{"proof":%q}`, proofs[3]), http.StatusUnauthorized)
	// The recovery counts as a recent proof, so the laptop can add a passkey.
	call(laptop, "POST", accountPrefix+"/passkeys/register/options", "", http.StatusOK)
	// New codes replace the old ones.
	fresh := strings.ReplaceAll(`{"codes":[`+strings.Join(codes, ",")+`]}`, proofs[0], base64.RawURLEncoding.EncodeToString([]byte("0123456789abcdef0123456789abcdef")))
	call(laptop, "POST", accountPrefix+"/recovery-codes", fresh, http.StatusCreated)
	call(browser(), "POST", accountPrefix+"/recovery/login", fmt.Sprintf(`{"proof":%q}`, proofs[0]), http.StatusUnauthorized)

	// The passkey still signs in to the account.
	assertion, err := virtualwebauthn.ParseAssertionOptions(raw(call(phone, "POST", accountPrefix+"/passkeys/login/options", "", http.StatusOK)))
	if err != nil {
		t.Fatal(err)
	}
	response := virtualwebauthn.CreateAssertionResponse(rp, authenticator, credential, *assertion)
	call(phone, "POST", accountPrefix+"/passkeys/login", fmt.Sprintf(`{"credential":%s}`, response), http.StatusOK)
}
