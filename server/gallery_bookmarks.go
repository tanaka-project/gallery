package main

import (
	"context"
	"encoding/json"
	"net/http"
	"regexp"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/web"
)

func createGalleryBookmarks(ctx context.Context) error {
	_, err := db.Exec(ctx, `create table gallery_bookmarks (
 user_id bigint not null references users(id) on delete cascade,
 mark_key uuid not null, search_key text not null, payload jsonb not null,
 created_at timestamptz not null default now(), primary key(user_id,mark_key));
 create index if not exists gallery_bookmarks_search on gallery_bookmarks(user_id,search_key)`)
	return err
}

type galleryBookmark struct {
	Key    string  `json:"key"`
	Board  string  `json:"board"`
	ID     int64   `json:"id"`
	Page   int     `json:"page"`
	Offset float64 `json:"offset"`
	Within float64 `json:"within"`
	Time   *int64  `json:"time"`
}

var bookmarkKey = regexp.MustCompile(`^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$`)

func (b galleryBookmark) valid() bool {
	return bookmarkKey.MatchString(b.Key) && validBoardKey(b.Board) &&
		b.ID > 0 && b.ID <= 9007199254740991 && b.Page > 0 && b.Page <= 10000000 &&
		b.Within >= 0 && b.Within <= 1 && b.Offset >= -1000000 && b.Offset <= 1000000 &&
		(b.Time == nil || (*b.Time >= 0 && *b.Time <= 8640000000000000))
}

// Use a request body even for lookup to keep search terms out of access logs.
// Each edit touches one mark, never another tab's entire list.
func galleryBookmarks(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	var input struct {
		Owner int64           `json:"owner"`
		Query string          `json:"query"`
		Mark  galleryBookmark `json:"mark"`
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 32768)
	var query []json.RawMessage
	if r.JSONInto(&input) != nil || len(input.Query) > 16384 || json.Unmarshal([]byte(input.Query), &query) != nil || len(query) != 4 {
		return problem(400, "Invalid gallery search.")
	}
	if input.Owner != user.ID {
		return problem(409, "Your account changed. Reload the gallery.")
	}
	ctx := r.Context()
	var err error
	switch r.Method {
	case http.MethodPut:
		if !input.Mark.valid() {
			return problem(400, "Invalid bookmark.")
		}
		payload, _ := json.Marshal(input.Mark)
		_, err = db.Exec(ctx, `insert into gallery_bookmarks(user_id,mark_key,search_key,payload)
  values(?,?,?,?::jsonb) on conflict(user_id,mark_key) do nothing`, user.ID, input.Mark.Key, input.Query, string(payload))
	case http.MethodDelete:
		if !bookmarkKey.MatchString(input.Mark.Key) {
			return problem(400, "Invalid bookmark.")
		}
		_, err = db.Exec(ctx, `delete from gallery_bookmarks where user_id=? and search_key=? and mark_key=?`, user.ID, input.Query, input.Mark.Key)
	}
	if err != nil {
		return activityProblem()
	}
	rows, err := db.Select[struct{ Payload string }](ctx, `select payload::text as payload from gallery_bookmarks where user_id=? and search_key=? order by created_at,mark_key`, user.ID, input.Query)
	if err != nil {
		return activityProblem()
	}
	marks := make([]json.RawMessage, 0, len(rows))
	for _, row := range rows {
		marks = append(marks, json.RawMessage(row.Payload))
	}
	return web.JSON(map[string]any{"marks": marks}).WithHeader("Cache-Control", "private, no-store")
}
