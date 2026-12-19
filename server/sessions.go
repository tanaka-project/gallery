package main

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"strconv"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/routing"
	"go.laravel.com/web"
)

// Signed-in devices are the user's rows in the sessions table. A row's ID is
// the value of that device's session cookie, so the list names each row by a
// hash of it instead.
//
// A remember cookie outlives its session and would start a new one, and the
// framework keeps one remember token per user rather than one per device. So
// signing out any other device also rotates that token: every other device
// keeps its current session but has to sign in again once it ends. This
// device's remember cookie is issued again with the new token.

const rememberCookie = "remember_web"

func registerSessionRoutes(route *routing.Router) {
	sessions := route.Prefix(accountPrefix + "/sessions").JSON()
	sessions.Get("", listSessions)
	// Signing devices out needs a recent proof, so a stolen session cannot
	// sign the owner out everywhere else.
	sessions.Middleware(recentAuth).Delete("/others", signOutOtherSessions)
	sessions.Middleware(recentAuth).Delete("/{session}", signOutSession)
}

type sessionRow struct {
	ID           string
	IPAddress    *string
	UserAgent    *string
	LastActivity time.Time
}

type sessionEntry struct {
	ID         string    `json:"id"`
	Current    bool      `json:"current"`
	IPAddress  string    `json:"ipAddress"`
	UserAgent  string    `json:"userAgent"`
	LastActive time.Time `json:"lastActive"`
}

func sessionHandle(id string) string {
	sum := sha256.Sum256([]byte(id))
	return hex.EncodeToString(sum[:16])
}

// userSessions lists the user's sessions that have not expired, most recent first.
func userSessions(r *web.Request, user *User) ([]sessionRow, error) {
	return db.Select[sessionRow](r.Context(), `select id, ip_address, user_agent, last_activity from sessions
		where user_id = ? and last_activity > ? order by last_activity desc`,
		user.ID, time.Now().Add(-sessionLifetime))
}

func listSessions(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	rows, err := userSessions(r, user)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not read your devices.")
	}
	current := r.Session().ID()
	entries := []sessionEntry{}
	for _, row := range rows {
		entry := sessionEntry{ID: sessionHandle(row.ID), Current: row.ID == current, LastActive: row.LastActivity}
		if row.IPAddress != nil {
			entry.IPAddress = *row.IPAddress
		}
		if row.UserAgent != nil {
			entry.UserAgent = *row.UserAgent
		}
		entries = append(entries, entry)
	}
	return web.JSON(map[string]any{"sessions": entries}).WithHeader("Cache-Control", "no-store")
}

func signOutOtherSessions(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	if err := credentialsChanged(r, user); err != nil {
		return problem(http.StatusInternalServerError, "Could not sign out your other devices.")
	}
	return currentAccount(r)
}

func signOutSession(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	rows, err := userSessions(r, user)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not sign out the device.")
	}
	handle := r.PathValue("session")
	for _, row := range rows {
		if sessionHandle(row.ID) != handle {
			continue
		}
		if row.ID == r.Session().ID() {
			return problem(http.StatusBadRequest, "Use Sign out to sign out this device.")
		}
		if _, err := db.Exec(r.Context(), "delete from sessions where id = ? and user_id = ?", row.ID, user.ID); err != nil {
			return problem(http.StatusInternalServerError, "Could not sign out the device.")
		}
		if err := rotateRememberToken(r, user); err != nil {
			return problem(http.StatusInternalServerError, "Could not sign out the device.")
		}
		return currentAccount(r)
	}
	return problem(http.StatusNotFound, "This device is already signed out.")
}

// credentialsChanged signs out every other device and its remember cookie,
// and keeps this device signed in. Call it whenever a way to sign in is
// removed or changed (see docs/security-model.md).
func credentialsChanged(r *web.Request, user *User) error {
	if err := rotateRememberToken(r, user); err != nil {
		return err
	}
	r.Session().DestroyOtherSessions(strconv.FormatInt(user.ID, 10))
	return nil
}

// rotateRememberToken stops every remember cookie of the user and issues this
// device's again, if it had one.
func rotateRememberToken(r *web.Request, user *User) error {
	token := rand.Text() + rand.Text()
	if _, err := db.Exec(r.Context(), "update users set remember_token = ? where id = ?", token, user.ID); err != nil {
		return err
	}
	if _, err := r.Cookie(rememberCookie); err != nil {
		return nil
	}
	fresh := *user
	fresh.RememberToken = &token
	return auth.Login(r, &fresh, true)
}
