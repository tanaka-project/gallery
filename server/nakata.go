package main

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"time"

	"go.laravel.com/middleware"
	"go.laravel.com/routing"
	"go.laravel.com/web"
)

// Local branch experiment. Never register the preview in a normal server launch.
func registerNakataPreview(accounts *routing.Router) {
	if os.Getenv("TANAKA_NAKATA_PREVIEW") != "1" {
		return
	}
	accounts.Middleware(middleware.ThrottlePerMinute(30).WithBucket("nakata-preview")).Post("/avatar/preview", func(r *web.Request) *web.Response {
		return processAvatar(r, true)
	})
}

var nakataSlot = make(chan struct{}, 1)

type maskResult struct {
	Eyes      *[2][2]float64 `json:"eyes,omitempty"`
	Reason    string         `json:"reason,omitempty"`
	MS        int            `json:"ms"`
	ProcessMS int64          `json:"processMs"`
}

func runNakata(ctx context.Context, cropped []byte) (maskResult, error) {
	var result maskResult
	dir, err := filepath.Abs("../experiments/nakata")
	if err != nil {
		return result, err
	}
	cmd := exec.CommandContext(ctx, filepath.Join(dir, ".venv/bin/python"), "-B", "preview.py")
	cmd.Dir = dir
	cmd.Env = []string{"PYTHONNOUSERSITE=1", "OPENBLAS_NUM_THREADS=1"}
	cmd.Stdin = bytes.NewReader(cropped)
	start := time.Now()
	out, err := cmd.Output()
	if err != nil {
		return result, err
	}
	err = json.Unmarshal(out, &result)
	result.ProcessMS = time.Since(start).Milliseconds()
	return result, err
}

func nakataPreview(r *web.Request, cropped []byte) *web.Response {
	select {
	case nakataSlot <- struct{}{}:
		defer func() { <-nakataSlot }()
	default:
		return problem(http.StatusTooManyRequests, "Nakata is busy. Try again in a moment.")
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	result, err := runNakata(ctx, cropped)
	if err != nil {
		return problem(http.StatusServiceUnavailable, "Nakata couldn’t run. Check the local Python environment and models.")
	}
	return web.JSON(result).WithHeader("Cache-Control", "no-store")
}
