package main

import (
	"crypto/rand"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"

	"go.laravel.com/config"
	"go.laravel.com/crypt"
	"go.laravel.com/mail"
)

var mailLink = regexp.MustCompile(`/account/(verify|recover|revert)#([A-Z2-7]+)`)

// waitForMail waits for the count-th mail to address, which goes out in the
// background, and returns it.
func waitForMail(t *testing.T, address string, count int) *mail.Email {
	t.Helper()
	for deadline := time.Now().Add(3 * time.Second); time.Now().Before(deadline); time.Sleep(20 * time.Millisecond) {
		if emails := testOutbox.to(address); len(emails) >= count {
			if len(emails) > count {
				t.Fatalf("expected %d mails to %s, got %d", count, address, len(emails))
			}
			return emails[count-1]
		}
	}
	t.Fatalf("no mail number %d to %s", count, address)
	return nil
}

func linkToken(t *testing.T, email *mail.Email, kind string) string {
	t.Helper()
	match := mailLink.FindStringSubmatch(email.HTML)
	if match == nil || match[1] != kind {
		t.Fatalf("no %s link in %q", kind, email.HTML)
	}
	return match[2]
}

func TestMailVerificationRecoveryAndNotices(t *testing.T) {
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
	email, renamed := strings.ToLower(rand.Text())+"@example.invalid", strings.ToLower(rand.Text())+"@example.invalid"
	password, newPassword := rand.Text(), rand.Text()
	defer cleanUpAccounts(app, email, renamed, "third-"+renamed)
	// MAIL_PREVIEW_DIR keeps the mails this test sends, to look at them.
	if dir := os.Getenv("MAIL_PREVIEW_DIR"); dir != "" {
		defer func() {
			for i, sent := range testOutbox.to(email) {
				_ = os.WriteFile(fmt.Sprintf("%s/mail-%d.html", dir, i+1), []byte(sent.HTML), 0o600)
			}
		}()
	}
	origin := strings.Replace(server.URL, "127.0.0.1", "localhost", 1)
	browserFrom := func(page string) *browserClient {
		client := newBrowserClient(t)
		client.http.Transport = sameOrigin{page}
		client.call(t, origin, "GET", accountPrefix, "", http.StatusOK)
		return client
	}
	browser := func() *browserClient { return browserFrom(origin) }
	call := func(client *browserClient, method, path, body string, status int) map[string]any {
		t.Helper()
		return client.call(t, origin, method, path, body, status)
	}
	login := func(address, secret string) string {
		body, _ := json.Marshal(map[string]any{"email": address, "password": secret})
		return string(body)
	}
	recover := func(client *browserClient, address string) {
		t.Helper()
		call(client, "POST", accountPrefix+"/recovery/email", fmt.Sprintf(`{"email":%q}`, address), http.StatusAccepted)
	}

	// Registering sends a verification link; the address does not count yet.
	owner := browser()
	body, _ := json.Marshal(accountInput{Name: "Mail demo", Email: email, Password: password})
	user := call(owner, "POST", accountPrefix+"/register", string(body), http.StatusCreated)["user"].(map[string]any)
	if user["emailVerified"] != false {
		t.Fatalf("a new email is verified: %v", user)
	}
	verify := linkToken(t, waitForMail(t, email, 1), "verify")
	if first := waitForMail(t, email, 1); !strings.Contains(first.HTML, "Hello, Mail demo!") || !strings.Contains(first.HTML, origin+"/account/verify#") ||
		!strings.Contains(first.Text, "Verify my email") {
		t.Fatalf("unexpected verification mail: %q %q", first.HTML, first.Text)
	}
	// An unverified address gets no recovery link, and the answer is the same.
	guest := browser()
	recover(guest, email)
	// Another browser opens the link; it works once.
	if result := call(guest, "POST", accountPrefix+"/email/verify", fmt.Sprintf(`{"token":%q}`, verify), http.StatusOK); result["verified"] != true {
		t.Fatalf("unexpected verify answer: %v", result)
	}
	call(guest, "POST", accountPrefix+"/email/verify", fmt.Sprintf(`{"token":%q}`, verify), http.StatusNotFound)
	if call(owner, "GET", accountPrefix, "", http.StatusOK)["user"].(map[string]any)["emailVerified"] != true {
		t.Fatal("the email is not verified after its link")
	}
	time.Sleep(100 * time.Millisecond)
	if count := len(testOutbox.to(email)); count != 1 {
		t.Fatalf("an unverified address got a recovery link: %d mails", count)
	}

	// A forged origin cannot point a link elsewhere; an unknown address gets
	// the same answer as a known one.
	forged, err := http.NewRequest("POST", origin+accountPrefix+"/recovery/email", strings.NewReader(fmt.Sprintf(`{"email":%q}`, email)))
	if err != nil {
		t.Fatal(err)
	}
	forged.Header.Set("Content-Type", "application/json")
	forged.Header.Set("Accept", "application/json")
	if response, err := (&http.Client{Transport: sameOrigin{"https://evil.example"}}).Do(forged); err != nil || response.StatusCode == http.StatusAccepted {
		t.Fatalf("a forged origin asked for a link: %v %v", response, err)
	}
	recover(guest, "nobody-"+email)
	recover(guest, strings.ToUpper(email))
	recoverToken := linkToken(t, waitForMail(t, email, 2), "recover")
	// A second request within a minute sends nothing.
	recover(guest, email)
	time.Sleep(100 * time.Millisecond)
	if count := len(testOutbox.to(email)); count != 2 {
		t.Fatalf("a second recovery link went out at once: %d mails", count)
	}

	// The link says what it will do without spending itself.
	if check := call(guest, "POST", accountPrefix+"/recovery/email/check", fmt.Sprintf(`{"token":%q}`, recoverToken), http.StatusOK); check["hasPassword"] != true {
		t.Fatalf("unexpected check: %v", check)
	}
	call(guest, "POST", accountPrefix+"/recovery/email/complete", fmt.Sprintf(`{"token":%q,"password":"short"}`, recoverToken), http.StatusBadRequest)
	recovered := call(guest, "POST", accountPrefix+"/recovery/email/complete", fmt.Sprintf(`{"token":%q,"password":%q}`, recoverToken, newPassword), http.StatusOK)
	if recovered["user"] == nil {
		t.Fatal("recovery did not sign in")
	}
	call(guest, "POST", accountPrefix+"/recovery/email/complete", fmt.Sprintf(`{"token":%q,"password":%q}`, recoverToken, newPassword), http.StatusNotFound)
	if call(owner, "GET", accountPrefix, "", http.StatusOK)["user"] != nil {
		t.Fatal("recovery left another device signed in")
	}
	call(browser(), "POST", accountPrefix+"/login", login(email, password), http.StatusUnauthorized)
	call(browser(), "POST", accountPrefix+"/login", login(email, newPassword), http.StatusOK)
	if notice := waitForMail(t, email, 3); !strings.Contains(notice.Subject, "recovered") {
		t.Fatalf("unexpected notice: %q", notice.Subject)
	}

	// Recovery counts as a recent proof. A new address is not verified, the
	// old one hears about it, and a password account keeps its email.
	changed := call(guest, "PUT", accountPrefix+"/email", fmt.Sprintf(`{"email":%q}`, " "+strings.ToUpper(renamed)+" "), http.StatusOK)["user"].(map[string]any)
	if changed["email"] != renamed || changed["emailVerified"] != false {
		t.Fatalf("unexpected account after the change: %v", changed)
	}
	changeNotice := waitForMail(t, email, 4)
	if !strings.Contains(changeNotice.HTML, renamed) {
		t.Fatalf("the old address did not hear of the change: %q", changeNotice.HTML)
	}
	revert := linkToken(t, changeNotice, "revert")
	newVerify := linkToken(t, waitForMail(t, renamed, 1), "verify")
	call(guest, "DELETE", accountPrefix+"/email", "", http.StatusConflict)
	// A link for an address the account left does nothing.
	call(guest, "POST", accountPrefix+"/email/verify", fmt.Sprintf(`{"token":%q}`, verify), http.StatusNotFound)
	if user := call(guest, "POST", accountPrefix+"/email/verify", fmt.Sprintf(`{"token":%q}`, newVerify), http.StatusOK)["user"].(map[string]any); user["emailVerified"] != true {
		t.Fatalf("this device did not see the verified email: %v", user)
	}

	// "This was not me": the old address comes back, verified; this device
	// signs in, the others are signed out, and links to the new address end.
	call(guest, "POST", accountPrefix+"/email/verification", "", http.StatusOK)
	call(guest, "PUT", accountPrefix+"/email", fmt.Sprintf(`{"email":%q}`, "third-"+renamed), http.StatusOK)
	pending := linkToken(t, waitForMail(t, "third-"+renamed, 1), "verify")
	rescuer := browser()
	if check := call(rescuer, "POST", accountPrefix+"/email/revert/check", fmt.Sprintf(`{"token":%q}`, revert), http.StatusOK); check["email"] != email {
		t.Fatalf("unexpected revert check: %v", check)
	}
	restored := call(rescuer, "POST", accountPrefix+"/email/revert", fmt.Sprintf(`{"token":%q}`, revert), http.StatusOK)["user"].(map[string]any)
	if restored["email"] != email || restored["emailVerified"] != true {
		t.Fatalf("unexpected account after the revert: %v", restored)
	}
	call(rescuer, "POST", accountPrefix+"/email/revert", fmt.Sprintf(`{"token":%q}`, revert), http.StatusNotFound)
	if call(guest, "GET", accountPrefix, "", http.StatusOK)["user"] != nil {
		t.Fatal("the revert left another device signed in")
	}
	call(rescuer, "POST", accountPrefix+"/email/verify", fmt.Sprintf(`{"token":%q}`, pending), http.StatusNotFound)

	// Starting the vault over clears its wraps and board accounts.
	call(rescuer, "POST", "/tanaka-api/profile/vault/wraps", `{"kind":"password","params":"{}","wrapped":"v2.password"}`, http.StatusCreated)
	if wraps := call(rescuer, "DELETE", "/tanaka-api/profile/vault", "", http.StatusOK)["wraps"].([]any); len(wraps) != 0 {
		t.Fatalf("wraps survived the reset: %v", wraps)
	}
	if notice := waitForMail(t, email, 5); !strings.Contains(notice.Subject, "reset") || !strings.Contains(notice.HTML, "Device") {
		t.Fatalf("unexpected notice: %q", notice.Subject)
	}
}
