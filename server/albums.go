package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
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
	"go.laravel.com/schema"
	"go.laravel.com/web"
)

const (
	maxAlbumMembers = 50
	maxAlbumItems   = 5000
	maxAlbumInvites = 20
)

type albumRole int

const (
	roleMember albumRole = 1
	roleOwner  albumRole = 2
)

type album struct {
	ID          int64   `json:"id"`
	Title       string  `json:"title"`
	ShareToken  *string `json:"shareToken"`
	Role        string  `json:"role"`
	OwnerID     int64   `json:"ownerId"`
	OwnerName   string  `json:"ownerName"`
	MemberCount int     `json:"memberCount"`
}

type albumItem struct {
	Board       string  `json:"board"`
	PostID      int64   `json:"postId"`
	AddedBy     *int64  `json:"addedBy,omitempty"`
	AddedByName *string `json:"addedByName,omitempty"`
	Rating      *string `json:"rating,omitempty"`
}

type publicAlbumItem struct {
	Board  string `json:"board"`
	PostID int64  `json:"postId"`
}

type albumDetail struct {
	album
	Items  []albumItem               `json:"items"`
	Boards map[string]albumBoardInfo `json:"boards,omitempty"`
}

// albumSummary lists an album with up to three of its newest items as covers.
type albumSummary struct {
	album
	Covers     []publicAlbumItem         `json:"covers"`
	CoversJSON string                    `json:"-"`
	Boards     map[string]albumBoardInfo `json:"boards,omitempty"`
}

type albumAccessRow struct {
	ID          int64
	OwnerID     int64
	OwnerName   string
	Title       string
	ShareToken  *string
	IsMember    bool
	MemberCount int
}

func (a albumAccessRow) role(userID int64) albumRole {
	if a.OwnerID == userID {
		return roleOwner
	}
	if a.IsMember {
		return roleMember
	}
	return 0
}

func (a albumAccessRow) toAlbum(userID int64) album {
	roleName := "member"
	var shareToken *string
	if a.OwnerID == userID {
		roleName = "owner"
		shareToken = a.ShareToken
	}
	return album{
		ID:          a.ID,
		Title:       a.Title,
		ShareToken:  shareToken,
		Role:        roleName,
		OwnerID:     a.OwnerID,
		OwnerName:   a.OwnerName,
		MemberCount: a.MemberCount,
	}
}

type albumMemberRow struct {
	UserID    int64     `json:"userId"`
	Name      string    `json:"name"`
	JoinedAt  time.Time `json:"joinedAt"`
	ItemCount int       `json:"itemCount"`
}

type albumInviteRow struct {
	ID        int64      `json:"id"`
	Token     string     `json:"token"`
	ExpiresAt *time.Time `json:"expiresAt"`
	MaxUses   *int       `json:"maxUses"`
	Uses      int        `json:"uses"`
	CreatedAt time.Time  `json:"createdAt"`
}

func createAlbums(ctx context.Context) error {
	err := schema.Create(ctx, "albums", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("user_id").Constrained().CascadeOnDelete()
		table.Index("user_id")
		table.String("title")
		table.String("share_token").Nullable().Unique()
	})
	if err != nil {
		return err
	}
	return schema.Create(ctx, "album_items", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("album_id").Constrained().CascadeOnDelete()
		table.String("board")
		table.BigInteger("post_id")
		table.Unique("album_id", "board", "post_id")
	})
}

func createSharedAlbums(ctx context.Context) error {
	if _, err := db.Exec(ctx, `create table album_members (
		album_id bigint not null references albums (id) on delete cascade,
		user_id bigint not null references users (id) on delete cascade,
		joined_at timestamp(3) with time zone not null default now(),
		primary key (album_id, user_id)
	)`); err != nil {
		return err
	}
	if _, err := db.Exec(ctx, `create index album_members_user_id_index on album_members (user_id)`); err != nil {
		return err
	}
	if _, err := db.Exec(ctx, `create table album_invites (
		id bigserial primary key,
		album_id bigint not null references albums (id) on delete cascade,
		token varchar(64) not null unique,
		created_by bigint references users (id) on delete set null,
		expires_at timestamp(3) with time zone,
		max_uses integer,
		uses integer not null default 0,
		revoked_at timestamp(3) with time zone,
		created_at timestamp(3) with time zone not null default now()
	)`); err != nil {
		return err
	}
	if _, err := db.Exec(ctx, `create index album_invites_album_id_index on album_invites (album_id)`); err != nil {
		return err
	}
	if _, err := db.Exec(ctx, `alter table album_items
		add column added_by bigint references users (id) on delete set null,
		add column rating varchar(2)
	`); err != nil {
		return err
	}
	if _, err := db.Exec(ctx, `update album_items i
		set added_by = a.user_id
		from albums a
		where a.id = i.album_id and i.added_by is null
	`); err != nil {
		return err
	}
	_, err := db.Exec(ctx, `update album_items i
		set rating = t.rating
		from albums a
		join profile_post_tags t on t.user_id = a.user_id
		where a.id = i.album_id and t.board = i.board and t.post_id = i.post_id
			and i.rating is null and t.rating is not null
	`)
	return err
}

func registerAlbumRoutes(route *routing.Router) {
	albums := route.Prefix("/tanaka-api/albums").JSON()
	albums.Get("", listAlbums)
	albums.Post("", createAlbum)
	albums.Get("/shared/{token}", showSharedAlbum)

	albums.Get("/{album}", showAlbum)
	albums.Patch("/{album}", updateAlbum)
	albums.Delete("/{album}", deleteAlbum)
	albums.Middleware(middleware.ThrottlePerMinute(60).WithBucket("album-item")).Post("/{album}/items", addAlbumItem)
	albums.Delete("/{album}/items", removeAlbumItem)
	albums.Get("/{album}/items/search", searchAlbum)
	albums.Get("/{album}/items/tags", suggestAlbumTags)
	albums.Put("/{album}/share", enableAlbumShare)
	albums.Delete("/{album}/share", disableAlbumShare)

	// Member and invite management sit under /access/ so 4-segment GET routes
	// do not conflict with GET /tanaka-api/albums/shared/{token}.
	albums.Get("/{album}/access/members", listAlbumMembers)
	albums.Delete("/{album}/access/members/me", leaveAlbum)
	albums.Delete("/{album}/access/members/{user}", removeAlbumMember)

	albums.Get("/{album}/access/invites", listAlbumInvites)
	albums.Post("/{album}/access/invites", createAlbumInvite)
	albums.Delete("/{album}/access/invites/{invite}", revokeAlbumInvite)

	invites := route.Prefix("/tanaka-api/album-invites").JSON()
	invites.Middleware(middleware.ThrottlePerMinute(30).WithBucket("album-invite-preview")).Get("/{token}", previewAlbumInvite)
	invites.Middleware(middleware.ThrottlePerMinute(20).WithBucket("album-invite-join")).Post("/{token}/join", joinAlbumInvite)
}

func listAlbums(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	rows, err := db.Select[albumSummary](r.Context(), `
		select a.id, a.title,
			case when a.user_id = ? then a.share_token else null end as share_token,
			case when a.user_id = ? then 'owner' else 'member' end as role,
			a.user_id as owner_id,
			u.name as owner_name,
			(select count(*) from album_members m where m.album_id = a.id) as member_count,
			coalesce((
				select json_agg(json_build_object('board', board, 'postId', post_id) order by id desc)::text
				from (select id, board, post_id from album_items where album_id = a.id order by id desc limit 3) cover
			), '[]') as covers_json
		from albums a
		join users u on u.id = a.user_id
		where a.user_id = ?
			or exists (select 1 from album_members m where m.album_id = a.id and m.user_id = ?)
		order by (a.user_id = ?) desc, a.id desc
	`, user.ID, user.ID, user.ID, user.ID, user.ID)
	if err != nil {
		return albumProblem(err)
	}
	var coverBoards []string
	for index := range rows {
		if err := json.Unmarshal([]byte(rows[index].CoversJSON), &rows[index].Covers); err != nil {
			return albumProblem(err)
		}
		for _, cover := range rows[index].Covers {
			coverBoards = append(coverBoards, cover.Board)
		}
	}
	if len(coverBoards) > 0 {
		if boards, err := lookupAlbumBoards(r.Context(), coverBoards); err == nil && len(boards) > 0 {
			for index := range rows {
				matched := make(map[string]albumBoardInfo)
				for _, cover := range rows[index].Covers {
					if info, ok := boards[cover.Board]; ok {
						matched[cover.Board] = info
					}
				}
				if len(matched) > 0 {
					rows[index].Boards = matched
				}
			}
		}
	}
	if rows == nil {
		rows = []albumSummary{}
	}
	return web.JSON(rows).WithHeader("Cache-Control", "no-store")
}

func validateAlbumTitle(raw string) (string, *web.Response) {
	title := strings.TrimSpace(raw)
	if title == "" || utf8.RuneCountInString(title) > 100 || strings.ContainsRune(title, 0) {
		return "", problem(http.StatusBadRequest, "Enter an album name of up to 100 characters.")
	}
	return title, nil
}

func createAlbum(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		Title string `json:"title"`
	}
	if err := r.JSONInto(&input); err != nil {
		return problem(http.StatusBadRequest, "Enter an album name of up to 100 characters.")
	}
	title, invalid := validateAlbumTitle(input.Title)
	if invalid != nil {
		return invalid
	}
	created, err := db.SelectOne[struct {
		ID         int64
		Title      string
		ShareToken *string
	}](r.Context(), `
		insert into albums (user_id, title) values (?, ?) returning id, title, share_token
	`, user.ID, title)
	if err != nil {
		return albumProblem(err)
	}
	return web.JSON(album{
		ID:          created.ID,
		Title:       created.Title,
		ShareToken:  created.ShareToken,
		Role:        "owner",
		OwnerID:     user.ID,
		OwnerName:   user.Name,
		MemberCount: 0,
	}).WithStatus(http.StatusCreated)
}

// albumAccess resolves an album and enforces the minimum role. Non-members
// receive 404, identical to a missing album; members attempting owner actions
// receive a permanent 403.
func albumAccess(r *web.Request, min albumRole) (albumAccessRow, *User, *web.Response) {
	user := auth.User[User](r.Context())
	if user == nil {
		return albumAccessRow{}, nil, loginRequired()
	}
	id, err := r.PathInt("album")
	if err != nil || id < 1 {
		return albumAccessRow{}, nil, albumProblem(sql.ErrNoRows)
	}
	row, err := db.SelectOne[albumAccessRow](r.Context(), `
		select a.id, a.user_id as owner_id, u.name as owner_name, a.title, a.share_token,
			exists (select 1 from album_members m where m.album_id = a.id and m.user_id = ?) as is_member,
			(select count(*) from album_members m where m.album_id = a.id) as member_count
		from albums a
		join users u on u.id = a.user_id
		where a.id = ?
	`, user.ID, id)
	if err != nil {
		return albumAccessRow{}, nil, albumProblem(err)
	}
	role := row.role(user.ID)
	if role == 0 {
		return albumAccessRow{}, nil, albumProblem(sql.ErrNoRows)
	}
	if role < min {
		return albumAccessRow{}, nil, permanentProblem(http.StatusForbidden, "Only the album's owner can do that.")
	}
	return row, user, nil
}

func albumItems(ctx context.Context, id int64) ([]albumItem, error) {
	items, err := db.Select[albumItem](ctx, `
		select i.board, i.post_id, i.added_by, u.name as added_by_name, i.rating
		from album_items i
		left join users u on u.id = i.added_by
		where i.album_id = ?
		order by i.id
	`, id)
	if items == nil {
		items = []albumItem{}
	}
	return items, err
}

func publicAlbumItems(ctx context.Context, id int64) ([]publicAlbumItem, error) {
	items, err := db.Select[publicAlbumItem](ctx, `
		select board, post_id from album_items where album_id = ? order by id
	`, id)
	if items == nil {
		items = []publicAlbumItem{}
	}
	return items, err
}

func showAlbum(r *web.Request) *web.Response {
	row, user, failure := albumAccess(r, roleMember)
	if failure != nil {
		return failure
	}
	items, err := albumItems(r.Context(), row.ID)
	if err != nil {
		return albumProblem(err)
	}
	keys := make([]string, len(items))
	for index, item := range items {
		keys[index] = item.Board
	}
	boards, err := lookupAlbumBoards(r.Context(), keys)
	if err != nil {
		return albumProblem(err)
	}
	return web.JSON(albumDetail{album: row.toAlbum(user.ID), Items: items, Boards: boards}).WithHeader("Cache-Control", "no-store")
}

func updateAlbum(r *web.Request) *web.Response {
	row, user, failure := albumAccess(r, roleOwner)
	if failure != nil {
		return failure
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		Title string `json:"title"`
	}
	if err := r.JSONInto(&input); err != nil {
		return problem(http.StatusBadRequest, "Enter an album name of up to 100 characters.")
	}
	title, invalid := validateAlbumTitle(input.Title)
	if invalid != nil {
		return invalid
	}
	if _, err := db.Exec(r.Context(), "update albums set title = ? where id = ?", title, row.ID); err != nil {
		return albumProblem(err)
	}
	row.Title = title
	return web.JSON(row.toAlbum(user.ID))
}

func deleteAlbum(r *web.Request) *web.Response {
	row, _, failure := albumAccess(r, roleOwner)
	if failure != nil {
		return failure
	}
	if _, err := db.Exec(r.Context(), "delete from albums where id = ?", row.ID); err != nil {
		return albumProblem(err)
	}
	return web.JSON(map[string]bool{"deleted": true})
}

func addAlbumItem(r *web.Request) *web.Response {
	row, user, failure := albumAccess(r, roleMember)
	if failure != nil {
		return failure
	}
	r.Body = http.MaxBytesReader(nil, r.Body, postTagsBody)
	var input struct {
		Board  string `json:"board"`
		PostID int64  `json:"postId"`
		Rating string `json:"rating"`
		// Tags sent with the item are stored with it, so search finds the post at once.
		Tags *postTagsInput `json:"tags"`
	}
	if err := r.JSONInto(&input); err != nil || input.PostID < 1 || input.PostID > 9007199254740991 || !validBoardKey(input.Board) {
		return problem(http.StatusBadRequest, "Choose a post from a supported board.")
	}
	rawRating := input.Rating
	if rawRating == "" && input.Tags != nil {
		rawRating = input.Tags.Rating
	}
	var rating *string
	if slices.Contains(postRatings, rawRating) {
		rating = &rawRating
	}

	var stored albumItem
	var added bool
	err := db.Transaction(r.Context(), func(ctx context.Context) error {
		existing, err := db.SelectOne[albumItem](ctx, `
			select i.board, i.post_id, i.added_by, u.name as added_by_name, i.rating
			from album_items i
			left join users u on u.id = i.added_by
			where i.album_id = ? and i.board = ? and i.post_id = ?
		`, row.ID, input.Board, input.PostID)
		if err == nil {
			stored = existing
			added = false
		} else if !errors.Is(err, sql.ErrNoRows) {
			return err
		} else {
			count, err := db.SelectOne[struct{ Count int }](ctx, "select count(*) as count from album_items where album_id = ?", row.ID)
			if err != nil {
				return err
			}
			if count.Count >= maxAlbumItems {
				return errAlbumFull
			}
			result, err := db.Exec(ctx, `
				insert into album_items (album_id, board, post_id, added_by, rating) values (?, ?, ?, ?, ?)
				on conflict (album_id, board, post_id) do nothing
			`, row.ID, input.Board, input.PostID, user.ID, rating)
			if err != nil {
				return err
			}
			n, _ := result.RowsAffected()
			added = n > 0
			addedBy := user.ID
			addedByName := user.Name
			stored = albumItem{
				Board:       input.Board,
				PostID:      input.PostID,
				AddedBy:     &addedBy,
				AddedByName: &addedByName,
				Rating:      rating,
			}
		}
		if input.Tags == nil {
			return nil
		}
		input.Tags.Board, input.Tags.PostID = input.Board, input.PostID
		_, err = savePostTags(ctx, user.ID, *input.Tags)
		return err
	})
	if errors.Is(err, errAlbumFull) {
		return permanentProblem(http.StatusUnprocessableEntity, "This album has reached its maximum number of posts.")
	}
	if err != nil {
		return albumProblem(err)
	}
	return web.JSON(struct {
		albumItem
		Added bool `json:"added"`
	}{albumItem: stored, Added: added})
}

var errAlbumFull = errors.New("album full")

func removeAlbumItem(r *web.Request) *web.Response {
	row, user, failure := albumAccess(r, roleMember)
	if failure != nil {
		return failure
	}
	postID, err := strconv.ParseInt(r.URL.Query().Get("postId"), 10, 64)
	board := r.URL.Query().Get("board")
	if err != nil || postID < 1 || board == "" {
		return problem(http.StatusBadRequest, "Invalid album item.")
	}
	if row.role(user.ID) == roleOwner {
		if _, err := db.Exec(r.Context(), `delete from album_items where album_id = ? and board = ? and post_id = ?`,
			row.ID, board, postID); err != nil {
			return albumProblem(err)
		}
		return web.JSON(map[string]bool{"removed": true})
	}
	// Members may remove only posts they added themselves.
	existing, err := db.SelectOne[struct{ AddedBy *int64 }](r.Context(), `
		select added_by from album_items where album_id = ? and board = ? and post_id = ?
	`, row.ID, board, postID)
	if errors.Is(err, sql.ErrNoRows) {
		return web.JSON(map[string]bool{"removed": true})
	}
	if err != nil {
		return albumProblem(err)
	}
	if existing.AddedBy == nil || *existing.AddedBy != user.ID {
		return permanentProblem(http.StatusForbidden, "You can only remove posts you added.")
	}
	if _, err := db.Exec(r.Context(), `delete from album_items where album_id = ? and board = ? and post_id = ? and added_by = ?`,
		row.ID, board, postID, user.ID); err != nil {
		return albumProblem(err)
	}
	return web.JSON(map[string]bool{"removed": true})
}

func enableAlbumShare(r *web.Request) *web.Response {
	row, user, failure := albumAccess(r, roleOwner)
	if failure != nil {
		return failure
	}
	reset := r.URL.Query().Get("reset") == "1"
	if !reset && r.ContentLength > 0 {
		r.Body = http.MaxBytesReader(nil, r.Body, 1024)
		var input struct {
			Reset bool `json:"reset"`
		}
		if err := r.JSONInto(&input); err == nil {
			reset = input.Reset
		}
	}
	var token string
	var err error
	if reset {
		var updated struct{ ShareToken *string }
		updated, err = db.SelectOne[struct{ ShareToken *string }](r.Context(), `
			update albums set share_token = ? where id = ? returning share_token
		`, rand.Text(), row.ID)
		if err == nil && updated.ShareToken != nil {
			token = *updated.ShareToken
		}
	} else {
		var updated struct{ ShareToken *string }
		updated, err = db.SelectOne[struct{ ShareToken *string }](r.Context(), `
			update albums set share_token = coalesce(share_token, ?) where id = ? returning share_token
		`, rand.Text(), row.ID)
		if err == nil && updated.ShareToken != nil {
			token = *updated.ShareToken
		}
	}
	if err != nil {
		return albumProblem(err)
	}
	row.ShareToken = &token
	return web.JSON(row.toAlbum(user.ID))
}

func disableAlbumShare(r *web.Request) *web.Response {
	row, user, failure := albumAccess(r, roleOwner)
	if failure != nil {
		return failure
	}
	if _, err := db.Exec(r.Context(), "update albums set share_token = null where id = ?", row.ID); err != nil {
		return albumProblem(err)
	}
	row.ShareToken = nil
	return web.JSON(row.toAlbum(user.ID))
}

func showSharedAlbum(r *web.Request) *web.Response {
	token := r.PathValue("token")
	if len(token) != 26 {
		return albumProblem(sql.ErrNoRows)
	}
	row, err := db.SelectOne[struct {
		ID    int64
		Title string
	}](r.Context(), "select id, title from albums where share_token = ?", token)
	if err != nil {
		return albumProblem(err)
	}
	items, err := publicAlbumItems(r.Context(), row.ID)
	if err != nil {
		return albumProblem(err)
	}
	keys := make([]string, len(items))
	for index, item := range items {
		keys[index] = item.Board
	}
	boards, err := lookupAlbumBoards(r.Context(), keys)
	if err != nil {
		return albumProblem(err)
	}
	payload := map[string]any{"title": row.Title, "items": items}
	if len(boards) > 0 {
		payload["boards"] = boards
	}
	return web.JSON(payload)
}

func listAlbumMembers(r *web.Request) *web.Response {
	row, _, failure := albumAccess(r, roleMember)
	if failure != nil {
		return failure
	}
	members, err := db.Select[albumMemberRow](r.Context(), `
		select m.user_id, u.name, m.joined_at,
			(select count(*) from album_items i where i.album_id = m.album_id and i.added_by = m.user_id) as item_count
		from album_members m
		join users u on u.id = m.user_id
		where m.album_id = ?
		order by m.joined_at asc, m.user_id asc
	`, row.ID)
	if err != nil {
		return albumProblem(err)
	}
	if members == nil {
		members = []albumMemberRow{}
	}
	return web.JSON(map[string]any{
		"owner":   map[string]any{"userId": row.OwnerID, "name": row.OwnerName},
		"members": members,
	}).WithHeader("Cache-Control", "no-store")
}

func leaveAlbum(r *web.Request) *web.Response {
	row, user, failure := albumAccess(r, roleMember)
	if failure != nil {
		return failure
	}
	if row.OwnerID == user.ID {
		return problem(http.StatusBadRequest, "Owners cannot leave their own album. Delete it instead.")
	}
	if _, err := db.Exec(r.Context(), "delete from album_members where album_id = ? and user_id = ?", row.ID, user.ID); err != nil {
		return albumProblem(err)
	}
	return web.JSON(map[string]bool{"left": true})
}

func removeAlbumMember(r *web.Request) *web.Response {
	row, _, failure := albumAccess(r, roleOwner)
	if failure != nil {
		return failure
	}
	memberID, err := r.PathInt("user")
	if err != nil || memberID < 1 {
		return problem(http.StatusNotFound, "Member not found.")
	}
	if _, err := db.Exec(r.Context(), "delete from album_members where album_id = ? and user_id = ?", row.ID, memberID); err != nil {
		return albumProblem(err)
	}
	return web.JSON(map[string]bool{"removed": true})
}

func listAlbumInvites(r *web.Request) *web.Response {
	row, _, failure := albumAccess(r, roleOwner)
	if failure != nil {
		return failure
	}
	invites, err := db.Select[albumInviteRow](r.Context(), `
		select id, token, expires_at, max_uses, uses, created_at
		from album_invites
		where album_id = ?
			and revoked_at is null
			and (expires_at is null or expires_at > now())
			and (max_uses is null or uses < max_uses)
		order by created_at desc, id desc
	`, row.ID)
	if err != nil {
		return albumProblem(err)
	}
	if invites == nil {
		invites = []albumInviteRow{}
	}
	return web.JSON(invites).WithHeader("Cache-Control", "no-store")
}

func createAlbumInvite(r *web.Request) *web.Response {
	row, user, failure := albumAccess(r, roleOwner)
	if failure != nil {
		return failure
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		ExpiresInHours *int `json:"expiresInHours"`
		MaxUses        *int `json:"maxUses"`
	}
	if r.ContentLength > 0 {
		if err := r.JSONInto(&input); err != nil {
			return problem(http.StatusBadRequest, "Invalid invite settings.")
		}
	}
	var expiresAt *time.Time
	if input.ExpiresInHours != nil {
		if *input.ExpiresInHours < 1 || *input.ExpiresInHours > 24*365 {
			return problem(http.StatusBadRequest, "Choose an expiry between 1 hour and 1 year, or no expiry.")
		}
		t := time.Now().UTC().Add(time.Duration(*input.ExpiresInHours) * time.Hour)
		expiresAt = &t
	}
	if input.MaxUses != nil && (*input.MaxUses < 1 || *input.MaxUses > 1000) {
		return problem(http.StatusBadRequest, "Choose between 1 and 1000 uses, or unlimited.")
	}
	active, err := db.SelectOne[struct{ Count int }](r.Context(), `
		select count(*) as count from album_invites
		where album_id = ? and revoked_at is null
			and (expires_at is null or expires_at > now())
			and (max_uses is null or uses < max_uses)
	`, row.ID)
	if err != nil {
		return albumProblem(err)
	}
	if active.Count >= maxAlbumInvites {
		return problem(http.StatusUnprocessableEntity, "This album already has the maximum number of active invites. Revoke one first.")
	}
	created, err := db.SelectOne[albumInviteRow](r.Context(), `
		insert into album_invites (album_id, token, created_by, expires_at, max_uses)
		values (?, ?, ?, ?, ?)
		returning id, token, expires_at, max_uses, uses, created_at
	`, row.ID, rand.Text(), user.ID, expiresAt, input.MaxUses)
	if err != nil {
		return albumProblem(err)
	}
	return web.JSON(created).WithStatus(http.StatusCreated)
}

func revokeAlbumInvite(r *web.Request) *web.Response {
	row, _, failure := albumAccess(r, roleOwner)
	if failure != nil {
		return failure
	}
	inviteID, err := r.PathInt("invite")
	if err != nil || inviteID < 1 {
		return problem(http.StatusNotFound, "Invite not found.")
	}
	if _, err := db.Exec(r.Context(), `
		update album_invites set revoked_at = now()
		where id = ? and album_id = ? and revoked_at is null
	`, inviteID, row.ID); err != nil {
		return albumProblem(err)
	}
	return web.JSON(map[string]bool{"revoked": true})
}

const invalidInviteMessage = "This invite link is no longer valid."

func previewAlbumInvite(r *web.Request) *web.Response {
	token := r.PathValue("token")
	if len(token) != 26 {
		return problem(http.StatusNotFound, invalidInviteMessage)
	}
	invite, err := db.SelectOne[struct {
		AlbumID     int64
		AlbumTitle  string
		OwnerID     int64
		OwnerName   string
		ItemCount   int
		MemberCount int
	}](r.Context(), `
		select a.id as album_id, a.title as album_title, a.user_id as owner_id, u.name as owner_name,
			(select count(*) from album_items i where i.album_id = a.id) as item_count,
			(select count(*) from album_members m where m.album_id = a.id) as member_count
		from album_invites inv
		join albums a on a.id = inv.album_id
		join users u on u.id = a.user_id
		where inv.token = ?
			and inv.revoked_at is null
			and (inv.expires_at is null or inv.expires_at > now())
			and (inv.max_uses is null or inv.uses < inv.max_uses)
	`, token)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, invalidInviteMessage)
	}
	if err != nil {
		return albumProblem(err)
	}
	payload := map[string]any{
		"albumTitle":  invite.AlbumTitle,
		"ownerName":   invite.OwnerName,
		"itemCount":   invite.ItemCount,
		"memberCount": invite.MemberCount,
		"isOwner":     false,
		"alreadyMember": false,
	}
	if user := auth.User[User](r.Context()); user != nil {
		if invite.OwnerID == user.ID {
			payload["isOwner"] = true
			payload["albumId"] = invite.AlbumID
		} else {
			member, err := db.SelectOne[struct{ Exists bool }](r.Context(), `
				select exists(select 1 from album_members where album_id = ? and user_id = ?) as exists
			`, invite.AlbumID, user.ID)
			if err == nil && member.Exists {
				payload["alreadyMember"] = true
				payload["albumId"] = invite.AlbumID
			}
		}
	}
	return web.JSON(payload).WithHeader("Cache-Control", "no-store")
}

var (
	errInviteInvalid = errors.New("invite invalid")
	errAlbumMembersFull = errors.New("album members full")
)

func joinAlbumInvite(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	token := r.PathValue("token")
	if len(token) != 26 {
		return problem(http.StatusNotFound, invalidInviteMessage)
	}
	var albumID int64
	var joined bool
	err := db.Transaction(r.Context(), func(ctx context.Context) error {
		inv, err := db.SelectOne[struct {
			ID      int64
			AlbumID int64
			OwnerID int64
		}](ctx, `
			select inv.id, inv.album_id, a.user_id as owner_id
			from album_invites inv
			join albums a on a.id = inv.album_id
			where inv.token = ?
				and inv.revoked_at is null
				and (inv.expires_at is null or inv.expires_at > now())
				and (inv.max_uses is null or inv.uses < inv.max_uses)
			for update of inv
		`, token)
		if errors.Is(err, sql.ErrNoRows) {
			return errInviteInvalid
		}
		if err != nil {
			return err
		}
		albumID = inv.AlbumID
		if inv.OwnerID == user.ID {
			joined = false
			return nil
		}
		existing, err := db.SelectOne[struct{ Exists bool }](ctx, `
			select exists(select 1 from album_members where album_id = ? and user_id = ?) as exists
		`, inv.AlbumID, user.ID)
		if err != nil {
			return err
		}
		if existing.Exists {
			joined = false
			return nil
		}
		members, err := db.SelectOne[struct{ Count int }](ctx, "select count(*) as count from album_members where album_id = ?", inv.AlbumID)
		if err != nil {
			return err
		}
		if members.Count >= maxAlbumMembers {
			return errAlbumMembersFull
		}
		updated, err := db.Exec(ctx, `
			update album_invites set uses = uses + 1
			where id = ? and revoked_at is null
				and (expires_at is null or expires_at > now())
				and (max_uses is null or uses < max_uses)
		`, inv.ID)
		if err != nil {
			return err
		}
		if n, _ := updated.RowsAffected(); n == 0 {
			return errInviteInvalid
		}
		if _, err := db.Exec(ctx, `
			insert into album_members (album_id, user_id) values (?, ?)
			on conflict (album_id, user_id) do nothing
		`, inv.AlbumID, user.ID); err != nil {
			return err
		}
		joined = true
		return nil
	})
	if errors.Is(err, errInviteInvalid) {
		return problem(http.StatusNotFound, invalidInviteMessage)
	}
	if errors.Is(err, errAlbumMembersFull) {
		return problem(http.StatusUnprocessableEntity, "This album has reached its maximum number of members.")
	}
	if err != nil {
		return albumProblem(err)
	}
	return web.JSON(map[string]any{"albumId": albumID, "joined": joined})
}

func albumProblem(err error) *web.Response {
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Album not found.")
	}
	return problem(http.StatusInternalServerError, "Could not load or update this album.")
}
