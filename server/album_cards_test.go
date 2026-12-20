package main

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"testing/fstest"

	"go.laravel.com/config"
	"go.laravel.com/crypt"
)

func TestLinkCard(t *testing.T) {
	databaseURL := os.Getenv("TANAKA_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TANAKA_TEST_DATABASE_URL to run the shared albums integration test")
	}

	env := config.NewEnv(map[string]string{
		"APP_KEY": crypt.GenerateKey(crypt.AES256GCM), "DATABASE_URL": databaseURL, "MAIL_MAILER": "memory",
	})
	app, err := newApp(env)
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()
	server := httptest.NewServer(appHandler(app))
	defer server.Close()

	owner := newBrowserClient(t)

	stranger := newBrowserClient(t)

	emailOwner := strings.ToLower(rand.Text()) + "@example.invalid"

	emailStranger := strings.ToLower(rand.Text()) + "@example.invalid"
	password := rand.Text()
	defer cleanUpAccounts(app, emailOwner, emailStranger)

	for _, reg := range []struct {
		client *browserClient
		name   string
		email  string
	}{
		{owner, "Illya", emailOwner},

		{stranger, "Chloe", emailStranger},
	} {
		reg.client.call(t, server.URL, "GET", accountPrefix, "", http.StatusOK)
		body, _ := json.Marshal(accountInput{Name: reg.name, Email: reg.email, Password: password})
		registerThroughMail(t, reg.client, server.URL, string(body))
	}

	// Owner creates and renames an album.
	created := owner.call(t, server.URL, "POST", "/tanaka-api/albums", `{"title":"First"}`, http.StatusCreated)
	albumID := int64(created["id"].(float64))
	albumPath := fmt.Sprintf("/tanaka-api/albums/%d", albumID)

	renamed := owner.call(t, server.URL, "PATCH", albumPath, `{"title":"Summer & winter"}`, http.StatusOK)
	if renamed["title"] != "Summer & winter" {
		t.Fatalf("expected renamed title, got %+v", renamed)
	}

	// Owner adds an item with rating.
	owner.call(t, server.URL, "POST", albumPath+"/items",
		`{"board":"danbooru.donmai.us","postId":101,"rating":"g","tags":{"board":"danbooru.donmai.us","postId":101,"rating":"g","tags":"sky"}}`,
		http.StatusOK)

	original := boardProxyClient
	defer func() { boardProxyClient = original }()
	rating := "s"
	boardProxyClient = &http.Client{Transport: cardFixture(func(r *http.Request) (*http.Response, error) {
		var buf bytes.Buffer
		if r.URL.Path == "/posts/101.json" {
			fmt.Fprintf(&buf, `{"id":101,"rating":"%s","file_ext":"jpg","file_url":"https://board.example/file.jpg"}`, rating)
		} else if r.URL.Host == "board.example" {
			jpeg.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 50, 40)), nil)
		} else {
			return nil, fmt.Errorf("unexpected request %s", r.URL)
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(&buf), Header: http.Header{"Content-Type": []string{"application/json"}}}, nil
	})}
	files := http.FS(fstest.MapFS{"index.html": {Data: []byte(`<meta property="og:title" content="Home"><meta property="og:image" content="generic">`)}})
	handler := siteHandler(app, []string{"test.local"}, files, cardSite{app.Context, "https://test.local"})
	read := func(path string, status int) string {
		t.Helper()
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest("GET", "https://test.local"+path, nil))
		if rec.Code != status {
			t.Fatalf("%s got %d", path, rec.Code)
		}
		return rec.Body.String()
	}
	for _, invite := range []bool{false, true} {
		endpoint := albumPath + "/access/card"
		var token, path, revoke string
		if invite {
			inv := owner.call(t, server.URL, "POST", albumPath+"/access/invites", "", 201)
			token = inv["token"].(string)
			path = "/albums/invite/" + token
			endpoint += "?invite=" + fmt.Sprint(inv["id"])
			revoke = albumPath + "/access/invites/" + fmt.Sprint(inv["id"])
		} else {
			token = owner.call(t, server.URL, "PUT", albumPath+"/share", "", 200)["shareToken"].(string)
			path = "/albums/shared/" + token
			revoke = albumPath + "/share"
		}
		call := func(method, body string, status int) map[string]any {
			t.Helper()
			return owner.call(t, server.URL, method, endpoint, body, status)
		}
		input := fmt.Sprintf(`{"token":"%s","items":[{"board":"danbooru.donmai.us","postId":101}]}`, token)
		stranger.call(t, server.URL, "POST", endpoint, input, 404)
		rating = "s"
		failure := call("POST", input, 422)
		if failure["pictureNumber"] != float64(1) || !strings.Contains(failure["message"].(string), "danbooru.donmai.us #101") {
			t.Fatal(failure)
		}
		rating = "g"
		missing := strings.Replace(input, `}]}`, `},{"board":"danbooru.donmai.us","postId":102}]}`, 1)
		failure = call("POST", missing, 404)
		if failure["pictureNumber"] != float64(2) || !strings.Contains(failure["message"].(string), "#102") {
			t.Fatal(failure)
		}
		draft := call("POST", input, 200)
		url := "/og/" + draft["key"].(string) + ".jpg"
		read(url, 404)
		if !strings.Contains(read(path, 200), "generic") {
			t.Fatal("draft became public")
		}
		call("PUT", fmt.Sprintf(`{"key":"%s"}`, draft["key"]), 200)
		if call("GET", "", 200)["image"] != draft["image"] {
			t.Fatal("preview changed")
		}
		if body := read(path, 200); !strings.Contains(body, "Summer &amp; winter") || !strings.Contains(body, url) || strings.Contains(body, token) {
			t.Fatalf("bad meta %s", body)
		}
		cfg, err := jpeg.DecodeConfig(strings.NewReader(read(url, 200)))
		if err != nil || cfg.Width != 1200 || cfg.Height != 630 {
			t.Fatal("bad JPEG", err)
		}
		replacement := call("POST", input, 200)
		read(url, 200)
		call("PUT", fmt.Sprintf(`{"key":"%s"}`, replacement["key"]), 200)
		read(url, 404)
		url = "/og/" + replacement["key"].(string) + ".jpg"
		read(url, 200)
		if !invite {
			call("DELETE", fmt.Sprintf(`{"token":"%s"}`, token), 200)
			read(url, 404)
			replacement = call("POST", input, 200)
			call("PUT", fmt.Sprintf(`{"key":"%s"}`, replacement["key"]), 200)
			url = "/og/" + replacement["key"].(string) + ".jpg"
		}
		owner.call(t, server.URL, "DELETE", revoke, "", 200)
		read(url, 404)
		if !strings.Contains(read(path, 200), "generic") {
			t.Fatal("revocation failed")
		}
	}
}

type cardFixture func(*http.Request) (*http.Response, error)

func (f cardFixture) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestCardLayout(t *testing.T) {
	for count, centers := range map[int][]image.Point{
		2: {{300, 315}, {900, 315}},
		3: {{344, 315}, {950, 155}, {950, 472}},
	} {
		card := image.NewRGBA(image.Rect(0, 0, 1200, 630))
		for i := range centers {
			var raw bytes.Buffer
			src := image.NewRGBA(image.Rect(0, 0, 8, 16))
			for y := range 16 {
				for x := range 8 {
					src.SetRGBA(x, y, color.RGBA{R: uint8(50 + i*60), A: 255})
				}
			}
			if err := jpeg.Encode(&raw, src, nil); err != nil {
				t.Fatal(err)
			}
			if err := paintCardPanel(t.Context(), card, raw.Bytes(), i, count); err != nil {
				t.Fatal(err)
			}
		}
		for i, p := range centers {
			if absInt(int(card.RGBAAt(p.X, p.Y).R)-(50+i*60)) > 5 {
				t.Fatal("panel order", count, i)
			}
		}
	}
}
