package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/schema"
	"go.laravel.com/web"
)

// Board account secrets are encrypted in the browser with a key derived from
// the user's Tanaka password (see client/src/modules/vault.ts). The server
// stores the ciphertext and the derivation parameters but cannot decrypt
// either, so a leaked database and APP_KEY reveal no board credentials.
//
// Danbooru2 boards are called from the browser, which also passes the
// Cloudflare challenge that donmai.us shows to servers. Moebooru boards send
// no CORS headers, so the browser decrypts the password hash and passes it
// with each request; the server uses it for that request only.

const moebooruFavoritePage = 100

type accountVault struct {
	Salt       string `json:"salt"`
	Iterations int    `json:"iterations"`
	Verifier   string `json:"check"`
}

func createAccountVaults(ctx context.Context) error {
	if err := schema.Create(ctx, "account_vaults", func(table *schema.Blueprint) {
		table.ForeignID("user_id").Primary().Constrained().CascadeOnDelete()
		table.String("salt")
		table.Integer("iterations")
		table.Text("verifier")
	}); err != nil {
		return err
	}
	// Secrets encrypted with APP_KEY cannot be re-encrypted without the
	// password, so earlier connections are dropped and connected again.
	_, err := db.Exec(ctx, "delete from board_connections")
	return err
}

func readVault(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	// v1 parameters, when the account has them; the v2 wraps; and the sealed
	// secrets, which a v1 account re-seals when it migrates.
	var legacy *accountVault
	vault, err := db.SelectOne[accountVault](r.Context(), "select salt, iterations, verifier from account_vaults where user_id = ?", user.ID)
	if err == nil {
		legacy = &vault
	} else if !errors.Is(err, sql.ErrNoRows) {
		return profileBoardProblem()
	}
	wraps, err := userVaultWraps(r.Context(), user.ID)
	if err != nil {
		return profileBoardProblem()
	}
	secrets, err := userSecrets(r.Context(), user.ID)
	if err != nil {
		return profileBoardProblem()
	}
	return web.JSON(map[string]any{"vault": legacy, "wraps": wraps, "secrets": secrets, "csrfToken": r.Session().Token()}).
		WithHeader("Cache-Control", "no-store")
}

// createVault stores the first vault for an account. An existing vault is
// kept, so two devices racing to create one agree on the same parameters.
func createVault(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input accountVault
	if err := r.JSONInto(&input); err != nil || len(input.Salt) < 16 || len(input.Salt) > 128 ||
		input.Iterations < 100000 || input.Iterations > 10000000 || input.Verifier == "" || len(input.Verifier) > 512 {
		return problem(http.StatusBadRequest, "Invalid vault parameters.")
	}
	if _, err := db.Exec(r.Context(), `insert into account_vaults (user_id, salt, iterations, verifier) values (?, ?, ?, ?)
		on conflict (user_id) do nothing`, user.ID, input.Salt, input.Iterations, input.Verifier); err != nil {
		return profileBoardProblem()
	}
	return readVault(r)
}

type boardAccount struct {
	board    profileBoard
	userID   int64
	username string
	secret   string
}

var errMoebooruVote = errors.New("the board did not accept the vote")

// moebooruKeyPrefix marks a secret that is a Moebooru API key. Any other
// secret is the salted password hash.
const moebooruKeyPrefix = "apikey:"

// credentials are the parameters that sign a request as the account. Moebooru
// takes an API key as username and api_key, and the password hash as login and
// password_hash.
func (a boardAccount) credentials() url.Values {
	if key, ok := strings.CutPrefix(a.secret, moebooruKeyPrefix); ok {
		return url.Values{"username": {a.username}, "api_key": {key}}
	}
	return url.Values{"login": {a.username}, "password_hash": {a.secret}}
}

// call signs a request as the account. Moebooru reads the credentials from
// the query or the body; a write sends them in a form body, so they stay out
// of the URL that proxies and the board's access log record. Reads have no
// body, so theirs stay in the query.
func (a boardAccount) call(ctx context.Context, call boardCall) (json.RawMessage, error) {
	params := &call.query
	if call.method != "" && call.method != http.MethodGet {
		params = &call.form
	}
	if *params == nil {
		*params = url.Values{}
	}
	for name, values := range a.credentials() {
		(*params)[name] = values
	}
	return callBoard(ctx, a.board.Base, call)
}

var errMoebooruKey = errors.New("the board rejected the API key")

// checkMoebooruKey reads one post as the account. Moebooru refuses any request
// with a wrong API key, while a wrong password hash quietly reads as a guest,
// so only a key can be checked when the account is connected.
func checkMoebooruKey(ctx context.Context, base, username, key string) error {
	account := boardAccount{board: profileBoard{Base: base}, username: username, secret: moebooruKeyPrefix + key}
	_, err := account.call(ctx, boardCall{path: "/post.json", query: url.Values{"limit": {"1"}}})
	if rejection, ok := errors.AsType[boardFetchError](err); ok && rejection.status == http.StatusForbidden && !rejection.challenge {
		return errMoebooruKey
	}
	return err
}

// moebooruUser looks up the board's spelling and ID of a username. The name
// search is a substring match capped at 20 results, so an exact name can be
// missing from it; the account then keeps the name as typed. Moebooru
// favorites go by name, and a wrong name or password fails on the first vote.
func moebooruUser(ctx context.Context, base, username string) (int64, string, error) {
	body, err := callBoard(ctx, base, boardCall{path: "/user.json", query: url.Values{"name": {username}}})
	if err != nil {
		return 0, "", err
	}
	var users []struct {
		ID   int64  `json:"id"`
		Name string `json:"name"`
	}
	if json.Unmarshal(body, &users) != nil {
		return 0, "", errors.New("the board did not return users")
	}
	for _, user := range users {
		if strings.EqualFold(user.Name, username) && user.ID > 0 {
			return user.ID, user.Name, nil
		}
	}
	return 0, username, nil
}

func (a boardAccount) setFavorite(ctx context.Context, postID int64, wanted bool) error {
	score := "0"
	if wanted {
		score = "3"
	}
	body, err := a.call(ctx, boardCall{method: http.MethodPost, path: "/post/vote.json",
		form: url.Values{"id": {strconv.FormatInt(postID, 10)}, "score": {score}}})
	if err != nil {
		return err
	}
	var result struct {
		Success bool `json:"success"`
	}
	if json.Unmarshal(body, &result) != nil || !result.Success {
		return errMoebooruVote
	}
	return nil
}

type boardConnectionRow struct {
	BoardUserID   int64
	BoardUsername string
	SyncFavorites bool
}

// moebooruAccount pairs a stored connection with the password hash the
// browser sent for this request.
func moebooruAccount(ctx context.Context, userID int64, key, secret string) (boardAccount, bool, error) {
	board, err := ownedBoard(ctx, userID, key)
	if err != nil {
		return boardAccount{}, false, err
	}
	row, err := db.SelectOne[boardConnectionRow](ctx, `select board_user_id, board_username, sync_favorites
		from board_connections where user_id = ? and board = ?`, userID, key)
	if err != nil {
		return boardAccount{}, false, err
	}
	return boardAccount{board: board, userID: row.BoardUserID, username: row.BoardUsername, secret: secret}, row.SyncFavorites, nil
}

func validSecret(secret string) bool {
	return secret != "" && len(secret) <= 1024
}

func connectBoardAccount(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	board, err := ownedBoard(r.Context(), user.ID, r.PathValue("board"))
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Board not found.")
	}
	if err != nil {
		return profileBoardProblem()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		Username    string `json:"username"`
		BoardUserID int64  `json:"boardUserId"`
		Secret      string `json:"secret"`
		// APIKey is a Moebooru API key in plain text, sent once to check it.
		APIKey string `json:"apiKey"`
	}
	err = r.JSONInto(&input)
	input.Username = strings.TrimSpace(input.Username)
	if err != nil || input.Username == "" || len(input.Username) > 100 || strings.ContainsAny(input.Username, ":\r\n") || !validSecret(input.Secret) {
		return problem(http.StatusBadRequest, "Enter your username and API key or password.")
	}
	boardUserID, name := input.BoardUserID, input.Username
	if board.Family == "moebooru" {
		if boardUserID, name, err = moebooruUser(r.Context(), board.Base, input.Username); err != nil {
			// The lookup carries no credentials, so a refusal is the board
			// turning away Tanaka's server, not the account.
			if _, refused := errors.AsType[boardFetchError](err); refused {
				return problem(http.StatusBadGateway, fmt.Sprintf("%s refuses requests from the Tanaka server, so an account there cannot be used here.", board.Key))
			}
			return boardAccountProblem(err, board.Key)
		}
		if input.APIKey != "" {
			if !validSecret(input.APIKey) {
				return problem(http.StatusBadRequest, "Enter your username and API key or password.")
			}
			if err := checkMoebooruKey(r.Context(), board.Base, name, input.APIKey); err != nil {
				return boardAccountProblem(err, board.Key)
			}
		}
	} else if boardUserID <= 0 {
		// The browser verified the API key with the board and sends its user ID.
		return problem(http.StatusBadRequest, "Check the account with the board first.")
	}
	row, err := db.SelectOne[boardAccountSummary](r.Context(), `insert into board_connections
		(user_id, board, board_user_id, board_username, encrypted_key)
		values (?, ?, ?, ?, ?) on conflict (user_id, board) do update set
		board_user_id = excluded.board_user_id, board_username = excluded.board_username,
		encrypted_key = excluded.encrypted_key
		returning board_username as username, board_user_id as user_id, sync_favorites, encrypted_key as secret`,
		user.ID, board.Key, boardUserID, name, input.Secret)
	if err != nil {
		return profileBoardProblem()
	}
	return web.JSON(row)
}

func disconnectBoardAccount(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	key := r.PathValue("board")
	if !validBoardKey(key) {
		return problem(http.StatusNotFound, "Board not found.")
	}
	if _, err := db.Exec(r.Context(), "delete from board_connections where user_id = ? and board = ?", user.ID, key); err != nil {
		return profileBoardProblem()
	}
	return web.JSON(map[string]bool{"connected": false})
}

func setFavoriteSync(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 256)
	var input struct {
		Enabled *bool `json:"enabled"`
	}
	if err := r.JSONInto(&input); err != nil || input.Enabled == nil {
		return problem(http.StatusBadRequest, "Choose whether to sync favorites.")
	}
	result, err := db.Exec(r.Context(), "update board_connections set sync_favorites = ? where user_id = ? and board = ?",
		*input.Enabled, user.ID, r.PathValue("board"))
	if err != nil {
		return profileBoardProblem()
	}
	if count, _ := result.RowsAffected(); count == 0 {
		return problem(http.StatusNotFound, "Connect an account on this board first.")
	}
	return web.JSON(map[string]bool{"syncFavorites": *input.Enabled})
}

func boardAccountProblem(err error, board string) *web.Response {
	var rejection boardFetchError
	switch {
	case errors.Is(err, errPrivateAddress):
		return problem(http.StatusForbidden, "This board address is not reachable from Tanaka.")
	case errors.Is(err, errMoebooruKey):
		return problem(http.StatusUnauthorized, fmt.Sprintf("%s rejected the API key. Check the username and the key.", board))
	case errors.Is(err, errMoebooruVote):
		return problem(http.StatusBadGateway, fmt.Sprintf("%s did not accept the favorite. Check the password.", board))
	case errors.As(err, &rejection) && rejection.challenge:
		return problem(http.StatusBadGateway, fmt.Sprintf("%s returned a Cloudflare challenge. Try again later.", board))
	case errors.As(err, &rejection) && (rejection.status == http.StatusUnauthorized || rejection.status == http.StatusForbidden):
		return problem(http.StatusUnauthorized, fmt.Sprintf("%s rejected the account. Check the username and password.", board))
	case errors.As(err, &rejection) && rejection.status == http.StatusNotFound:
		return problem(http.StatusNotFound, fmt.Sprintf("%s could not find this post.", board))
	case errors.As(err, &rejection) && rejection.status == http.StatusTooManyRequests:
		return problem(http.StatusTooManyRequests, fmt.Sprintf("%s is rate limiting requests. Try again shortly.", board))
	}
	return problem(http.StatusBadGateway, fmt.Sprintf("Could not reach %s. Try again.", board))
}
