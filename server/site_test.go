package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func TestSiteHandler(t *testing.T) {
	assets := http.FS(fstest.MapFS{
		"index.html":        {Data: []byte("<html>Tanaka</html>")},
		"assets/app.js":     {Data: []byte("console.log('Tanaka')")},
		"service-worker.js": {Data: []byte("self.addEventListener('install',()=>{})")},
	})
	api := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusAccepted)
	})
	handler := siteHandler(api, []string{"tanaka.example"}, assets, cardSite{})
	for _, tc := range []struct {
		method, url, origin, cache string
		status                     int
	}{
		{"GET", "http://tanaka.example/healthz", "", "no-store", 204},
		{"GET", "http://other.example/healthz", "", "no-store", 403},
		{"GET", "http://tanaka.example/posts/357", "", "no-cache", 200},
		{"GET", "http://tanaka.example/assets/app.js", "", "public, max-age=31536000, immutable", 200},
		{"GET", "http://tanaka.example/assets/missing.js", "", "no-store", 404},
		{"GET", "http://tanaka.example/service-worker.js", "", "no-cache", 200},
		{"POST", "http://tanaka.example/tanaka-api/account", "https://tanaka.example", "no-store", 202},
		{"POST", "http://tanaka.example/tanaka-api/account", "https://other.example", "no-store", 403},
	} {
		req := httptest.NewRequest(tc.method, tc.url, nil)
		req.Header.Set("Accept", "text/html")
		if tc.origin != "" {
			req.Header.Set("Origin", tc.origin)
		}
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != tc.status || rec.Header().Get("Cache-Control") != tc.cache {
			t.Errorf("%s %s: got status %d, cache %q", tc.method, tc.url, rec.Code, rec.Header().Get("Cache-Control"))
		}
		if strings.HasSuffix(tc.url, "/posts/357") && !strings.Contains(rec.Header().Get("Content-Security-Policy"), "script-src 'self'") {
			t.Errorf("the app page was served without a script policy")
		}
	}
}

func TestAlbumPreview(t *testing.T) {
	html := `<meta name="description" content="Home"><meta property="og:title" content="Home"><meta property="og:description" content="Home"><meta property="og:image" content="https://tanaka.example/card.png">`
	files := http.FS(fstest.MapFS{"index.html": {Data: []byte(html)}})
	handler := siteHandler(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { t.Fatal("preview called the API") }), []string{"tanaka.example"}, files, cardSite{})
	for route, title := range map[string]string{"shared": "Shared album on Tanaka", "invite": "Album invitation on Tanaka"} {
		var previous string
		for _, token := range []string{"secret-one", "secret-two"} {
			req := httptest.NewRequest("GET", "https://tanaka.example/albums/"+route+"/"+token+"?name=private", nil)
			req.Header.Set("Accept", "*/*")
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)
			body := rec.Body.String()
			if rec.Code != 200 || !strings.Contains(body, title) || strings.Contains(body, "Home") || !strings.Contains(body, "https://tanaka.example/card.png") || strings.Contains(body, token) || strings.Contains(body, "private") || (previous != "" && previous != body) || rec.Header().Get("Referrer-Policy") != "strict-origin" {
				t.Fatalf("unexpected preview %d %s", rec.Code, body)
			}
			previous = body
		}
	}
}
