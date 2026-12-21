package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/middleware"
	"go.laravel.com/routing"
	"go.laravel.com/web"
)

type nakata struct {
	base, token string
	dev         bool
}

func newNakata(env *config.Env) *nakata {
	base := strings.TrimRight(env.String("NAKATA_URL", ""), "/")
	token := env.String("NAKATA_TOKEN", "")
	u, err := url.Parse(base)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") || token == "" {
		return nil
	}
	return &nakata{base, token, os.Getenv("TANAKA_NAKATA_PREVIEW") == "1" && base == "http://127.0.0.1:8097"}
}

func (n *nakata) register(accounts *routing.Router) {
	accounts.Middleware(middleware.ThrottlePerMinute(30).WithBucket("avatar-fit")).Post("/avatar/fit", n.fit)
	if n == nil || !n.dev {
		return
	}
	accounts.Middleware(middleware.ThrottlePerMinute(30).WithBucket("nakata-preview")).Post("/avatar/preview", func(r *web.Request) *web.Response { return processAvatar(r, n) })
	accounts.Get("/nakata/status", n.status)
	accounts.Middleware(middleware.ThrottlePerMinute(15).WithBucket("nakata-label")).Post("/nakata/annotations", n.annotate)
}

type maskResult struct {
	Eyes   *[2][2]float64 `json:"eyes,omitempty"`
	Faces  [][5]float64   `json:"faces"`
	Crop   []float64      `json:"crop,omitempty"`
	Points [][2]float64   `json:"points,omitempty"`
	Peaks  []float64      `json:"peaks,omitempty"`
	Model  string         `json:"model"`
	Image  string         `json:"image,omitempty"`
	Reason string         `json:"reason,omitempty"`
	MS     float64        `json:"ms"`
}

var nakataClient = http.Client{Timeout: 12 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func (n *nakata) request(ctx context.Context, path, kind string, body []byte, result any) error {
	method := http.MethodPost
	if body == nil {
		method = http.MethodGet
	}
	req, err := http.NewRequestWithContext(ctx, method, n.base+path, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+n.token)
	if kind != "" {
		req.Header.Set("Content-Type", kind)
	}
	response, err := nakataClient.Do(req)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode/100 != 2 {
		return fmt.Errorf("Nakata returned %d", response.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(response.Body, 16384)).Decode(result)
}

func (n *nakata) landmarks(ctx context.Context, cropped []byte) (maskResult, error) {
	var result maskResult
	if err := n.request(ctx, "/v1/vision/landmarks", "image/jpeg", cropped, &result); err != nil {
		return result, err
	}
	if result.Model == "" || (result.Reason == "" && result.Eyes == nil) || (result.Eyes != nil && (len(result.Points) != 28 || len(result.Peaks) != 28 || len(result.Crop) != 4)) {
		return result, fmt.Errorf("invalid Nakata response")
	}
	return result, nil
}

func (n *nakata) preview(r *web.Request, cropped []byte) *web.Response {
	result, err := n.landmarks(r.Context(), cropped)
	if err != nil {
		return problem(503, "Nakata couldn’t run. Check the local Nakata service.")
	}
	result.Image = "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(cropped)
	return web.JSON(result).WithHeader("Cache-Control", "no-store")
}

// Only an owner's existing avatar can be sent for fitting. Never re-fetch a
// board image or change the profile. A missing service uses the original mask.
func (n *nakata) fit(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	fallback := func() *web.Response {
		return web.JSON(map[string]bool{"fitted": false}).WithHeader("Cache-Control", "no-store")
	}
	if n == nil {
		return fallback()
	}
	var input struct {
		URL string `json:"url"`
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 1024)
	if r.JSONInto(&input) != nil {
		return problem(400, "Invalid avatar.")
	}
	token := strings.TrimPrefix(input.URL, "/tanaka-api/avatars/")
	if !validAvatarToken(token) {
		return fallback()
	}
	row, err := db.SelectOne[avatarBlobRow](r.Context(), "select content_type, data from user_avatars where user_id = ? and token = ?", user.ID, token)
	if err != nil {
		return fallback()
	}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	result, err := n.landmarks(ctx, row.Data)
	if err != nil || result.Reason != "" {
		return fallback()
	}
	result.Image = ""
	return web.JSON(result).WithHeader("Cache-Control", "no-store")
}

func (n *nakata) status(r *web.Request) *web.Response {
	if auth.User[User](r.Context()) == nil {
		return loginRequired()
	}
	var result map[string]any
	if n.request(r.Context(), "/v1/capabilities", "", nil, &result) != nil {
		return problem(503, "Nakata is unavailable.")
	}
	return web.JSON(result).WithHeader("Cache-Control", "no-store")
}

func (n *nakata) annotate(r *web.Request) *web.Response {
	if auth.User[User](r.Context()) == nil {
		return loginRequired()
	}
	body, err := io.ReadAll(http.MaxBytesReader(nil, r.Body, 360000))
	if err != nil {
		return problem(400, "Invalid annotation.")
	}
	var result struct {
		ID string `json:"id"`
	}
	if n.request(r.Context(), "/dev/annotations", "application/json", body, &result) != nil {
		return problem(503, "Annotation failed. Preview again and check Nakata.")
	}
	return web.JSON(result).WithHeader("Cache-Control", "no-store")
}
