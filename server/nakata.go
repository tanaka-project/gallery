package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image/jpeg"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/config"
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
	if n == nil || !n.dev {
		return
	}
	accounts.Middleware(middleware.ThrottlePerMinute(30).WithBucket("nakata-preview")).Post("/avatar/preview", func(r *web.Request) *web.Response { return processAvatar(r, n, true) })
	accounts.Get("/nakata/status", n.status)
	accounts.Middleware(middleware.ThrottlePerMinute(15).WithBucket("nakata-example")).Post("/nakata/examples", n.example)
	accounts.Middleware(middleware.ThrottlePerMinute(30).WithBucket("nakata-reference")).Post("/nakata/reviews", n.reference)
	accounts.Middleware(middleware.ThrottlePerMinute(30).WithBucket("nakata-reference")).Post("/nakata/references", n.reference)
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

type maskExample struct {
	maskResult
	Comparison string          `json:"comparison"`
	Adjusted   *[2][2]float64  `json:"adjusted,omitempty"`
	Paths      json.RawMessage `json:"paths"`
}

func (n *nakata) example(r *web.Request) *web.Response {
	if auth.User[User](r.Context()) == nil {
		return loginRequired()
	}
	var sample maskExample
	body, err := io.ReadAll(http.MaxBytesReader(nil, r.Body, 360000))
	if err != nil || json.Unmarshal(body, &sample) != nil || sample.Model == "" {
		return problem(400, "Invalid example.")
	}
	raw, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(sample.Image, "data:image/jpeg;base64,"))
	cfg, decodeErr := jpeg.DecodeConfig(bytes.NewReader(raw))
	if err != nil || decodeErr != nil || cfg.Width != avatarOutputSize || cfg.Height != avatarOutputSize {
		return problem(400, "Invalid crop.")
	}
	sample.Image = ""
	id, err := saveExample("../experiments/nakata/out/examples", raw, sample)
	if err != nil {
		return problem(500, "Couldn’t save the example locally.")
	}
	return web.JSON(map[string]string{"id": id}).WithHeader("Cache-Control", "no-store")
}

func saveExample(root string, raw []byte, sample maskExample) (string, error) {
	data, err := json.MarshalIndent(sample, "", "  ")
	if err != nil {
		return "", err
	}
	if err = os.MkdirAll(root, 0700); err != nil {
		return "", err
	}
	dir, err := os.MkdirTemp(root, time.Now().UTC().Format("20060102-150405-"))
	if err != nil {
		return "", err
	}
	if err = os.WriteFile(filepath.Join(dir, "crop.jpg"), raw, 0600); err == nil {
		err = os.WriteFile(filepath.Join(dir, "fit.json"), data, 0600)
	}
	if err != nil {
		os.RemoveAll(dir)
		return "", err
	}
	return filepath.Base(dir), nil
}

type maskPlacement struct {
	X        float64 `json:"x"`
	Y        float64 `json:"y"`
	Rotation float64 `json:"rotation"`
	Size     float64 `json:"size"`
	Yaw      float64 `json:"yaw"`
}

type maskReference struct {
	Issues    []string             `json:"issues,omitempty"`
	Placement *maskPlacement       `json:"placement,omitempty"`
	Points    [][]float64          `json:"points,omitempty"`
	Example   string               `json:"example"`
	Anchors   map[string][]float64 `json:"anchors,omitempty"`
}

var exampleID = regexp.MustCompile(`^[0-9]{8}-[0-9]{6}-[0-9]+$`)

func (n *nakata) reference(r *web.Request) *web.Response {
	if auth.User[User](r.Context()) == nil {
		return loginRequired()
	}
	var ref maskReference
	body, err := io.ReadAll(http.MaxBytesReader(nil, r.Body, 4096))
	if err != nil || json.Unmarshal(body, &ref) != nil || !ref.valid() {
		return problem(400, "Invalid mask reference.")
	}
	if err := ref.save("../experiments/nakata/out/examples"); err != nil {
		return problem(500, "Couldn’t save the reference. Check the original examples folder.")
	}
	return web.JSON(map[string]any{"saved": true, "version": 2}).WithHeader("Cache-Control", "no-store")
}

func (ref maskReference) valid() bool {
	if !exampleID.MatchString(ref.Example) {
		return false
	}
	seen := map[string]bool{}
	for _, issue := range ref.Issues {
		if seen[issue] {
			return false
		}
		seen[issue] = true
		switch issue {
		case "Detection", "Placement", "Shape":
		case "Looks good", "Unsure":
			if len(ref.Issues) != 1 {
				return false
			}
		default:
			return false
		}
	}
	if p := ref.Placement; p != nil {
		if p.X < -1 || p.X > 1 || p.Y < -1 || p.Y > 1 || p.Rotation < -90 || p.Rotation > 90 || p.Size < 50 || p.Size > 160 || p.Yaw < -50 || p.Yaw > 50 {
			return false
		}
	}
	if ref.Points != nil {
		if len(ref.Points) != 28 {
			return false
		}
		for _, p := range ref.Points {
			if len(p) != 2 || p[0] < -1 || p[0] > 2 || p[1] < -1 || p[1] > 2 {
				return false
			}
		}
	}
	if ref.Anchors == nil {
		return ref.Placement != nil || len(ref.Issues) > 0 || ref.Points != nil
	}
	if len(ref.Anchors) != 8 {
		return false
	}
	for _, key := range []string{"leftCorner", "rightCorner", "bridge", "tip", "leftEye", "rightEye", "leftCheek", "rightCheek"} {
		p := ref.Anchors[key]
		if len(p) != 2 || p[0] < -1 || p[0] > 2 || p[1] < -1 || p[1] > 2 {
			return false
		}
	}
	return true
}

func (ref maskReference) save(root string) error {
	dir, err := os.OpenRoot(root)
	if err != nil {
		return err
	}
	defer dir.Close()
	if _, err = dir.Stat(filepath.Join(ref.Example, "fit.json")); err != nil {
		return err
	}
	data, err := json.MarshalIndent(ref, "", "  ")
	if err != nil {
		return err
	}
	name := "reference-" + time.Now().UTC().Format("20060102-150405.000000000") + ".json"
	file, err := dir.OpenFile(filepath.Join(ref.Example, name), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	_, err = file.Write(data)
	closeErr := file.Close()
	if err != nil {
		return err
	}
	return closeErr
}
