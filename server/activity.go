package main

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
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
	InFeed   *bool
	Position *int
}

type activityEntry struct {
	ID int64 `json:"id"`
	activityItem
	SeenAt   *time.Time `json:"seenAt,omitempty"`
	PinnedAt *time.Time `json:"pinnedAt,omitempty"`
	InFeed   *bool      `json:"inFeed,omitempty"`
	Position *int       `json:"position,omitempty"`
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

// A null visit is legacy history. Its order is known but its origin isn't.
func migrateVisits(ctx context.Context) error {
	return db.Transaction(ctx, func(ctx context.Context) error {
		for _, q := range []string{
			`create table pinned_searches (id bigserial primary key, user_id bigint not null references users(id) on delete cascade,
 payload text not null, pinned_at timestamp not null, unique(user_id,payload))`,
			`insert into pinned_searches(user_id,payload,pinned_at) select user_id,payload,pinned_at from gallery_activity where pinned_at is not null order by id`,
			`delete from gallery_activity where seen_at is null`,
			`alter table gallery_activity drop constraint gallery_activity_user_id_payload_unique, drop column pinned_at,
 alter column seen_at set not null, add column visit text, add column source text not null default 'direct',
 add column sealed boolean not null default false, add unique(user_id,visit,payload)`,
			`create unique index visit_search on gallery_activity(user_id,visit) where kind='search'`,
			`create index activity_recent on gallery_activity(user_id,kind,payload,seen_at desc)`,
		} {
			if _, err := db.Exec(ctx, q); err != nil {
				return err
			}
		}
		return nil
	})
}

// Only pool names are snapshots. Resolve private albums under their owner
// and shared albums through the exact share the visitor originally opened.
func addVisitSources(ctx context.Context) error {
	_, err := db.Exec(ctx, `alter table gallery_activity
 add column source_id bigint, add column pool_title text, add column share_hash bytea`)
	return err
}

func addPinFeedAndOrder(ctx context.Context) error {
	_, err := db.Exec(ctx, `alter table pinned_searches
 add column if not exists in_feed boolean not null default true,
 add column if not exists position integer`)
	return err
}

func registerActivityRoutes(route *routing.Router) {
	activity := route.Prefix("/tanaka-api/activity").JSON()
	activity.Get("", listActivity)
	activity.Get("/timeline", timeline)
	activity.Post("", recordActivity)
	activity.Put("/pin", pinSearch)
	activity.Put("/pins/feed", updatePinFeed)
	activity.Put("/pins/order", reorderPins)
	activity.Post("/pool-reading", poolReading)
	activity.Put("/pool-reading", poolReading)
	activity.Post("/bookmarks", galleryBookmarks)
	activity.Put("/bookmarks", galleryBookmarks)
	activity.Delete("/bookmarks", galleryBookmarks)
	activity.Post("/remove", removeActivity)
	activity.Post("/undo", undoActivity)
}

func listActivity(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	result := make(map[string][]activityEntry)
	// Recents shows the latest 50 searches and the latest 100 viewed posts.
	for _, name := range []string{"searches", "posts", "pinned"} {
		kind, limit := "search", 50
		if name == "posts" {
			kind, limit = "post", 100
		}
		q := `with latest as (
 select distinct on (payload) id,payload,seen_at from gallery_activity where user_id=? and kind=?
 order by payload,seen_at desc,id desc)
 select l.id,l.payload,l.seen_at,p.pinned_at from latest l left join pinned_searches p on p.user_id=? and p.payload=l.payload
 order by l.seen_at desc,l.id desc limit ?`
		args := []any{user.ID, kind, user.ID, limit}
		if name == "pinned" {
			q = `select id,payload,pinned_at,in_feed,position from pinned_searches where user_id=? order by position asc nulls last, pinned_at desc, id desc`
			args = []any{user.ID}
		}
		rows, err := db.Select[activityRow](r.Context(), q, args...)
		if err != nil {
			return activityProblem()
		}
		entries := make([]activityEntry, 0, len(rows))
		for _, row := range rows {
			entry := activityEntry{ID: row.ID, SeenAt: row.SeenAt, PinnedAt: row.PinnedAt, InFeed: row.InFeed, Position: row.Position}
			if err := json.Unmarshal([]byte(row.Payload), &entry.activityItem); err != nil {
				return activityProblem()
			}
			entries = append(entries, entry)
		}
		result[name] = entries
	}
	return web.JSON(result).WithHeader("Cache-Control", "no-store")
}

type historyVisit struct {
	SourceID   int64           `json:"sourceId,omitempty,omitzero"`
	Title      string          `json:"title,omitempty"`
	ShareToken string          `json:"shareToken,omitempty"`
	Visit      string          `json:"visit"`
	Source     string          `json:"source"`
	At         time.Time       `json:"at"`
	Search     *activityEntry  `json:"search,omitempty"`
	Posts      []activityEntry `json:"posts"`
}

// Page whole visits independently of the two latest-N projections.
func timeline(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	raw := r.URL.Query().Get("offset")
	offset, parseErr := strconv.Atoi(raw)
	if raw != "" && (parseErr != nil || offset < 0) {
		return problem(400, "Invalid history offset.")
	}
	rows, err := db.Select[struct {
		ID                     int64
		Visit, Source, Payload string
		SourceID               int64
		Title, ShareToken      string
		SeenAt, Latest         time.Time
		PinnedAt               *time.Time
	}](r.Context(), `with recent as (
 select visit,max(seen_at) as latest from gallery_activity where user_id=? and visit is not null
 group by visit order by latest desc,visit desc limit 21 offset ?)
 select a.id,a.visit,a.source,a.payload,a.seen_at,v.latest,p.pinned_at,
 coalesce(case when a.source='pool' then a.source_id when a.source='album' then own.id end,0) as source_id,
 coalesce(own.title,shared.title,a.pool_title,'') as title, coalesce(shared.share_token,'') as share_token
 from recent v join gallery_activity a on a.user_id=? and a.visit=v.visit
 left join pinned_searches p on p.user_id=a.user_id and p.payload=a.payload
 left join albums own on a.source='album' and own.user_id=a.user_id and own.id=a.source_id
 left join albums shared on a.source='shared-album' and shared.id=a.source_id
   and sha256(convert_to(shared.share_token,'UTF8'))=a.share_hash
 order by v.latest desc,v.visit desc,a.id`, user.ID, offset, user.ID)
	if err != nil {
		return activityProblem()
	}
	visits := []historyVisit{}
	more := false
	for _, row := range rows {
		if len(visits) == 0 || visits[len(visits)-1].Visit != row.Visit {
			if len(visits) == 20 {
				more = true
				break
			}
			visits = append(visits, historyVisit{
				Visit: row.Visit, Source: row.Source, At: row.Latest, Posts: []activityEntry{},
				SourceID: row.SourceID, Title: row.Title, ShareToken: row.ShareToken,
			})
		}
		v := &visits[len(visits)-1]
		entry := activityEntry{ID: row.ID, SeenAt: &row.SeenAt, PinnedAt: row.PinnedAt}
		if json.Unmarshal([]byte(row.Payload), &entry.activityItem) != nil {
			return activityProblem()
		}
		if entry.Kind == "search" {
			v.Search = &entry
		} else {
			v.Posts = append(v.Posts, entry)
		}
	}
	return web.JSON(map[string]any{"visits": visits, "more": more}).WithHeader("Cache-Control", "no-store")
}

type activityInput struct {
	SourceID   int64         `json:"sourceId"`
	PoolTitle  string        `json:"poolTitle"`
	ShareToken string        `json:"shareToken"`
	Search     *activityItem `json:"search,omitempty"`
	activityItem
	Pinned  *bool  `json:"pinned"`
	InFeed  *bool  `json:"inFeed"`
	Replace int64  `json:"replace"`
	Visit   string `json:"visit"`
	Source  string `json:"source"`
}

func decodeActivity(r *web.Request) (activityInput, bool) {
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input activityInput
	if r.JSONInto(&input) != nil || !activityBoardName(input.Board) {
		return input, false
	}
	var valid bool
	input.activityItem, valid = checkActivity(input.activityItem)
	return input, valid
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
	input, valid := decodeActivity(r)
	if !valid {
		return problem(400, "Choose a search or post to save.")
	}
	payload, _ := json.Marshal(input.activityItem)
	type savedEntry struct {
		ID    int64
		Visit string
	}
	var saved savedEntry
	var err error
	if input.Kind == "search" {
		if input.Replace > 0 {
			rows, e := db.Select[savedEntry](r.Context(), `
 update gallery_activity a set payload=?,seen_at=now()
 where id=? and user_id=? and kind='search' and visit is not null and not sealed
 and not exists(select 1 from pinned_searches p where p.user_id=a.user_id and p.payload=a.payload)
 returning id,visit`, string(payload), input.Replace, user.ID)
			if e != nil {
				return activityProblem()
			}
			if len(rows) > 0 {
				saved = rows[0]
			}
		}
		if saved.ID == 0 {
			// Reuse the user's most recent visit if it is the exact same search
			// within the consolidation window (e.g. reload or same query in another tab).
			latest, e := db.Select[struct {
				ID      int64
				Kind    string
				Payload string
				Visit   string
				SeenAt  time.Time
			}](r.Context(), `
 select id,kind,payload,visit,seen_at from gallery_activity
 where user_id=? and visit is not null
 order by seen_at desc, id desc limit 1`, user.ID)
			if e != nil {
				return activityProblem()
			}
			if len(latest) > 0 && time.Since(latest[0].SeenAt) <= visitConsolidationWindow {
				rows, e := db.Select[savedEntry](r.Context(), `
 update gallery_activity set seen_at=now()
 where user_id=? and visit=? and kind='search' and payload=?
 returning id,visit`, user.ID, latest[0].Visit, string(payload))
				if e != nil {
					return activityProblem()
				}
				if len(rows) > 0 {
					saved = rows[0]
				}
			}
		}
		if saved.ID == 0 {
			saved, err = db.SelectOne[savedEntry](r.Context(), `
 insert into gallery_activity(user_id,kind,payload,seen_at,visit,source) values (?,'search',?,now(),?,'posts') returning id,visit`, user.ID, string(payload), randomToken())
		}
	} else {
		switch input.Source {
		case "":
			input.Source = "direct"
		case "posts", "favorites", "album", "shared-album", "pool", "recents", "direct":
		default:
			return problem(400, "Invalid history source.")
		}
		var sourceID, title, hash any
		switch input.Source {
		case "album", "pool":
			if input.SourceID > 0 && input.SourceID <= 9007199254740991 {
				sourceID = input.SourceID
			}
			if input.Source == "pool" && len(input.PoolTitle) <= 2048 && !strings.ContainsRune(input.PoolTitle, 0) {
				title = input.PoolTitle
			}
		case "shared-album":
			if len(input.ShareToken) == 26 {
				rows, e := db.Select[struct{ ID int64 }](r.Context(), "select id from albums where share_token=?", input.ShareToken)
				if e != nil {
					return activityProblem()
				}
				if len(rows) > 0 {
					sourceID = rows[0].ID
					hash = linkHash(input.ShareToken)
				}
			}
		}
		if input.Visit == "" && input.Search != nil && activityBoardName(input.Search.Board) {
			if searchItem, ok := checkActivity(*input.Search); ok && searchItem.Kind == "search" {
				searchPayload, _ := json.Marshal(searchItem)
				reused, e := reusableSearchVisit(r.Context(), user.ID, string(searchPayload))
				if e != nil {
					return activityProblem()
				}
				input.Visit = reused
			}
		}
		if input.Visit == "" {
			reused, e := reusablePostVisit(r.Context(), user.ID, input.Source, input.Board, sourceID, hash)
			if e != nil {
				return activityProblem()
			}
			input.Visit = reused
		}
		// Accept only a visit issued to this account. A removed visit cannot
		// resurrect its search or inherit another account's context.
		saved, err = db.SelectOne[savedEntry](r.Context(), `
 with origin as (
 select visit,source,source_id,pool_title,share_hash from gallery_activity where user_id=? and visit=? order by id limit 1 for update
 ), locked as (
 update gallery_activity set sealed=true where not sealed and user_id=? and kind='search' and visit=(select visit from origin)
 )
 insert into gallery_activity(user_id,kind,payload,seen_at,visit,source,source_id,pool_title,share_hash)
 select ?,'post',?,now(),coalesce(o.visit,?),coalesce(o.source,?),
 case when o.visit is null then ? else o.source_id end,
 case when o.visit is null then ? else o.pool_title end,
 case when o.visit is null then ? else o.share_hash end
 from (values(1)) dummy left join origin o on true
 on conflict(user_id,visit,payload) do update set seen_at=greatest(gallery_activity.seen_at,excluded.seen_at)
 returning id,visit`, user.ID, input.Visit, user.ID, user.ID, string(payload), randomToken(), input.Source, sourceID, title, hash)
	}
	if err != nil {
		return activityProblem()
	}
	return web.JSON(map[string]any{"saved": true, "id": saved.ID, "visit": saved.Visit, "draft": input.Kind == "search"})
}

func pinSearch(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	input, valid := decodeActivity(r)
	item, pinned := input.activityItem, input.Pinned
	if !valid || pinned == nil || item.Kind != "search" {
		return problem(http.StatusBadRequest, "Choose a search to pin or unpin.")
	}
	payload, _ := json.Marshal(item)
	var err error
	updated := false
	if *pinned {
		inFeed := true
		if input.InFeed != nil {
			inFeed = *input.InFeed
		}
		err = db.Transaction(r.Context(), func(ctx context.Context) error {
			existing, e := db.Select[struct{ ID int64 }](ctx,
				"select id from pinned_searches where user_id = ? and payload = ? limit 1",
				user.ID, string(payload))
			if e != nil || len(existing) > 0 {
				return e
			}
			replaced, e := db.Select[struct{ ID int64 }](ctx, `
				update pinned_searches set payload = ?
				where id = (
					select id from pinned_searches
					where user_id = ? and (payload::jsonb - 'rating') = (?::jsonb - 'rating')
					order by position asc nulls last, pinned_at desc, id desc
					limit 1
				)
				returning id
			`, string(payload), user.ID, string(payload))
			if e != nil {
				return e
			}
			if len(replaced) > 0 {
				updated = true
				return nil
			}
			_, e = db.Exec(ctx, `
				insert into pinned_searches (user_id, payload, pinned_at, in_feed, position)
				values (?, ?, now(), ?, (select coalesce(min(position), 1) - 1 from pinned_searches where user_id = ?))
				on conflict (user_id, payload) do nothing
			`, user.ID, string(payload), inFeed, user.ID)
			return e
		})
	} else {
		_, err = db.Exec(r.Context(), "delete from pinned_searches where user_id = ? and payload = ?", user.ID, string(payload))
	}
	if err != nil {
		return activityProblem()
	}
	return web.JSON(map[string]bool{"pinned": *pinned, "updated": updated})
}

func updatePinFeed(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 1024)
	var input struct {
		ID     int64 `json:"id"`
		InFeed *bool `json:"inFeed"`
	}
	if r.JSONInto(&input) != nil || input.ID <= 0 || input.InFeed == nil {
		return problem(http.StatusBadRequest, "Choose a pinned search to update.")
	}
	if _, err := db.Exec(r.Context(), "update pinned_searches set in_feed = ? where id = ? and user_id = ?", *input.InFeed, input.ID, user.ID); err != nil {
		return activityProblem()
	}
	return web.JSON(map[string]any{"id": input.ID, "inFeed": *input.InFeed})
}

func validPinOrderIDs(ids []int64) bool {
	if len(ids) == 0 || len(ids) > 500 {
		return false
	}
	seen := make(map[int64]struct{}, len(ids))
	for _, id := range ids {
		if id <= 0 {
			return false
		}
		if _, dup := seen[id]; dup {
			return false
		}
		seen[id] = struct{}{}
	}
	return true
}

func reorderPins(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 8192)
	var input struct {
		IDs []int64 `json:"ids"`
	}
	if r.JSONInto(&input) != nil || !validPinOrderIDs(input.IDs) {
		return problem(http.StatusBadRequest, "Provide a valid pin order.")
	}
	err := db.Transaction(r.Context(), func(ctx context.Context) error {
		for index, id := range input.IDs {
			if _, err := db.Exec(ctx, "update pinned_searches set position = ? where id = ? and user_id = ?", index, id, user.ID); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return activityProblem()
	}
	return web.JSON(map[string]bool{"ordered": true})
}

func activityProblem() *web.Response {
	return problem(http.StatusInternalServerError, "Could not load or update your activity.")
}

const visitConsolidationWindow = 30 * time.Minute

// reusableSearchVisit finds the most recent visit for the exact same search
// query within the consolidation window, so posts opened in new tabs from a
// search gallery attach to that search's visit.
func reusableSearchVisit(ctx context.Context, userID int64, payload string) (string, error) {
	rows, err := db.Select[struct{ Visit string }](ctx, `
 select visit from gallery_activity
 where user_id=? and kind='search' and payload=? and visit is not null
 and seen_at >= now() - interval '30 minutes'
 order by seen_at desc, id desc limit 1`, userID, payload)
	if err != nil || len(rows) == 0 {
		return "", err
	}
	return rows[0].Visit, nil
}

// reusablePostVisit returns the user's most recent visit token if it is within
// the consolidation window, has no search attached, and matches the incoming
// context (so new-tab direct opens and brief returns reuse the same visit).
func reusablePostVisit(ctx context.Context, userID int64, source, board string, sourceID, shareHash any) (string, error) {
	rows, err := db.Select[struct {
		Visit      string
		Source     string
		SourceID   *int64
		ShareHash  *string
		Payload    string
		SeenAt     time.Time
		HasSearch  bool
	}](ctx, `
 select a.visit, a.source, a.source_id, a.share_hash, a.payload, a.seen_at,
 exists(select 1 from gallery_activity s where s.user_id=a.user_id and s.visit=a.visit and s.kind='search') as has_search
 from gallery_activity a
 where a.user_id=? and a.visit is not null
 order by a.seen_at desc, a.id desc limit 1`, userID)
	if err != nil || len(rows) == 0 {
		return "", err
	}
	latest := rows[0]
	if latest.HasSearch || latest.Source != source || time.Since(latest.SeenAt) > visitConsolidationWindow {
		return "", nil
	}
	switch source {
	case "album", "pool":
		wantID, ok := sourceID.(int64)
		if !ok || latest.SourceID == nil || *latest.SourceID != wantID {
			return "", nil
		}
		if source == "pool" {
			var item activityItem
			if json.Unmarshal([]byte(latest.Payload), &item) != nil || item.Board != board {
				return "", nil
			}
		}
	case "shared-album":
		wantHash, ok := shareHash.(string)
		if !ok || latest.ShareHash == nil || *latest.ShareHash != wantHash {
			return "", nil
		}
	case "posts":
		var item activityItem
		if json.Unmarshal([]byte(latest.Payload), &item) != nil || item.Board != board {
			return "", nil
		}
	}
	return latest.Visit, nil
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
	// Room for a selection of every shown entry: 100 visits of 52-character
	// tokens, or the 150 searches and posts that Select all can pick.
	r.Body = http.MaxBytesReader(nil, r.Body, 16384)
	var input struct {
		Visits []string `json:"visits"`
		IDs    []int64  `json:"ids"`
		Clear  string   `json:"clear"`
	}
	if r.JSONInto(&input) != nil {
		return problem(http.StatusBadRequest, "Choose history to remove.")
	}
	selection := input.Clear == "" && len(input.IDs) > 0 && len(input.IDs) <= 150
	clearKind := (input.Clear == "search" || input.Clear == "post") && len(input.IDs) == 0
	visits := len(input.Visits) > 0
	if visits && (len(input.Visits) > 100 || len(input.IDs) > 0 || input.Clear != "") || !visits && !selection && !clearKind {
		return problem(http.StatusBadRequest, "Choose history to remove.")
	}
	ids, _ := json.Marshal(input.IDs)
	where := "payload in (select payload from gallery_activity where user_id = a.user_id and id in (select jsonb_array_elements_text(?::jsonb)::bigint))"
	arg := string(ids)
	if visits {
		for _, visit := range input.Visits {
			if visit == "" {
				return problem(http.StatusBadRequest, "Choose history to remove.")
			}
		}
		list, _ := json.Marshal(input.Visits)
		where = "visit in (select jsonb_array_elements_text(?::jsonb))"
		arg = string(list)
	} else if input.Clear != "" {
		where = "kind = ?"
		arg = input.Clear
	}
	// The locked snapshot gives Undo the exact old order, including ties.
	result, err := db.SelectOne[struct {
		Rows  string
		Total int
	}](r.Context(), `
 with selected as (
 delete from gallery_activity a where user_id=? and `+where+`
 returning id,kind,payload,seen_at,visit,source,sealed,source_id,pool_title,share_hash
 )
 select coalesce(json_agg(selected)::text,'[]') as rows, count(distinct payload) as total from selected
 `, user.ID, arg)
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
 insert into gallery_activity (id,user_id,kind,payload,seen_at,visit,source,sealed,source_id,pool_title,share_hash)
 select id,?,kind,payload,seen_at,visit,source,sealed,source_id,pool_title,share_hash from json_populate_recordset(null::gallery_activity,?::json)
 on conflict (user_id,visit,payload) do update set seen_at=greatest(gallery_activity.seen_at,excluded.seen_at)
 `, user.ID, undo.rows)
	if err != nil {
		return activityProblem()
	}
	return web.JSON(map[string]bool{"restored": true})
}
