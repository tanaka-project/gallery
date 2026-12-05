package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"net/http"
	"net/url"
	"strings"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/middleware"
	"go.laravel.com/routing"
	"go.laravel.com/schema"
	"go.laravel.com/web"
)

const danbooruURL = "https://danbooru.donmai.us"

type profileBoard struct {
	ID       string `json:"id"`
	Base     string `json:"base"`
	Family   string `json:"family"`
	Archived bool   `json:"archived"`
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

func registerProfileBoardRoutes(route *routing.Router) {
	profile := route.Prefix("/tanaka-api/profile").JSON()
	profile.Get("/boards", listProfileBoards)
	profile.Post("/boards", saveProfileBoard)
	profile.Put("/boards/{board}", archiveProfileBoard)
	profile.Middleware(middleware.ThrottlePerMinute(20).WithBucket("board-detect")).Post("/boards/detect", detectProfileBoard)
	profile.Middleware(middleware.ThrottlePerMinute(240).WithBucket("board-proxy")).Get("/boards/{board}/api/{path...}", proxyProfileBoard)
	profile.Get("/favorites", listProfileFavorites)
	profile.Get("/favorites/{post}", readProfileFavorite)
	profile.Put("/favorites/{post}", writeProfileFavorite)
}

func listProfileBoards(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	boards, err := db.Select[profileBoard](r.Context(), "select id, base, family, archived from profile_boards where user_id = ? order by base", user.ID)
	if err != nil {
		return profileBoardProblem()
	}
	if boards == nil {
		boards = []profileBoard{}
	}
	return web.JSON(boards).WithHeader("Cache-Control", "no-store")
}

func validProfileBase(base string) bool {
	u, err := url.Parse(base)
	return err == nil && len(base) <= 255 && (u.Scheme == "http" || u.Scheme == "https") &&
		u.Hostname() != "" && u.User == nil && u.RawQuery == "" && !u.ForceQuery && u.Fragment == "" &&
		!strings.ContainsAny(base, "\\?#") && !strings.HasSuffix(base, "/")
}

func saveProfileBoard(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input profileBoard
	if err := r.JSONInto(&input); err != nil || !validProfileBase(input.Base) || builtinBoard(input.Base) ||
		(input.Family != "danbooru2" && input.Family != "moebooru") {
		return problem(http.StatusBadRequest, "Choose an HTTP(S) board URL and supported board type.")
	}
	row, err := db.SelectOne[profileBoard](r.Context(), `
		insert into profile_boards (id, user_id, base, family) values (?, ?, ?, ?)
		on conflict (user_id, base) do update set archived = false
		where profile_boards.family = excluded.family
		returning id, base, family, archived
	`, "profile-"+rand.Text(), user.ID, input.Base, input.Family)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusConflict, "This URL is already saved with a different board type.")
	}
	if err != nil {
		return profileBoardProblem()
	}
	return web.JSON(row)
}

func archiveProfileBoard(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		Archived *bool `json:"archived"`
	}
	if err := r.JSONInto(&input); err != nil || input.Archived == nil {
		return problem(http.StatusBadRequest, "Choose whether to hide this board.")
	}
	row, err := db.SelectOne[profileBoard](r.Context(), `
		update profile_boards set archived = ? where user_id = ? and id = ?
		returning id, base, family, archived
	`, *input.Archived, user.ID, r.PathValue("board"))
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Board not found.")
	}
	if err != nil {
		return profileBoardProblem()
	}
	return web.JSON(row)
}

func builtinBoard(board string) bool {
	return board == safebooruURL || board == testbooruURL || board == danbooruURL
}

func availableProfileBoard(ctx context.Context, userID int64, board string) (bool, error) {
	if builtinBoard(board) {
		return true, nil
	}
	if !strings.HasPrefix(board, "profile-") || len(board) != 34 {
		return false, nil
	}
	_, err := db.SelectOne[profileBoard](ctx, "select id from profile_boards where user_id = ? and id = ?", userID, board)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

func listProfileFavorites(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	items, err := db.Select[albumItem](r.Context(), "select board, post_id from profile_favorites where user_id = ? order by id desc", user.ID)
	if err != nil {
		return profileBoardProblem()
	}
	if items == nil {
		items = []albumItem{}
	}
	return web.JSON(items).WithHeader("Cache-Control", "no-store")
}

func readProfileFavorite(r *web.Request) *web.Response {
	return profileFavorite(r, nil)
}

func writeProfileFavorite(r *web.Request) *web.Response {
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		Favorite *bool `json:"favorite"`
	}
	if err := r.JSONInto(&input); err != nil || input.Favorite == nil {
		return problem(http.StatusBadRequest, "Specify whether to favorite this post.")
	}
	return profileFavorite(r, input.Favorite)
}

func profileFavorite(r *web.Request, wanted *bool) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	board := r.URL.Query().Get("board")
	postID, parseErr := r.PathInt("post")
	if parseErr != nil || postID < 1 || board == testbooruURL {
		return problem(http.StatusBadRequest, "Choose a post supported by Tanaka favorites.")
	}
	available, err := availableProfileBoard(r.Context(), user.ID, board)
	if err != nil {
		return profileBoardProblem()
	}
	if !available {
		return problem(http.StatusNotFound, "Board not found.")
	}
	if wanted != nil {
		if *wanted {
			_, err = db.Exec(r.Context(), `
				insert into profile_favorites (user_id, board, post_id) values (?, ?, ?)
				on conflict (user_id, board, post_id) do nothing
			`, user.ID, board, postID)
		} else {
			_, err = db.Exec(r.Context(), "delete from profile_favorites where user_id = ? and board = ? and post_id = ?", user.ID, board, postID)
		}
		if err != nil {
			return profileBoardProblem()
		}
		return web.JSON(map[string]bool{"favorite": *wanted})
	}
	_, err = db.SelectOne[albumItem](r.Context(), "select board, post_id from profile_favorites where user_id = ? and board = ? and post_id = ?", user.ID, board, postID)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return profileBoardProblem()
	}
	return web.JSON(map[string]bool{"favorite": err == nil}).WithHeader("Cache-Control", "no-store")
}

func profileBoardProblem() *web.Response {
	return problem(http.StatusInternalServerError, "Could not load or update your boards or favorites.")
}
