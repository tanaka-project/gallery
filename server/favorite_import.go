package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/web"
)

// Favorites from every board share one Tanaka list ordered by favorited_at,
// so each favorite needs a time. Boards say less than that:
//
//   - Danbooru2 favorites carry no time, but favoriting casts an upvote, and
//     the browser sends that vote's created_at as an exact time.
//   - Moebooru lists favorites in vote order without the vote time.
//
// Where no exact time is known, the import estimates one. A favorite is never
// older than its post, and the board's order must hold, so walking from the
// oldest favorite each one gets the later of its post's upload time and just
// after the previous favorite. A favorite that is new since the last sync and
// newer than every favorite Tanaka already had gets at least that sync's time.
//
// favorited_precision records how a time was found. A later import replaces a
// time only with a more precise one, so estimates stay stable.
//
// Import only adds. A board favorite that Tanaka does not have yet is copied,
// and nothing here removes a favorite from the board or from Tanaka.

const (
	precisionUnknown   = 0 // rows from before favorite times
	precisionEstimated = 1
	precisionExact     = 2

	// One import request carries at most this many favorites. The browser
	// sends a longer list in several requests, oldest first.
	favoriteImportChunk = 1000
	// Each Moebooru read request fetches at most this many pages of 100.
	moebooruReadPages = 5
)

func migrateFavoriteTimes(ctx context.Context) error {
	for _, statement := range []string{
		"alter table profile_favorites add column favorited_at timestamp(3) with time zone",
		"alter table profile_favorites add column favorited_precision smallint not null default 0",
		// Earlier rows keep their order, newest at the current time.
		`update profile_favorites f set favorited_at = now() - ranked.position * interval '1 millisecond'
			from (select id, row_number() over (partition by user_id order by id desc) as position from profile_favorites) ranked
			where ranked.id = f.id`,
		"create index profile_favorites_user_time on profile_favorites (user_id, favorited_at desc, id desc)",
		"alter table board_connections add column favorites_synced_at timestamp(3) with time zone",
	} {
		if _, err := db.Exec(ctx, statement); err != nil {
			return err
		}
	}
	return nil
}

// favoriteItem is one board favorite. At is the exact favorite time and
// Posted the post's upload time, both in Unix milliseconds and 0 when unknown.
type favoriteItem struct {
	ID     int64 `json:"id"`
	At     int64 `json:"at,omitempty"`
	Posted int64 `json:"posted,omitempty"`
}

type storedFavorite struct {
	PostID             int64
	FavoritedAt        *time.Time
	FavoritedPrecision int
}

type plannedFavorite struct {
	postID    int64
	at        time.Time
	precision int
	insert    bool // false updates an existing row
}

// planFavoriteTimes assigns times to items listed oldest first. floor is the
// time of the favorite just before the first item, and syncedAt the end of
// the previous sync. final marks the newest part of the board's list. It
// returns the rows to write and the floor for the next part.
func planFavoriteTimes(items []favoriteItem, existing map[int64]storedFavorite, floor, syncedAt time.Time, final bool) ([]plannedFavorite, time.Time) {
	// Items after the newest favorite Tanaka already had were added since the
	// last sync. Only the final part can hold the board's newest favorite.
	boostFrom := len(items)
	if final && !syncedAt.IsZero() {
		for index := len(items) - 1; index >= 0; index-- {
			if _, found := existing[items[index].ID]; found {
				boostFrom = index + 1
				break
			}
		}
	}
	var plan []plannedFavorite
	for index, item := range items {
		if item.ID < 1 || item.ID > 9007199254740991 {
			continue
		}
		next := floor.Add(time.Millisecond)
		at, precision := next, precisionEstimated
		switch {
		case item.At > 0:
			at, precision = time.UnixMilli(item.At), precisionExact
		case item.Posted > 0:
			at = time.UnixMilli(item.Posted)
		case floor.IsZero():
			at, precision = time.Time{}, precisionUnknown
		}
		if precision == precisionEstimated && index >= boostFrom && at.Before(syncedAt) {
			at = syncedAt
		}
		if !floor.IsZero() && at.Before(next) {
			// The board's order wins over a time that contradicts it.
			at, precision = next, min(precision, precisionEstimated)
		}
		stored, found := existing[item.ID]
		if found && (stored.FavoritedPrecision >= precision || precision == precisionUnknown) {
			if stored.FavoritedPrecision > precisionUnknown && stored.FavoritedAt != nil && stored.FavoritedAt.After(floor) {
				floor = *stored.FavoritedAt
			}
			continue
		}
		if precision == precisionUnknown {
			// Nothing places it yet. It goes to the end of the list.
			plan = append(plan, plannedFavorite{postID: item.ID, insert: true})
			continue
		}
		plan = append(plan, plannedFavorite{postID: item.ID, at: at, precision: precision, insert: !found})
		floor = at
	}
	return plan, floor
}

// importBoardFavorites copies one part of the board's favorites into Tanaka.
// Items are listed oldest first; Floor carries the last time from the
// previous part, and Final marks the part that holds the newest favorites.
func importBoardFavorites(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	key := r.PathValue("board")
	r.Body = http.MaxBytesReader(nil, r.Body, 256<<10)
	var input struct {
		Items []favoriteItem `json:"items"`
		Floor int64          `json:"floor"`
		Final bool           `json:"final"`
	}
	if err := r.JSONInto(&input); err != nil || len(input.Items) > favoriteImportChunk {
		return problem(http.StatusBadRequest, "Send at most 1000 favorites at a time.")
	}
	connection, err := db.SelectOne[struct{ FavoritesSyncedAt *time.Time }](r.Context(),
		"select favorites_synced_at from board_connections where user_id = ? and board = ?", user.ID, key)
	syncedAt := connection.FavoritesSyncedAt
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Connect an account on this board first.")
	}
	if err != nil {
		return profileBoardProblem()
	}
	imported := 0
	var floor time.Time
	if input.Floor > 0 {
		floor = time.UnixMilli(input.Floor)
	}
	err = db.Transaction(r.Context(), func(ctx context.Context) error {
		rows, err := db.Select[storedFavorite](ctx, `select post_id, favorited_at, favorited_precision
			from profile_favorites where user_id = ? and board = ?`, user.ID, key)
		if err != nil {
			return err
		}
		existing := make(map[int64]storedFavorite, len(rows))
		for _, row := range rows {
			existing[row.PostID] = row
		}
		var since time.Time
		if syncedAt != nil {
			since = *syncedAt
		}
		var plan []plannedFavorite
		plan, floor = planFavoriteTimes(input.Items, existing, floor, since, input.Final)
		for _, row := range plan {
			var at any
			if !row.at.IsZero() {
				at = row.at
			}
			if !row.insert {
				_, err = db.Exec(ctx, `update profile_favorites set favorited_at = ?, favorited_precision = ?
					where user_id = ? and board = ? and post_id = ?`, at, row.precision, user.ID, key, row.postID)
			} else {
				res, execErr := db.Exec(ctx, `insert into profile_favorites (user_id, board, post_id, favorited_at, favorited_precision)
					values (?, ?, ?, ?, ?) on conflict (user_id, board, post_id) do nothing`, user.ID, key, row.postID, at, row.precision)
				err = execErr
				if err == nil {
					if n, _ := res.RowsAffected(); n > 0 {
						imported++
						err = enqueuePersonalWebhooks(ctx, user.ID, webhookEnqueueEvent{
							Event:     "favorite.added",
							Origin:    "sync",
							ActorID:   user.ID,
							ActorName: user.Name,
							Board:     key,
							PostID:    row.postID,
						})
					}
				}
			}
			if err != nil {
				return err
			}
		}
		if input.Final {
			_, err = db.Exec(ctx, "update board_connections set favorites_synced_at = now() where user_id = ? and board = ?", user.ID, key)
		}
		return err
	})
	if err != nil {
		return profileBoardProblem()
	}
	result := map[string]int64{"imported": int64(imported)}
	if !floor.IsZero() {
		result["floor"] = floor.UnixMilli()
	}
	return web.JSON(result)
}

// readMoebooruFavorites lists up to five pages of a Moebooru account's
// favorites from page on, newest first, for the browser to import.
func readMoebooruFavorites(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	key := r.PathValue("board")
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		Secret string `json:"secret"`
		Page   int    `json:"page"`
		Pages  int    `json:"pages"`
	}
	if err := r.JSONInto(&input); err != nil || input.Page < 1 || input.Pages < 1 || input.Pages > moebooruReadPages {
		return problem(http.StatusBadRequest, "Choose which favorites to read.")
	}
	if !validSecret(input.Secret) {
		return problem(http.StatusBadRequest, "Unlock your board accounts first.")
	}
	account, _, err := moebooruAccount(r.Context(), user.ID, key, input.Secret)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Connect an account on this board first.")
	}
	if err != nil || account.board.Family != "moebooru" {
		return profileBoardProblem()
	}
	items, posts, more, err := account.favorites(r.Context(), input.Page, input.Pages)
	if err != nil {
		return boardAccountProblem(err, key)
	}
	next := 0
	if more {
		next = input.Page + input.Pages
	}
	return web.JSON(map[string]any{"items": items, "posts": posts, "next": next})
}

// favorites lists pages of the account's favorite (score 3) posts from page
// on, newest vote first, and reports whether more pages follow.
func (a boardAccount) favorites(ctx context.Context, page, pages int) ([]favoriteItem, []postTagsInput, bool, error) {
	items := []favoriteItem{}
	posts := []postTagsInput{}
	for last := page + pages; page < last; page++ {
		body, err := a.call(ctx, boardCall{path: "/post.json", query: url.Values{
			"tags": {"vote:3:" + a.username + " order:vote"}, "limit": {strconv.Itoa(moebooruFavoritePage)}, "page": {strconv.Itoa(page)},
		}})
		if err != nil {
			return nil, nil, false, err
		}
		var rows []struct {
			ID        int64  `json:"id"`
			CreatedAt int64  `json:"created_at"`
			Tags      string `json:"tags"`
			Rating    string `json:"rating"`
		}
		if json.Unmarshal(body, &rows) != nil {
			return nil, nil, false, errors.New("the board did not return favorites")
		}
		for _, row := range rows {
			if row.ID > 0 {
				items = append(items, favoriteItem{ID: row.ID, Posted: row.CreatedAt * 1000})
				// The page already holds each post's tags, so the browser can
				// store them for favorites search without reading the posts again.
				rating := map[string]string{"s": "gs", "q": "q", "e": "e"}[row.Rating]
				posts = append(posts, postTagsInput{Board: a.board.Key, PostID: row.ID, Rating: rating, Tags: row.Tags, Posted: row.CreatedAt * 1000})
			}
		}
		if len(rows) < moebooruFavoritePage {
			return items, posts, false, nil
		}
	}
	return items, posts, true, nil
}
