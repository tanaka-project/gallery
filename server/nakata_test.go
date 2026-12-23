package main

import (
	"encoding/json"
	"go.laravel.com/config"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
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

func TestMaskExample(t *testing.T) {
	root := t.TempDir()
	var sample maskExample
	if err := json.Unmarshal([]byte(`{"model":"test","eyes":[[0,0],[1,1]],"adjusted":[[0.2,0],[1,1]],"paths":{"Wrap":{"outline":"M1,1Z"}}}`), &sample); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		id, err := saveExample(root, []byte("original"), sample)
		if err != nil {
			t.Fatal(err)
		}
		crop, err := os.ReadFile(filepath.Join(root, id, "crop.jpg"))
		if err != nil || string(crop) != "original" {
			t.Fatal("crop changed")
		}
		data, err := os.ReadFile(filepath.Join(root, id, "fit.json"))
		var fit maskExample
		if err != nil || json.Unmarshal(data, &fit) != nil || fit.Model != "test" || fit.Eyes == nil || fit.Adjusted == nil || fit.Eyes[0][0] != 0 || fit.Adjusted[0][0] != .2 || len(fit.Paths) == 0 {
			t.Fatal("missing comparison")
		}
	}
	entries, err := os.ReadDir(root)
	if err != nil || len(entries) != 2 {
		t.Fatal("examples must not overwrite one another")
	}
}

func TestMaskReference(t *testing.T) {
	root := t.TempDir()
	id, err := saveExample(root, []byte("original"), maskExample{})
	if err != nil {
		t.Fatal(err)
	}
	ref := maskReference{Example: id, Anchors: map[string][]float64{}}
	for _, key := range []string{"leftCorner", "rightCorner", "bridge", "tip", "leftEye", "rightEye", "leftCheek", "rightCheek"} {
		ref.Anchors[key] = []float64{.3, .7}
	}
	if !ref.valid() {
		t.Fatal("valid reference rejected")
	}
	for range 2 {
		if err := ref.save(root); err != nil {
			t.Fatal(err)
		}
	}
	files, err := filepath.Glob(filepath.Join(root, id, "reference-*.json"))
	if err != nil || len(files) != 2 {
		t.Fatal("expected separate reference versions")
	}
	ref.Example = "../" + id
	if ref.valid() {
		t.Fatal("accepted path")
	}
	ref.Example = id
	delete(ref.Anchors, "tip")
	if ref.valid() {
		t.Fatal("accepted incomplete reference")
	}
}

func TestMaskReview(t *testing.T) {
	ref := maskReference{Example: "20261223-123456-12", Issues: []string{"Detection", "Placement"}}
	if !ref.valid() {
		t.Fatal("rating alone must be enough")
	}
	ref.Issues = append(ref.Issues, "Looks good")
	if ref.valid() {
		t.Fatal("conflicting ratings")
	}
	ref.Issues = nil
	ref.Placement = &maskPlacement{Size: 100, Rotation: 15, Yaw: -20}
	if !ref.valid() {
		t.Fatal("placement alone must be enough")
	}
	ref.Points = [][]float64{{.4, .4}}
	if ref.valid() {
		t.Fatal("accepted incomplete landmarks")
	}
	for len(ref.Points) < 28 {
		ref.Points = append(ref.Points, []float64{.5, .5})
	}
	if !ref.valid() {
		t.Fatal("valid corrections rejected")
	}
}
