package main

import (
	"context"
	"errors"
	"net/http"
	"net/mail"
	"strings"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/hash"
	"go.laravel.com/model"
	"go.laravel.com/schema"
	"go.laravel.com/session"
	"go.laravel.com/web"
)

type User struct {
	ID            int64     `json:"id"`
	Name          string    `json:"name"`
	Email         string    `json:"email"`
	Password      string    `json:"-"`
	RememberToken *string   `json:"-"`
	CreatedAt     time.Time `json:"-"`
	UpdatedAt     time.Time `json:"-"`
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
	return web.JSON(map[string]any{
		"user":      auth.User[User](r.Context()),
		"csrfToken": r.Session().Token(),
	})
}

func registerAccount(r *web.Request) *web.Response {
	input, err := decodeAccount(r)
	address, emailError := mail.ParseAddress(input.Email)
	if err != nil || len(input.Name) == 0 || len(input.Name) > 100 || len(input.Email) > 254 ||
		emailError != nil || address.Address != input.Email || len(input.Password) < 12 || len(input.Password) > 72 {
		return problem(http.StatusBadRequest, "Enter a name, a valid email address, and a password of 12 to 72 bytes.")
	}
	password, err := hash.Make(r.Context(), input.Password)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not create the account.")
	}
	user := User{Name: input.Name, Email: input.Email, Password: password}
	if err := model.Create(r.Context(), &user); err != nil {
		var constraint interface{ SQLState() string }
		if errors.As(err, &constraint) && constraint.SQLState() == "23505" {
			return problem(http.StatusConflict, "An account already uses this email.")
		}
		return problem(http.StatusInternalServerError, "Could not create the account.")
	}
	if err := seedDefaultBoards(r.Context(), user.ID); err != nil {
		return problem(http.StatusInternalServerError, "The account was created, but its boards were not. Add them in Preferences.")
	}
	if err := auth.Login(r, &user, false); err != nil {
		return problem(http.StatusInternalServerError, "The account was created. Sign in to continue.")
	}
	return currentAccount(r).WithStatus(http.StatusCreated)
}

func loginAccount(r *web.Request) *web.Response {
	input, err := decodeAccount(r)
	if err != nil || input.Email == "" || input.Password == "" || len(input.Email) > 254 || len(input.Password) > 72 {
		return problem(http.StatusBadRequest, "Enter your email and password.")
	}
	if err := auth.Attempt(r, input.Email, input.Password, input.Remember); err != nil {
		var invalid *web.InputError
		if errors.As(err, &invalid) {
			return problem(http.StatusUnauthorized, "Email or password is incorrect.")
		}
		return problem(http.StatusInternalServerError, "Could not sign in.")
	}
	return currentAccount(r)
}

func logoutAccount(r *web.Request) *web.Response {
	if err := auth.Logout(r); err != nil {
		return problem(http.StatusInternalServerError, "Could not sign out.")
	}
	return currentAccount(r)
}

// confirmPassword lets a signed-in browser re-derive its vault key after the
// session was restored without a password.
func confirmPassword(r *web.Request) *web.Response {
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
	if !hash.Check(input.Password, user.Password) {
		return problem(http.StatusUnauthorized, "The password is incorrect.")
	}
	return web.JSON(map[string]bool{"confirmed": true})
}
