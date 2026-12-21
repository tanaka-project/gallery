package main

import (
	"go.laravel.com/config"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
)

// Optional integration test against the local, ignored experiment fixtures.
func TestNakataPreview(t *testing.T) {
	if os.Getenv("NAKATA_TEST_URL") == "" {
		t.Skip("requires local Nakata models and fixtures")
	}
	for _, name := range []string{"Anime000", "Pair000", "Tilt000"} {
		raw, err := os.ReadFile("../../nakata/experiments/anime-landmarks/out/" + name + ".png")
		if err != nil {
			t.Fatal(err)
		}
		jpeg, err := cropAndEncodeAvatar(raw, avatarCropInput{Size: 1})
		if err != nil {
			t.Fatal(err)
		}
		result, err := (&nakata{base: os.Getenv("NAKATA_TEST_URL"), token: os.Getenv("NAKATA_TOKEN")}).landmarks(t.Context(), jpeg)
		if err != nil {
			t.Fatal(err)
		}
		t.Log(name, result.MS, result.Reason)
		if name == "Pair000" {
			if result.Eyes != nil || result.Reason == "" {
				t.Fatal("expected fallback")
			}
		} else if len(result.Points) != 28 || len(result.Peaks) != 28 || result.Eyes == nil || result.Eyes[0][0] >= result.Eyes[1][0] {
			t.Fatal("expected ordered eyes")
		}
	}
}

func TestNakataContract(t *testing.T) {
	if newNakata(config.NewEnv(nil)) != nil {
		t.Fatal("default service must be disabled")
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		if r.URL.Path != "/v1/vision/landmarks" || r.Method != "POST" || r.Header.Get("Authorization") != "Bearer test-token" || r.Header.Get("Content-Type") != "image/jpeg" || string(raw) != "pixels" {
			t.Error("wrong request")
		}
		io.WriteString(w, `{"reason":"no face","faces":[],"model":"test","ms":9.1}`)
	}))
	defer srv.Close()
	n := newNakata(config.NewEnv(map[string]string{"NAKATA_URL": srv.URL + "/", "NAKATA_TOKEN": "test-token"}))
	if n == nil || n.dev {
		t.Fatal("expected production configuration")
	}
	result, err := n.landmarks(t.Context(), []byte("pixels"))
	if err != nil || result.Reason != "no face" || result.MS != 9.1 {
		t.Fatal(result, err)
	}
}
