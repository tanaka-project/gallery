package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"net/http"
	"strings"

	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/webauthn"
	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/middleware"
	"go.laravel.com/routing"
	"go.laravel.com/web"
)

// Registering with a passkey alone (docs/security-model.md, "Registration"). The account
// gets a name, no email and no password. The server makes the users row only
// once the passkey is verified, so an abandoned sign-up leaves nothing. The
// browser then makes the account's recovery codes, which are its only way
// back without a passkey.

func registerSignupRoutes(route *routing.Router) {
	signup := route.Prefix(accountPrefix + "/passkeys/signup").JSON().
		Middleware(middleware.ThrottlePerMinute(10).WithBucket("passkey-signup"))
	signup.Post("/options", passkeySignupOptions)
	signup.Post("", passkeySignup)
}

func passkeySignupOptions(r *web.Request) *web.Response {
	if auth.User[User](r.Context()) != nil {
		return problem(http.StatusConflict, "Sign out before creating another account.")
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 1024)
	var input struct {
		Name string `json:"name"`
	}
	if err := r.JSONInto(&input); err != nil || !validName(input.Name) {
		return problem(http.StatusBadRequest, "Enter a name of up to 100 characters.")
	}
	party, origin, err := relyingParty(r)
	if err != nil {
		return problem(http.StatusBadRequest, "Open Tanaka at its own address to use passkeys.")
	}
	handle := make([]byte, 64)
	_, _ = rand.Read(handle)
	draft := &passkeyUser{user: &User{Name: strings.TrimSpace(input.Name)}, handle: handle}
	creation, session, err := beginPasskeyCreation(party, origin, draft)
	if err != nil || keepCeremony(r, ceremony{Kind: "signup", Session: *session, Name: draft.user.Name, Handle: handle}) != nil {
		return passkeyProblem()
	}
	return web.JSON(creation)
}

func validName(name string) bool {
	name = strings.TrimSpace(name)
	return name != "" && len(name) <= 100
}

// beginPasskeyCreation asks for a discoverable passkey with user
// verification and PRF, and no attestation, leaving out the account's own.
func beginPasskeyCreation(party *webauthn.WebAuthn, origin string, account *passkeyUser) (*protocol.CredentialCreation, *webauthn.SessionData, error) {
	var exclude []protocol.CredentialDescriptor
	for _, credential := range account.credentials {
		exclude = append(exclude, credential.Descriptor())
	}
	return party.BeginRegistration(account,
		webauthn.WithRegistrationOrigin(origin),
		webauthn.WithAuthenticatorSelection(protocol.AuthenticatorSelection{
			ResidentKey:      protocol.ResidentKeyRequirementRequired,
			UserVerification: protocol.VerificationRequired,
		}),
		webauthn.WithConveyancePreference(protocol.PreferNoAttestation),
		webauthn.WithExclusions(exclude),
		webauthn.WithExtensions(webauthn.WithExtensionPRFSupport()),
	)
}

// prfEnabled reads whether the browser says the passkey can derive keys.
func prfEnabled(parsed *protocol.ParsedCredentialCreationData) bool {
	outputs := parsed.ClientExtensionResults.PRF
	return outputs != nil && outputs.Enabled != nil && *outputs.Enabled
}

func storePasskey(ctx context.Context, userID int64, credential *webauthn.Credential, name string, prf bool) error {
	record, err := json.Marshal(credential)
	if err != nil {
		return err
	}
	_, err = db.Exec(ctx, `insert into webauthn_credentials (user_id, credential_id, record, name, prf)
		values (?, ?, ?, ?, ?)`, userID, credential.ID, string(record), name, prf)
	return err
}

func passkeySignup(r *web.Request) *web.Response {
	if auth.User[User](r.Context()) != nil {
		return problem(http.StatusConflict, "Sign out before creating another account.")
	}
	waiting, ok := takeWholeCeremony(r, "signup")
	if !ok {
		return problem(http.StatusBadRequest, "The passkey request expired. Try again.")
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 64<<10)
	var input struct {
		Credential json.RawMessage `json:"credential"`
		Name       string          `json:"name"`
		Remember   bool            `json:"remember"`
	}
	if err := r.JSONInto(&input); err != nil || !validName(input.Name) {
		return problem(http.StatusBadRequest, "The browser did not send a passkey.")
	}
	party, _, err := relyingParty(r)
	if err != nil {
		return problem(http.StatusBadRequest, "Open Tanaka at its own address to use passkeys.")
	}
	parsed, err := protocol.ParseCredentialCreationResponseBytes(input.Credential)
	if err != nil {
		return problem(http.StatusBadRequest, "The browser did not send a usable passkey.")
	}
	draft := &passkeyUser{user: &User{Name: waiting.Name}, handle: waiting.Handle}
	credential, err := party.CreateCredential(draft, waiting.Session, parsed)
	if err != nil {
		return problem(http.StatusBadRequest, "The passkey could not be verified. Try again.")
	}
	user, err := db.TransactionValue(r.Context(), func(ctx context.Context) (*User, error) {
		row, err := db.SelectOne[struct{ ID int64 }](ctx, `insert into users (name, webauthn_handle, created_at, updated_at)
			values (?, ?, now(), now()) returning id`, waiting.Name, waiting.Handle)
		if err != nil {
			return nil, err
		}
		if err := storePasskey(ctx, row.ID, credential, strings.TrimSpace(input.Name), prfEnabled(parsed)); err != nil {
			return nil, err
		}
		if err := seedDefaultBoards(ctx, row.ID); err != nil {
			return nil, err
		}
		return findUser(ctx, row.ID)
	})
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not create the account.")
	}
	if err := auth.Login(r, user, input.Remember); err != nil {
		return problem(http.StatusInternalServerError, "The account was created. Sign in with the passkey.")
	}
	markConfirmed(r)
	return currentAccount(r).WithStatus(http.StatusCreated)
}
