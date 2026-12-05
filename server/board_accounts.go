package main

import (
	"context"
	"crypto/sha1"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"go.laravel.com/auth"
	"go.laravel.com/crypt"
	"go.laravel.com/db"
	"go.laravel.com/web"
)

// A board account lets Tanaka act on the user's behalf on one of their boards.
// Danbooru2 boards take a username and API key. Moebooru boards take the
// username and password, of which only the board's salted SHA-1 hash is kept.
// The secret is encrypted with APP_KEY and never sent back to the browser.

// Moebooru hashes the password with a site-specific salt.
var moebooruSalts = map[string]string{
	"konachan.com": "So-I-Heard-You-Like-Mupkids-?--{}--",
	"konachan.net": "So-I-Heard-You-Like-Mupkids-?--{}--",
	"yande.re":     "choujin-steiner--{}--",
}

const favoriteImportLimit = 1000

type boardAccount struct {
	board    profileBoard
	userID   int64
	username string
	secret   string
}

type boardConnectionRow struct {
	BoardUserID   int64
	BoardUsername string
	EncryptedKey  string
	SyncFavorites bool
}

var errMoebooruVote = errors.New("the board did not accept the vote")

func (a boardAccount) call(ctx context.Context, call boardCall) (json.RawMessage, error) {
	if a.board.Family == "moebooru" {
		if call.query == nil {
			call.query = url.Values{}
		}
		call.query.Set("login", a.username)
		call.query.Set("password_hash", a.secret)
	} else {
		call.username, call.apiKey = a.username, a.secret
	}
	return callBoard(ctx, a.board.Base, call)
}

// verify checks the credentials where the board allows it and returns the
// board's own user ID and name.
func (a boardAccount) verify(ctx context.Context) (int64, string, error) {
	if a.board.Family == "danbooru2" {
		body, err := a.call(ctx, boardCall{path: "/profile.json"})
		if err != nil {
			return 0, "", err
		}
		var profile struct {
			ID   int64  `json:"id"`
			Name string `json:"name"`
		}
		if json.Unmarshal(body, &profile) != nil || profile.ID <= 0 || profile.Name == "" {
			return 0, "", errors.New("the board did not return a profile")
		}
		return profile.ID, profile.Name, nil
	}
	// Moebooru has no read that proves the password, so only the user is
	// checked here. A wrong password surfaces on the first favorite.
	body, err := callBoard(ctx, a.board.Base, boardCall{path: "/user.json", query: url.Values{"name": {a.username}}})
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
		if strings.EqualFold(user.Name, a.username) && user.ID > 0 {
			return user.ID, user.Name, nil
		}
	}
	return 0, "", boardFetchError{status: http.StatusUnauthorized}
}

func (a boardAccount) setFavorite(ctx context.Context, postID int64, wanted bool) error {
	id := strconv.FormatInt(postID, 10)
	if a.board.Family == "moebooru" {
		score := "0"
		if wanted {
			score = "3"
		}
		body, err := a.call(ctx, boardCall{method: http.MethodPost, path: "/post/vote.json", query: url.Values{"id": {id}, "score": {score}}})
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
	var err error
	if wanted {
		_, err = a.call(ctx, boardCall{method: http.MethodPost, path: "/favorites.json", body: map[string]int64{"post_id": postID}})
	} else {
		_, err = a.call(ctx, boardCall{method: http.MethodDelete, path: "/favorites/" + id + ".json"})
	}
	var rejection boardFetchError
	if errors.As(err, &rejection) && !rejection.challenge &&
		((wanted && rejection.status == http.StatusUnprocessableEntity) || (!wanted && rejection.status == http.StatusNotFound)) {
		// Already favorited, or already removed.
		return nil
	}
	return err
}

// favorites lists the account's favorite post IDs on the board, newest first.
func (a boardAccount) favorites(ctx context.Context) ([]int64, error) {
	var ids []int64
	for page := 1; len(ids) < favoriteImportLimit; page++ {
		var call boardCall
		if a.board.Family == "moebooru" {
			call = boardCall{path: "/post.json", query: url.Values{
				"tags": {"vote:3:" + a.username + " order:vote"}, "limit": {"100"}, "page": {strconv.Itoa(page)},
			}}
		} else {
			call = boardCall{path: "/favorites.json", query: url.Values{
				"search[user_id]": {strconv.FormatInt(a.userID, 10)}, "limit": {"200"}, "page": {strconv.Itoa(page)},
			}}
		}
		body, err := a.call(ctx, call)
		if err != nil {
			return nil, err
		}
		var rows []struct {
			ID     int64 `json:"id"`
			PostID int64 `json:"post_id"`
		}
		if json.Unmarshal(body, &rows) != nil {
			return nil, errors.New("the board did not return favorites")
		}
		for _, row := range rows {
			id := row.PostID
			if a.board.Family == "moebooru" {
				id = row.ID
			}
			if id > 0 {
				ids = append(ids, id)
			}
		}
		if len(rows) == 0 || (a.board.Family == "moebooru" && len(rows) < 100) || (a.board.Family != "moebooru" && len(rows) < 200) {
			break
		}
	}
	if len(ids) > favoriteImportLimit {
		ids = ids[:favoriteImportLimit]
	}
	return ids, nil
}

func loadBoardAccount(ctx context.Context, userID int64, key string, syncedOnly bool) (boardAccount, bool, error) {
	board, err := ownedBoard(ctx, userID, key)
	if err != nil {
		return boardAccount{}, false, err
	}
	row, err := db.SelectOne[boardConnectionRow](ctx, `select board_user_id, board_username, encrypted_key, sync_favorites
		from board_connections where user_id = ? and board = ?`, userID, key)
	if err != nil {
		return boardAccount{}, false, err
	}
	if syncedOnly && !row.SyncFavorites {
		return boardAccount{}, false, sql.ErrNoRows
	}
	cipher, err := crypt.From(ctx)
	if err != nil {
		return boardAccount{}, false, err
	}
	secret, err := cipher.DecryptString(row.EncryptedKey)
	if err != nil {
		return boardAccount{}, false, err
	}
	return boardAccount{board: board, userID: row.BoardUserID, username: row.BoardUsername, secret: secret}, row.SyncFavorites, nil
}

func syncedAccount(ctx context.Context, userID int64, key string) (boardAccount, error) {
	account, _, err := loadBoardAccount(ctx, userID, key, true)
	return account, err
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
		Username string `json:"username"`
		Key      string `json:"key"`
	}
	err = r.JSONInto(&input)
	input.Username = strings.TrimSpace(input.Username)
	input.Key = strings.TrimSpace(input.Key)
	if err != nil || input.Username == "" || len(input.Username) > 100 || strings.ContainsAny(input.Username, ":\r\n") ||
		input.Key == "" || len(input.Key) > 256 {
		return problem(http.StatusBadRequest, "Enter your username and API key or password.")
	}
	account := boardAccount{board: board, username: input.Username, secret: input.Key}
	if board.Family == "moebooru" {
		salt, known := moebooruSalts[strings.Split(board.Key, "~")[0]]
		if !known {
			return problem(http.StatusUnprocessableEntity, "Tanaka does not know how this Moebooru board signs in yet.")
		}
		sum := sha1.Sum([]byte(strings.Replace(salt, "{}", input.Key, 1)))
		account.secret = hex.EncodeToString(sum[:])
	}
	boardUserID, name, err := account.verify(r.Context())
	if err != nil {
		return boardAccountProblem(err, board.Key)
	}
	cipher, err := crypt.From(r.Context())
	if err != nil {
		return profileBoardProblem()
	}
	_, err = db.Exec(r.Context(), `insert into board_connections
		(user_id, board, board_user_id, board_username, encrypted_key)
		values (?, ?, ?, ?, ?) on conflict (user_id, board) do update set
		board_user_id = excluded.board_user_id, board_username = excluded.board_username,
		encrypted_key = excluded.encrypted_key`,
		user.ID, board.Key, boardUserID, name, cipher.EncryptString(account.secret))
	if err != nil {
		return profileBoardProblem()
	}
	_, synced, err := loadBoardAccount(r.Context(), user.ID, board.Key, false)
	if err != nil {
		return profileBoardProblem()
	}
	return web.JSON(boardAccountSummary{Username: name, SyncFavorites: synced})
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
	key := r.PathValue("board")
	account, _, err := loadBoardAccount(r.Context(), user.ID, key, false)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Connect an account on this board first.")
	}
	if err != nil {
		return profileBoardProblem()
	}
	imported := 0
	if *input.Enabled {
		if imported, err = importFavorites(r.Context(), user.ID, account); err != nil {
			return boardAccountProblem(err, key)
		}
	}
	if _, err := db.Exec(r.Context(), "update board_connections set sync_favorites = ? where user_id = ? and board = ?",
		*input.Enabled, user.ID, key); err != nil {
		return profileBoardProblem()
	}
	return web.JSON(map[string]any{"syncFavorites": *input.Enabled, "imported": imported})
}

func syncFavoritesNow(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	key := r.PathValue("board")
	account, err := syncedAccount(r.Context(), user.ID, key)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Turn on favorite sync for this board first.")
	}
	if err != nil {
		return profileBoardProblem()
	}
	imported, err := importFavorites(r.Context(), user.ID, account)
	if err != nil {
		return boardAccountProblem(err, key)
	}
	return web.JSON(map[string]int{"imported": imported})
}

// importFavorites copies the board's favorites into Tanaka. The oldest are
// inserted first so Tanaka lists them in the board's order.
func importFavorites(ctx context.Context, userID int64, account boardAccount) (int, error) {
	ids, err := account.favorites(ctx)
	if err != nil {
		return 0, err
	}
	imported := 0
	err = db.Transaction(ctx, func(ctx context.Context) error {
		for index := len(ids) - 1; index >= 0; index-- {
			result, err := db.Exec(ctx, `insert into profile_favorites (user_id, board, post_id) values (?, ?, ?)
				on conflict (user_id, board, post_id) do nothing`, userID, account.board.Key, ids[index])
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
		return problem(http.StatusUnauthorized, fmt.Sprintf("%s rejected the account. Check the username and key.", board))
	case errors.As(err, &rejection) && rejection.status == http.StatusNotFound:
		return problem(http.StatusNotFound, fmt.Sprintf("%s could not find this post.", board))
	case errors.As(err, &rejection) && rejection.status == http.StatusTooManyRequests:
		return problem(http.StatusTooManyRequests, fmt.Sprintf("%s is rate limiting requests. Try again shortly.", board))
	}
	return problem(http.StatusBadGateway, fmt.Sprintf("Could not reach %s. Try again.", board))
}
