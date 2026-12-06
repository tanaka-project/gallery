package main

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"go.laravel.com/config"
)

// A full favorite import sends one JSON field per post ID. The framework's
// default limit of 1000 fields answered such a request with 413.
func TestFavoriteImportAcceptsFullList(t *testing.T) {
	env := config.NewEnv(map[string]string{
		"APP_KEY": "base64:" + strings.Repeat("A", 43) + "=",
		"APP_ENV": "testing",
	})
	app, err := newApp(env)
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()
	handler := appHandler(app)
	body := func(count int) string {
		ids := make([]string, count)
		for index := range ids {
			ids[index] = strconv.Itoa(index + 1)
		}
		return `{"postIds":[` + strings.Join(ids, ",") + `]}`
	}
	for _, tc := range []struct {
		count    int
		tooLarge bool
	}{{favoriteImportLimit, false}, {favoriteImportLimit + 100, true}} {
		req := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:8081/tanaka-api/profile/boards/danbooru.donmai.us/account/sync", strings.NewReader(body(tc.count)))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if (rec.Code == http.StatusRequestEntityTooLarge) != tc.tooLarge {
			t.Errorf("%d post IDs: got status %d: %s", tc.count, rec.Code, rec.Body.String())
		}
	}
}
