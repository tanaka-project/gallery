package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/routing"
	"go.laravel.com/schema"
	"go.laravel.com/web"
)

type album struct {
	ID         int64   `json:"id"`
	Title      string  `json:"title"`
	ShareToken *string `json:"shareToken"`
}

type albumItem struct {
	Board  string `json:"board"`
	PostID int64  `json:"postId"`
}

type albumDetail struct {
	album
	Items []albumItem `json:"items"`
}

// albumSummary lists an album with up to three of its newest items as covers.
type albumSummary struct {
	album
	Covers     []albumItem `json:"covers"`
	CoversJSON string      `json:"-"`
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

func registerAlbumRoutes(route *routing.Router) {
	albums := route.Prefix("/tanaka-api/albums").JSON()
	albums.Get("", ownerAlbums)
	albums.Post("", createAlbum)
	albums.Get("/{album}", showAlbum)
	albums.Post("/{album}/items", addAlbumItem)
	albums.Delete("/{album}/items", removeAlbumItem)
	albums.Get("/{album}/items/search", searchAlbum)
	albums.Get("/{album}/items/tags", suggestAlbumTags)
	albums.Put("/{album}/share", enableAlbumShare)
	albums.Delete("/{album}/share", disableAlbumShare)
	albums.Get("/shared/{token}", showSharedAlbum)
}

func ownerAlbums(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	albums, err := db.Select[albumSummary](r.Context(), `
		select a.id, a.title, a.share_token, coalesce((
			select json_agg(json_build_object('board', board, 'postId', post_id) order by id desc)::text
			from (select id, board, post_id from album_items where album_id = a.id order by id desc limit 3) cover
		), '[]') as covers_json
		from albums a
		where a.user_id = ? order by a.id desc
	`, user.ID)
	if err != nil {
		return albumProblem(err)
	}
	for index := range albums {
		if err := json.Unmarshal([]byte(albums[index].CoversJSON), &albums[index].Covers); err != nil {
			return albumProblem(err)
		}
	}
	if albums == nil {
		albums = []albumSummary{}
	}
	return web.JSON(albums).WithHeader("Cache-Control", "no-store")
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
	err := r.JSONInto(&input)
	input.Title = strings.TrimSpace(input.Title)
	if err != nil || input.Title == "" || utf8.RuneCountInString(input.Title) > 100 || strings.ContainsRune(input.Title, 0) {
		return problem(http.StatusBadRequest, "Enter an album name of up to 100 characters.")
	}
	created, err := db.SelectOne[album](r.Context(), `
		insert into albums (user_id, title) values (?, ?) returning id, title, share_token
	`, user.ID, input.Title)
	if err != nil {
		return albumProblem(err)
	}
	return web.JSON(created).WithStatus(http.StatusCreated)
}

func ownedAlbum(r *web.Request) (album, *web.Response) {
	user := auth.User[User](r.Context())
	if user == nil {
		return album{}, loginRequired()
	}
	id, err := r.PathInt("album")
	if err != nil || id < 1 {
		return album{}, albumProblem(sql.ErrNoRows)
	}
	row, err := db.SelectOne[album](r.Context(), `
		select id, title, share_token from albums where id = ? and user_id = ?
	`, id, user.ID)
	if err != nil {
		return album{}, albumProblem(err)
	}
	return row, nil
}

func albumItems(ctx context.Context, id int64) ([]albumItem, error) {
	items, err := db.Select[albumItem](ctx, `
		select board, post_id from album_items where album_id = ? order by id
	`, id)
	if items == nil {
		items = []albumItem{}
	}
	return items, err
}

func showAlbum(r *web.Request) *web.Response {
	row, failure := ownedAlbum(r)
	if failure != nil {
		return failure
	}
	items, err := albumItems(r.Context(), row.ID)
	if err != nil {
		return albumProblem(err)
	}
	return web.JSON(albumDetail{album: row, Items: items}).WithHeader("Cache-Control", "no-store")
}

func addAlbumItem(r *web.Request) *web.Response {
	row, failure := ownedAlbum(r)
	if failure != nil {
		return failure
	}
	r.Body = http.MaxBytesReader(nil, r.Body, postTagsBody)
	var input struct {
		Board  string `json:"board"`
		PostID int64  `json:"postId"`
		// Tags sent with the item are stored with it, so search finds the post at once.
		Tags *postTagsInput `json:"tags"`
	}
	if err := r.JSONInto(&input); err != nil || input.PostID < 1 || input.PostID > 9007199254740991 || !validBoardKey(input.Board) {
		return problem(http.StatusBadRequest, "Choose a post from a supported board.")
	}
	item := albumItem{Board: input.Board, PostID: input.PostID}
	user := auth.User[User](r.Context())
	err := db.Transaction(r.Context(), func(ctx context.Context) error {
		if _, err := db.Exec(ctx, `
			insert into album_items (album_id, board, post_id) values (?, ?, ?)
			on conflict (album_id, board, post_id) do nothing
		`, row.ID, item.Board, item.PostID); err != nil {
			return err
		}
		if input.Tags == nil {
			return nil
		}
		input.Tags.Board, input.Tags.PostID = item.Board, item.PostID
		_, err := savePostTags(ctx, user.ID, *input.Tags)
		return err
	})
	if err != nil {
		return albumProblem(err)
	}
	return web.JSON(item)
}

func removeAlbumItem(r *web.Request) *web.Response {
	row, failure := ownedAlbum(r)
	if failure != nil {
		return failure
	}
	postID, err := strconv.ParseInt(r.URL.Query().Get("postId"), 10, 64)
	item := albumItem{Board: r.URL.Query().Get("board"), PostID: postID}
	if err != nil || item.PostID < 1 || item.Board == "" {
		return problem(http.StatusBadRequest, "Invalid album item.")
	}
	_, err = db.Exec(r.Context(), `delete from album_items where album_id = ? and board = ? and post_id = ?`,
		row.ID, item.Board, item.PostID)
	if err != nil {
		return albumProblem(err)
	}
	return web.JSON(map[string]bool{"removed": true})
}

func enableAlbumShare(r *web.Request) *web.Response {
	row, failure := ownedAlbum(r)
	if failure != nil {
		return failure
	}
	updated, err := db.SelectOne[album](r.Context(), `
		update albums set share_token = coalesce(share_token, ?)
		where id = ? returning id, title, share_token
	`, rand.Text(), row.ID)
	if err != nil {
		return albumProblem(err)
	}
	return web.JSON(updated)
}

func disableAlbumShare(r *web.Request) *web.Response {
	row, failure := ownedAlbum(r)
	if failure != nil {
		return failure
	}
	_, err := db.Exec(r.Context(), "update albums set share_token = null where id = ?", row.ID)
	if err != nil {
		return albumProblem(err)
	}
	row.ShareToken = nil
	return web.JSON(row)
}

func showSharedAlbum(r *web.Request) *web.Response {
	token := r.PathValue("token")
	if len(token) != 26 {
		return albumProblem(sql.ErrNoRows)
	}
	row, err := db.SelectOne[album](r.Context(), "select id, title from albums where share_token = ?", token)
	if err != nil {
		return albumProblem(err)
	}
	items, err := albumItems(r.Context(), row.ID)
	if err != nil {
		return albumProblem(err)
	}
	// Board keys are public addresses, so viewers read each post from its board.
	return web.JSON(map[string]any{"title": row.Title, "items": items})
}

func albumProblem(err error) *web.Response {
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Album not found.")
	}
	return problem(http.StatusInternalServerError, "Could not load or update this album.")
}
