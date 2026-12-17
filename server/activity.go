package main

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/routing"
	"go.laravel.com/schema"
	"go.laravel.com/web"
)

type activityItem struct {
	Kind   string `json:"kind"`
	Board  string `json:"board"`
	Tags   string `json:"tags,omitempty"`
	Sort   string `json:"sort,omitempty"`
	Width  int    `json:"width,omitempty"`
	Height int    `json:"height,omitempty"`
	Rating string `json:"rating,omitempty"`
	PostID int64  `json:"postId,omitempty"`
}

type activityRow struct {
	ID       int64
	Payload  string
	SeenAt   *time.Time
	PinnedAt *time.Time
}

type activityEntry struct {
	ID int64 `json:"id"`
	activityItem
	SeenAt   *time.Time `json:"seenAt,omitempty"`
	PinnedAt *time.Time `json:"pinnedAt,omitempty"`
}

func createActivity(ctx context.Context) error {
	return schema.Create(ctx, "gallery_activity", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("user_id").Constrained().CascadeOnDelete()
		table.String("kind")
		table.Text("payload")
		table.Timestamp("seen_at").Nullable()
		table.Timestamp("pinned_at").Nullable()
		table.Unique("user_id", "payload")
		table.Index("user_id", "kind", "seen_at")
		table.Index("user_id", "pinned_at")
	})
}

func registerActivityRoutes(route *routing.Router) {
	activity := route.Prefix("/tanaka-api/activity").JSON()
	activity.Get("", listActivity)
	activity.Post("", recordActivity)
	activity.Put("/pin", pinSearch)
	activity.Post("/remove", removeActivity)
	activity.Post("/undo", undoActivity)
}

func listActivity(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	result := make(map[string][]activityEntry)
	for _, group := range []struct {
		name string
		sql  string
	}{
		{"searches", "kind = 'search' and seen_at is not null order by seen_at desc, id desc limit 50"},
		{"posts", "kind = 'post' and seen_at is not null order by seen_at desc, id desc limit 50"},
		{"pinned", "pinned_at is not null order by pinned_at desc, id desc"},
	} {
		rows, err := db.Select[activityRow](r.Context(), "select id, payload, seen_at, pinned_at from gallery_activity where user_id = ? and "+group.sql, user.ID)
		if err != nil {
			return activityProblem()
		}
		entries := make([]activityEntry, 0, len(rows))
		for _, row := range rows {
			entry := activityEntry{ID: row.ID, SeenAt: row.SeenAt, PinnedAt: row.PinnedAt}
			if err := json.Unmarshal([]byte(row.Payload), &entry.activityItem); err != nil {
				return activityProblem()
			}
			entries = append(entries, entry)
		}
		result[group.name] = entries
	}
	return web.JSON(result)
}

func decodeActivity(r *web.Request) (activityItem, *bool, bool) {
	item, pinned, _, valid := decodeActivityInput(r)
	return item, pinned, valid
}

// decodeActivityInput also reads `replace`: the search a tab is still tuning,
// which the new search takes the place of.
func decodeActivityInput(r *web.Request) (activityItem, *bool, int64, bool) {
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		activityItem
		Pinned  *bool `json:"pinned"`
		Replace int64 `json:"replace"`
	}
	if r.JSONInto(&input) != nil || !activityBoardName(input.Board) {
		return activityItem{}, nil, 0, false
	}
	item, valid := checkActivity(input.activityItem)
	if item.Kind != "search" {
		input.Replace = 0
	}
	return item, input.Pinned, input.Replace, valid
}

func checkActivity(item activityItem) (activityItem, bool) {
	switch item.Kind {
	case "post":
		return activityItem{Kind: item.Kind, Board: item.Board, PostID: item.PostID},
			item.Board != "all" && item.PostID > 0 && item.PostID <= 9007199254740991
	case "search":
		item.Tags = strings.Join(strings.Fields(item.Tags), " ")
		item.PostID = 0
		if item.Sort == "newest" {
			item.Sort = ""
		}
		switch item.Sort {
		case "", "oldest", "score", "favorites":
		default:
			return activityItem{}, false
		}
		rating, ratingValid := canonicalRating(item.Rating)
		item.Rating = rating
		valid := ratingValid && len(item.Tags) <= 1024 && !strings.ContainsRune(item.Tags, 0) &&
			item.Width >= 0 && item.Width <= 9007199254740991 && item.Height >= 0 && item.Height <= 9007199254740991
		return item, valid
	}
	return activityItem{}, false
}

var ratingOrder = []string{"safe", "sensitive", "questionable", "explicit"}

// canonicalRating orders a comma-separated rating filter. An empty filter
// means the reader's default ratings, so every rating is kept as a list;
// records from before stored it empty and now read as the default.
func canonicalRating(value string) (string, bool) {
	if value == "" {
		return "", true
	}
	requested := strings.Split(value, ",")
	allowed := make([]string, 0, len(ratingOrder))
	for _, rating := range ratingOrder {
		for _, candidate := range requested {
			if candidate == rating {
				allowed = append(allowed, rating)
				break
			}
		}
	}
	if len(allowed) != len(requested) {
		return "", false
	}
	return strings.Join(allowed, ","), true
}

// activityBoardName accepts a board key or "all" for searches across boards.
func activityBoardName(board string) bool {
	return board == "all" || validBoardKey(board)
}

func recordActivity(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	item, _, replace, valid := decodeActivityInput(r)
	if !valid {
		return problem(http.StatusBadRequest, "Choose a search or post to save.")
	}
	payload, _ := json.Marshal(item)
	// A search the tab is still tuning becomes the new one in place, unless it
	// was pinned meanwhile or the new search is already in the history: then
	// the draft goes and the existing record comes to the top.
	if replace > 0 {
		moved, err := db.Select[struct{ ID int64 }](r.Context(), `
			update gallery_activity set payload = ?, seen_at = now()
			where id = ? and user_id = ? and kind = 'search' and pinned_at is null and seen_at is not null
			and not exists (select 1 from gallery_activity other where other.user_id = ? and other.payload = ? and other.id <> ?)
			returning id
		`, string(payload), replace, user.ID, user.ID, string(payload), replace)
		if err != nil {
			return activityProblem()
		}
		if len(moved) == 1 {
			return web.JSON(map[string]any{"saved": true, "id": moved[0].ID, "draft": true})
		}
		if _, err := db.Exec(r.Context(), `
			delete from gallery_activity
			where id = ? and user_id = ? and kind = 'search' and pinned_at is null
			and exists (select 1 from gallery_activity other where other.user_id = ? and other.payload = ? and other.id <> ?)
		`, replace, user.ID, user.ID, string(payload), replace); err != nil {
			return activityProblem()
		}
	}
	// A new record is the tab's draft; a visit to a known search only moves it up.
	saved, err := db.SelectOne[struct {
		ID      int64
		Created bool
	}](r.Context(), `
		insert into gallery_activity (user_id, kind, payload, seen_at) values (?, ?, ?, now())
		on conflict (user_id, payload) do update set seen_at = greatest(gallery_activity.seen_at, excluded.seen_at)
		returning id, (xmax = 0) as created
	`, user.ID, item.Kind, string(payload))
	if err != nil {
		return activityProblem()
	}
	return web.JSON(map[string]any{"saved": true, "id": saved.ID, "draft": item.Kind == "search" && saved.Created})
}

func pinSearch(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	item, pinned, valid := decodeActivity(r)
	if !valid || pinned == nil || item.Kind != "search" {
		return problem(http.StatusBadRequest, "Choose a search to pin or unpin.")
	}
	payload, _ := json.Marshal(item)
	var err error
	if *pinned {
		_, err = db.Exec(r.Context(), `
			insert into gallery_activity (user_id, kind, payload, pinned_at) values (?, ?, ?, now())
			on conflict (user_id, payload) do update set pinned_at = coalesce(gallery_activity.pinned_at, excluded.pinned_at)
		`, user.ID, item.Kind, string(payload))
	} else {
		_, err = db.Exec(r.Context(), "update gallery_activity set pinned_at = null where user_id = ? and payload = ?", user.ID, string(payload))
	}
	if err != nil {
		return activityProblem()
	}
	return web.JSON(map[string]bool{"pinned": *pinned})
}

func activityProblem() *web.Response {
	return problem(http.StatusInternalServerError, "Could not load or update your activity.")
}

// Keep one short-lived undo per account in this process. No history payloads
// go into cookies, client storage or a persistent trash table.
type removedHistory struct {
	token string
	rows  string
}

var historyUndo sync.Map

func removeActivity(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		IDs   []int64 `json:"ids"`
		Clear string  `json:"clear"`
	}
	if r.JSONInto(&input) != nil {
		return problem(http.StatusBadRequest, "Choose history to remove.")
	}
	selection := input.Clear == "" && len(input.IDs) > 0 && len(input.IDs) <= 100
	clearKind := (input.Clear == "search" || input.Clear == "post") && len(input.IDs) == 0
	if !selection && !clearKind {
		return problem(http.StatusBadRequest, "Choose history to remove.")
	}
	ids, _ := json.Marshal(input.IDs)
	where := "id in (select jsonb_array_elements_text(?::jsonb)::bigint)"
	arg := string(ids)
	if input.Clear != "" {
		where = "kind = ?"
		arg = input.Clear
	}
	// The locked snapshot gives Undo the exact old order, including ties.
	result, err := db.SelectOne[struct {
		Rows  string
		Total int
	}](r.Context(), `
 with selected as (
   select id,kind,payload,seen_at,pinned_at from gallery_activity
   where user_id = ? and seen_at is not null and `+where+` order by id for update
 ), kept as (
   update gallery_activity set seen_at = null where user_id = ?
   and id in (select id from selected where pinned_at is not null)
 ), removed as (
   delete from gallery_activity where user_id = ?
   and id in (select id from selected where pinned_at is null)
 )
 select coalesce(json_agg(selected)::text,'[]') as rows, count(*) as total from selected
 `, user.ID, arg, user.ID, user.ID)
	if err != nil {
		return activityProblem()
	}
	if result.Total == 0 {
		return problem(http.StatusConflict, "History already changed. Refresh Recents.")
	}
	id := user.ID
	undo := &removedHistory{randomToken(), result.Rows}
	historyUndo.Store(id, undo)
	token := undo.token
	time.AfterFunc(30*time.Second, func() {
		if current, ok := historyUndo.Load(id); ok && current.(*removedHistory).token == token {
			historyUndo.CompareAndDelete(id, current)
		}
	})
	return web.JSON(map[string]any{"token": undo.token, "count": result.Total}).WithHeader("Cache-Control", "no-store")
}

func undoActivity(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 1024)
	var input struct {
		Token string `json:"token"`
	}
	value, _ := historyUndo.Load(user.ID)
	undo, _ := value.(*removedHistory)
	if r.JSONInto(&input) != nil || undo == nil || input.Token != undo.token || !historyUndo.CompareAndDelete(user.ID, undo) {
		return problem(http.StatusConflict, "This removal can no longer be undone.")
	}
	// Never overwrite a newer visit or change a pin made since removal.
	_, err := db.Exec(r.Context(), `
 insert into gallery_activity (id,user_id,kind,payload,seen_at)
 select id,?,kind,payload,seen_at from json_populate_recordset(null::gallery_activity,?::json)
 on conflict (user_id,payload) do update set seen_at=greatest(gallery_activity.seen_at,excluded.seen_at)
 `, user.ID, undo.rows)
	if err != nil {
		return activityProblem()
	}
	return web.JSON(map[string]bool{"restored": true})
}
