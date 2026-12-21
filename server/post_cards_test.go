package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"
)

const cardHTML = `<head><meta property="og:type" content="website"><meta property="og:title" content="Home"><meta property="og:description" content="Home"><meta property="og:image" content="generic"><meta property="og:image:width" content="1200"></head>`

func TestPostCards(t *testing.T) {
	const board = "danbooru.donmai.us"
	key := ratingCacheKey(board, 123)
	old, exists := postMetaCache[key]
	defer func() {
		if exists {
			postMetaCache[key] = old
		} else {
			delete(postMetaCache, key)
		}
	}()
	files := http.FS(fstest.MapFS{"index.html": {Data: []byte(cardHTML)}})
	handler := siteHandler(http.NotFoundHandler(), []string{"test.local"}, files, cardSite{})
	for _, rating := range []string{"g", "s", "gs", "q", "e", "", "unknown"} {
		m := publicPostMeta{Rating: rating, Artist: `a"><bad>`, FileURL: "https://cdn.example/a.mp4", PreviewURL: "https://cdn.example/a.jpg"}
		postMetaCache[key] = cachedPostMeta{meta: m, until: time.Now().Add(time.Minute)}
		req := httptest.NewRequest("GET", "https://test.local/posts/"+board+"/123?tags=private", nil)
		req.Header.Set("Accept", "*/*")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		got := rec.Body.String()
		if rec.Code != 200 {
			t.Fatal(rec.Code)
		}
		switch rating {
		case "g", "s", "gs":
			if !strings.Contains(got, "a.jpg") || !strings.Contains(got, "a.mp4") || !strings.Contains(got, "&lt;bad&gt;") || strings.Contains(got, "private") || strings.Contains(got, "1200") {
				t.Error(got)
			}
		default:
			if got != cardHTML {
				t.Errorf("rating %q leaked: %s", rating, got)
			}
		}
	}
}

func TestPostMedia(t *testing.T) {
	m := publicPostMeta{Rating: "g", PreviewURL: "https://cdn.example/thumb.jpg", FileURL: "https://cdn.example/a.gif?v=2"}
	render := func() string { return string(postCard([]byte(cardHTML), "yande.re", 42, m)) }
	if !strings.Contains(render(), "a.gif?v=2") {
		t.Error(render())
	}
	m.Unavailable = true
	if render() != cardHTML {
		t.Error(render())
	}
	m.Unavailable = false
	m.FileURL = "http://bad.example/x.webm"
	if !strings.Contains(render(), "thumb.jpg") || strings.Contains(render(), "bad.example") {
		t.Error(render())
	}
}

func TestDiscordLogos(t *testing.T) {
	old := webhookSiteBase
	defer func() { webhookSiteBase = old }()
	webhookSiteBase = "https://test.local"
	data, err := buildDiscordPayload(webhookRow{}, webhookConfig{}, []resolvedDeliveryItem{{}, {Rating: "g"}})
	if err != nil || !strings.Contains(string(data), `"avatar_url":"https://test.local/icon-512.png"`) || strings.Count(string(data), `"icon_url":"https://test.local/icon-192.png"`) != 2 || !strings.Contains(string(data), "rating: g") {
		t.Fatalf("%s %v", data, err)
	}
}
