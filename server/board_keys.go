package main

import (
	"context"
	"encoding/json"
	"strings"

	"go.laravel.com/db"
)

// Records used to name boards in three ways: built-in base URLs (albums and
// favorites), gallery slugs such as "safebooru" (activity) and opaque profile
// board IDs. This migration rewrites them all as board keys, turns the
// built-in boards into ordinary rows every account can remove, and adds
// favorite sync to board accounts.

var legacyBoardSlugs = map[string]string{
	"safebooru": "safebooru.donmai.us",
	"danbooru":  "danbooru.donmai.us",
	"testbooru": "testbooru.donmai.us",
}

type legacyProfileBoard struct {
	ID     string
	UserID int64
	Base   string
}

type legacyActivity struct {
	ID      int64
	UserID  int64
	Payload string
}

func migrateBoardKeys(ctx context.Context) error {
	statements := []string{
		"alter table profile_boards add column key varchar(255)",
		"alter table profile_boards add column created_at timestamp(0) without time zone not null default now()",
		"alter table board_connections add column sync_favorites boolean not null default false",
	}
	for _, statement := range statements {
		if _, err := db.Exec(ctx, statement); err != nil {
			return err
		}
	}

	boards, err := db.Select[legacyProfileBoard](ctx, "select id, user_id, base from profile_boards")
	if err != nil {
		return err
	}
	profileKeys := map[string]string{}
	for _, board := range boards {
		key := boardKey(board.Base)
		profileKeys[board.ID] = key
		if _, err := db.Exec(ctx, "update profile_boards set key = ? where id = ?", key, board.ID); err != nil {
			return err
		}
	}
	legacyKey := func(board string) string {
		if key, ok := legacyBoardSlugs[board]; ok {
			return key
		}
		if key, ok := profileKeys[board]; ok {
			return key
		}
		if strings.HasPrefix(board, "http://") || strings.HasPrefix(board, "https://") {
			return boardKey(board)
		}
		return board
	}

	// Hidden boards become removed boards; their records still map to keys above.
	statements = []string{
		"delete from profile_boards where archived",
		"alter table profile_boards alter column key set not null",
		"alter table profile_boards drop column archived",
		"create unique index profile_boards_user_id_key_unique on profile_boards (user_id, key)",
	}
	for _, statement := range statements {
		if _, err := db.Exec(ctx, statement); err != nil {
			return err
		}
	}
	users, err := db.Select[struct{ ID int64 }](ctx, "select id from users order by id")
	if err != nil {
		return err
	}
	for _, user := range users {
		if err := seedDefaultBoards(ctx, user.ID); err != nil {
			return err
		}
	}

	for _, table := range []string{"album_items", "profile_favorites", "board_connections"} {
		values, err := db.Select[struct{ Board string }](ctx, "select distinct board from "+table)
		if err != nil {
			return err
		}
		for _, value := range values {
			if key := legacyKey(value.Board); key != value.Board {
				if _, err := db.Exec(ctx, "update "+table+" set board = ? where board = ?", key, value.Board); err != nil {
					return err
				}
			}
		}
	}

	rows, err := db.Select[legacyActivity](ctx, "select id, user_id, payload from gallery_activity order by id")
	if err != nil {
		return err
	}
	for _, row := range rows {
		var item activityItem
		if json.Unmarshal([]byte(row.Payload), &item) != nil {
			continue
		}
		key := legacyKey(item.Board)
		if key == item.Board {
			continue
		}
		item.Board = key
		payload, _ := json.Marshal(item)
		// Two legacy names can map to the same key; the first record keeps it.
		if _, err := db.Exec(ctx, `update gallery_activity set payload = ? where id = ? and not exists
			(select 1 from gallery_activity other where other.user_id = ? and other.payload = ?)`,
			string(payload), row.ID, row.UserID, string(payload)); err != nil {
			return err
		}
		if _, err := db.Exec(ctx, "delete from gallery_activity where id = ? and payload = ?", row.ID, row.Payload); err != nil {
			return err
		}
	}
	return nil
}
