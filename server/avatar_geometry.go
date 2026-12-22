package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"time"

	"go.laravel.com/db"
)

func addAvatarGeometry(ctx context.Context) error {
	_, err := db.Exec(ctx, "alter table user_avatars add column geometry jsonb")
	return err
}

// Only the owner's account receives these normalized landmarks. Do not retain
// preview pixels, face boxes (which may describe other faces) or timings.
type avatarGeometry struct {
	Status string         `json:"status"`
	Model  string         `json:"model"`
	Eyes   *[2][2]float64 `json:"eyes,omitempty"`
	Points [][2]float64   `json:"points,omitempty"`
	Peaks  []float64      `json:"peaks,omitempty"`
}

// A nil result is retryable. A model rejection is a completed analysis.
func (n *nakata) geometry(ctx context.Context, jpeg []byte) *avatarGeometry {
	if n == nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	result, err := n.landmarks(ctx, jpeg)
	if err != nil {
		return nil
	}
	if result.Reason != "" {
		return &avatarGeometry{Status: "unsupported", Model: result.Model}
	}
	return &avatarGeometry{Status: "fitted", Model: result.Model, Eyes: result.Eyes, Points: result.Points, Peaks: result.Peaks}
}

func (g *avatarGeometry) sqlValue() any {
	if g == nil {
		return nil
	}
	data, err := json.Marshal(g)
	if err != nil {
		return nil
	}
	return string(data)
}

type backfillStats struct{ fitted, unsupported, skipped, failed int }

func (n *nakata) backfill(ctx context.Context, refresh bool) (backfillStats, error) {
	var stats backfillStats
	if n == nil {
		return stats, fmt.Errorf("configure NAKATA_URL and NAKATA_TOKEN first")
	}
	// Page by owner, outside any transaction. Never hold a row lock during inference.
	var after int64
	for {
		rows, err := db.Select[struct {
			ID    int64 `db:"user_id"`
			Token string
			Data  []byte
		}](ctx, `select user_id, token, data from user_avatars
			where user_id > ? and (geometry is null or ?) order by user_id limit 16`, after, refresh)
		if err != nil {
			return stats, err
		}
		if len(rows) == 0 {
			break
		}
		for _, row := range rows {
			after = row.ID
			if err := ctx.Err(); err != nil {
				return stats, err
			}
			g := n.geometry(ctx, row.Data)
			if g == nil {
				stats.failed++
				continue
			}
			// A concurrent replacement gets a fresh token. Never attach the old fit.
			result, err := db.Exec(ctx, `update user_avatars set geometry = ?::jsonb
				where user_id = ? and token = ? and (geometry is null or ?)`, g.sqlValue(), row.ID, row.Token, refresh)
			if err != nil {
				return stats, err
			}
			count, err := result.RowsAffected()
			if err != nil {
				return stats, err
			}
			switch {
			case count == 0:
				stats.skipped++
			case g.Status == "fitted":
				stats.fitted++
			default:
				stats.unsupported++
			}
		}
	}
	if stats.failed > 0 {
		return stats, fmt.Errorf("some avatars could not be processed, rerun after checking Nakata")
	}
	return stats, nil
}

func (n *nakata) runBackfill(ctx context.Context, args []string) error {
	if len(args) > 1 || len(args) == 1 && args[0] != "--refresh" {
		return fmt.Errorf("usage: nakata:backfill-avatars [--refresh]")
	}
	stats, err := n.backfill(ctx, len(args) == 1)
	log.Printf("Avatar geometry: fitted=%d unsupported=%d skipped=%d failed=%d", stats.fitted, stats.unsupported, stats.skipped, stats.failed)
	return err
}
