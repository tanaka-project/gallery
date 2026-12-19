package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/webauthn"
	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/middleware"
	"go.laravel.com/routing"
	"go.laravel.com/web"
)

// Passkeys sign in to a Tanaka account (docs/security.md, step 5). The
// relying party is the host the request came to: its name is the RP ID and
// the page's origin, port included, is the one origin the ceremony accepts.
// Each ceremony's state waits in the session until it finishes, once.
//
// The authenticator stores a random 64-byte handle for the account, never
// its ID. A credential row keeps the library's whole record as JSON, which
// carries the public key, flags and sign count.

const ceremonyKey = "webauthn.ceremony"

func createPasskeys(ctx context.Context) error {
	for _, statement := range []string{
		"alter table users add column webauthn_handle bytea unique",
		`create table webauthn_credentials (
			id bigserial primary key,
			user_id bigint not null references users (id) on delete cascade,
			credential_id bytea not null unique,
			record text not null,
			name varchar(100) not null,
			prf boolean not null default false,
			created_at timestamp(0) without time zone not null default now(),
			last_used_at timestamp(0) without time zone
		)`,
		"create index webauthn_credentials_user_id_index on webauthn_credentials (user_id)",
	} {
		if _, err := db.Exec(ctx, statement); err != nil {
			return err
		}
	}
	return nil
}

func registerPasskeyRoutes(route *routing.Router) {
	passkeys := route.Prefix(accountPrefix + "/passkeys").JSON()
	passkeys.Get("", listPasskeys)
	passkeys.Middleware(recentAuth).Post("/register/options", passkeyRegistrationOptions)
	passkeys.Middleware(recentAuth).Post("/register", registerPasskey)
	signIn := passkeys.Middleware(middleware.ThrottlePerMinute(20).WithBucket("passkey-login"))
	signIn.Post("/login/options", passkeyLoginOptions)
	signIn.Post("/login", passkeyLogin)
	confirm := passkeys.Middleware(middleware.ThrottlePerMinute(20).WithBucket("passkey-confirm"))
	confirm.Post("/confirm/options", passkeyConfirmOptions)
	confirm.Post("/delete/options", func(r *web.Request) *web.Response { return assertionOptions(r, "delete") })
	confirm.Post("/confirm", passkeyConfirm)
	passkeys.Middleware(recentAuth).Patch("/{passkey}", renamePasskey)
	passkeys.Middleware(recentAuth).Delete("/{passkey}", removePasskey)
}

// relyingParty answers for the host this request came to. The site handler
// has already refused unknown hosts. The origin is the page's, which a POST
// from the page carries; HTTP is accepted only on localhost.
func relyingParty(r *web.Request) (*webauthn.WebAuthn, string, error) {
	host := strings.ToLower((&url.URL{Host: r.Host}).Hostname())
	origin, err := url.Parse(r.Header.Get("Origin"))
	if err != nil || !strings.EqualFold(origin.Hostname(), host) ||
		!(origin.Scheme == "https" || origin.Scheme == "http" && host == "localhost") {
		return nil, "", errors.New("passkeys need the page's own origin")
	}
	party, err := webauthn.New(&webauthn.Config{
		RPID:          host,
		RPDisplayName: "Tanaka",
		RPOrigins:     []string{origin.Scheme + "://" + origin.Host},
		// Every ceremony expires after five minutes, in the browser and here.
		Timeouts: webauthn.TimeoutsConfig{
			Login:        webauthn.TimeoutConfig{Enforce: true, Timeout: 5 * time.Minute, TimeoutUVD: 5 * time.Minute},
			Registration: webauthn.TimeoutConfig{Enforce: true, Timeout: 5 * time.Minute, TimeoutUVD: 5 * time.Minute},
		},
	})
	return party, origin.Scheme + "://" + origin.Host, err
}

// ceremony is what one ceremony leaves in the session.
type ceremony struct {
	Kind    string               `json:"kind"`
	Session webauthn.SessionData `json:"session"`
	// A sign-up keeps the chosen name and the handle it gave the passkey.
	Name   string `json:"name,omitempty"`
	Handle []byte `json:"handle,omitempty"`
}

func beginCeremony(r *web.Request, kind string, session *webauthn.SessionData) error {
	return keepCeremony(r, ceremony{Kind: kind, Session: *session})
}

func keepCeremony(r *web.Request, waiting ceremony) error {
	payload, err := json.Marshal(waiting)
	if err == nil {
		r.Session().Put(ceremonyKey, string(payload))
	}
	return err
}

// takeCeremony removes the waiting ceremony, so each can finish only once.
func takeCeremony(r *web.Request, kind string) (webauthn.SessionData, bool) {
	waiting, ok := takeWholeCeremony(r, kind)
	return waiting.Session, ok
}

func takeWholeCeremony(r *web.Request, kind string) (ceremony, bool) {
	text, _ := r.Session().Pull[string](ceremonyKey)
	var waiting ceremony
	if json.Unmarshal([]byte(text), &waiting) != nil || waiting.Kind != kind || time.Now().After(waiting.Session.Expires) {
		return ceremony{}, false
	}
	return waiting, true
}

// passkeyUser is an account as the WebAuthn library sees it.
type passkeyUser struct {
	user        *User
	handle      []byte
	credentials []webauthn.Credential
}

func (u *passkeyUser) WebAuthnID() []byte { return u.handle }
func (u *passkeyUser) WebAuthnName() string {
	// A passkey-only account has no email; the provider shows its name.
	if u.user.Email != nil {
		return *u.user.Email
	}
	return u.user.Name
}
func (u *passkeyUser) WebAuthnDisplayName() string                { return u.user.Name }
func (u *passkeyUser) WebAuthnCredentials() []webauthn.Credential { return u.credentials }

type passkeyRow struct {
	ID         int64
	Record     string
	Name       string
	PRF        bool
	CreatedAt  time.Time
	LastUsedAt *time.Time
	Unlocks    bool
}

func userPasskeys(ctx context.Context, userID int64) ([]passkeyRow, error) {
	return db.Select[passkeyRow](ctx, `select id, record, name, prf, created_at, last_used_at,
			exists (select 1 from vault_wraps w where w.credential_id = webauthn_credentials.id) as unlocks
		from webauthn_credentials where user_id = ? order by created_at, id`, userID)
}

// loadPasskeyUser reads the account's handle and credentials. With create,
// an account without a handle gets one.
func loadPasskeyUser(ctx context.Context, user *User, create bool) (*passkeyUser, error) {
	row, err := db.SelectOne[struct{ WebauthnHandle []byte }](ctx, "select webauthn_handle from users where id = ?", user.ID)
	if err != nil {
		return nil, err
	}
	handle := row.WebauthnHandle
	if len(handle) == 0 && create {
		handle = make([]byte, 64)
		_, _ = rand.Read(handle)
		if _, err := db.Exec(ctx, "update users set webauthn_handle = ? where id = ? and webauthn_handle is null", handle, user.ID); err != nil {
			return nil, err
		}
		// Another request may have set it first.
		return loadPasskeyUser(ctx, user, false)
	}
	rows, err := userPasskeys(ctx, user.ID)
	if err != nil {
		return nil, err
	}
	account := &passkeyUser{user: user, handle: handle}
	for _, row := range rows {
		var credential webauthn.Credential
		if json.Unmarshal([]byte(row.Record), &credential) == nil {
			account.credentials = append(account.credentials, credential)
		}
	}
	return account, nil
}

type passkeyEntry struct {
	ID         int64      `json:"id"`
	Credential string     `json:"credential"`
	Name       string     `json:"name"`
	PRF        bool       `json:"prf"`
	Synced     bool       `json:"synced"`
	CreatedAt  time.Time  `json:"createdAt"`
	LastUsedAt *time.Time `json:"lastUsedAt"`
	// Unlocks says the passkey also opens the board vault (it has a PRF wrap).
	Unlocks bool `json:"unlocks"`
}

func listPasskeys(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	rows, err := userPasskeys(r.Context(), user.ID)
	if err != nil {
		return passkeyProblem()
	}
	handle, err := db.SelectOne[struct{ WebauthnHandle []byte }](r.Context(), "select webauthn_handle from users where id = ?", user.ID)
	if err != nil {
		return passkeyProblem()
	}
	entries := []passkeyEntry{}
	for _, row := range rows {
		var credential webauthn.Credential
		_ = json.Unmarshal([]byte(row.Record), &credential)
		entries = append(entries, passkeyEntry{ID: row.ID, Credential: base64.RawURLEncoding.EncodeToString(credential.ID),
			Name: row.Name, PRF: row.PRF, Synced: credential.Flags.BackupState, CreatedAt: row.CreatedAt, LastUsedAt: row.LastUsedAt, Unlocks: row.Unlocks})
	}
	// The relying party and the handle let the browser tell the passkey
	// provider which passkeys the account still accepts.
	host := strings.ToLower((&url.URL{Host: r.Host}).Hostname())
	userID := ""
	if len(handle.WebauthnHandle) > 0 {
		userID = base64.RawURLEncoding.EncodeToString(handle.WebauthnHandle)
	}
	// Removing a passkey can issue this device's session again, with a new
	// CSRF token, so every answer carries the current one.
	return web.JSON(map[string]any{"passkeys": entries, "rpId": host, "userId": userID, "csrfToken": r.Session().Token()}).WithHeader("Cache-Control", "no-store")
}

func passkeyRegistrationOptions(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	party, origin, err := relyingParty(r)
	if err != nil {
		return problem(http.StatusBadRequest, "Open Tanaka at its own address to use passkeys.")
	}
	account, err := loadPasskeyUser(r.Context(), user, true)
	if err != nil {
		return passkeyProblem()
	}
	creation, session, err := beginPasskeyCreation(party, origin, account)
	if err != nil || beginCeremony(r, "register", session) != nil {
		return passkeyProblem()
	}
	return web.JSON(creation)
}

func registerPasskey(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	r.Body = http.MaxBytesReader(nil, r.Body, 64<<10)
	var input struct {
		Credential json.RawMessage `json:"credential"`
		Name       string          `json:"name"`
	}
	if err := r.JSONInto(&input); err != nil {
		return problem(http.StatusBadRequest, "The browser did not send a passkey.")
	}
	name := strings.TrimSpace(input.Name)
	if name == "" || len(name) > 100 {
		return problem(http.StatusBadRequest, "Name the passkey in up to 100 characters.")
	}
	session, ok := takeCeremony(r, "register")
	if !ok {
		return problem(http.StatusBadRequest, "The passkey request expired. Try again.")
	}
	party, _, err := relyingParty(r)
	if err != nil {
		return problem(http.StatusBadRequest, "Open Tanaka at its own address to use passkeys.")
	}
	parsed, err := protocol.ParseCredentialCreationResponseBytes(input.Credential)
	if err != nil {
		return problem(http.StatusBadRequest, "The browser did not send a usable passkey.")
	}
	account, err := loadPasskeyUser(r.Context(), user, false)
	if err != nil {
		return passkeyProblem()
	}
	credential, err := party.CreateCredential(account, session, parsed)
	if err != nil {
		return problem(http.StatusBadRequest, "The passkey could not be verified. Try again.")
	}
	// The browser reports whether the passkey can derive keys (PRF). It only
	// decides what Tanaka offers, never who may sign in.
	if err := storePasskey(r.Context(), user.ID, credential, name, prfEnabled(parsed)); err != nil {
		var constraint interface{ SQLState() string }
		if errors.As(err, &constraint) && constraint.SQLState() == "23505" {
			return problem(http.StatusConflict, "This passkey is already on the account.")
		}
		return passkeyProblem()
	}
	notify(r, user, "A passkey was added to Tanaka", "A passkey named “"+name+"” was added.")
	return listPasskeys(r).WithStatus(http.StatusCreated)
}

func passkeyLoginOptions(r *web.Request) *web.Response {
	party, origin, err := relyingParty(r)
	if err != nil {
		return problem(http.StatusBadRequest, "Open Tanaka at its own address to use passkeys.")
	}
	assertion, session, err := party.BeginDiscoverableLogin(
		webauthn.WithLoginOrigin(origin),
		webauthn.WithUserVerification(protocol.VerificationRequired),
	)
	if err != nil || beginCeremony(r, "login", session) != nil {
		return passkeyProblem()
	}
	return web.JSON(assertion)
}

type passkeyAssertion struct {
	Credential json.RawMessage `json:"credential"`
	Remember   bool            `json:"remember"`
}

func readAssertion(r *web.Request) (passkeyAssertion, *protocol.ParsedCredentialAssertionData, error) {
	r.Body = http.MaxBytesReader(nil, r.Body, 64<<10)
	var input passkeyAssertion
	if err := r.JSONInto(&input); err != nil {
		return input, nil, err
	}
	parsed, err := protocol.ParseCredentialRequestResponseBytes(input.Credential)
	return input, parsed, err
}

var errUnknownPasskey = errors.New("this passkey is not on any account")

func passkeyLogin(r *web.Request) *web.Response {
	session, ok := takeCeremony(r, "login")
	if !ok {
		return problem(http.StatusBadRequest, "The passkey request expired. Try again.")
	}
	input, parsed, err := readAssertion(r)
	if err != nil {
		return problem(http.StatusBadRequest, "The browser did not send a usable passkey.")
	}
	party, _, err := relyingParty(r)
	if err != nil {
		return problem(http.StatusBadRequest, "Open Tanaka at its own address to use passkeys.")
	}
	var signedIn *passkeyUser
	_, credential, err := party.ValidatePasskeyLogin(func(rawID, handle []byte) (webauthn.User, error) {
		row, err := db.SelectOne[struct{ UserID int64 }](r.Context(), `select c.user_id from webauthn_credentials c
			join users u on u.id = c.user_id where c.credential_id = ? and u.webauthn_handle = ?`, rawID, handle)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errUnknownPasskey
		}
		if err != nil {
			return nil, err
		}
		user, err := findUser(r.Context(), row.UserID)
		if err != nil {
			return nil, err
		}
		signedIn, err = loadPasskeyUser(r.Context(), user, false)
		return signedIn, err
	}, session, parsed)
	if errors.Is(err, errUnknownPasskey) {
		// 404 lets the browser tell the passkey provider to forget it.
		return problem(http.StatusNotFound, "This passkey is not on any Tanaka account. It may have been removed.")
	}
	if err != nil || signedIn == nil {
		return problem(http.StatusUnauthorized, "The passkey could not be verified. Try again.")
	}
	if !recordPasskeyUse(r.Context(), signedIn.user.ID, credential) {
		return problem(http.StatusUnauthorized, "The passkey could not be verified. Try again.")
	}
	if err := auth.Login(r, signedIn.user, input.Remember); err != nil {
		return problem(http.StatusInternalServerError, "Could not sign in.")
	}
	markConfirmed(r)
	return currentAccount(r)
}

func passkeyConfirmOptions(r *web.Request) *web.Response {
	return assertionOptions(r, "confirm")
}

func assertionOptions(r *web.Request, purpose string) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	party, origin, err := relyingParty(r)
	if err != nil {
		return problem(http.StatusBadRequest, "Open Tanaka at its own address to use passkeys.")
	}
	account, err := loadPasskeyUser(r.Context(), user, false)
	if err != nil {
		return passkeyProblem()
	}
	if len(account.credentials) == 0 {
		return problem(http.StatusNotFound, "Add a passkey to this account first.")
	}
	assertion, session, err := party.BeginLogin(account,
		webauthn.WithLoginOrigin(origin),
		webauthn.WithUserVerification(protocol.VerificationRequired),
	)
	if err != nil || beginCeremony(r, purpose, session) != nil {
		return passkeyProblem()
	}
	return web.JSON(assertion)
}

func passkeyConfirm(r *web.Request) *web.Response {
	if failure := verifyAccountPasskey(r, "confirm"); failure != nil {
		return failure
	}
	markConfirmed(r)
	return web.JSON(map[string]bool{"confirmed": true})
}

func verifyAccountPasskey(r *web.Request, purpose string) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	session, ok := takeCeremony(r, purpose)
	if !ok {
		return problem(http.StatusBadRequest, "The passkey request expired. Try again.")
	}
	_, parsed, err := readAssertion(r)
	if err != nil {
		return problem(http.StatusBadRequest, "The browser did not send a usable passkey.")
	}
	party, _, err := relyingParty(r)
	if err != nil {
		return problem(http.StatusBadRequest, "Open Tanaka at its own address to use passkeys.")
	}
	account, err := loadPasskeyUser(r.Context(), user, false)
	if err != nil {
		return passkeyProblem()
	}
	credential, err := party.ValidateLogin(account, session, parsed)
	if err != nil || !recordPasskeyUse(r.Context(), user.ID, credential) {
		return problem(http.StatusUnauthorized, "The passkey could not be verified. Try again.")
	}
	return nil
}

// recordPasskeyUse saves the new sign count and flags. A count that went
// backwards suggests a cloned authenticator, and the passkey is refused.
// Synced passkeys report 0 and never trip it.
func recordPasskeyUse(ctx context.Context, userID int64, credential *webauthn.Credential) bool {
	if credential == nil || credential.Authenticator.CloneWarning {
		return false
	}
	record, err := json.Marshal(credential)
	if err != nil {
		return false
	}
	_, err = db.Exec(ctx, `update webauthn_credentials set record = ?, last_used_at = now()
		where user_id = ? and credential_id = ?`, string(record), userID, credential.ID)
	return err == nil
}

func passkeyID(r *web.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("passkey"), 10, 64)
	return id, err == nil && id > 0
}

func renamePasskey(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	id, ok := passkeyID(r)
	r.Body = http.MaxBytesReader(nil, r.Body, 1024)
	var input struct {
		Name string `json:"name"`
	}
	err := r.JSONInto(&input)
	name := strings.TrimSpace(input.Name)
	if !ok || err != nil || name == "" || len(name) > 100 {
		return problem(http.StatusBadRequest, "Name the passkey in up to 100 characters.")
	}
	result, err := db.Exec(r.Context(), "update webauthn_credentials set name = ? where id = ? and user_id = ?", name, id, user.ID)
	if err != nil {
		return passkeyProblem()
	}
	if count, _ := result.RowsAffected(); count == 0 {
		return problem(http.StatusNotFound, "This passkey is no longer on the account.")
	}
	return listPasskeys(r)
}

// removePasskey keeps at least one way to sign in. Every account has a
// password until passkey-only accounts arrive (step 7), so the check matters
// from then on.
func removePasskey(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	id, ok := passkeyID(r)
	if !ok {
		return problem(http.StatusNotFound, "This passkey is no longer on the account.")
	}
	rows, err := userPasskeys(r.Context(), user.ID)
	if err != nil {
		return passkeyProblem()
	}
	if !user.hasPassword() && len(rows) <= 1 {
		return problem(http.StatusConflict, "This is the account’s only way to sign in. Add another passkey or a password first.")
	}
	if alone, err := passkeyOpensVaultAlone(r.Context(), user.ID, id); err != nil {
		return passkeyProblem()
	} else if alone {
		return problem(http.StatusConflict, "This passkey is the only one that opens your board accounts. Let another passkey open them or set a vault password first.")
	}
	result, err := db.Exec(r.Context(), "delete from webauthn_credentials where id = ? and user_id = ?", id, user.ID)
	if err != nil {
		return passkeyProblem()
	}
	if count, _ := result.RowsAffected(); count == 0 {
		return problem(http.StatusNotFound, "This passkey is no longer on the account.")
	}
	if err := credentialsChanged(r, user); err != nil {
		return passkeyProblem()
	}
	notify(r, user, "A passkey was removed from Tanaka", "A passkey was removed, and other devices were signed out.")
	return listPasskeys(r)
}

func findUser(ctx context.Context, id int64) (*User, error) {
	user, err := db.SelectOne[User](ctx, `select id, name, email, password, remember_token, created_at, updated_at
		from users where id = ?`, id)
	if err != nil {
		return nil, err
	}
	return &user, nil
}

func passkeyProblem() *web.Response {
	return problem(http.StatusInternalServerError, "Could not update passkeys. Try again.")
}
