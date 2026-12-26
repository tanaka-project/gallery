package main

import (
	"context"
	"net/http"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/web"
)

func createPoolReading(ctx context.Context) error {
	_, err := db.Exec(ctx, `create table pool_reading (
 user_id bigint not null references users(id) on delete cascade,
 board text not null, pool_id bigint not null, post_id bigint not null,
 updated_at timestamptz not null default now(), primary key(user_id,board,pool_id))`)
	return err
}

func poolReading(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	var input struct {
		Owner  int64  `json:"owner"`
		Board  string `json:"board"`
		PoolID int64  `json:"poolId"`
		PostID int64  `json:"postId"`
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 2048)
	const maxID = 9007199254740991
	if r.JSONInto(&input) != nil || !validBoardKey(input.Board) || input.PoolID < 1 || input.PoolID > maxID ||
		(r.Method == http.MethodPut && (input.PostID < 1 || input.PostID > maxID)) {
		return problem(400, "Invalid reading position.")
	}
	if input.Owner != user.ID {
		return problem(409, "Your account changed. Reload the pool.")
	}
	var id int64
	if r.Method == http.MethodPut {
		_, err := db.Exec(r.Context(), `insert into pool_reading(user_id,board,pool_id,post_id)
    values(?,?,?,?) on conflict(user_id,board,pool_id) do update
    set post_id=excluded.post_id, updated_at=now()`, user.ID, input.Board, input.PoolID, input.PostID)
		if err != nil {
			return activityProblem()
		}
		id = input.PostID
	} else {
		rows, err := db.Select[struct{ PostID int64 }](r.Context(), `select post_id from pool_reading where user_id=? and board=? and pool_id=?`, user.ID, input.Board, input.PoolID)
		if err != nil {
			return activityProblem()
		}
		if len(rows) > 0 {
			id = rows[0].PostID
		}
	}
	return web.JSON(map[string]any{"postId": id}).WithHeader("Cache-Control", "private, no-store")
}
