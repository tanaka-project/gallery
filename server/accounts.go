package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/hash"
	"go.laravel.com/rate"
	"go.laravel.com/schema"
	"go.laravel.com/session"
	"go.laravel.com/web"
)

// User is a Tanaka account. An account made with a passkey alone has no
// email and no password (docs/security-model.md, "Accounts and sign-in").
type User struct {
	ID            int64     `json:"id"`
	Name          string    `json:"name"`
	Email         *string   `json:"email"`
	Password      *string   `json:"-"`
	RememberToken *string   `json:"-"`
	CreatedAt     time.Time `json:"-"`
	// EmailVerified is not a column: it comes from email_verifications,
	// so the users table, which the pooler's cached plans read with
	// "select *", keeps its shape (docs/technical/accounts.md).
	EmailVerified bool            `json:"-" db:"-"`
	Avatar        *userAvatarMeta `json:"-" db:"-"`
	UpdatedAt     time.Time       `json:"-"`
}

func (u User) hasPassword() bool { return u.Password != nil && *u.Password != "" }

// MarshalJSON adds whether the account has a password, which decides how it
// confirms it's the owner, without the hash.
func (u User) MarshalJSON() ([]byte, error) {
	type plain User
	return json.Marshal(struct {
		plain
		HasPassword   bool            `json:"hasPassword"`
		EmailVerified bool            `json:"emailVerified"`
		Avatar        *userAvatarMeta `json:"avatar"`
	}{plain(u), u.hasPassword(), u.EmailVerified, u.Avatar})
}

var migrations = []db.Migration{
	{Name: "2026_12_05_000001_create_users", Run: func(ctx context.Context) error {
		return schema.Create(ctx, "users", func(table *schema.Blueprint) {
			table.ID()
			table.String("name")
			table.String("email").Unique()
			table.String("password")
			table.RememberToken()
			table.Timestamps()
		})
	}},
	{Name: "2026_12_05_000002_create_sessions", Run: session.CreateTable},
	{Name: "2026_12_05_000003_create_board_connections", Run: func(ctx context.Context) error {
		return schema.Create(ctx, "board_connections", func(table *schema.Blueprint) {
			table.ID()
			table.ForeignID("user_id").Constrained().CascadeOnDelete()
			table.String("board")
			table.BigInteger("board_user_id")
			table.String("board_username")
			table.Text("encrypted_key")
			table.Unique("user_id", "board")
		})
	}},
	{Name: "2026_12_05_000004_create_albums", Run: createAlbums},
	{Name: "2026_12_05_000005_create_gallery_activity", Run: createActivity},
	{Name: "2026_12_05_000006_create_profile_boards", Run: createProfileBoards},
	{Name: "2026_12_06_000007_board_keys", Run: migrateBoardKeys},
	{Name: "2026_12_06_000008_account_vaults", Run: createAccountVaults},
	{Name: "2026_12_06_000009_favorite_times", Run: migrateFavoriteTimes},
	{Name: "2026_12_13_000010_passkeys", Run: createPasskeys},
	{Name: "2026_12_13_000011_vault_wraps", Run: createVaultWraps},
	{Name: "2026_12_13_000012_recovery_codes", Run: createRecoveryCodes},
	{Name: "2026_12_13_000013_account_mail", Run: createAccountMail},
	{Name: "2026_12_13_000014_email_verifications", Run: createEmailVerifications},
	{Name: "2026_12_14_000015_registrations", Run: createRegistrations},
	{Name: "2026_12_16_000016_drop_account_vaults", Run: dropAccountVaults},
	{Name: "2026_12_17_000017_post_tags", Run: createPostTags},
	{Name: "2026_12_17_000018_post_tag_metas", Run: addPostTagMetas},
	{Name: "2026_12_17_000019_history_visits", Run: migrateVisits},
	{Name: "2026_12_17_000020_visit_sources", Run: addVisitSources},
	{Name: "2026_12_18_000021_boards_registry", Run: createBoardsRegistry},
	{Name: "2026_12_18_000022_shared_albums", Run: createSharedAlbums},
	{Name: "2026_12_18_000023_album_rating_policy", Run: createAlbumRatingPolicy},
	{Name: "2026_12_19_000024_webhooks", Run: createWebhooks},
	{Name: "2026_12_19_000025_user_avatars", Run: createUserAvatars},
	{Name: "2026_12_20_000026_album_cards", Run: createAlbumCards},
	{Name: "2026_12_22_000027_avatar_geometry", Run: addAvatarGeometry},
	{Name: "2026_12_23_000028_board_capabilities", Run: addBoardCapabilities},
	{Name: "2026_12_23_000029_board_relay_reads", Run: addBoardRelayReads},
	{Name: "2026_12_26_000030_gallery_bookmarks", Run: createGalleryBookmarks},
	{Name: "2026_12_26_000031_pool_reading", Run: createPoolReading},
	{Name: "2026_12_30_000032_profile_service_secrets", Run: createProfileServiceSecrets},
	{Name: "2027_01_01_000033_pin_feed_and_order", Run: addPinFeedAndOrder},
}

type accountInput struct {
	Name     string `json:"name"`
	Email    string `json:"email"`
	Password string `json:"password"`
	Remember bool   `json:"remember"`
}

func decodeAccount(r *web.Request) (accountInput, error) {
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input accountInput
	err := r.JSONInto(&input)
	input.Name = strings.TrimSpace(input.Name)
	input.Email = strings.ToLower(strings.TrimSpace(input.Email))
	return input, err
}

func currentAccount(r *web.Request) *web.Response {
	return accountWith(r, auth.User[User](r.Context()))
}

func updateAccountName(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		Name string `json:"name"`
	}
	if err := r.JSONInto(&input); err != nil || !validName(input.Name) {
		return problem(http.StatusBadRequest, "Enter a name of up to 100 characters.")
	}
	name := strings.TrimSpace(input.Name)
	if name == user.Name {
		return accountWith(r, user)
	}
	if _, err := db.Exec(r.Context(), "update users set name = ?, updated_at = now() where id = ?", name, user.ID); err != nil {
		return problem(http.StatusInternalServerError, "Could not update your name.")
	}
	updated := *user
	updated.Name = name
	return accountWith(r, &updated)
}

// Failed sign-ins are limited per account, on top of the route's limit per
// address. The first limit stops one address guessing one account's password
// and is cleared by a successful sign-in. The second stops many addresses
// sharing the guessing for one account. It can keep the owner from signing in
// with a password for up to an hour, which a passkey sign-in avoids. Counters
// live in the in-memory cache: Tanaka runs one instance, and a deploy that
// resets them is not something a visitor can trigger.
var (
	loginFailuresPerClient  = rate.Per(5, 5*time.Minute)
	loginFailuresPerAccount = rate.PerHour(50)
)

func loginAccount(r *web.Request) *web.Response {
	input, err := decodeAccount(r)
	if err != nil || input.Email == "" || input.Password == "" || len(input.Email) > 254 || len(input.Password) > 72 {
		return problem(http.StatusBadRequest, "Enter your email and password.")
	}
	limits := []struct {
		key   string
		limit rate.Limit
	}{
		{"login:" + input.Email + "|" + r.IP(), loginFailuresPerClient},
		{"login:" + input.Email, loginFailuresPerAccount},
	}
	for _, limit := range limits {
		if _, err := rate.Check(r, limit.key, limit.limit); err != nil {
			return tooManySignIns(err)
		}
	}
	user, err := auth.Validate[User](r, input.Email, input.Password)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not sign in.")
	}
	if user == nil {
		for _, limit := range limits {
			if err := rate.Hit(r, limit.key, limit.limit); err != nil {
				return problem(http.StatusInternalServerError, "Could not sign in.")
			}
		}
		return problem(http.StatusUnauthorized, "Email or password is incorrect.")
	}
	if err := rate.Clear(r, limits[0].key); err != nil {
		return problem(http.StatusInternalServerError, "Could not sign in.")
	}
	if err := auth.Login(r, user, input.Remember); err != nil {
		return problem(http.StatusInternalServerError, "Could not sign in.")
	}
	markConfirmed(r)
	return currentAccount(r)
}

func tooManySignIns(err error) *web.Response {
	tooMany, ok := errors.AsType[*rate.TooManyAttemptsError](err)
	if !ok {
		return problem(http.StatusInternalServerError, "Could not sign in.")
	}
	minutes := int(math.Ceil(tooMany.RetryAfter.Minutes()))
	wait := "1 minute"
	if minutes > 1 {
		wait = fmt.Sprintf("%d minutes", minutes)
	}
	response := problem(http.StatusTooManyRequests, "Too many failed sign-ins for this account. Try again in "+wait+".")
	for name, values := range tooMany.Header() {
		response = response.WithHeader(name, values[0])
	}
	return response
}

func logoutAccount(r *web.Request) *web.Response {
	if err := auth.Logout(r); err != nil {
		return problem(http.StatusInternalServerError, "Could not sign out.")
	}
	return currentAccount(r)
}

// confirmPassword proves again that the owner is at this device (see
// recentAuth). The browser also uses the password to re-derive its vault key
// after the session was restored without one.
func confirmPassword(r *web.Request) *web.Response {
	if failure := verifyAccountPassword(r); failure != nil {
		return failure
	}
	markConfirmed(r)
	return web.JSON(map[string]bool{"confirmed": true})
}

func verifyAccountPassword(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		Password string `json:"password"`
	}
	if err := r.JSONInto(&input); err != nil || input.Password == "" || len(input.Password) > 72 {
		return problem(http.StatusBadRequest, "Enter your password.")
	}
	if !user.hasPassword() {
		return problem(http.StatusBadRequest, "This account has no password. Confirm with a passkey.")
	}
	if !hash.Check(input.Password, *user.Password) {
		return problem(http.StatusUnauthorized, "The password is incorrect.")
	}
	return nil
}
