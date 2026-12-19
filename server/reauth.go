package main

import (
	"net/http"
	"strconv"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/web"
)

// Changing how an account signs in, or signing other devices out, needs a
// recent proof that the person at this device is the owner, not just a
// session that was left open or stolen. Signing in sets the proof, and so
// does confirming the password again (later also a passkey, see
// docs/security-model.md). It is kept in the session as a Unix time.

const (
	confirmedKey     = "auth.confirmed_at"
	confirmationLife = 10 * time.Minute
)

// markConfirmed records that the user proved who they are just now.
func markConfirmed(r *web.Request) {
	r.Session().Put(confirmedKey, strconv.FormatInt(time.Now().Unix(), 10))
}

// recentlyConfirmed reports whether the proof is younger than confirmationLife.
func recentlyConfirmed(r *web.Request) bool {
	text, _ := r.Session().Value[string](confirmedKey)
	at, err := strconv.ParseInt(text, 10, 64)
	return err == nil && time.Since(time.Unix(at, 0)) < confirmationLife
}

// recentAuth guards a route that needs a recent proof. The client asks for
// the password when the answer has "reauthenticate" and retries.
var recentAuth = web.MiddlewareFunc(func(r *web.Request, next web.Next) *web.Response {
	if auth.User[User](r.Context()) == nil {
		return loginRequired()
	}
	if !recentlyConfirmed(r) {
		return web.JSON(map[string]any{
			"message":        "Confirm it’s you to continue.",
			"reauthenticate": true,
		}).WithStatus(http.StatusForbidden)
	}
	return next(r)
})
