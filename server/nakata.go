package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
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
	Eyes   *[2][2]float64 `json:"eyes,omitempty"`
	Faces  [][5]float64   `json:"faces"`
	Crop   []float64      `json:"crop,omitempty"`
	Points [][2]float64   `json:"points,omitempty"`
	Peaks  []float64      `json:"peaks,omitempty"`
	Model  string         `json:"model"`
	Image  string         `json:"image"`
	Reason string         `json:"reason,omitempty"`
	MS     int            `json:"ms"`
}

var nakataClient = http.Client{
	Timeout:       12 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

func runNakata(ctx context.Context, cropped []byte) (maskResult, error) {
	var result maskResult
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "http://127.0.0.1:8097/v1/landmarks", bytes.NewReader(cropped))
	if err != nil {
		return result, err
	}
	req.Header.Set("Content-Type", "image/jpeg")
	response, err := nakataClient.Do(req)
	if err != nil {
		return result, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return result, fmt.Errorf("Nakata returned %d", response.StatusCode)
	}
	if err = json.NewDecoder(io.LimitReader(response.Body, 16384)).Decode(&result); err != nil {
		return result, err
	}
	if result.Model == "" || (result.Reason == "" && result.Eyes == nil) || (result.Eyes != nil && (len(result.Points) != 28 || len(result.Peaks) != 28 || len(result.Crop) != 4)) {
		return result, fmt.Errorf("invalid Nakata response")
	}
	result.Image = "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(cropped)
	return result, nil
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
		return problem(http.StatusServiceUnavailable, "Nakata couldn’t run. Check the local Nakata service.")
	}
	return web.JSON(result).WithHeader("Cache-Control", "no-store")
}
