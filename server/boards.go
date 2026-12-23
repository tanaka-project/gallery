package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/middleware"
	"go.laravel.com/routing"
	"go.laravel.com/schema"
	"go.laravel.com/web"
)

// A board is identified by its key: the host, with any path segments joined by
// "~" (for example "danbooru.donmai.us" or "example.com~booru"). Keys appear in
// post URLs and stored records, so a link to a post works for anyone.

type boardDefinition struct {
	Base   string
	Family string
}

// New accounts start with these boards. They can be removed like any other.
// Safebooru is no longer a default; the client's catalog still offers it.
var defaultBoards = []boardDefinition{
	{Base: "https://danbooru.donmai.us", Family: "danbooru2"},
}

// catalogBoards are well-known boards seeded into the shared boards registry
// as verified so shared albums and server checks can resolve them directly.
var catalogBoards = []boardDefinition{
	{Base: "https://danbooru.donmai.us", Family: "danbooru2"},
	{Base: "https://safebooru.donmai.us", Family: "danbooru2"},
	{Base: "https://testbooru.donmai.us", Family: "danbooru2"},
	{Base: "https://konachan.com", Family: "moebooru"},
	{Base: "https://konachan.net", Family: "moebooru"},
	{Base: "https://yande.re", Family: "moebooru"},
}

func isCatalogBoard(key string) bool {
	for _, board := range catalogBoards {
		if boardKey(board.Base) == key {
			return true
		}
	}
	return false
}

func createBoardsRegistry(ctx context.Context) error {
	if _, err := db.Exec(ctx, `create table boards (
		key varchar(255) primary key,
		base varchar(255) not null,
		family varchar(32) not null,
		verified_at timestamp(3) with time zone
	)`); err != nil {
		return err
	}
	for _, board := range catalogBoards {
		if _, err := db.Exec(ctx, `
			insert into boards (key, base, family, verified_at) values (?, ?, ?, now())
			on conflict (key) do nothing
		`, boardKey(board.Base), board.Base, board.Family); err != nil {
			return err
		}
	}
	_, err := db.Exec(ctx, `
		insert into boards (key, base, family, verified_at)
		select distinct on (key) key, base, family, null
		from profile_boards
		order by key, (base like 'https://%') desc, created_at asc
		on conflict (key) do nothing
	`)
	return err
}

// rememberBoard records a board in the shared registry. Verified detections
// update existing entries (never downgrading https to http); unverified user
// saves only insert when no record exists yet.
func rememberBoard(ctx context.Context, base, family string, verified bool) {
	if !validProfileBase(base) || (family != "danbooru2" && family != "moebooru") {
		return
	}
	key := boardKey(base)
	if !verified {
		_, _ = db.Exec(ctx, `
			insert into boards (key, base, family, verified_at) values (?, ?, ?, null)
			on conflict (key) do nothing
		`, key, base, family)
		return
	}
	_, _ = db.Exec(ctx, `
		insert into boards (key, base, family, verified_at) values (?, ?, ?, now())
		on conflict (key) do update set
			base = case
				when boards.base like 'https://%' and excluded.base like 'http://%' then boards.base
				else excluded.base
			end,
			family = excluded.family,
			verified_at = now()
	`, key, base, family)
}

func addBoardCapabilities(ctx context.Context) error {
	_, err := db.Exec(ctx, `
		alter table boards
			add column if not exists relay_status varchar(16),
			add column if not exists relay_checked_at timestamp(3) with time zone,
			add column if not exists cors_reads boolean,
			add column if not exists cors_checked_at timestamp(3) with time zone
	`)
	return err
}

func addBoardRelayReads(ctx context.Context) error {
	_, err := db.Exec(ctx, `
		alter table board_connections
			add column if not exists allow_relay_reads boolean not null default false
	`)
	return err
}

const (
	relayStatusOK          = "ok"
	relayStatusBlocked     = "blocked"
	relayStatusChallenge   = "challenge"
	relayStatusUnreachable = "unreachable"
	corsReadsTTL           = 24 * time.Hour
)

func relayStatusTTL(status string) time.Duration {
	switch status {
	case relayStatusOK, relayStatusBlocked:
		return 6 * time.Hour
	case relayStatusChallenge:
		return 15 * time.Minute
	case relayStatusUnreachable:
		return 5 * time.Minute
	default:
		return 15 * time.Minute
	}
}

func freshRelayStatus(status *string, checkedAt *time.Time, now time.Time) (*string, *string) {
	if status == nil || checkedAt == nil || *status == "" {
		return nil, nil
	}
	if now.Sub(*checkedAt) >= relayStatusTTL(*status) {
		return nil, nil
	}
	ts := checkedAt.UTC().Format(time.RFC3339)
	return status, &ts
}

func freshCorsReads(cors *bool, checkedAt *time.Time, now time.Time) (*bool, *string) {
	if cors == nil || checkedAt == nil {
		return nil, nil
	}
	if now.Sub(*checkedAt) >= corsReadsTTL {
		return nil, nil
	}
	ts := checkedAt.UTC().Format(time.RFC3339)
	return cors, &ts
}

type boardObservationCacheEntry struct {
	relayStatus string
	relayAt     time.Time
	corsReads   *bool
	corsAt      time.Time
}

var (
	boardObsMu    sync.Mutex
	boardObsCache = map[string]boardObservationCacheEntry{}
)

// recordBoardObservation persists relay reachability and CORS header findings
// for known boards, skipping redundant writes while the cached state is fresh.
func recordBoardObservation(ctx context.Context, key, relayStatus string, corsReads *bool) {
	if !validBoardKey(key) || (relayStatus == "" && corsReads == nil) {
		return
	}
	now := time.Now().UTC()
	updateRelay := false
	updateCors := false

	boardObsMu.Lock()
	entry := boardObsCache[key]
	if relayStatus != "" {
		if entry.relayStatus != relayStatus || entry.relayAt.IsZero() || now.Sub(entry.relayAt) >= relayStatusTTL(relayStatus) {
			updateRelay = true
			entry.relayStatus = relayStatus
			entry.relayAt = now
		}
	}
	if corsReads != nil {
		if entry.corsReads == nil || *entry.corsReads != *corsReads || entry.corsAt.IsZero() || now.Sub(entry.corsAt) >= corsReadsTTL {
			updateCors = true
			v := *corsReads
			entry.corsReads = &v
			entry.corsAt = now
		}
	}
	if updateRelay || updateCors {
		boardObsCache[key] = entry
	}
	boardObsMu.Unlock()

	if !updateRelay && !updateCors {
		return
	}
	switch {
	case updateRelay && updateCors:
		_, _ = db.Exec(ctx, `
			update boards
			set relay_status = ?, relay_checked_at = ?, cors_reads = ?, cors_checked_at = ?
			where key = ?
		`, relayStatus, now, *corsReads, now, key)
	case updateRelay:
		_, _ = db.Exec(ctx, `
			update boards
			set relay_status = ?, relay_checked_at = ?
			where key = ?
		`, relayStatus, now, key)
	case updateCors:
		_, _ = db.Exec(ctx, `
			update boards
			set cors_reads = ?, cors_checked_at = ?
			where key = ?
		`, *corsReads, now, key)
	}
}

// albumBoardInfo is the minimal board metadata attached to album responses so
// viewers and members can resolve custom boards without guessing https or
// running live detection.
type albumBoardInfo struct {
	Base           string  `json:"base"`
	Family         string  `json:"family"`
	RelayStatus    *string `json:"relayStatus,omitempty"`
	RelayCheckedAt *string `json:"relayCheckedAt,omitempty"`
	CorsReads      *bool   `json:"corsReads,omitempty"`
	CorsCheckedAt  *string `json:"corsCheckedAt,omitempty"`
}

func lookupAlbumBoards(ctx context.Context, keys []string) (map[string]albumBoardInfo, error) {
	custom := make([]string, 0)
	seen := make(map[string]bool)
	for _, key := range keys {
		if key == "" || seen[key] || isCatalogBoard(key) {
			continue
		}
		seen[key] = true
		custom = append(custom, key)
	}
	if len(custom) == 0 {
		return nil, nil
	}
	rows, err := db.Select[struct {
		Key            string
		Base           string
		Family         string
		RelayStatus    *string
		RelayCheckedAt *time.Time
		CorsReads      *bool
		CorsCheckedAt  *time.Time
	}](ctx, `
		select key, base, family, relay_status, relay_checked_at, cors_reads, cors_checked_at
		from boards where key = any(?::text[])
	`, pgArray(custom))
	if err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, nil
	}
	now := time.Now().UTC()
	result := make(map[string]albumBoardInfo, len(rows))
	for _, row := range rows {
		rs, rts := freshRelayStatus(row.RelayStatus, row.RelayCheckedAt, now)
		cr, cts := freshCorsReads(row.CorsReads, row.CorsCheckedAt, now)
		result[row.Key] = albumBoardInfo{
			Base:           row.Base,
			Family:         row.Family,
			RelayStatus:    rs,
			RelayCheckedAt: rts,
			CorsReads:      cr,
			CorsCheckedAt:  cts,
		}
	}
	return result, nil
}

var boardKeyPattern = regexp.MustCompile(`^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?(~[A-Za-z0-9._-]+)*$`)

func validBoardKey(key string) bool {
	return len(key) <= 255 && boardKeyPattern.MatchString(key)
}

// boardKey derives the key from a validated board base URL.
func boardKey(base string) string {
	u, err := url.Parse(base)
	if err != nil {
		return ""
	}
	host := strings.ToLower(u.Hostname())
	if port := u.Port(); port != "" && !(u.Scheme == "https" && port == "443") && !(u.Scheme == "http" && port == "80") {
		host += ":" + port
	}
	return host + strings.ReplaceAll(strings.TrimRight(u.EscapedPath(), "/"), "/", "~")
}

func validProfileBase(base string) bool {
	u, err := url.Parse(base)
	return err == nil && len(base) <= 255 && (u.Scheme == "http" || u.Scheme == "https") &&
		u.Hostname() != "" && u.User == nil && u.RawQuery == "" && !u.ForceQuery && u.Fragment == "" &&
		!strings.ContainsAny(base, "\\?#~") && !strings.HasSuffix(base, "/") && validBoardKey(boardKey(base))
}

type profileBoard struct {
	Key    string `json:"key"`
	Base   string `json:"base"`
	Family string `json:"family"`
}

// boardAccountSummary is returned only to the owner. Secret is the
// browser-encrypted credential, which the server cannot read.
type boardAccountSummary struct {
	Username        string `json:"username"`
	UserID          int64  `json:"userId"`
	SyncFavorites   bool   `json:"syncFavorites"`
	AllowRelayReads bool   `json:"allowRelayReads"`
	Secret          string `json:"secret"`
}

type boardListEntry struct {
	profileBoard
	Account        *boardAccountSummary `json:"account,omitempty"`
	RelayStatus    *string              `json:"relayStatus,omitempty"`
	RelayCheckedAt *string              `json:"relayCheckedAt,omitempty"`
	CorsReads      *bool                `json:"corsReads,omitempty"`
	CorsCheckedAt  *string              `json:"corsCheckedAt,omitempty"`
}

type boardListRow struct {
	Key             string
	Base            string
	Family          string
	Username        *string
	UserID          *int64
	SyncFavorites   *bool
	AllowRelayReads *bool
	Secret          *string
	RelayStatus     *string
	RelayCheckedAt  *time.Time
	CorsReads       *bool
	CorsCheckedAt   *time.Time
}

func createProfileBoards(ctx context.Context) error {
	if err := schema.Create(ctx, "profile_boards", func(table *schema.Blueprint) {
		table.String("id").Primary()
		table.ForeignID("user_id").Constrained().CascadeOnDelete()
		table.String("base")
		table.String("family")
		table.Boolean("archived").Default(false)
		table.Unique("user_id", "base")
	}); err != nil {
		return err
	}
	return schema.Create(ctx, "profile_favorites", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("user_id").Constrained().CascadeOnDelete()
		table.String("board")
		table.BigInteger("post_id")
		table.Unique("user_id", "board", "post_id")
	})
}

func seedDefaultBoards(ctx context.Context, userID int64) error {
	// Boards list by created_at, so each default gets its own second to keep the order.
	for index, board := range defaultBoards {
		if _, err := db.Exec(ctx, `
			insert into profile_boards (id, user_id, key, base, family, created_at)
			values (?, ?, ?, ?, ?, now() + ? * interval '1 second')
			on conflict do nothing
		`, "board-"+rand.Text(), userID, boardKey(board.Base), board.Base, board.Family, index-len(defaultBoards)); err != nil {
			return err
		}
	}
	return nil
}

func registerProfileBoardRoutes(route *routing.Router) {
	profile := route.Prefix("/tanaka-api/profile").JSON()
	profile.Get("/boards", listProfileBoards)
	profile.Middleware(middleware.ThrottlePerMinute(20).WithBucket("board-save")).Post("/boards", saveProfileBoard)
	profile.Delete("/boards/{board}", removeProfileBoard)
	profile.Middleware(middleware.ThrottlePerMinute(20).WithBucket("board-detect")).Post("/boards/detect", detectProfileBoard)
	profile.Middleware(middleware.ThrottlePerMinute(240).WithBucket("board-proxy")).Get("/boards/{board}/api/{path...}", proxyProfileBoard)
	profile.Middleware(middleware.ThrottlePerMinute(240).WithBucket("board-proxy")).Post("/boards/{board}/api/{path...}", proxySignedProfileBoard)
	profile.Middleware(middleware.ThrottlePerMinute(120).WithBucket("board-relay")).Get("/relay/{family}/{board}/{path...}", relayLinkedBoard)
	accounts := profile.Middleware(middleware.ThrottlePerMinute(20).WithBucket("board-account"))
	accounts.Put("/boards/{board}/account", connectBoardAccount)
	accounts.Delete("/boards/{board}/account", disconnectBoardAccount)
	accounts.Put("/boards/{board}/account/sync", setFavoriteSync)
	accounts.Put("/boards/{board}/account/relay-reads", setRelayReads)
	// A long import is many requests, so it has its own bucket. Each favorite
	// is an object of up to three members, and the framework counts every
	// member and array element against its default limit of 1000 fields.
	imports := profile.Middleware(middleware.ThrottlePerMinute(120).WithBucket("favorite-import"))
	imports.Post("/boards/{board}/account/sync", importBoardFavorites).Limits(web.Limits{Fields: 4*favoriteImportChunk + 16})
	imports.Post("/boards/{board}/account/favorites", readMoebooruFavorites)
	profile.Get("/vault", readVault)
	registerVaultRoutes(profile)
	profile.Get("/favorites", listProfileFavorites)
	profile.Get("/favorites/{board}/{post}", readProfileFavorite)
	profile.Middleware(middleware.ThrottlePerMinute(60).WithBucket("favorite")).Put("/favorites/{board}/{post}", writeProfileFavorite)
}

func userBoards(ctx context.Context, userID int64) ([]boardListEntry, error) {
	rows, err := db.Select[boardListRow](ctx, `
		select b.key, b.base, b.family, c.board_username as username, c.board_user_id as user_id,
			c.sync_favorites, c.allow_relay_reads, c.encrypted_key as secret,
			r.relay_status, r.relay_checked_at, r.cors_reads, r.cors_checked_at
		from profile_boards b
		left join board_connections c on c.user_id = b.user_id and c.board = b.key
		left join boards r on r.key = b.key
		where b.user_id = ? order by b.created_at, b.base
	`, userID)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	boards := make([]boardListEntry, 0, len(rows))
	for _, row := range rows {
		rs, rts := freshRelayStatus(row.RelayStatus, row.RelayCheckedAt, now)
		cr, cts := freshCorsReads(row.CorsReads, row.CorsCheckedAt, now)
		entry := boardListEntry{
			profileBoard:   profileBoard{Key: row.Key, Base: row.Base, Family: row.Family},
			RelayStatus:    rs,
			RelayCheckedAt: rts,
			CorsReads:      cr,
			CorsCheckedAt:  cts,
		}
		if row.Username != nil {
			entry.Account = &boardAccountSummary{
				Username:        *row.Username,
				UserID:          *row.UserID,
				SyncFavorites:   row.SyncFavorites != nil && *row.SyncFavorites,
				AllowRelayReads: row.AllowRelayReads != nil && *row.AllowRelayReads,
				Secret:          *row.Secret,
			}
		}
		boards = append(boards, entry)
	}
	return boards, nil
}

func listProfileBoards(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	boards, err := userBoards(r.Context(), user.ID)
	if err != nil {
		return profileBoardProblem()
	}
	return web.JSON(boards).WithHeader("Cache-Control", "no-store")
}

func ownedBoard(ctx context.Context, userID int64, key string) (profileBoard, error) {
	if !validBoardKey(key) {
		return profileBoard{}, sql.ErrNoRows
	}
	return db.SelectOne[profileBoard](ctx, "select key, base, family from profile_boards where user_id = ? and key = ?", userID, key)
}

const maxUserBoards = 50

func saveProfileBoard(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input profileBoard
	if err := r.JSONInto(&input); err != nil || !validProfileBase(input.Base) ||
		(input.Family != "danbooru2" && input.Family != "moebooru") {
		return problem(http.StatusBadRequest, "Choose an HTTP(S) board URL and supported board type.")
	}
	key := boardKey(input.Base)
	errTooManyBoards := errors.New("too many boards")
	var row profileBoard
	err := db.Transaction(r.Context(), func(ctx context.Context) error {
		counts, err := db.SelectOne[struct {
			Total    int `db:"total"`
			Existing int `db:"existing"`
		}](ctx, `
			select count(*) as total, count(*) filter (where key = ?) as existing
			from profile_boards where user_id = ?
		`, key, user.ID)
		if err != nil {
			return err
		}
		if counts.Existing == 0 && counts.Total >= maxUserBoards {
			return errTooManyBoards
		}
		saved, err := db.SelectOne[profileBoard](ctx, `
			insert into profile_boards (id, user_id, key, base, family) values (?, ?, ?, ?, ?)
			on conflict (user_id, key) do update set base = excluded.base
			where profile_boards.family = excluded.family
			returning key, base, family
		`, "board-"+rand.Text(), user.ID, key, input.Base, input.Family)
		if err != nil {
			return err
		}
		row = saved
		return nil
	})
	if errors.Is(err, errTooManyBoards) {
		return permanentProblem(http.StatusUnprocessableEntity, fmt.Sprintf("You can have up to %d boards.", maxUserBoards))
	}
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusConflict, "This board is already saved with a different board type.")
	}
	if err != nil {
		return profileBoardProblem()
	}
	rememberBoard(r.Context(), row.Base, row.Family, false)
	entry := loadBoardEntryWithCapabilities(r, row)
	return web.JSON(entry)
}

// Removing a board also forgets its account. Favorites, albums and activity
// keep their records, which still resolve through the board's public address.
func removeProfileBoard(r *web.Request) *web.Response {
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
	if _, err := db.Exec(r.Context(), "delete from profile_boards where user_id = ? and key = ?", user.ID, key); err != nil {
		return profileBoardProblem()
	}
	return web.JSON(map[string]bool{"removed": true})
}

func listProfileFavorites(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	items, err := db.Select[albumItem](r.Context(), "select board, post_id from profile_favorites where user_id = ? order by favorited_at desc nulls last, id desc", user.ID)
	if err != nil {
		return profileBoardProblem()
	}
	if items == nil {
		items = []albumItem{}
	}
	return web.JSON(items).WithHeader("Cache-Control", "no-store")
}

func readProfileFavorite(r *web.Request) *web.Response {
	return profileFavorite(r, nil, "", nil)
}

func writeProfileFavorite(r *web.Request) *web.Response {
	r.Body = http.MaxBytesReader(nil, r.Body, postTagsBody)
	var input struct {
		Favorite *bool          `json:"favorite"`
		Secret   string         `json:"secret"`
		Tags     *postTagsInput `json:"tags"`
	}
	if err := r.JSONInto(&input); err != nil || input.Favorite == nil {
		return problem(http.StatusBadRequest, "Specify whether to favorite this post.")
	}
	return profileFavorite(r, input.Favorite, input.Secret, input.Tags)
}

// With favorite sync on a Moebooru board, the vote is cast here first with the
// password hash the browser sent, so a rejected vote leaves both sides
// unchanged. Danbooru2 boards are written by the browser before this call.
// Tags sent with a favorite are stored with it, so search finds the post at once.
func profileFavorite(r *web.Request, wanted *bool, secret string, tags *postTagsInput) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	board := r.PathValue("board")
	postID, parseErr := strconv.ParseInt(r.PathValue("post"), 10, 64)
	if parseErr != nil || postID < 1 || postID > 9007199254740991 || !validBoardKey(board) {
		return problem(http.StatusBadRequest, "Choose a post supported by Tanaka favorites.")
	}
	_, err := db.SelectOne[albumItem](r.Context(), "select board, post_id from profile_favorites where user_id = ? and board = ? and post_id = ?", user.ID, board, postID)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return profileBoardProblem()
	}
	current := err == nil
	if wanted != nil && *wanted != current {
		if validSecret(secret) {
			account, synced, err := moebooruAccount(r.Context(), user.ID, board, secret)
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				return profileBoardProblem()
			}
			if err == nil && synced && account.board.Family == "moebooru" {
				if err := account.setFavorite(r.Context(), postID, *wanted); err != nil {
					return boardAccountProblem(err, board)
				}
			}
		}
		err = db.Transaction(r.Context(), func(ctx context.Context) error {
			if *wanted {
				res, err := db.Exec(ctx, `
					insert into profile_favorites (user_id, board, post_id, favorited_at, favorited_precision)
					values (?, ?, ?, now(), ?) on conflict (user_id, board, post_id) do nothing
				`, user.ID, board, postID, precisionExact)
				if err != nil {
					return err
				}
				if n, _ := res.RowsAffected(); n > 0 {
					var payload webhookEventPayload
					if tags != nil {
						payload.Rating = tags.Rating
						payload.Tags = splitLimitTags(tags.Tags, 12)
					}
					if err := enqueuePersonalWebhooks(ctx, user.ID, webhookEnqueueEvent{
						Event:     "favorite.added",
						Origin:    "user",
						ActorID:   user.ID,
						ActorName: user.Name,
						Board:     board,
						PostID:    postID,
						Payload:   payload,
					}); err != nil {
						return err
					}
				}
			} else {
				res, err := db.Exec(ctx, "delete from profile_favorites where user_id = ? and board = ? and post_id = ?", user.ID, board, postID)
				if err != nil {
					return err
				}
				if n, _ := res.RowsAffected(); n > 0 {
					if err := handleFavoriteRemoved(ctx, user, board, postID); err != nil {
						return err
					}
				}
			}
			return nil
		})
		if err != nil {
			return profileBoardProblem()
		}
		current = *wanted
	}
	if current && tags != nil {
		tags.Board, tags.PostID = board, postID
		if _, err := savePostTags(r.Context(), user.ID, *tags); err != nil {
			return profileBoardProblem()
		}
	}
	return web.JSON(map[string]bool{"favorite": current}).WithHeader("Cache-Control", "no-store")
}

func profileBoardProblem() *web.Response {
	return problem(http.StatusInternalServerError, "Could not load or update your boards or favorites.")
}
