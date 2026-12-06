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

const (
	favoriteImportLimit  = 1000
	moebooruFavoritePage = 100
)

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
	vault, err := db.SelectOne[accountVault](r.Context(), "select salt, iterations, verifier from account_vaults where user_id = ?", user.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return web.JSON(map[string]any{"vault": nil}).WithHeader("Cache-Control", "no-store")
	}
	if err != nil {
		return profileBoardProblem()
	}
	return web.JSON(map[string]any{"vault": vault}).WithHeader("Cache-Control", "no-store")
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

func (a boardAccount) call(ctx context.Context, call boardCall) (json.RawMessage, error) {
	if call.query == nil {
		call.query = url.Values{}
	}
	call.query.Set("login", a.username)
	call.query.Set("password_hash", a.secret)
	return callBoard(ctx, a.board.Base, call)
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
		query: url.Values{"id": {strconv.FormatInt(postID, 10)}, "score": {score}}})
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

// favorites lists up to limit of the account's favorite (score 3) posts,
// newest vote first.
func (a boardAccount) favorites(ctx context.Context, limit int) ([]int64, error) {
	var ids []int64
	for page := 1; len(ids) < limit; page++ {
		body, err := a.call(ctx, boardCall{path: "/post.json", query: url.Values{
			"tags": {"vote:3:" + a.username + " order:vote"}, "limit": {strconv.Itoa(moebooruFavoritePage)}, "page": {strconv.Itoa(page)},
		}})
		if err != nil {
			return nil, err
		}
		var rows []struct {
			ID int64 `json:"id"`
		}
		if json.Unmarshal(body, &rows) != nil {
			return nil, errors.New("the board did not return favorites")
		}
		for _, row := range rows {
			if row.ID > 0 {
				ids = append(ids, row.ID)
			}
		}
		if len(rows) < moebooruFavoritePage {
			break
		}
	}
	if len(ids) > limit {
		ids = ids[:limit]
	}
	return ids, nil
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
	}
	err = r.JSONInto(&input)
	input.Username = strings.TrimSpace(input.Username)
	if err != nil || input.Username == "" || len(input.Username) > 100 || strings.ContainsAny(input.Username, ":\r\n") || !validSecret(input.Secret) {
		return problem(http.StatusBadRequest, "Enter your username and API key or password.")
	}
	boardUserID, name := input.BoardUserID, input.Username
	if board.Family == "moebooru" {
		if boardUserID, name, err = moebooruUser(r.Context(), board.Base, input.Username); err != nil {
			return boardAccountProblem(err, board.Key)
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

// importBoardFavorites copies the board's favorites into Tanaka. Danbooru2
// lists come from the browser as post IDs; Moebooru lists are read here with
// the password hash the browser sends. Recent reads only the newest page, for
// the automatic check on the favorites page. Import only adds: a board
// favorite missing from Tanaka is never removed from the board.
func importBoardFavorites(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	key := r.PathValue("board")
	r.Body = http.MaxBytesReader(nil, r.Body, 64<<10)
	var input struct {
		PostIDs []int64 `json:"postIds"`
		Secret  string  `json:"secret"`
		Recent  bool    `json:"recent"`
	}
	if err := r.JSONInto(&input); err != nil || len(input.PostIDs) > favoriteImportLimit {
		return problem(http.StatusBadRequest, "Send at most 1000 favorites.")
	}
	board, err := ownedBoard(r.Context(), user.ID, key)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Board not found.")
	}
	if err != nil {
		return profileBoardProblem()
	}
	ids := input.PostIDs
	if board.Family == "moebooru" {
		if !validSecret(input.Secret) {
			return problem(http.StatusBadRequest, "Unlock your board accounts first.")
		}
		account, _, err := moebooruAccount(r.Context(), user.ID, key, input.Secret)
		if errors.Is(err, sql.ErrNoRows) {
			return problem(http.StatusNotFound, "Connect an account on this board first.")
		}
		if err != nil {
			return profileBoardProblem()
		}
		limit := favoriteImportLimit
		if input.Recent {
			limit = moebooruFavoritePage
		}
		if ids, err = account.favorites(r.Context(), limit); err != nil {
			return boardAccountProblem(err, key)
		}
	}
	imported, err := insertFavorites(r.Context(), user.ID, key, ids)
	if err != nil {
		return profileBoardProblem()
	}
	return web.JSON(map[string]int{"imported": imported})
}

// insertFavorites adds post IDs listed newest first, inserting the oldest
// first so Tanaka lists them in the board's order.
func insertFavorites(ctx context.Context, userID int64, board string, ids []int64) (int, error) {
	imported := 0
	err := db.Transaction(ctx, func(ctx context.Context) error {
		for index := len(ids) - 1; index >= 0; index-- {
			if ids[index] < 1 || ids[index] > 9007199254740991 {
				continue
			}
			result, err := db.Exec(ctx, `insert into profile_favorites (user_id, board, post_id) values (?, ?, ?)
				on conflict (user_id, board, post_id) do nothing`, userID, board, ids[index])
			if err != nil {
				return err
			}
			if count, _ := result.RowsAffected(); count > 0 {
				imported++
			}
		}
		return nil
	})
	return imported, err
}

func boardAccountProblem(err error, board string) *web.Response {
	var rejection boardFetchError
	switch {
	case errors.Is(err, errPrivateAddress):
		return problem(http.StatusForbidden, "This board address is not reachable from Tanaka.")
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
