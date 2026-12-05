package main

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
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
	PostID int64  `json:"postId,omitempty"`
}

type activityRow struct {
	Payload  string
	SeenAt   *time.Time
	PinnedAt *time.Time
}

type activityEntry struct {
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
		rows, err := db.Select[activityRow](r.Context(), "select payload, seen_at, pinned_at from gallery_activity where user_id = ? and "+group.sql, user.ID)
		if err != nil {
			return activityProblem()
		}
		entries := make([]activityEntry, 0, len(rows))
		for _, row := range rows {
			entry := activityEntry{SeenAt: row.SeenAt, PinnedAt: row.PinnedAt}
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
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		activityItem
		Pinned *bool `json:"pinned"`
	}
	if r.JSONInto(&input) != nil || (input.Board != "safebooru" && input.Board != "testbooru") {
		return activityItem{}, nil, false
	}
	item := input.activityItem
	switch item.Kind {
	case "post":
		return activityItem{Kind: item.Kind, Board: item.Board, PostID: item.PostID}, input.Pinned, item.PostID > 0 && item.PostID <= 9007199254740991
	case "search":
		item.Tags = strings.Join(strings.Fields(item.Tags), " ")
		item.PostID = 0
		if item.Sort == "newest" {
			item.Sort = ""
		}
		switch item.Sort {
		case "", "oldest", "score", "favorites":
		default:
			return activityItem{}, nil, false
		}
		valid := len(item.Tags) <= 1024 && !strings.ContainsRune(item.Tags, 0) &&
			item.Width >= 0 && item.Width <= 9007199254740991 && item.Height >= 0 && item.Height <= 9007199254740991 &&
			(item.Tags != "" || item.Sort != "" || item.Width > 0 || item.Height > 0)
		return item, input.Pinned, valid
	}
	return activityItem{}, nil, false
}

func recordActivity(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	item, _, valid := decodeActivity(r)
	if !valid {
		return problem(http.StatusBadRequest, "Choose a search or post to save.")
	}
	payload, _ := json.Marshal(item)
	_, err := db.Exec(r.Context(), `
		insert into gallery_activity (user_id, kind, payload, seen_at) values (?, ?, ?, now())
		on conflict (user_id, payload) do update set seen_at = greatest(gallery_activity.seen_at, excluded.seen_at)
	`, user.ID, item.Kind, string(payload))
	if err != nil {
		return activityProblem()
	}
	return web.JSON(map[string]bool{"saved": true})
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
