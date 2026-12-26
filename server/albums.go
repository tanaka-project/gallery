package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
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
	maxUserAlbums   = 100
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
	ID           int64        `json:"id"`
	Title        string       `json:"title"`
	ShareToken   *string      `json:"shareToken"`
	Role         string       `json:"role"`
	OwnerID      int64        `json:"ownerId"`
	OwnerName    string       `json:"ownerName"`
	OwnerAvatar  *string      `json:"ownerAvatar,omitempty"`
	MemberCount  int          `json:"memberCount"`
	Ratings      ratingPolicy `json:"ratings,omitempty"`
	PendingCount int          `json:"pendingCount,omitempty"`
	HasWebhooks  bool         `json:"hasWebhooks,omitempty"`
}

type albumItem struct {
	TimelineAt     *int64  `json:"timelineAt,omitempty"`
	Board          string  `json:"board"`
	PostID         int64   `json:"postId"`
	AddedBy        *int64  `json:"addedBy,omitempty"`
	AddedByName    *string `json:"addedByName,omitempty"`
	AddedByAvatar  *string `json:"addedByAvatar,omitempty"`
	Rating         *string `json:"rating,omitempty"`
	Status         string  `json:"status,omitempty"`
	RatingVerified bool    `json:"ratingVerified,omitempty"`
}

type publicAlbumItem struct {
	Board  string `json:"board"`
	PostID int64  `json:"postId"`
}

type albumDetail struct {
	album
	Items        []albumItem               `json:"items"`
	HiddenItems  []albumItem               `json:"hiddenItems,omitempty"`
	PendingItems []albumItem               `json:"pendingItems,omitempty"`
	MyPending    []albumItem               `json:"myPending,omitempty"`
	Boards       map[string]albumBoardInfo `json:"boards,omitempty"`
}

// albumSummary lists an album with up to three of its newest allowed items as covers.
type albumSummary struct {
	album
	Covers      []publicAlbumItem         `json:"covers"`
	CoversJSON  string                    `json:"-"`
	RatingsJSON *string                   `json:"-"`
	Boards      map[string]albumBoardInfo `json:"boards,omitempty"`
}

type albumAccessRow struct {
	ID               int64
	OwnerID          int64
	OwnerName        string
	OwnerAvatarToken *string
	Title            string
	ShareToken       *string
	RatingsJSON      *string
	IsMember         bool
	MemberCount      int
	PendingCount     int
	HasWebhooks      bool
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

func (a albumAccessRow) policy() ratingPolicy {
	return parseRatingPolicy(a.RatingsJSON)
}

func (a albumAccessRow) toAlbum(userID int64) album {
	roleName := "member"
	var shareToken *string
	pendingCount := 0
	if a.OwnerID == userID {
		roleName = "owner"
		shareToken = a.ShareToken
		pendingCount = a.PendingCount
	}
	return album{
		ID:           a.ID,
		Title:        a.Title,
		ShareToken:   shareToken,
		Role:         roleName,
		OwnerID:      a.OwnerID,
		OwnerName:    a.OwnerName,
		OwnerAvatar:  avatarURL(a.OwnerAvatarToken),
		MemberCount:  a.MemberCount,
		Ratings:      a.policy().normalized(),
		PendingCount: pendingCount,
		HasWebhooks:  a.HasWebhooks,
	}
}

type albumMemberRow struct {
	UserID    int64     `json:"userId"`
	Name      string    `json:"name"`
	Avatar    *string   `json:"avatar,omitempty"`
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
	albums.Middleware(middleware.ThrottlePerMinute(15).WithBucket("album-create")).Post("", createAlbum)
	albums.Get("/shared/{token}", showSharedAlbum)
	albums.Middleware(middleware.ThrottlePerMinute(120).WithBucket("shared-album-relay")).Get("/shared/{token}/relay/{board}/{path...}", relaySharedAlbumBoard)

	albums.Get("/{album}", showAlbum)
	albums.Patch("/{album}", updateAlbum)
	albums.Delete("/{album}", deleteAlbum)
	albums.Middleware(middleware.ThrottlePerMinute(60).WithBucket("album-item")).Post("/{album}/items", addAlbumItem)
	albums.Delete("/{album}/items", removeAlbumItem)
	albums.Get("/{album}/items/search", searchAlbum)
	albums.Get("/{album}/items/tags", suggestAlbumTags)
	albums.Put("/{album}/share", enableAlbumShare)
	albums.Delete("/{album}/share", disableAlbumShare)

	// Member, invite and approval management sit under /access/ so 4-segment GET
	// routes do not conflict with GET /tanaka-api/albums/shared/{token}.
	albums.Get("/{album}/access/members", listAlbumMembers)
	albums.Middleware(middleware.ThrottlePerMinute(10).WithBucket("album-card")).Post("/{album}/access/card", prepareAlbumCard)
	albums.Get("/{album}/access/card", currentAlbumCard)
	albums.Put("/{album}/access/card", publishAlbumCard)
	albums.Delete("/{album}/access/card", clearAlbumCard)
	albums.Delete("/{album}/access/members/me", leaveAlbum)
	albums.Delete("/{album}/access/members/{user}", removeAlbumMember)

	albums.Get("/{album}/access/invites", listAlbumInvites)
	albums.Post("/{album}/access/invites", createAlbumInvite)
	albums.Delete("/{album}/access/invites/{invite}", revokeAlbumInvite)

	albums.Post("/{album}/access/pending/approve", approvePendingItems)
	albums.Post("/{album}/access/pending/reject", rejectPendingItems)
	albums.Get("/{album}/access/events", streamAlbumEvents)

	invites := route.Prefix("/tanaka-api/album-invites").JSON()
	invites.Middleware(middleware.ThrottlePerMinute(30).WithBucket("album-invite-preview")).Get("/{token}", previewAlbumInvite)
	invites.Middleware(middleware.ThrottlePerMinute(20).WithBucket("album-invite-join")).Post("/{token}/join", joinAlbumInvite)
}

func itemAllowedByPolicy(policy ratingPolicy, rating *string) bool {
	if !policy.restricted() {
		return true
	}
	if rating == nil || *rating == "" {
		return false
	}
	return policy.ruleFor(*rating) != "block"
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
			case when ua.token is not null then '/tanaka-api/avatars/' || ua.token end as owner_avatar,
			a.ratings::text as ratings_json,
			(select count(*) from album_members m where m.album_id = a.id) as member_count,
			case when a.user_id = ?
				then (select count(*) from album_items p where p.album_id = a.id and p.status = 'pending')
				else 0 end as pending_count,
			coalesce((
				select json_agg(json_build_object('board', board, 'postId', post_id, 'rating', rating) order by id desc)::text
				from (select id, board, post_id, rating from album_items where album_id = a.id and status = 'visible' order by id desc limit 24) cover
			), '[]') as covers_json
		from albums a
		join users u on u.id = a.user_id
		left join user_avatars ua on ua.user_id = a.user_id
		where a.user_id = ?
			or exists (select 1 from album_members m where m.album_id = a.id and m.user_id = ?)
		order by (a.user_id = ?) desc, a.id desc
	`, user.ID, user.ID, user.ID, user.ID, user.ID, user.ID)
	if err != nil {
		return albumProblem(err)
	}
	var coverBoards []string
	for index := range rows {
		policy := parseRatingPolicy(rows[index].RatingsJSON)
		rows[index].Ratings = policy.normalized()
		var candidates []struct {
			Board  string  `json:"board"`
			PostID int64   `json:"postId"`
			Rating *string `json:"rating"`
		}
		if err := json.Unmarshal([]byte(rows[index].CoversJSON), &candidates); err != nil {
			return albumProblem(err)
		}
		covers := make([]publicAlbumItem, 0, 3)
		for _, candidate := range candidates {
			if !itemAllowedByPolicy(policy, candidate.Rating) {
				continue
			}
			covers = append(covers, publicAlbumItem{Board: candidate.Board, PostID: candidate.PostID})
			coverBoards = append(coverBoards, candidate.Board)
			if len(covers) == 3 {
				break
			}
		}
		rows[index].Covers = covers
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
	var created struct {
		ID         int64
		Title      string
		ShareToken *string
	}
	var errTooManyAlbums = errors.New("too many albums")
	err := db.Transaction(r.Context(), func(ctx context.Context) error {
		count, err := db.SelectOne[struct{ Count int }](ctx, "select count(*) as count from albums where user_id = ?", user.ID)
		if err != nil {
			return err
		}
		if count.Count >= maxUserAlbums {
			return errTooManyAlbums
		}
		row, err := db.SelectOne[struct {
			ID         int64
			Title      string
			ShareToken *string
		}](ctx, `
			insert into albums (user_id, title) values (?, ?) returning id, title, share_token
		`, user.ID, title)
		if err != nil {
			return err
		}
		created = row
		albumID := created.ID
		return enqueuePersonalWebhooks(ctx, user.ID, webhookEnqueueEvent{
			Event:     "album.created",
			Origin:    "user",
			ActorID:   user.ID,
			ActorName: user.Name,
			AlbumID:   &albumID,
			Payload:   webhookEventPayload{AlbumTitle: created.Title},
		})
	})
	if errors.Is(err, errTooManyAlbums) {
		return permanentProblem(http.StatusUnprocessableEntity, fmt.Sprintf("You can have up to %d albums.", maxUserAlbums))
	}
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
		select a.id, a.user_id as owner_id, u.name as owner_name, ua.token as owner_avatar_token, a.title, a.share_token,
			a.ratings::text as ratings_json,
			exists (select 1 from album_members m where m.album_id = a.id and m.user_id = ?) as is_member,
			(select count(*) from album_members m where m.album_id = a.id) as member_count,
			(select count(*) from album_items p where p.album_id = a.id and p.status = 'pending') as pending_count,
			exists (select 1 from webhooks w where w.album_id = a.id and w.enabled = true) as has_webhooks
		from albums a
		join users u on u.id = a.user_id
		left join user_avatars ua on ua.user_id = a.user_id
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

func allAlbumItems(ctx context.Context, id int64) ([]albumItem, error) {
	items, err := db.Select[albumItem](ctx, `
		select i.board, i.post_id, i.added_by, u.name as added_by_name,
			case when ua.token is not null then '/tanaka-api/avatars/' || ua.token end as added_by_avatar,
			i.rating, i.status, i.rating_verified
		from album_items i
		left join users u on u.id = i.added_by
		left join user_avatars ua on ua.user_id = i.added_by
		where i.album_id = ?
		order by i.id
	`, id)
	if items == nil {
		items = []albumItem{}
	}
	return items, err
}

func showAlbum(r *web.Request) *web.Response {
	row, user, failure := albumAccess(r, roleMember)
	if failure != nil {
		return failure
	}
	all, err := allAlbumItems(r.Context(), row.ID)
	if err != nil {
		return albumProblem(err)
	}
	policy := row.policy()
	isOwner := row.role(user.ID) == roleOwner

	visible := make([]albumItem, 0, len(all))
	var hidden []albumItem
	var pending []albumItem
	var myPending []albumItem
	var keys []string

	for _, item := range all {
		if item.Status == "pending" {
			if isOwner {
				pending = append(pending, item)
				keys = append(keys, item.Board)
			} else if item.AddedBy != nil && *item.AddedBy == user.ID {
				myPending = append(myPending, item)
				keys = append(keys, item.Board)
			}
			continue
		}
		if itemAllowedByPolicy(policy, item.Rating) {
			visible = append(visible, item)
			keys = append(keys, item.Board)
		} else if isOwner {
			hidden = append(hidden, item)
			keys = append(keys, item.Board)
		}
	}

	boards, err := lookupAlbumBoards(r.Context(), keys)
	if err != nil {
		return albumProblem(err)
	}
	detail := albumDetail{
		album:        row.toAlbum(user.ID),
		Items:        visible,
		HiddenItems:  hidden,
		PendingItems: pending,
		MyPending:    myPending,
		Boards:       boards,
	}
	return web.JSON(detail).WithHeader("Cache-Control", "no-store")
}

func updateAlbum(r *web.Request) *web.Response {
	row, user, failure := albumAccess(r, roleOwner)
	if failure != nil {
		return failure
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		Title   *string           `json:"title"`
		Ratings map[string]string `json:"ratings"`
	}
	if err := r.JSONInto(&input); err != nil {
		return problem(http.StatusBadRequest, "Invalid album update.")
	}
	if input.Title == nil && input.Ratings == nil {
		return problem(http.StatusBadRequest, "Nothing to update.")
	}
	if input.Title != nil {
		title, invalid := validateAlbumTitle(*input.Title)
		if invalid != nil {
			return invalid
		}
		row.Title = title
	}
	if input.Ratings != nil {
		policy, err := validateRatingPolicy(input.Ratings)
		if err != nil {
			return problem(http.StatusBadRequest, "Choose valid rating rules, with at least one rating not blocked.")
		}
		row.RatingsJSON = policy.jsonValue()
	}
	if _, err := db.Exec(r.Context(), "update albums set title = ?, ratings = ?::jsonb where id = ?",
		row.Title, row.RatingsJSON, row.ID); err != nil {
		return albumProblem(err)
	}
	notifyAlbum(row.ID, "settings")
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
	notifyAlbum(row.ID, "deleted")
	return web.JSON(map[string]bool{"deleted": true})
}

var (
	errAlbumFull       = errors.New("album full")
	errAlbumPendingMax = errors.New("album pending full")
	errMemberPending   = errors.New("member pending full")
)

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
	var claimedRating string
	if slices.Contains(postRatings, rawRating) {
		claimedRating = rawRating
	}

	policy := row.policy()
	isOwner := row.role(user.ID) == roleOwner
	status := "visible"
	effectiveRating := claimedRating
	ratingVerified := false
	var checkedAt *time.Time
	unverifiedReason := false

	if policy.restricted() {
		if isOwner {
			// Best-effort server verification for owner additions; falls back to
			// claimed so owner is never blocked by an unreachable board.
			verifyCtx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
			verified, err := verifyPostRating(verifyCtx, user.ID, input.Board, input.PostID)
			cancel()
			if err == nil && verified != "" {
				effectiveRating = verified
				ratingVerified = true
				now := time.Now().UTC()
				checkedAt = &now
			}
			if effectiveRating != "" && policy.ruleFor(effectiveRating) == "block" {
				return permanentProblem(http.StatusUnprocessableEntity,
					fmt.Sprintf("This album blocks %s posts.", ratingLabel(effectiveRating)))
			}
		} else {
			verified, err := verifyPostRating(r.Context(), user.ID, input.Board, input.PostID)
			if errors.Is(err, errPostMissing) {
				return permanentProblem(http.StatusUnprocessableEntity, "This post was not found on its board.")
			}
			if err == nil && verified != "" {
				effectiveRating = verified
				ratingVerified = true
				now := time.Now().UTC()
				checkedAt = &now
				switch policy.ruleFor(verified) {
				case "block":
					return permanentProblem(http.StatusUnprocessableEntity,
						fmt.Sprintf("This album blocks %s posts.", ratingLabel(verified)))
				case "approve":
					status = "pending"
				default:
					status = "visible"
				}
			} else {
				// Could not verify rating from board (e.g. Cloudflare block):
				// hold in owner's approval queue instead of trusting a member claim.
				status = "pending"
				effectiveRating = claimedRating
				ratingVerified = false
				unverifiedReason = true
			}
		}
	}

	var ratingPtr *string
	if effectiveRating != "" {
		ratingPtr = &effectiveRating
	}

	var stored albumItem
	var added bool
	err := db.Transaction(r.Context(), func(ctx context.Context) error {
		existing, err := db.SelectOne[albumItem](ctx, `
			select i.board, i.post_id, i.added_by, u.name as added_by_name, i.rating, i.status, i.rating_verified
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
			if status == "pending" {
				pendingCounts, err := db.SelectOne[struct {
					Total int
					Mine  int
				}](ctx, `
					select count(*) as total, count(*) filter (where added_by = ?) as mine
					from album_items where album_id = ? and status = 'pending'
				`, user.ID, row.ID)
				if err != nil {
					return err
				}
				if pendingCounts.Total >= maxAlbumPending {
					return errAlbumPendingMax
				}
				if pendingCounts.Mine >= maxMemberPending {
					return errMemberPending
				}
			}
			result, err := db.Exec(ctx, `
				insert into album_items (album_id, board, post_id, added_by, rating, status, rating_verified, rating_checked_at)
				values (?, ?, ?, ?, ?, ?, ?, ?)
				on conflict (album_id, board, post_id) do nothing
			`, row.ID, input.Board, input.PostID, user.ID, ratingPtr, status, ratingVerified, checkedAt)
			if err != nil {
				return err
			}
			n, _ := result.RowsAffected()
			added = n > 0
			addedBy := user.ID
			addedByName := user.Name
			stored = albumItem{
				Board:          input.Board,
				PostID:         input.PostID,
				AddedBy:        &addedBy,
				AddedByName:    &addedByName,
				Rating:         ratingPtr,
				Status:         status,
				RatingVerified: ratingVerified,
			}
			if added && status == "visible" {
				albumID := row.ID
				var itemTags []string
				if input.Tags != nil {
					itemTags = splitLimitTags(input.Tags.Tags, 12)
				}
				ev := webhookEnqueueEvent{
					Event:     "album.item_added",
					Origin:    "user",
					ActorID:   user.ID,
					ActorName: user.Name,
					AlbumID:   &albumID,
					Board:     input.Board,
					PostID:    input.PostID,
					Payload: webhookEventPayload{
						AlbumTitle:     row.Title,
						Rating:         effectiveRating,
						RatingVerified: ratingVerified,
						Tags:           itemTags,
					},
				}
				if err := enqueueAlbumWebhooks(ctx, row.ID, ev); err != nil {
					return err
				}
				if err := enqueuePersonalWebhooks(ctx, user.ID, ev); err != nil {
					return err
				}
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
	if errors.Is(err, errAlbumPendingMax) {
		return permanentProblem(http.StatusUnprocessableEntity, "This album already has too many posts waiting for approval.")
	}
	if errors.Is(err, errMemberPending) {
		return permanentProblem(http.StatusUnprocessableEntity, "You already have several posts waiting for approval in this album.")
	}
	if err != nil {
		return albumProblem(err)
	}
	if added {
		if stored.Status == "pending" {
			notifyAlbum(row.ID, "pending")
		} else {
			notifyAlbum(row.ID, "items")
		}
	}
	return web.JSON(struct {
		albumItem
		Added      bool `json:"added"`
		Unverified bool `json:"unverified,omitempty"`
	}{albumItem: stored, Added: added, Unverified: unverifiedReason})
}

func approvePendingItems(r *web.Request) *web.Response {
	row, _, failure := albumAccess(r, roleOwner)
	if failure != nil {
		return failure
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 64<<10)
	var input struct {
		Items []struct {
			Board  string `json:"board"`
			PostID int64  `json:"postId"`
			Rating string `json:"rating"`
		} `json:"items"`
	}
	if err := r.JSONInto(&input); err != nil || len(input.Items) == 0 || len(input.Items) > 100 {
		return problem(http.StatusBadRequest, "Choose between 1 and 100 pending posts to approve.")
	}
	approved := 0
	err := db.Transaction(r.Context(), func(ctx context.Context) error {
		for _, item := range input.Items {
			if !validBoardKey(item.Board) || item.PostID < 1 {
				continue
			}
			var rating *string
			if slices.Contains(postRatings, item.Rating) {
				v := item.Rating
				rating = &v
			}
			updated, err := db.SelectOne[struct {
				AddedBy        *int64  `db:"added_by"`
				Rating         *string `db:"rating"`
				RatingVerified bool    `db:"rating_verified"`
			}](ctx, `
				update album_items
				set status = 'visible',
					rating = case when rating_verified then rating else coalesce(?, rating) end
				where album_id = ? and board = ? and post_id = ? and status = 'pending'
				returning added_by, rating, rating_verified
			`, rating, row.ID, item.Board, item.PostID)
			if errors.Is(err, sql.ErrNoRows) {
				continue
			}
			if err != nil {
				return err
			}
			approved++
			var actorID int64
			var actorName string
			if updated.AddedBy != nil {
				actorID = *updated.AddedBy
				if actor, err := db.SelectOne[struct{ Name string }](ctx, "select name from users where id = ?", actorID); err == nil {
					actorName = actor.Name
				}
			}
			itemRating := ""
			if updated.Rating != nil {
				itemRating = *updated.Rating
			}
			albumID := row.ID
			ev := webhookEnqueueEvent{
				Event:     "album.item_added",
				Origin:    "user",
				ActorID:   actorID,
				ActorName: actorName,
				AlbumID:   &albumID,
				Board:     item.Board,
				PostID:    item.PostID,
				Payload: webhookEventPayload{
					AlbumTitle:      row.Title,
					Rating:          itemRating,
					RatingVerified:  updated.RatingVerified,
					ApprovedByOwner: true,
				},
			}
			if err := enqueueAlbumWebhooks(ctx, row.ID, ev); err != nil {
				return err
			}
			if actorID > 0 {
				if err := enqueuePersonalWebhooks(ctx, actorID, ev); err != nil {
					return err
				}
			}
		}
		return nil
	})
	if err != nil {
		return albumProblem(err)
	}
	if approved > 0 {
		notifyAlbum(row.ID, "items")
	}
	return web.JSON(map[string]int{"approved": approved})
}

func rejectPendingItems(r *web.Request) *web.Response {
	row, _, failure := albumAccess(r, roleOwner)
	if failure != nil {
		return failure
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 64<<10)
	var input struct {
		Items []struct {
			Board  string `json:"board"`
			PostID int64  `json:"postId"`
		} `json:"items"`
	}
	if err := r.JSONInto(&input); err != nil || len(input.Items) == 0 || len(input.Items) > 100 {
		return problem(http.StatusBadRequest, "Choose between 1 and 100 pending posts to reject.")
	}
	rejected := 0
	err := db.Transaction(r.Context(), func(ctx context.Context) error {
		for _, item := range input.Items {
			if !validBoardKey(item.Board) || item.PostID < 1 {
				continue
			}
			res, err := db.Exec(ctx, `
				delete from album_items
				where album_id = ? and board = ? and post_id = ? and status = 'pending'
			`, row.ID, item.Board, item.PostID)
			if err != nil {
				return err
			}
			if n, _ := res.RowsAffected(); n > 0 {
				rejected++
			}
		}
		return nil
	})
	if err != nil {
		return albumProblem(err)
	}
	if rejected > 0 {
		notifyAlbum(row.ID, "pending")
	}
	return web.JSON(map[string]int{"rejected": rejected})
}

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
		if err := db.Transaction(r.Context(), func(ctx context.Context) error {
			res, err := db.Exec(ctx, `delete from album_items where album_id = ? and board = ? and post_id = ?`,
				row.ID, board, postID)
			if err != nil {
				return err
			}
			if n, _ := res.RowsAffected(); n > 0 {
				return handleAlbumItemRemoved(ctx, user, row.ID, row.Title, board, postID)
			}
			return nil
		}); err != nil {
			return albumProblem(err)
		}
		notifyAlbum(row.ID, "items")
		return web.JSON(map[string]bool{"removed": true})
	}
	// Members may remove only posts they added themselves (visible or pending).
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
	if err := db.Transaction(r.Context(), func(ctx context.Context) error {
		res, err := db.Exec(ctx, `delete from album_items where album_id = ? and board = ? and post_id = ? and added_by = ?`,
			row.ID, board, postID, user.ID)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n > 0 {
			return handleAlbumItemRemoved(ctx, user, row.ID, row.Title, board, postID)
		}
		return nil
	}); err != nil {
		return albumProblem(err)
	}
	notifyAlbum(row.ID, "items")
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
	notifyAlbum(row.ID, "settings")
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
	notifyAlbum(row.ID, "settings")
	return web.JSON(row.toAlbum(user.ID))
}

func showSharedAlbum(r *web.Request) *web.Response {
	token := r.PathValue("token")
	if len(token) != 26 {
		return albumProblem(sql.ErrNoRows)
	}
	row, err := db.SelectOne[struct {
		ID          int64
		Title       string
		RatingsJSON *string
	}](r.Context(), "select id, title, ratings::text as ratings_json from albums where share_token = ?", token)
	if err != nil {
		return albumProblem(err)
	}
	policy := parseRatingPolicy(row.RatingsJSON)
	rawItems, err := db.Select[struct {
		Board  string
		PostID int64
		Rating *string
	}](r.Context(), `
		select board, post_id, rating from album_items where album_id = ? and status = 'visible' order by id
	`, row.ID)
	if err != nil {
		return albumProblem(err)
	}
	items := make([]publicAlbumItem, 0, len(rawItems))
	keys := make([]string, 0, len(rawItems))
	for _, item := range rawItems {
		if !itemAllowedByPolicy(policy, item.Rating) {
			continue
		}
		items = append(items, publicAlbumItem{Board: item.Board, PostID: item.PostID})
		keys = append(keys, item.Board)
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
		select m.user_id, u.name,
			case when ua.token is not null then '/tanaka-api/avatars/' || ua.token end as avatar,
			m.joined_at,
			(select count(*) from album_items i where i.album_id = m.album_id and i.added_by = m.user_id and i.status = 'visible') as item_count
		from album_members m
		join users u on u.id = m.user_id
		left join user_avatars ua on ua.user_id = m.user_id
		where m.album_id = ?
		order by m.joined_at asc, m.user_id asc
	`, row.ID)
	if err != nil {
		return albumProblem(err)
	}
	if members == nil {
		members = []albumMemberRow{}
	}
	owner := map[string]any{"userId": row.OwnerID, "name": row.OwnerName}
	if av := avatarURL(row.OwnerAvatarToken); av != nil {
		owner["avatar"] = *av
	}
	return web.JSON(map[string]any{
		"owner":   owner,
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
	notifyAlbumExcept(row.ID, user.ID, "members")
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
	notifyAlbumUser(row.ID, memberID, "removed")
	notifyAlbumExcept(row.ID, memberID, "members")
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
		AlbumID          int64
		AlbumTitle       string
		OwnerID          int64
		OwnerName        string
		OwnerAvatarToken *string
		RatingsJSON      *string
		MemberCount      int
	}](r.Context(), `
		select a.id as album_id, a.title as album_title, a.user_id as owner_id, u.name as owner_name,
			ua.token as owner_avatar_token,
			a.ratings::text as ratings_json,
			(select count(*) from album_members m where m.album_id = a.id) as member_count
		from album_invites inv
		join albums a on a.id = inv.album_id
		join users u on u.id = a.user_id
		left join user_avatars ua on ua.user_id = a.user_id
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
	policy := parseRatingPolicy(invite.RatingsJSON)
	var itemCount int
	if !policy.restricted() {
		c, err := db.SelectOne[struct{ Count int }](r.Context(),
			"select count(*) as count from album_items where album_id = ? and status = 'visible'", invite.AlbumID)
		if err == nil {
			itemCount = c.Count
		}
	} else {
		c, err := db.SelectOne[struct{ Count int }](r.Context(),
			"select count(*) as count from album_items where album_id = ? and status = 'visible' and rating = any(?::text[])",
			invite.AlbumID, pgArray(policy.allowedCodes()))
		if err == nil {
			itemCount = c.Count
		}
	}
	payload := map[string]any{
		"albumTitle":    invite.AlbumTitle,
		"ownerName":     invite.OwnerName,
		"itemCount":     itemCount,
		"memberCount":   invite.MemberCount,
		"isOwner":       false,
		"alreadyMember": false,
	}
	if av := avatarURL(invite.OwnerAvatarToken); av != nil {
		payload["ownerAvatar"] = *av
	}
	if norm := policy.normalized(); norm != nil {
		payload["ratings"] = norm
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
	errInviteInvalid    = errors.New("invite invalid")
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
			ID         int64
			AlbumID    int64
			OwnerID    int64
			AlbumTitle string
		}](ctx, `
			select inv.id, inv.album_id, a.user_id as owner_id, a.title as album_title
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
		idCopy := inv.AlbumID
		return enqueueAlbumWebhooks(ctx, inv.AlbumID, webhookEnqueueEvent{
			Event:     "album.member_joined",
			Origin:    "user",
			ActorID:   user.ID,
			ActorName: user.Name,
			AlbumID:   &idCopy,
			Payload:   webhookEventPayload{AlbumTitle: inv.AlbumTitle},
		})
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
	if joined {
		notifyAlbum(albumID, "members")
	}
	return web.JSON(map[string]any{"albumId": albumID, "joined": joined})
}

func albumProblem(err error) *web.Response {
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Album not found.")
	}
	return problem(http.StatusInternalServerError, "Could not load or update this album.")
}
