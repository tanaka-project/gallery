package main

import (
	"context"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/middleware"
	"go.laravel.com/routing"
	"go.laravel.com/web"
)

// Favorites and albums store only a board and a post ID. To search them by
// tag, Tanaka keeps each user's own copy of the tags of the posts they saved
// (profile_post_tags). The browser reads posts from the boards anyway, and
// sends their tags here. The copy belongs to the user who sent it, so one
// account's tags never change another account's results.
//
// Tags are matched by exact name across boards. Boards that name the same
// thing differently are not mapped to each other.
//
// Ratings are stored as the board gave them: g, s, q or e, and gs for a
// Moebooru "s", which covers both General and Sensitive, as in board search.

const (
	// One request stores at most this many posts.
	postTagsChunk = 100
	// A post with more tags than this is cut short; boards rarely go past 150.
	postTagsLimit = 1000
	postTagLength = 200
	// A favorite or an album item sent with one post's tags is at most this large.
	postTagsBody = 256 << 10
	// A search names at most this many tags.
	favoriteSearchTerms = 40
	// Each facet category lists at most this many tags.
	favoriteFacetLimit = 12
	// Suggestions for the tag field.
	favoriteSuggestLimit = 20
	// One request for favorites that still need tags lists at most this many.
	unindexedLimit = 500
)

var postRatings = []string{"g", "s", "q", "e", "gs"}

// ratingCodes maps the ratings a search allows to the stored codes.
var ratingCodes = map[string][]string{
	"safe":         {"g", "gs"},
	"sensitive":    {"s", "gs"},
	"questionable": {"q"},
	"explicit":     {"e"},
}

func createPostTags(ctx context.Context) error {
	// Every search is scoped to one user and joins their favorites or album
	// items on (user_id, board, post_id), so the unique index serves it and
	// no index on the tags themselves is needed.
	_, err := db.Exec(ctx, `create table profile_post_tags (
		id bigserial primary key,
		user_id bigint not null references users (id) on delete cascade,
		board varchar(255) not null,
		post_id bigint not null,
		rating varchar(2),
		tags text[] not null default '{}',
		artists text[] not null default '{}',
		characters text[] not null default '{}',
		copyrights text[] not null default '{}',
		posted_at timestamp(3) with time zone,
		indexed_at timestamp(3) with time zone not null default now(),
		unique (user_id, board, post_id)
	)`)
	return err
}

// Danbooru's meta tags (highres, commentary_request) describe the file, not
// the picture, so the common tags leave them out. They still match a search.
func addPostTagMetas(ctx context.Context) error {
	_, err := db.Exec(ctx, "alter table profile_post_tags add column metas text[] not null default '{}'")
	return err
}

func registerFavoriteSearchRoutes(route *routing.Router) {
	profile := route.Prefix("/tanaka-api/profile").JSON()
	profile.Get("/favorites/search", searchProfileFavorites)
	profile.Get("/favorites/tags", suggestFavoriteTags)
	profile.Get("/favorites/unindexed", listUnindexedFavorites)
	// Every post is an object of up to eight members, and the framework counts
	// each member against its field limit. Tags travel as one string each.
	profile.Middleware(middleware.ThrottlePerMinute(300).WithBucket("post-tags")).Put("/post-tags", storePostTags).Limits(web.Limits{Fields: 10*postTagsChunk + 16})
}

// postTagsInput is one post's tags. Tags, artists, characters and copyrights
// are space-separated names, as boards write them.
type postTagsInput struct {
	Board      string `json:"board"`
	PostID     int64  `json:"postId"`
	Rating     string `json:"rating"`
	Tags       string `json:"tags"`
	Artists    string `json:"artists"`
	Characters string `json:"characters"`
	Copyrights string `json:"copyrights"`
	Metas      string `json:"metas"`
	Posted     int64  `json:"posted"`
}

// splitTags reads space-separated tag names, lower-cased, without duplicates
// or names Tanaka would not store, in the given order.
func splitTags(value string) []string {
	fields := strings.Fields(strings.ToLower(value))
	seen := make(map[string]bool, len(fields))
	tags := make([]string, 0, len(fields))
	for _, tag := range fields {
		if seen[tag] || len(tag) > postTagLength || !utf8.ValidString(tag) || strings.ContainsRune(tag, 0) {
			continue
		}
		seen[tag] = true
		tags = append(tags, tag)
		if len(tags) == postTagsLimit {
			break
		}
	}
	return tags
}

// pgArray writes names as a Postgres array literal. Every element is quoted,
// so commas, braces and quotes inside a tag stay part of it.
func pgArray(values []string) string {
	var out strings.Builder
	out.WriteByte('{')
	for index, value := range values {
		if index > 0 {
			out.WriteByte(',')
		}
		out.WriteByte('"')
		out.WriteString(strings.NewReplacer(`\`, `\\`, `"`, `\"`).Replace(value))
		out.WriteByte('"')
	}
	out.WriteByte('}')
	return out.String()
}

// storePostTags saves the tags of posts the user keeps as favorites or in an
// album. Posts they keep in neither are skipped, so the copy never grows past
// what they saved.
func storePostTags(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 1<<20)
	var input struct {
		Posts []postTagsInput `json:"posts"`
	}
	if err := r.JSONInto(&input); err != nil || len(input.Posts) > postTagsChunk {
		return problem(http.StatusBadRequest, "Send the tags of at most 100 posts at a time.")
	}
	stored := 0
	err := db.Transaction(r.Context(), func(ctx context.Context) error {
		for _, post := range input.Posts {
			saved, err := savePostTags(ctx, user.ID, post)
			if err != nil {
				return err
			}
			if saved {
				stored++
			}
		}
		return nil
	})
	if err != nil {
		return profileBoardProblem()
	}
	return web.JSON(map[string]int{"stored": stored})
}

// savePostTags saves one post's tags when the user keeps the post as a
// favorite or in an album, and reports whether it did.
func savePostTags(ctx context.Context, userID int64, post postTagsInput) (bool, error) {
	if !validBoardKey(post.Board) || post.PostID < 1 || post.PostID > 9007199254740991 {
		return false, nil
	}
	var rating any
	if slices.Contains(postRatings, post.Rating) {
		rating = post.Rating
	}
	var posted any
	if post.Posted > 0 {
		posted = time.UnixMilli(post.Posted)
	}
	result, err := db.Exec(ctx, `
		insert into profile_post_tags (user_id, board, post_id, rating, tags, artists, characters, copyrights, metas, posted_at, indexed_at)
		select ?, ?, ?, ?, ?::text[], ?::text[], ?::text[], ?::text[], ?::text[], ?, now()
		where exists (select 1 from profile_favorites where user_id = ? and board = ? and post_id = ?)
			or exists (select 1 from album_items i join albums a on a.id = i.album_id
				where i.board = ? and i.post_id = ?
					and (a.user_id = ? or exists (select 1 from album_members m where m.album_id = a.id and m.user_id = ?)))
		on conflict (user_id, board, post_id) do update set rating = excluded.rating, tags = excluded.tags,
			artists = excluded.artists, characters = excluded.characters, copyrights = excluded.copyrights, metas = excluded.metas,
			posted_at = coalesce(excluded.posted_at, profile_post_tags.posted_at), indexed_at = excluded.indexed_at
	`, userID, post.Board, post.PostID, rating, pgArray(splitTags(post.Tags)),
		pgArray(splitTags(post.Artists)), pgArray(splitTags(post.Characters)), pgArray(splitTags(post.Copyrights)),
		pgArray(splitTags(post.Metas)), posted,
		userID, post.Board, post.PostID, post.Board, post.PostID, userID, userID)
	if err != nil {
		return false, err
	}
	count, _ := result.RowsAffected()
	return count > 0, nil
}

// favoriteQuery is a parsed favorites search.
type favoriteQuery struct {
	include, exclude []string
	// Names ending in * match every tag that starts with the rest.
	includePrefix, excludePrefix []string
	ratings                      []string
	boards                       []string
	sort                         string
}

func (q favoriteQuery) tagged() bool {
	return len(q.include)+len(q.exclude)+len(q.includePrefix)+len(q.excludePrefix) > 0 || len(q.ratings) > 0
}

type queryProblem string

func (p queryProblem) Error() string { return string(p) }

// parseFavoriteQuery reads tags, rating, board and sort from a request.
// tags is a board-style search: "tag", "-tag", "tag*" and "rating:x".
func parseFavoriteQuery(r *web.Request) (favoriteQuery, error) {
	query := favoriteQuery{sort: "newest"}
	terms := strings.Fields(strings.ToLower(r.URL.Query().Get("tags")))
	if len(terms) > favoriteSearchTerms {
		return query, queryProblem("Search with at most 40 tags.")
	}
	ratings := map[string]bool{}
	for _, value := range strings.Split(r.URL.Query().Get("rating"), ",") {
		if _, known := ratingCodes[value]; known {
			ratings[value] = true
		}
	}
	for _, term := range terms {
		excluded := strings.HasPrefix(term, "-")
		name := strings.TrimPrefix(term, "-")
		if name == "" || len(name) > postTagLength {
			continue
		}
		if metatag, value, found := strings.Cut(name, ":"); found && metatag == "rating" {
			// rating:s means Sensitive on Danbooru; rating:safe and rating:general
			// both mean General.
			named := map[string]string{"g": "safe", "general": "safe", "safe": "safe", "s": "sensitive", "sensitive": "sensitive",
				"q": "questionable", "questionable": "questionable", "e": "explicit", "explicit": "explicit"}[value]
			if named == "" {
				return query, queryProblem("Tanaka doesn't know the rating " + value + ".")
			}
			if excluded {
				if len(ratings) == 0 {
					for all := range ratingCodes {
						ratings[all] = true
					}
				}
				delete(ratings, named)
			} else {
				ratings = map[string]bool{named: true}
			}
			continue
		} else if found && isBoardMetatag(metatag) {
			// Other names with a colon, such as re:zero, are tags.
			return query, queryProblem("Favorites can't be searched by " + metatag + ": yet.")
		}
		prefix := strings.HasSuffix(name, "*")
		name = strings.TrimSuffix(name, "*")
		if name == "" || strings.Contains(name, "*") {
			return query, queryProblem("Use * only at the end of a tag.")
		}
		switch {
		case prefix && excluded:
			query.excludePrefix = append(query.excludePrefix, name)
		case prefix:
			query.includePrefix = append(query.includePrefix, name)
		case excluded:
			query.exclude = append(query.exclude, name)
		default:
			query.include = append(query.include, name)
		}
	}
	if len(ratings) > 0 && len(ratings) < len(ratingCodes) {
		for name := range ratings {
			query.ratings = append(query.ratings, ratingCodes[name]...)
		}
		slices.Sort(query.ratings)
		query.ratings = slices.Compact(query.ratings)
	}
	for _, key := range strings.Split(r.URL.Query().Get("board"), ",") {
		if validBoardKey(key) && !slices.Contains(query.boards, key) {
			query.boards = append(query.boards, key)
		}
	}
	switch sort := r.URL.Query().Get("sort"); sort {
	case "", "newest":
	case "oldest", "posted":
		query.sort = sort
	default:
		return query, queryProblem("Favorites sort newest, oldest or by post date.")
	}
	return query, nil
}

func isBoardMetatag(name string) bool {
	switch name {
	case "order", "score", "favcount", "fav", "ordfav", "user", "id", "date", "age", "width", "height", "ratio", "mpixels",
		"filesize", "filetype", "source", "md5", "status", "pool", "ordpool", "parent", "child", "approver", "commenter",
		"comm", "noter", "upvote", "downvote", "vote", "tagcount", "gentags", "arttags", "chartags", "copytags", "metatags",
		"limit", "is", "has", "search", "favgroup", "ordfavgroup", "embedded", "duration", "commentary", "unaliased":
		return true
	}
	return false
}

// where builds the conditions on the tag copy t, with their arguments.
func (q favoriteQuery) where() (string, []any) {
	var clauses []string
	var args []any
	if len(q.include) > 0 {
		clauses = append(clauses, "t.tags @> ?::text[]")
		args = append(args, pgArray(q.include))
	}
	if len(q.exclude) > 0 {
		clauses = append(clauses, "not (t.tags && ?::text[])")
		args = append(args, pgArray(q.exclude))
	}
	for _, prefix := range q.includePrefix {
		clauses = append(clauses, "exists (select 1 from unnest(t.tags) tag where starts_with(tag, ?))")
		args = append(args, prefix)
	}
	for _, prefix := range q.excludePrefix {
		clauses = append(clauses, "not exists (select 1 from unnest(t.tags) tag where starts_with(tag, ?))")
		args = append(args, prefix)
	}
	if len(q.ratings) > 0 {
		clauses = append(clauses, "t.rating = any(?::text[])")
		args = append(args, pgArray(q.ratings))
	}
	if len(clauses) == 0 {
		return "true", nil
	}
	return strings.Join(clauses, " and "), args
}

// itemSet is the posts one search runs over: a user's favorites or one of
// their albums. Its from clause names them f, with board and post_id columns.
type itemSet struct {
	userID int64
	from   string
	where  string
	args   []any
}

func favoritesOf(userID int64) itemSet {
	return itemSet{userID: userID, from: "profile_favorites f", where: "f.user_id = ?", args: []any{userID}}
}

func albumOf(userID, albumID int64, policy ratingPolicy) itemSet {
	if !policy.restricted() {
		return itemSet{userID: userID, from: "album_items f", where: "f.album_id = ? and f.status = 'visible'", args: []any{albumID}}
	}
	return itemSet{
		userID: userID,
		from:   "album_items f",
		where:  "f.album_id = ? and f.status = 'visible' and f.rating = any(?::text[])",
		args:   []any{albumID, pgArray(policy.allowedCodes())},
	}
}

// matching is a query over the set's posts that match q, joined to the
// user's tag copy t. Without tag conditions it keeps posts with no copy yet,
// so a board filter alone still lists them.
func (q favoriteQuery) matching(set itemSet, columns string) (string, []any) {
	join := "join"
	if !q.tagged() {
		join = "left join"
	}
	where, args := q.where()
	sql := "select " + columns + " from " + set.from + " " + join + ` profile_post_tags t
		on t.user_id = ? and t.board = f.board and t.post_id = f.post_id
		where ` + set.where + " and (" + where + ")"
	all := append(append([]any{set.userID}, set.args...), args...)
	if len(q.boards) > 0 {
		sql += " and f.board = any(?::text[])"
		all = append(all, pgArray(q.boards))
	}
	return sql, all
}

type favoriteFacet struct {
	Tag   string `json:"tag"`
	Count int64  `json:"count"`
}

type boardCount struct {
	Board string `json:"board"`
	Count int64  `json:"count"`
}

type favoriteFacets struct {
	Artist    []favoriteFacet `json:"artist"`
	Copyright []favoriteFacet `json:"copyright"`
	Character []favoriteFacet `json:"character"`
	General   []favoriteFacet `json:"general"`
}

type tagCount struct {
	Tag       string
	Count     int64
	Artist    bool
	Character bool
	Copyright bool
	Meta      bool
}

// category names a tag's category, as Tanaka's tag colours do.
func (c tagCount) category() string {
	switch {
	case c.Artist:
		return "artist"
	case c.Copyright:
		return "copyright"
	case c.Character:
		return "character"
	case c.Meta:
		return "meta"
	}
	return "general"
}

// countTags counts the tags of the matching favorites. A tag counts as an
// artist, character or copyright when any matching post's board said so.
func countTags(ctx context.Context, set itemSet, q favoriteQuery, filter string, filterArgs []any, limit int) ([]tagCount, error) {
	matching, args := q.matching(set, "t.tags, t.artists, t.characters, t.copyrights, t.metas")
	sql := `select tag, count(*) as count, bool_or(tag = any(m.artists)) as artist,
			bool_or(tag = any(m.characters)) as character, bool_or(tag = any(m.copyrights)) as copyright,
			bool_or(tag = any(m.metas)) as meta
		from (` + matching + `) m, unnest(m.tags) tag
		where ` + filter + `
		group by tag order by count desc, tag limit ?`
	return db.Select[tagCount](ctx, sql, append(append(args, filterArgs...), limit)...)
}

// searchProfileFavorites lists the favorites that match a search, newest
// favorite first, with the tags most common among them by category.
func searchProfileFavorites(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	q, err := parseFavoriteQuery(r)
	if err != nil {
		return problem(http.StatusUnprocessableEntity, err.Error())
	}
	order := "f.favorited_at desc nulls last, f.id desc"
	switch q.sort {
	case "oldest":
		order = "f.favorited_at asc nulls first, f.id asc"
	case "posted":
		// Favorites without a tag copy have no post date and go last.
		order = "t.posted_at desc nulls last, f.favorited_at desc nulls last, f.id desc"
	}
	result, err := searchItems(r.Context(), favoritesOf(user.ID), q, order, true)
	if err != nil {
		return profileBoardProblem()
	}
	return web.JSON(result).WithHeader("Cache-Control", "no-store")
}

// searchItems lists the posts of a set that match a search, in order, with
// the tags most common among them by category and the boards they come
// from. Posts whose tags Tanaka has not read yet cannot match tags or
// ratings; Waiting counts them, so the page can say the results may grow.
func searchItems(ctx context.Context, set itemSet, q favoriteQuery, order string, favorites bool) (map[string]any, error) {
	columns := "f.board, f.post_id"
	if favorites {
		stamp := "f.favorited_at"
		if q.sort == "posted" {
			stamp = "t.posted_at"
		}
		columns += ", floor(extract(epoch from " + stamp + ") * 1000)::bigint as timeline_at"
	}
	sql, args := q.matching(set, columns)
	items, err := db.Select[albumItem](ctx, sql+" order by "+order, args...)
	if err != nil {
		return nil, err
	}
	if items == nil {
		items = []albumItem{}
	}
	waiting, err := db.SelectOne[struct{ Count int64 }](ctx, "select count(*) as count from "+set.from+
		" where "+set.where+` and not exists (select 1 from profile_post_tags t
			where t.user_id = ? and t.board = f.board and t.post_id = f.post_id)`, append(append([]any{}, set.args...), set.userID)...)
	if err != nil {
		return nil, err
	}
	// The tags already in the search are left out of the facets.
	named := append(append([]string{}, q.include...), q.exclude...)
	counts, err := countTags(ctx, set, q, "not (tag = any(?::text[]))", []any{pgArray(named)}, 400)
	if err != nil {
		return nil, err
	}
	facets := favoriteFacets{Artist: []favoriteFacet{}, Copyright: []favoriteFacet{}, Character: []favoriteFacet{}, General: []favoriteFacet{}}
	for _, count := range counts {
		list := map[string]*[]favoriteFacet{"artist": &facets.Artist, "copyright": &facets.Copyright,
			"character": &facets.Character, "general": &facets.General}[count.category()]
		if list != nil && len(*list) < favoriteFacetLimit {
			*list = append(*list, favoriteFacet{Tag: count.Tag, Count: count.Count})
		}
	}
	// Boards are counted without the board filter, so each can be turned on.
	everywhere := q
	everywhere.boards = nil
	boardSQL, boardArgs := everywhere.matching(set, "f.board")
	boards, err := db.Select[boardCount](ctx, "select board, count(*) as count from ("+boardSQL+") b group by board order by count desc, board", boardArgs...)
	if err != nil {
		return nil, err
	}
	if boards == nil {
		boards = []boardCount{}
	}
	return map[string]any{"items": items, "waiting": waiting.Count, "facets": facets, "boards": boards}, nil
}

// searchAlbum lists the posts of an album the user owns or belongs to that
// match a search, in the album's order.
func searchAlbum(r *web.Request) *web.Response {
	row, user, failure := albumAccess(r, roleMember)
	if failure != nil {
		return failure
	}
	q, err := parseFavoriteQuery(r)
	if err != nil {
		return problem(http.StatusUnprocessableEntity, err.Error())
	}
	result, err := searchItems(r.Context(), albumOf(user.ID, row.ID, row.policy()), q, "f.id", false)
	if err != nil {
		return albumProblem(err)
	}
	return web.JSON(result).WithHeader("Cache-Control", "no-store")
}

type favoriteSuggestion struct {
	Value    string `json:"value"`
	Category int    `json:"category"`
	Count    int64  `json:"count"`
}

// suggestFavoriteTags lists the tags in the matching favorites that contain
// what was typed, most common first, with Danbooru's category numbers.
func suggestFavoriteTags(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	return suggestTags(r, favoritesOf(user.ID), profileBoardProblem)
}

// suggestAlbumTags lists the tags in the matching posts of an album the user
// owns or belongs to, as suggestFavoriteTags does for favorites.
func suggestAlbumTags(r *web.Request) *web.Response {
	row, user, failure := albumAccess(r, roleMember)
	if failure != nil {
		return failure
	}
	return suggestTags(r, albumOf(user.ID, row.ID, row.policy()), func() *web.Response { return albumProblem(nil) })
}

func suggestTags(r *web.Request, set itemSet, failed func() *web.Response) *web.Response {
	typed := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))
	typed = strings.TrimPrefix(strings.ReplaceAll(typed, " ", "_"), "-")
	if utf8.RuneCountInString(typed) < 2 || len(typed) > postTagLength {
		return web.JSON([]favoriteSuggestion{})
	}
	q, err := parseFavoriteQuery(r)
	if err != nil {
		return problem(http.StatusUnprocessableEntity, err.Error())
	}
	pattern := "%" + strings.NewReplacer(`\`, `\\`, "%", `\%`, "_", `\_`).Replace(typed) + "%"
	// Tags that start with what was typed come before those that contain it.
	counts, err := countTags(r.Context(), set, q, "tag like ? and not (tag = any(?::text[]))",
		[]any{pattern, pgArray(append(append([]string{}, q.include...), q.exclude...))}, 200)
	if err != nil {
		return failed()
	}
	slices.SortStableFunc(counts, func(a, b tagCount) int {
		aStarts, bStarts := strings.HasPrefix(a.Tag, typed), strings.HasPrefix(b.Tag, typed)
		if aStarts != bStarts {
			if aStarts {
				return -1
			}
			return 1
		}
		return 0
	})
	numbers := map[string]int{"general": 0, "artist": 1, "copyright": 3, "character": 4, "meta": 5}
	suggestions := make([]favoriteSuggestion, 0, favoriteSuggestLimit)
	for _, count := range counts[:min(len(counts), favoriteSuggestLimit)] {
		suggestions = append(suggestions, favoriteSuggestion{Value: count.Tag, Category: numbers[count.category()], Count: count.Count})
	}
	return web.JSON(suggestions).WithHeader("Cache-Control", "no-store")
}

// listUnindexedFavorites lists saved posts whose tags Tanaka has not read
// yet, favorites first and newest first, then album posts, for the browser
// to read from their boards, and counts them, and the favorites among them.
func listUnindexedFavorites(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	limit, err := strconv.Atoi(r.URL.Query().Get("limit"))
	if err != nil || limit < 1 || limit > unindexedLimit {
		limit = unindexedLimit
	}
	items, err := db.Select[albumItem](r.Context(), `select board, post_id from (`+unindexedSQL+`) u
		order by kind, at desc nulls last, id desc limit ?`, user.ID, user.ID, user.ID, user.ID, limit)
	if err != nil {
		return profileBoardProblem()
	}
	if items == nil {
		items = []albumItem{}
	}
	waiting, err := db.SelectOne[struct{ Count, Favorites int64 }](r.Context(),
		"select count(*) as count, count(*) filter (where kind = 0) as favorites from ("+unindexedSQL+") u",
		user.ID, user.ID, user.ID, user.ID)
	if err != nil {
		return profileBoardProblem()
	}
	return web.JSON(map[string]any{"items": items, "waiting": waiting.Count, "favorites": waiting.Favorites}).WithHeader("Cache-Control", "no-store")
}

// unindexedSQL lists a user's saved posts without a tag copy, once each.
// It takes the user's ID four times.
const unindexedSQL = `select distinct on (board, post_id) board, post_id, kind, at, id from (
		select f.board, f.post_id, 0 as kind, f.favorited_at as at, f.id from profile_favorites f where f.user_id = ?
		union all
		select i.board, i.post_id, 1, null, i.id from album_items i join albums a on a.id = i.album_id
			where i.status = 'visible' and (a.user_id = ? or exists (select 1 from album_members m where m.album_id = a.id and m.user_id = ?))
	) saved
	where not exists (select 1 from profile_post_tags t where t.user_id = ? and t.board = saved.board and t.post_id = saved.post_id)
	order by board, post_id, kind`
