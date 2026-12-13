package main

import (
	"context"
	"database/sql"
	"errors"
	"net/http"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/routing"
	"go.laravel.com/web"
)

// Removing the login password (docs/security.md, step 9). An account that
// has a passkey can drop its password and sign in with passkeys alone. The
// vault password goes with it, so a passkey must already open the vault:
// the server refuses to leave the account without a way to sign in or
// without a way to open the vault other than a recovery code.

func registerPasswordRoutes(route *routing.Router) {
	route.Prefix(accountPrefix).JSON().Middleware(recentAuth).Delete("/password", removeLoginPassword)
}

// vaultOpeners counts the account's ways to open the vault other than
// recovery codes, and says whether it still has a v1 vault to migrate.
func vaultOpeners(ctx context.Context, userID int64) (openers int64, prf int64, legacy bool, err error) {
	row, err := db.SelectOne[struct {
		Openers int64
		PRF     int64
		Legacy  bool
	}](ctx, `select
			(select count(*) from vault_wraps where user_id = ? and kind <> 'recovery') as openers,
			(select count(*) from vault_wraps where user_id = ? and kind = 'prf') as prf,
			exists (select 1 from account_vaults where user_id = ?) as legacy`, userID, userID, userID)
	return row.Openers, row.PRF, row.Legacy, err
}

func removeLoginPassword(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if !user.hasPassword() {
		return problem(http.StatusConflict, "This account has no password.")
	}
	passkeys, err := userPasskeys(r.Context(), user.ID)
	if err != nil {
		return passkeyProblem()
	}
	if len(passkeys) == 0 {
		return problem(http.StatusConflict, "Add a passkey before removing the password.")
	}
	openers, prf, legacy, err := vaultOpeners(r.Context(), user.ID)
	if err != nil {
		return passkeyProblem()
	}
	if legacy && openers == 0 {
		return problem(http.StatusConflict, "Unlock your board accounts once first, so they move to the new vault.")
	}
	if openers > 0 && prf == 0 {
		return problem(http.StatusConflict, "No passkey opens your board accounts yet. Let one open them first, or keep the password.")
	}
	err = db.Transaction(r.Context(), func(ctx context.Context) error {
		if _, err := db.Exec(ctx, "update users set password = null, updated_at = now() where id = ?", user.ID); err != nil {
			return err
		}
		_, err := db.Exec(ctx, "delete from vault_wraps where user_id = ? and kind = 'password'", user.ID)
		return err
	})
	if err != nil {
		return passkeyProblem()
	}
	// Without the hash the session's fingerprint changes, which ends every
	// session; this device signs in again, the others stay out.
	if err := credentialsChanged(r, user); err != nil {
		return passkeyProblem()
	}
	fresh, err := findUser(r.Context(), user.ID)
	if err != nil {
		return passkeyProblem()
	}
	_, remembered := r.Cookie(rememberCookie)
	if err := auth.Login(r, fresh, remembered == nil); err != nil {
		return problem(http.StatusInternalServerError, "The password was removed. Sign in with a passkey.")
	}
	markConfirmed(r)
	notify(r, fresh, "Your Tanaka password was removed", "The password of your Tanaka account was removed. It signs in with passkeys now, and every other device was signed out.")
	return currentAccount(r)
}

// passkeyOpensVaultAlone says whether the passkey's wrap is the account's
// only way to open the vault other than recovery codes.
func passkeyOpensVaultAlone(ctx context.Context, userID, passkeyID int64) (bool, error) {
	row, err := db.SelectOne[struct{ Others int64 }](ctx, `select count(*) as others from vault_wraps
		where user_id = ? and kind <> 'recovery' and credential_id is distinct from ?`, userID, passkeyID)
	if err != nil {
		return false, err
	}
	_, err = db.SelectOne[struct{ ID int64 }](ctx, "select id from vault_wraps where credential_id = ?", passkeyID)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	return err == nil && row.Others == 0, err
}
