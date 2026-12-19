package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"errors"
	"html/template"
	"log/slog"
	"net/http"
	netmail "net/mail"
	"net/url"
	"strings"
	"sync"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/hash"
	"go.laravel.com/mail"
	"go.laravel.com/middleware"
	"go.laravel.com/routing"
	"go.laravel.com/web"
)

// Mail (docs/security-model.md, "Email"): a verified email address gets the
// account back when its passkeys and password are gone, and hears about
// every change to how the account signs in. Links point to pages of the
// client, which post the token back; opening a link changes nothing, so a
// mail scanner that follows it does no harm.

const (
	linkLifetime = time.Hour
	linkCooldown = time.Minute
	defaultFrom  = "tanaka@ovi.moe"
)

// configureMail picks Resend when its key is set, and the log otherwise, so a
// local run without a key prints the mails instead of sending them.
func configureMail(cfg *config.Config, env *config.Env) {
	if env.String("MAIL_MAILER", "") == "" && cfg.Mail.Resend.Key != "" {
		cfg.Mail.Mailer = "resend"
	}
	if env.String("MAIL_FROM_ADDRESS", "") == "" {
		cfg.Mail.FromAddress = defaultFrom
	}
	if env.String("MAIL_FROM_NAME", "") == "" {
		cfg.Mail.FromName = "Tanaka"
	}
}

// outbox keeps the mails sent with MAIL_MAILER=memory, for tests.
type outbox struct {
	mu     sync.Mutex
	emails []*mail.Email
}

var testOutbox = &outbox{}

func (o *outbox) Send(_ context.Context, email *mail.Email) error {
	o.mu.Lock()
	defer o.mu.Unlock()
	o.emails = append(o.emails, email)
	return nil
}

func (o *outbox) to(address string) []*mail.Email {
	o.mu.Lock()
	defer o.mu.Unlock()
	var found []*mail.Email
	for _, email := range o.emails {
		for _, recipient := range email.To {
			if strings.EqualFold(recipient.Email, address) {
				found = append(found, email)
			}
		}
	}
	return found
}

func createAccountMail(ctx context.Context) error {
	for _, statement := range []string{
		`create table account_links (
			id bigserial primary key,
			user_id bigint not null references users (id) on delete cascade,
			kind varchar(255) not null,
			hash bytea not null unique,
			email text not null,
			expires_at timestamp(0) without time zone not null,
			used_at timestamp(0) without time zone,
			created_at timestamp(0) without time zone not null default now()
		)`,
		"create index account_links_user_id_kind_index on account_links (user_id, kind)",
	} {
		if _, err := db.Exec(ctx, statement); err != nil {
			return err
		}
	}
	return nil
}

// An address counts as verified while the account still has it: changing
// the email leaves the old row behind, which then no longer matches.
func createEmailVerifications(ctx context.Context) error {
	_, err := db.Exec(ctx, `create table email_verifications (
		user_id bigint primary key references users (id) on delete cascade,
		email text not null,
		verified_at timestamp(0) without time zone not null default now()
	)`)
	return err
}

func emailVerified(ctx context.Context, user *User) bool {
	if user == nil || user.Email == nil {
		return false
	}
	row, err := db.SelectOne[struct{ Count int64 }](ctx,
		"select count(*) as count from email_verifications where user_id = ? and email = ?", user.ID, *user.Email)
	return err == nil && row.Count > 0
}

// withVerification is a copy of user with email verification status and avatar metadata.
func withVerification(ctx context.Context, user *User) *User {
	if user == nil {
		return nil
	}
	copy := *user
	copy.EmailVerified = emailVerified(ctx, user)
	copy.Avatar = loadUserAvatarMeta(ctx, user.ID)
	return &copy
}

func markVerified(ctx context.Context, userID int64, email string) error {
	_, err := db.Exec(ctx, `insert into email_verifications (user_id, email) values (?, ?)
		on conflict (user_id) do update set email = excluded.email, verified_at = now()`, userID, email)
	return err
}

func registerMailRoutes(route *routing.Router) {
	accounts := route.Prefix(accountPrefix).JSON()
	accounts.Middleware(middleware.ThrottlePerMinute(6).WithBucket("mail")).Post("/email/verification", sendVerification)
	accounts.Middleware(recentAuth).Put("/email", changeEmail)
	accounts.Middleware(recentAuth).Delete("/email", removeEmail)
	accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("mail-link")).Post("/email/verify", verifyEmail)
	accounts.Middleware(middleware.ThrottlePerMinute(5).WithBucket("recovery-mail")).Post("/recovery/email", sendRecoveryLink)
	accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("mail-link")).Post("/recovery/email/check", checkRecoveryLink)
	accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("mail-link")).Post("/recovery/email/complete", completeRecovery)
	accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("mail-link")).Post("/email/revert/check", checkEmailRevert)
	accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("mail-link")).Post("/email/revert", revertEmail)
	accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("mail-link")).Post("/register/complete", completeRegistration)
}

// pageRoot is the client's origin for links in mails: the page's own origin
// when it matches the request's host, which the site already checked
// against TANAKA_HOSTS. A forged Origin cannot point a link elsewhere.
func pageRoot(r *web.Request) (string, bool) {
	host := strings.ToLower((&url.URL{Host: r.Host}).Hostname())
	origin, err := url.Parse(r.Header.Get("Origin"))
	if err != nil || !strings.EqualFold(origin.Hostname(), host) ||
		!(origin.Scheme == "https" || origin.Scheme == "http" && (host == "localhost" || host == "127.0.0.1")) {
		return "", false
	}
	return origin.Scheme + "://" + origin.Host, true
}

func randomToken() string {
	return rand.Text() + rand.Text()
}

func linkHash(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

// newLink stores a one-time link for user and returns its token, or "" when
// one of the same kind went out less than a minute ago.
func newLink(ctx context.Context, userID int64, kind, email string, lifetime time.Duration, cooldown bool) (string, error) {
	if cooldown {
		recent, err := db.SelectOne[struct{ Count int64 }](ctx, `select count(*) as count from account_links
			where user_id = ? and kind = ? and used_at is null and created_at > ?`, userID, kind, time.Now().Add(-linkCooldown))
		if err != nil || recent.Count > 0 {
			return "", err
		}
	}
	token := randomToken()
	_, err := db.Exec(ctx, `insert into account_links (user_id, kind, hash, email, expires_at) values (?, ?, ?, ?, ?)`,
		userID, kind, linkHash(token), email, time.Now().Add(lifetime))
	return token, err
}

type accountLink struct {
	UserID int64
	Email  string
}

// openLink finds an unused, unexpired link of kind; spend also uses it up,
// so of two requests with the same token only one goes on.
func openLink(ctx context.Context, kind, token string, spend bool) (*accountLink, error) {
	if len(token) < 20 || len(token) > 200 {
		return nil, sql.ErrNoRows
	}
	query := `select user_id, email from account_links where hash = ? and kind = ? and used_at is null and expires_at > now()`
	if spend {
		query = `update account_links set used_at = now() where hash = ? and kind = ? and used_at is null and expires_at > now()
			returning user_id, email`
	}
	link, err := db.SelectOne[accountLink](ctx, query, linkHash(token), kind)
	if err != nil {
		return nil, err
	}
	return &link, nil
}

// sendMail sends in the background, so how long a request takes does not
// tell whether an account exists; a failure is only logged.
func sendMail(r *web.Request, to, subject string, view mailView) {
	if view.Title == "" {
		view.Title = subject
	}
	html, err := renderMail(view)
	if err != nil {
		slog.Error("tanaka: mail failed", "subject", subject, "error", err)
		return
	}
	ctx := context.WithoutCancel(r.Context())
	go func() {
		err := mail.To(mail.Addr(to)).Send(ctx, mail.Message{Subject: subject, HTML: html})
		if err != nil {
			slog.Error("tanaka: mail failed", "subject", subject, "error", err)
		}
	}()
}

// mailRoot is the page's origin for a mail's links and logo, or "" when the
// request did not come from the page; the mail then goes without them.
func mailRoot(r *web.Request) string {
	root, _ := pageRoot(r)
	return root
}

// notify tells a verified address about a change to how the account signs in.
func notify(r *web.Request, user *User, subject, change string) {
	if !emailVerified(r.Context(), user) {
		return
	}
	root := mailRoot(r)
	secure := ""
	if root != "" {
		secure = root + "/profile/preference#privacy"
	}
	steps := []template.HTML{
		"Press the button above and sign in with a passkey or a recovery code.",
		"Look at your passkeys and remove any you do not know.",
		"Sign out every device you do not know.",
	}
	if user.hasPassword() {
		steps = append(steps, "Sign out, press “Can’t sign in?” and get a link to make a new password.")
	}
	sendMail(r, *user.Email, subject, mailView{
		Root:    root,
		Preview: change,
		Title:   "Tanaka is checking!",
		Blocks: []mailBlock{
			say("Hello, %s! Something about your account is different now:", user.Name),
			facts("What changed", change, "When", mailTime(time.Now()), "Device", deviceName(r.UserAgent())),
			say("Was it you? Then everything is okay, and Tanaka can stop making the serious face. It is very tiring."),
			say("Was it <strong>not</strong> you? Then please do these things, right away:"),
			button("Secure my account", secure),
			{Steps: steps},
			say("Someone tried to explain “account security” to Tanaka, and Tanaka fell asleep. But Tanaka remembers this part: <strong>never share your sign-in links, codes or passwords.</strong> Not even with Tanaka!"),
		},
		SignOff: "Protecting you with full power,",
	})
}

// accountWith answers like currentAccount, with the user as it is now.
func accountWith(r *web.Request, user *User) *web.Response {
	return web.JSON(map[string]any{"user": withVerification(r.Context(), user), "csrfToken": r.Session().Token()})
}

func sendVerification(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	if user.Email == nil {
		return problem(http.StatusConflict, "Add an email address first.")
	}
	if emailVerified(r.Context(), user) {
		return currentAccount(r)
	}
	if response := mailVerification(r, user); response != nil {
		return response
	}
	return web.JSON(map[string]bool{"sent": true}).WithStatus(http.StatusAccepted)
}

// mailVerification sends a verification link to the user's address; a
// response means it could not.
func mailVerification(r *web.Request, user *User) *web.Response {
	root, ok := pageRoot(r)
	if !ok {
		return problem(http.StatusBadRequest, "Send this from the Tanaka page.")
	}
	token, err := newLink(r.Context(), user.ID, "verify", *user.Email, linkLifetime, true)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not send the link. Try again.")
	}
	if token != "" {
		sendMail(r, *user.Email, "Tanaka needs to know this email is really yours!", mailView{
			Root:    root,
			Preview: "One button, and Tanaka knows this address is yours.",
			Title:   "Is this email really yours?",
			Blocks: []mailBlock{
				say("Hello, %s!", user.Name),
				say("Tanaka is Tanaka! Tanaka knows this because it says so right here on Tanaka’s shirt. But Tanaka does not know if this email address is really yours. You have no name tag!"),
				say("So please press the big button!"),
				button("Verify my email", root+"/account/verify#"+token),
				say("Then, if you ever lose your passkeys or your password, a letter to this address gets you back in."),
				say("The button only works for one hour. After that it goes bad, like milk. Tanaka learned about milk the hard way."),
				say("If you did not ask to use this email, you can ignore this letter. Tanaka will not be sad. Maybe a little. Then Tanaka will eat something and be fine!"),
			},
			SignOff: "Yours energetically,",
		})
	}
	return nil
}

func verifyEmail(r *web.Request) *web.Response {
	var input struct {
		Token string `json:"token"`
	}
	if err := decodeSmall(r, &input); err != nil {
		return problem(http.StatusBadRequest, "This link is not valid.")
	}
	link, err := openLink(r.Context(), "verify", input.Token, true)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "This link was used, has expired, or is not valid. Send a new one from Preferences.")
	} else if err != nil {
		return problem(http.StatusInternalServerError, "Could not verify the email. Try again.")
	}
	// The address must still be the account's: a link for an old one does nothing.
	owner, err := findUser(r.Context(), link.UserID)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not verify the email. Try again.")
	}
	if owner.Email == nil || *owner.Email != link.Email {
		return problem(http.StatusNotFound, "This link is for an address the account no longer uses.")
	}
	if err := markVerified(r.Context(), owner.ID, link.Email); err != nil {
		return problem(http.StatusInternalServerError, "Could not verify the email. Try again.")
	}
	// This browser may be signed in to the account, or to none.
	if user := auth.User[User](r.Context()); user != nil && user.ID == link.UserID {
		if fresh, err := findUser(r.Context(), user.ID); err == nil {
			return accountWith(r, fresh)
		}
	}
	return web.JSON(map[string]bool{"verified": true})
}

func decodeSmall(r *web.Request, into any) error {
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	return r.JSONInto(into)
}

func validEmail(email string) bool {
	address, err := netmail.ParseAddress(email)
	return err == nil && address.Address == email && len(email) <= 254
}

func changeEmail(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	var input struct {
		Email string `json:"email"`
	}
	if err := decodeSmall(r, &input); err != nil || !validEmail(strings.ToLower(strings.TrimSpace(input.Email))) {
		return problem(http.StatusBadRequest, "Enter a valid email address.")
	}
	input.Email = strings.ToLower(strings.TrimSpace(input.Email))
	if user.Email != nil && *user.Email == input.Email {
		return currentAccount(r)
	}
	// The old address hears about it while it still counts as verified.
	notice := emailVerified(r.Context(), user)
	_, err := db.Exec(r.Context(), `update users set email = ?, updated_at = now() where id = ?`, input.Email, user.ID)
	var constraint interface{ SQLState() string }
	if errors.As(err, &constraint) && constraint.SQLState() == "23505" {
		return problem(http.StatusConflict, "Another account uses this email.")
	} else if err != nil {
		return problem(http.StatusInternalServerError, "Could not change the email. Try again.")
	}
	if notice {
		mailEmailChange(r, user, *user.Email, input.Email)
	}
	fresh, err := findUser(r.Context(), user.ID)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not change the email. Try again.")
	}
	if response := mailVerification(r, fresh); response != nil {
		return response
	}
	return accountWith(r, fresh)
}

// removeEmail is for an account that signs in with passkeys; a password
// account signs in with its email, so it keeps one.
func removeEmail(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user.hasPassword() {
		return problem(http.StatusConflict, "You sign in with this email and your password, so it stays.")
	}
	notify(r, user, "Your Tanaka email was removed", "This email was removed from the account.")
	if _, err := db.Exec(r.Context(), `update users set email = null, updated_at = now() where id = ?`, user.ID); err != nil {
		return problem(http.StatusInternalServerError, "Could not remove the email. Try again.")
	}
	fresh, err := findUser(r.Context(), user.ID)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not remove the email. Try again.")
	}
	return accountWith(r, fresh)
}

// sendRecoveryLink answers the same whether or not an account has the
// address, so it does not reveal who uses Tanaka.
func sendRecoveryLink(r *web.Request) *web.Response {
	var input struct {
		Email string `json:"email"`
	}
	if err := decodeSmall(r, &input); err != nil || !validEmail(input.Email) {
		return problem(http.StatusBadRequest, "Enter a valid email address.")
	}
	root, ok := pageRoot(r)
	if !ok {
		return problem(http.StatusBadRequest, "Send this from the Tanaka page.")
	}
	accepted := web.JSON(map[string]bool{"sent": true}).WithStatus(http.StatusAccepted)
	user, err := db.SelectOne[User](r.Context(), `select u.id, u.name, u.email, u.password from users u
		join email_verifications v on v.user_id = u.id and v.email = u.email
		where lower(u.email) = lower(?)`, input.Email)
	if errors.Is(err, sql.ErrNoRows) {
		return accepted
	} else if err != nil {
		return problem(http.StatusInternalServerError, "Could not send the link. Try again.")
	}
	token, err := newLink(r.Context(), user.ID, "recover", *user.Email, linkLifetime, true)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not send the link. Try again.")
	}
	if token != "" {
		link := root + "/account/recover#" + token
		blocks := []mailBlock{
			say("Hello, %s!", user.Name),
			say("Someone asked to get back into your account. If it was you, do not worry! Tanaka lost <em>all</em> of Tanaka’s memories once, and Tanaka is doing great!"),
		}
		if user.hasPassword() {
			blocks = append(blocks,
				say("Press here and make a new password:"),
				button("Set a new password", link),
				say("Please pick one you can remember, but other people cannot guess. “Tanaka” is taken. By Tanaka. Also it is a bad password."))
		} else {
			blocks = append(blocks,
				say("Press here and add a new passkey:"),
				button("Add a new passkey", link),
				say("A passkey is a key that lives in your device or password manager. No password to remember! This is very good news for people like Tanaka."))
		}
		blocks = append(blocks,
			say("This link works <strong>only one time</strong>, and only for one hour. It is like the last pudding. Do not share it with anybody!"),
			say("Using it signs out every other device. Your board accounts stay locked in Tanaka’s treasure box, because this letter has no key for it: a passkey, your vault password or a recovery code opens it again."),
			say("If you did not ask for this, just do not press the button. Nothing changes, and you can still sign in like before. Doing nothing is very easy. Tanaka believes in you!"))
		sendMail(r, *user.Email, "Locked out? Tanaka found the way back!", mailView{
			Root:    root,
			Preview: "One button, and you are back in.",
			Title:   "Tanaka found the way back!",
			Blocks:  blocks,
			SignOff: "Running to help,",
		})
	}
	return accepted
}

func checkRecoveryLink(r *web.Request) *web.Response {
	var input struct {
		Token string `json:"token"`
	}
	if err := decodeSmall(r, &input); err != nil {
		return problem(http.StatusBadRequest, "This link is not valid.")
	}
	link, err := openLink(r.Context(), "recover", input.Token, false)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "This link was used, has expired, or is not valid. Ask for a new one.")
	} else if err != nil {
		return problem(http.StatusInternalServerError, "Could not check the link. Try again.")
	}
	user, err := findUser(r.Context(), link.UserID)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not check the link. Try again.")
	}
	return web.JSON(map[string]any{"name": user.Name, "hasPassword": user.hasPassword()})
}

// completeRecovery spends the link: an account with a password gets the new
// one, then this device signs in and every other one is signed out. The
// vault stays as it was; the email cannot open it.
func completeRecovery(r *web.Request) *web.Response {
	var input struct {
		Token    string `json:"token"`
		Password string `json:"password"`
	}
	if err := decodeSmall(r, &input); err != nil {
		return problem(http.StatusBadRequest, "This link is not valid.")
	}
	ctx := r.Context()
	var user *User
	err := db.Transaction(ctx, func(ctx context.Context) error {
		link, err := openLink(ctx, "recover", input.Token, true)
		if err != nil {
			return err
		}
		if user, err = findUser(ctx, link.UserID); err != nil {
			return err
		}
		if !user.hasPassword() {
			return nil
		}
		if len(input.Password) < 12 || len(input.Password) > 72 {
			return errWeakPassword
		}
		hashed, err := hash.Make(ctx, input.Password)
		if err != nil {
			return err
		}
		_, err = db.Exec(ctx, `update users set password = ?, updated_at = now() where id = ?`, hashed, user.ID)
		return err
	})
	switch {
	case errors.Is(err, sql.ErrNoRows):
		return problem(http.StatusNotFound, "This link was used, has expired, or is not valid. Ask for a new one.")
	case errors.Is(err, errWeakPassword):
		return problem(http.StatusBadRequest, "Choose a password of 12 to 72 bytes.")
	case err != nil:
		return problem(http.StatusInternalServerError, "Could not finish. Try again.")
	}
	fresh, err := findUser(ctx, user.ID)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not finish. Ask for a new link.")
	}
	if err := auth.Login(r, fresh, false); err != nil {
		return problem(http.StatusInternalServerError, "Could not sign you in. Ask for a new link.")
	}
	if err := credentialsChanged(r, fresh); err != nil {
		return problem(http.StatusInternalServerError, "Could not sign out the other devices. Do it in Preferences.")
	}
	markConfirmed(r)
	change := "A link sent here signed in, and other devices were signed out."
	if fresh.hasPassword() {
		change = "A link sent here set a new password, and other devices were signed out."
	}
	notify(r, fresh, "Your Tanaka account was recovered", change)
	return currentAccount(r)
}

var errWeakPassword = errors.New("weak password")
