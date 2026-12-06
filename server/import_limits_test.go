package main

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"go.laravel.com/config"
)

// An import part sends up to 1000 favorites of three fields each. The
// framework's default limit of 1000 fields answered such a request with 413.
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
			ids[index] = `{"id":` + strconv.Itoa(index+1) + `,"at":1700000000000,"posted":1690000000000}`
		}
		return `{"items":[` + strings.Join(ids, ",") + `],"floor":1,"final":true}`
	}
	for _, tc := range []struct {
		count    int
		tooLarge bool
	}{{favoriteImportChunk, false}, {favoriteImportChunk + 100, true}} {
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
