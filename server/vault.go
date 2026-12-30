package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strings"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/routing"
	"go.laravel.com/web"
)

// Vault v2 (docs/security-model.md, "The board vault"). A random data key (DEK), made in the
// browser, encrypts board secrets. Each way to unlock the vault keeps its own
// copy of the DEK, encrypted in the browser ("a wrap"): one for the vault
// password, one for each passkey that can derive keys (PRF). The server keeps
// the wraps and their public parameters and can open none of them.

func createVaultWraps(ctx context.Context) error {
	for _, statement := range []string{
		`create table vault_wraps (
			id bigserial primary key,
			user_id bigint not null references users (id) on delete cascade,
			kind varchar(16) not null,
			credential_id bigint references webauthn_credentials (id) on delete cascade,
			params text not null,
			wrapped text not null,
			created_at timestamp(0) without time zone not null default now()
		)`,
		"create unique index vault_wraps_password_unique on vault_wraps (user_id) where kind = 'password'",
		"create unique index vault_wraps_credential_unique on vault_wraps (credential_id)",
	} {
		if _, err := db.Exec(ctx, statement); err != nil {
			return err
		}
	}
	return nil
}

func registerVaultRoutes(profile *routing.Router) {
	profile.Middleware(recentAuth).Post("/vault/wraps", addVaultWrap)
	// Each re-sealed secret is two fields; the default limit is 1000.
	profile.Middleware(recentAuth).Delete("/vault", resetVault)
}

// resetVault starts over when nothing opens the vault any more: its wraps,
// the v1 vault and the board accounts sealed in it go. The recovery codes
// went with their wraps, so the browser makes new ones with the new vault.
func resetVault(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	err := db.Transaction(r.Context(), func(ctx context.Context) error {
		for _, statement := range []string{
			"delete from board_connections where user_id = ?",
			"delete from profile_service_secrets where user_id = ?",
			"delete from vault_wraps where user_id = ?",
			"delete from recovery_codes where user_id = ?",
		} {
			if _, err := db.Exec(ctx, statement, user.ID); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not reset the board accounts. Try again.")
	}
	notify(r, user, "Your Tanaka board accounts were reset", "Board accounts were disconnected and recovery codes ended, to start a new vault.")
	return readVault(r)
}

type vaultWrap struct {
	ID         int64   `json:"id"`
	Kind       string  `json:"kind"`
	Credential *string `json:"credential"`
	Params     string  `json:"params"`
	Wrapped    string  `json:"wrapped"`
}

type sealedSecret struct {
	Board  string `json:"board"`
	Secret string `json:"secret"`
}

func userVaultWraps(ctx context.Context, userID int64) ([]vaultWrap, error) {
	rows, err := db.Select[struct {
		ID           int64
		Kind         string
		CredentialID []byte
		Params       string
		Wrapped      string
	}](ctx, `select w.id, w.kind, c.credential_id, w.params, w.wrapped from vault_wraps w
		left join webauthn_credentials c on c.id = w.credential_id
		where w.user_id = ? order by w.id`, userID)
	if err != nil {
		return nil, err
	}
	wraps := make([]vaultWrap, 0, len(rows))
	for _, row := range rows {
		wrap := vaultWrap{ID: row.ID, Kind: row.Kind, Params: row.Params, Wrapped: row.Wrapped}
		if len(row.CredentialID) > 0 {
			id := base64.RawURLEncoding.EncodeToString(row.CredentialID)
			wrap.Credential = &id
		}
		wraps = append(wraps, wrap)
	}
	return wraps, nil
}

func userSecrets(ctx context.Context, userID int64) ([]sealedSecret, error) {
	return db.Select[sealedSecret](ctx, "select board, encrypted_key as secret from board_connections where user_id = ? order by board", userID)
}

// validWrap checks the shape of what the browser sends; the server cannot
// check the cryptography.
func validWrap(params, wrapped string) bool {
	return json.Valid([]byte(params)) && len(params) <= 1024 && strings.HasPrefix(wrapped, "v2.") && len(wrapped) <= 1024
}

func addVaultWrap(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	r.Body = http.MaxBytesReader(nil, r.Body, 8<<10)
	var input struct {
		Kind       string `json:"kind"`
		Replace    bool   `json:"replace"`
		Credential string `json:"credential"`
		Params     string `json:"params"`
		Wrapped    string `json:"wrapped"`
	}
	if err := r.JSONInto(&input); err != nil || !validWrap(input.Params, input.Wrapped) {
		return problem(http.StatusBadRequest, "Invalid vault key.")
	}
	switch input.Kind {
	case "password":
		// A first vault password is kept only if none exists, so two devices
		// racing to make the vault agree on one. Setting a new one replaces it.
		conflict := "on conflict do nothing"
		if input.Replace {
			conflict = "on conflict (user_id) where kind = 'password' do update set params = excluded.params, wrapped = excluded.wrapped"
		}
		result, err := db.Exec(r.Context(), `insert into vault_wraps (user_id, kind, params, wrapped)
			values (?, 'password', ?, ?) `+conflict, user.ID, input.Params, input.Wrapped)
		if err != nil {
			return profileBoardProblem()
		}
		if count, _ := result.RowsAffected(); count == 0 {
			return problem(http.StatusConflict, "This account already has a vault password.")
		}
	case "prf":
		credentialID, err := base64.RawURLEncoding.DecodeString(input.Credential)
		if err != nil || len(credentialID) == 0 {
			return problem(http.StatusBadRequest, "Invalid vault key.")
		}
		row, err := db.SelectOne[struct{ ID int64 }](r.Context(),
			"select id from webauthn_credentials where user_id = ? and credential_id = ?", user.ID, credentialID)
		if err != nil {
			return problem(http.StatusNotFound, "This passkey is no longer on the account.")
		}
		if _, err := db.Exec(r.Context(), `insert into vault_wraps (user_id, kind, credential_id, params, wrapped)
			values (?, 'prf', ?, ?, ?) on conflict (credential_id) do update set params = excluded.params, wrapped = excluded.wrapped`,
			user.ID, row.ID, input.Params, input.Wrapped); err != nil {
			return profileBoardProblem()
		}
	default:
		return problem(http.StatusBadRequest, "Invalid vault key.")
	}
	return readVault(r).WithStatus(http.StatusCreated)
}
