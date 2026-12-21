package main

import (
	"os"
	"testing"
)

// Optional integration test against the local, ignored experiment fixtures.
func TestNakataPreview(t *testing.T) {
	if os.Getenv("TANAKA_NAKATA_PREVIEW") != "1" {
		t.Skip("requires local Nakata models and fixtures")
	}
	for _, name := range []string{"Anime000", "Pair000", "Tilt000"} {
		raw, err := os.ReadFile("../experiments/nakata/out/" + name + ".png")
		if err != nil {
			t.Fatal(err)
		}
		jpeg, err := cropAndEncodeAvatar(raw, avatarCropInput{Size: 1})
		if err != nil {
			t.Fatal(err)
		}
		result, err := runNakata(t.Context(), jpeg)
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
