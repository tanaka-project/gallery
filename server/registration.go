package main

import (
	"context"
	"database/sql"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/hash"
	"go.laravel.com/web"
)

// Registration with an email and a password (docs/security-model.md, "Registration"). The account is made only when a link sent to the address is opened,
// so the answer to a registration is the same whether or not the address is
// taken: a new address gets the link, a taken one a mail saying it already
// has an account. The address is verified by the time the account exists.
// A passkey sign-up has no email and goes straight in (server/signup.go).

func createRegistrations(ctx context.Context) error {
	for _, statement := range []string{
		`create table registrations (
			id bigserial primary key,
			hash bytea not null unique,
			name varchar(255) not null,
			email varchar(255) not null,
			password varchar(255) not null,
			expires_at timestamp(0) without time zone not null,
			created_at timestamp(0) without time zone not null default now()
		)`,
		"create index registrations_email_index on registrations (email)",
	} {
		if _, err := db.Exec(ctx, statement); err != nil {
			return err
		}
	}
	return nil
}

func registerAccount(r *web.Request) *web.Response {
	input, err := decodeAccount(r)
	if err != nil || len(input.Name) == 0 || len(input.Name) > 100 || !validEmail(input.Email) ||
		len(input.Password) < 12 || len(input.Password) > 72 {
		return problem(http.StatusBadRequest, "Enter a name, a valid email address, and a password of 12 to 72 bytes.")
	}
	root, ok := pageRoot(r)
	if !ok {
		return problem(http.StatusBadRequest, "Send this from the Tanaka page.")
	}
	accepted := web.JSON(map[string]bool{"sent": true}).WithStatus(http.StatusAccepted)
	ctx := r.Context()
	owner, err := db.SelectOne[User](ctx, "select id, name, email from users where lower(email) = lower(?)", input.Email)
	switch {
	case err == nil:
		// One mail a minute to the owner, however often someone tries.
		if token, err := newLink(ctx, owner.ID, "taken", input.Email, linkLifetime, true); err == nil && token != "" {
			mailAddressTaken(r, root, &owner)
		}
		return accepted
	case !errors.Is(err, sql.ErrNoRows):
		return problem(http.StatusInternalServerError, "Could not create the account.")
	}
	recent, err := db.SelectOne[struct{ Count int64 }](ctx,
		"select count(*) as count from registrations where email = ? and created_at > ?", input.Email, time.Now().Add(-linkCooldown))
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not create the account.")
	}
	if recent.Count > 0 {
		return accepted
	}
	password, err := hash.Make(ctx, input.Password)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not create the account.")
	}
	token := randomToken()
	if _, err := db.Exec(ctx, `insert into registrations (hash, name, email, password, expires_at) values (?, ?, ?, ?, ?)`,
		linkHash(token), input.Name, input.Email, password, time.Now().Add(linkLifetime)); err != nil {
		return problem(http.StatusInternalServerError, "Could not create the account.")
	}
	sendMail(r, input.Email, "Welcome to Tanaka! One button left", mailView{
		Root:    root,
		Preview: "Press one button and your Tanaka account is ready.",
		Title:   "Almost there!",
		Blocks: []mailBlock{
			say("Hello, %s!", input.Name),
			say("Tanaka is so happy you are here! Tanaka already made a spot for you. It only needs one more thing: proof that this email is really yours."),
			button("Create my account", root+"/account/register#"+token),
			say("The button works once, for one hour. After that it goes bad, like milk. Tanaka learned about milk the hard way."),
			say("If you did not try to make an account, you can ignore this letter. Nothing is made. Tanaka will just tidy up the spot."),
		},
		SignOff: "Yours energetically,",
	})
	return accepted
}

func mailAddressTaken(r *web.Request, root string, owner *User) {
	signIn := ""
	if root != "" {
		signIn = root + "/signin"
	}
	sendMail(r, *owner.Email, "You already have a Tanaka account", mailView{
		Root:    root,
		Preview: "Someone tried to make a new account with this address.",
		Title:   "Welcome back?",
		Blocks: []mailBlock{
			say("Hello, %s!", owner.Name),
			say("Someone, maybe you, tried to make a new Tanaka account with this address. But this address already has one! Tanaka remembers everybody. Well, almost."),
			button("Sign in", signIn),
			say("Forgot how to get in? Press “Can’t sign in?” on the sign-in page, and Tanaka sends you a way back."),
			say("If it was not you, you do not need to do anything. Nothing changed."),
		},
		SignOff: "Happy to see you,",
	})
}

// completeRegistration makes the account a registration link was sent for,
// and signs it in on this device.
func completeRegistration(r *web.Request) *web.Response {
	var input struct {
		Token string `json:"token"`
	}
	if err := decodeSmall(r, &input); err != nil || len(input.Token) < 20 || len(input.Token) > 200 {
		return problem(http.StatusBadRequest, "This link is not valid.")
	}
	var userID int64
	err := db.Transaction(r.Context(), func(ctx context.Context) error {
		pending, err := db.SelectOne[struct {
			Name, Email, Password string
		}](ctx, `delete from registrations where hash = ? and expires_at > now() returning name, email, password`, linkHash(input.Token))
		if err != nil {
			return err
		}
		created, err := db.SelectOne[struct{ ID int64 }](ctx, `insert into users (name, email, password, created_at, updated_at)
			values (?, ?, ?, now(), now()) returning id`, pending.Name, pending.Email, pending.Password)
		if err != nil {
			return err
		}
		userID = created.ID
		if err := markVerified(ctx, userID, pending.Email); err != nil {
			return err
		}
		return seedDefaultBoards(ctx, userID)
	})
	var constraint interface{ SQLState() string }
	switch {
	case errors.Is(err, sql.ErrNoRows):
		return problem(http.StatusNotFound, "This link was used, has expired, or is not valid. Register again.")
	case errors.As(err, &constraint) && constraint.SQLState() == "23505":
		return problem(http.StatusConflict, "An account already uses this email. Sign in instead.")
	case err != nil:
		slog.Error("tanaka: registration failed", "error", err)
		return problem(http.StatusInternalServerError, "Could not create the account. Try the link again.")
	}
	user, err := findUser(r.Context(), userID)
	if err != nil {
		return problem(http.StatusInternalServerError, "The account was created. Sign in to continue.")
	}
	if err := auth.Login(r, user, false); err != nil {
		return problem(http.StatusInternalServerError, "The account was created. Sign in to continue.")
	}
	markConfirmed(r)
	return accountWith(r, user).WithStatus(http.StatusCreated)
}
