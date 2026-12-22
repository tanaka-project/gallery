package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"go.laravel.com/config"
	"go.laravel.com/crypt"
	"go.laravel.com/db"
)

func geometryService(t *testing.T, replace func()) *nakata {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		switch string(raw) {
		case "replace":
			replace()
		case "unsupported":
			io.WriteString(w, `{"reason":"no face","model":"test-v1","points":[[1,1]]}`)
			return
		case "unavailable":
			w.WriteHeader(503)
			return
		case "invalid":
			io.WriteString(w, `{"model":"test-v1","eyes":[[0,0],[1,1]]}`)
			return
		}
		_ = json.NewEncoder(w).Encode(maskResult{Model: "test-v1", Eyes: &[2][2]float64{{.25, .4}, {.75, .4}}, Points: make([][2]float64, 28), Peaks: make([]float64, 28), Crop: make([]float64, 4), Image: "discard"})
	}))
	t.Cleanup(srv.Close)
	return &nakata{base: srv.URL, token: "test"}
}

func TestAvatarGeometry(t *testing.T) {
	n := geometryService(t, nil)
	ctx := t.Context()
	g := n.geometry(ctx, []byte("ok"))
	if g == nil || g.Status != "fitted" || g.Model != "test-v1" || len(g.Points) != 28 || len(g.Peaks) != 28 || g.Eyes == nil || strings.Contains(g.sqlValue().(string), "discard") {
		t.Fatal(g)
	}
	rejected := n.geometry(ctx, []byte("unsupported"))
	if rejected == nil || rejected.Status != "unsupported" || rejected.Points != nil {
		t.Fatal(rejected)
	}
	if (*nakata)(nil).geometry(ctx, nil) != nil || n.geometry(ctx, []byte("unavailable")) != nil || n.geometry(ctx, []byte("invalid")) != nil {
		t.Fatal("unavailable results must remain retryable")
	}
}

func TestAvatarGeometryBackfill(t *testing.T) {
	url := os.Getenv("TANAKA_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("requires disposable Postgres")
	}
	app, err := newApp(config.NewEnv(map[string]string{"APP_KEY": crypt.GenerateKey(crypt.AES256GCM), "DATABASE_URL": url}))
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()
	// Shadow the real table for the entire transaction, including --refresh.
	err = db.Transaction(app.Context(t.Context()), func(ctx context.Context) error {
		if _, err := db.Exec(ctx, "create temporary table user_avatars (like public.user_avatars including all) on commit drop"); err != nil {
			return err
		}
		input := avatarSetInput{PostID: 12, Crop: avatarCropInput{Size: 1}}
		put := func(id int64, token, data string, g *avatarGeometry) error {
			return saveAvatar(ctx, id, token, "fixture", input, []byte(data), g)
		}
		n := geometryService(t, func() {
			if err := put(3, "replacement", "ok", nil); err != nil {
				t.Error(err)
			}
		})
		if err := put(1, "initial", "ok", n.geometry(ctx, []byte("ok"))); err != nil {
			return err
		}
		if m := loadUserAvatarMeta(ctx, 1); m == nil || !strings.Contains(string(m.Geometry), "fitted") {
			return fmt.Errorf("missing geometry on first save")
		}
		for i, data := range []string{"ok", "unsupported", "replace", "unavailable"} {
			if err := put(int64(i+1), data, data, nil); err != nil {
				return err
			}
		}
		stats, err := n.backfill(ctx, false)
		if err == nil || stats != (backfillStats{fitted: 1, unsupported: 1, skipped: 1, failed: 1}) {
			return fmt.Errorf("first pass %+v: %v", stats, err)
		}
		meta := loadUserAvatarMeta(ctx, 1)
		if meta == nil || !strings.Contains(string(meta.Geometry), "test-v1") {
			return fmt.Errorf("missing geometry: %+v", meta)
		}
		if m := loadUserAvatarMeta(ctx, 3); m == nil || string(m.Geometry) != "null" {
			return fmt.Errorf("stale fit: %+v", m)
		}
		if err := put(4, "new", "ok", nil); err != nil {
			return err
		}
		stats, err = n.backfill(ctx, false)
		if err != nil || stats != (backfillStats{fitted: 2}) {
			return fmt.Errorf("retry %+v: %v", stats, err)
		}
		stats, err = n.backfill(ctx, false)
		if err != nil || stats != (backfillStats{}) {
			return fmt.Errorf("not idempotent: %+v %v", stats, err)
		}
		stats, err = n.backfill(ctx, true)
		if err != nil || stats != (backfillStats{fitted: 3, unsupported: 1}) {
			return fmt.Errorf("refresh %+v: %v", stats, err)
		}
		if err := put(1, "changed", "unavailable", nil); err != nil {
			return err
		}
		if m := loadUserAvatarMeta(ctx, 1); m == nil || string(m.Geometry) != "null" {
			return fmt.Errorf("old geometry survived replacement")
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
