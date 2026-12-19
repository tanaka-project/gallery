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
	"go.laravel.com/web"
)

// "This was not me" (docs/security-model.md, "Email"). When the email changes, the
// old address gets a link that puts it back. A change needs a recent proof,
// so whoever made it held a passkey, the password or a recovery code, and
// may have added a passkey of their own: the link also signs out every
// other device and opens Passkeys for the owner to check. It lasts a week,
// as the owner may not read mail at once.

const revertLifetime = 7 * 24 * time.Hour

// mailEmailChange tells the old, verified address and gives it the way back.
func mailEmailChange(r *web.Request, user *User, oldEmail, newEmail string) {
	root := mailRoot(r)
	token := ""
	if root != "" {
		var err error
		if token, err = newLink(r.Context(), user.ID, "revert", oldEmail, revertLifetime, false); err != nil {
			slog.Error("tanaka: revert link failed", "error", err)
		}
	}
	revert := ""
	if token != "" {
		revert = root + "/account/revert#" + token
	}
	sendMail(r, oldEmail, "The email on your Tanaka account changed", mailView{
		Root:    root,
		Preview: "Your Tanaka account now uses a different email address.",
		Title:   "Your email changed",
		Blocks: []mailBlock{
			say("Hello, %s! The email on your Tanaka account is a different one now.", user.Name),
			facts("Old address", oldEmail, "New address", newEmail, "When", mailTime(time.Now()), "Device", deviceName(r.UserAgent())),
			say("If you did this, good job! You may have a snack. This is the last letter Tanaka sends here."),
			say("If you did not, you can undo it:"),
			button("Undo this change", revert),
			say("Undoing puts this address back, signs out every other device, and shows you your passkeys, so you can remove any you do not know. The button works for a week."),
		},
		SignOff: "Keeping watch,",
	})
}

func checkEmailRevert(r *web.Request) *web.Response {
	var input struct {
		Token string `json:"token"`
	}
	if err := decodeSmall(r, &input); err != nil {
		return problem(http.StatusBadRequest, "This link is not valid.")
	}
	link, err := openLink(r.Context(), "revert", input.Token, false)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "This link was used, has expired, or is not valid.")
	} else if err != nil {
		return problem(http.StatusInternalServerError, "Could not check the link. Try again.")
	}
	user, err := findUser(r.Context(), link.UserID)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not check the link. Try again.")
	}
	return web.JSON(map[string]any{"name": user.Name, "email": link.Email})
}

// revertEmail puts the old address back, verified, and signs this device in
// and every other one out. Links sent to the address it replaces end.
func revertEmail(r *web.Request) *web.Response {
	var input struct {
		Token string `json:"token"`
	}
	if err := decodeSmall(r, &input); err != nil {
		return problem(http.StatusBadRequest, "This link is not valid.")
	}
	var userID int64
	err := db.Transaction(r.Context(), func(ctx context.Context) error {
		link, err := openLink(ctx, "revert", input.Token, true)
		if err != nil {
			return err
		}
		userID = link.UserID
		if _, err := db.Exec(ctx, "update users set email = ?, updated_at = now() where id = ?", link.Email, link.UserID); err != nil {
			return err
		}
		if err := markVerified(ctx, link.UserID, link.Email); err != nil {
			return err
		}
		_, err = db.Exec(ctx, "update account_links set used_at = now() where user_id = ? and used_at is null", link.UserID)
		return err
	})
	var constraint interface{ SQLState() string }
	switch {
	case errors.Is(err, sql.ErrNoRows):
		return problem(http.StatusNotFound, "This link was used, has expired, or is not valid.")
	case errors.As(err, &constraint) && constraint.SQLState() == "23505":
		return problem(http.StatusConflict, "Another account uses this address now. Sign in with a passkey or a recovery code instead.")
	case err != nil:
		return problem(http.StatusInternalServerError, "Could not put the address back. Try again.")
	}
	fresh, err := findUser(r.Context(), userID)
	if err != nil {
		return problem(http.StatusInternalServerError, "The address is back. Sign in to continue.")
	}
	if err := auth.Login(r, fresh, false); err != nil {
		return problem(http.StatusInternalServerError, "The address is back. Sign in to continue.")
	}
	if err := credentialsChanged(r, fresh); err != nil {
		return problem(http.StatusInternalServerError, "The address is back, but other devices are still signed in. Sign them out in Preferences.")
	}
	markConfirmed(r)
	return accountWith(r, fresh)
}
