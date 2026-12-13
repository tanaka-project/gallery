package main

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"errors"
	"net/http"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/middleware"
	"go.laravel.com/routing"
	"go.laravel.com/web"
)

// Recovery codes (docs/security.md, step 7). The browser makes ten codes of
// 128 random bits. From each it derives two keys: one proves the code to the
// server, the other wraps the vault's DEK. The server keeps the SHA-256 of
// the first and the wrap, so neither a database copy nor the server itself,
// even while a code is used, can open the vault. A code signs in once, on
// its own (it names the account), and signing in with one signs every other
// device out.

const recoveryCodeCount = 10

func createRecoveryCodes(ctx context.Context) error {
	for _, statement := range []string{
		"alter table users alter column email drop not null",
		"alter table users alter column password drop not null",
		`create table recovery_codes (
			id bigserial primary key,
			user_id bigint not null references users (id) on delete cascade,
			hash bytea not null unique,
			used_at timestamp(0) without time zone,
			created_at timestamp(0) without time zone not null default now()
		)`,
		"create index recovery_codes_user_id_index on recovery_codes (user_id)",
		"alter table vault_wraps add column recovery_code_id bigint references recovery_codes (id) on delete cascade",
		"create unique index vault_wraps_recovery_unique on vault_wraps (recovery_code_id)",
	} {
		if _, err := db.Exec(ctx, statement); err != nil {
			return err
		}
	}
	return nil
}

func registerRecoveryRoutes(route *routing.Router) {
	codes := route.Prefix(accountPrefix + "/recovery-codes").JSON()
	codes.Get("", readRecoveryCodes)
	codes.Middleware(recentAuth).Post("", replaceRecoveryCodes)
	route.Prefix(accountPrefix+"/recovery").JSON().
		Middleware(middleware.ThrottlePerMinute(10).WithBucket("recovery-login")).
		Post("/login", recoveryLogin)
}

func recoveryHash(proof string) ([]byte, bool) {
	bytes, err := base64.RawURLEncoding.DecodeString(proof)
	if err != nil || len(bytes) != 32 {
		return nil, false
	}
	sum := sha256.Sum256(bytes)
	return sum[:], true
}

func unusedRecoveryCodes(ctx context.Context, userID int64) (int64, error) {
	row, err := db.SelectOne[struct{ Count int64 }](ctx,
		"select count(*) as count from recovery_codes where user_id = ? and used_at is null", userID)
	return row.Count, err
}

func readRecoveryCodes(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	left, err := unusedRecoveryCodes(r.Context(), user.ID)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not read the recovery codes.")
	}
	return web.JSON(map[string]any{"remaining": left}).WithHeader("Cache-Control", "no-store")
}

// replaceRecoveryCodes stores a new set of ten codes and their vault wraps,
// and drops the earlier codes with theirs.
func replaceRecoveryCodes(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	r.Body = http.MaxBytesReader(nil, r.Body, 32<<10)
	var input struct {
		Codes []struct {
			Proof   string `json:"proof"`
			Wrapped string `json:"wrapped"`
		} `json:"codes"`
	}
	if err := r.JSONInto(&input); err != nil || len(input.Codes) != recoveryCodeCount {
		return problem(http.StatusBadRequest, "Send ten recovery codes.")
	}
	hashes := make([][]byte, len(input.Codes))
	for i, code := range input.Codes {
		hash, ok := recoveryHash(code.Proof)
		if !ok || !validWrap("{}", code.Wrapped) {
			return problem(http.StatusBadRequest, "Invalid recovery code.")
		}
		hashes[i] = hash
	}
	err := db.Transaction(r.Context(), func(ctx context.Context) error {
		if _, err := db.Exec(ctx, "delete from recovery_codes where user_id = ?", user.ID); err != nil {
			return err
		}
		for i, code := range input.Codes {
			row, err := db.SelectOne[struct{ ID int64 }](ctx,
				"insert into recovery_codes (user_id, hash) values (?, ?) returning id", user.ID, hashes[i])
			if err != nil {
				return err
			}
			if _, err := db.Exec(ctx, `insert into vault_wraps (user_id, kind, recovery_code_id, params, wrapped)
				values (?, 'recovery', ?, '{}', ?)`, user.ID, row.ID, code.Wrapped); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not save the recovery codes.")
	}
	notify(r, user, "New Tanaka recovery codes", "New recovery codes were made for your Tanaka account. The old ones no longer work.")
	return readRecoveryCodes(r).WithStatus(http.StatusCreated)
}

var errRecoveryCode = errors.New("unknown or used recovery code")

// recoveryLogin signs in with an unused code, spends it, signs the account's
// other devices out and hands back the code's vault wrap, which only the
// browser can open. The wrap goes with the code.
func recoveryLogin(r *web.Request) *web.Response {
	if auth.User[User](r.Context()) != nil {
		return problem(http.StatusConflict, "Sign out before using a recovery code.")
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 1024)
	var input struct {
		Proof string `json:"proof"`
	}
	if err := r.JSONInto(&input); err != nil {
		return problem(http.StatusBadRequest, "Enter a recovery code.")
	}
	hash, ok := recoveryHash(input.Proof)
	if !ok {
		return problem(http.StatusBadRequest, "Enter a recovery code.")
	}
	type spent struct {
		userID  int64
		wrapped *string
	}
	used, err := db.TransactionValue(r.Context(), func(ctx context.Context) (spent, error) {
		code, err := db.SelectOne[struct {
			ID     int64
			UserID int64
		}](ctx, "select id, user_id from recovery_codes where hash = ? and used_at is null for update", hash)
		if errors.Is(err, sql.ErrNoRows) {
			return spent{}, errRecoveryCode
		}
		if err != nil {
			return spent{}, err
		}
		if _, err := db.Exec(ctx, "update recovery_codes set used_at = ? where id = ?", time.Now().UTC(), code.ID); err != nil {
			return spent{}, err
		}
		result := spent{userID: code.UserID}
		wrap, err := db.SelectOne[struct{ Wrapped string }](ctx, "delete from vault_wraps where recovery_code_id = ? returning wrapped", code.ID)
		if err == nil {
			result.wrapped = &wrap.Wrapped
		} else if !errors.Is(err, sql.ErrNoRows) {
			return spent{}, err
		}
		return result, nil
	})
	if errors.Is(err, errRecoveryCode) {
		return problem(http.StatusUnauthorized, "This recovery code is not valid or was already used.")
	}
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not sign in.")
	}
	user, err := findUser(r.Context(), used.userID)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not sign in.")
	}
	if err := auth.Login(r, user, false); err != nil {
		return problem(http.StatusInternalServerError, "Could not sign in.")
	}
	// Someone needed a code to get in, so any other device may be the one
	// that was lost.
	if err := credentialsChanged(r, user); err != nil {
		return problem(http.StatusInternalServerError, "Could not sign in.")
	}
	markConfirmed(r)
	left, _ := unusedRecoveryCodes(r.Context(), user.ID)
	notify(r, user, "A Tanaka recovery code was used", "A recovery code signed in to your Tanaka account, and every other device was signed out.")
	return web.JSON(map[string]any{
		"user": withVerification(r.Context(), user), "csrfToken": r.Session().Token(), "wrapped": used.wrapped, "remaining": left,
	})
}
