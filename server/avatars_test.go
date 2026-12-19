package main

import (
	"bytes"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"testing"
)

func TestCropAndEncodeAvatarJPEGAndPNG(t *testing.T) {
	// 400x200 image: left half red, right half blue.
	img := image.NewRGBA(image.Rect(0, 0, 400, 200))
	for y := 0; y < 200; y++ {
		for x := 0; x < 400; x++ {
			if x < 200 {
				img.SetRGBA(x, y, color.RGBA{R: 220, G: 40, B: 40, A: 255})
			} else {
				img.SetRGBA(x, y, color.RGBA{R: 40, G: 80, B: 220, A: 255})
			}
		}
	}
	var jpgBuf bytes.Buffer
	if err := jpeg.Encode(&jpgBuf, img, &jpeg.Options{Quality: 95}); err != nil {
		t.Fatal(err)
	}

	// Crop the right half (x=0.5, y=0, size=1.0 -> 200x200 square on the blue side).
	out, err := cropAndEncodeAvatar(jpgBuf.Bytes(), avatarCropInput{X: 0.5, Y: 0, Size: 1})
	if err != nil {
		t.Fatalf("crop jpeg: %v", err)
	}
	decoded, format, err := image.Decode(bytes.NewReader(out))
	if err != nil {
		t.Fatalf("decode output: %v", err)
	}
	if format != "jpeg" {
		t.Fatalf("output format = %q, want jpeg", format)
	}
	if b := decoded.Bounds(); b.Dx() != avatarOutputSize || b.Dy() != avatarOutputSize {
		t.Fatalf("output size = %dx%d, want %dx%d", b.Dx(), b.Dy(), avatarOutputSize, avatarOutputSize)
	}
	// Center pixel should be strongly blue.
	r, _, b, _ := decoded.At(avatarOutputSize/2, avatarOutputSize/2).RGBA()
	if b <= r*2 {
		t.Fatalf("expected blue crop center, got r=%d b=%d", r>>8, b>>8)
	}

	// Transparent PNG should composite over avatarBackfillColor, not black.
	pngImg := image.NewNRGBA(image.Rect(0, 0, 64, 64))
	var pngBuf bytes.Buffer
	if err := png.Encode(&pngBuf, pngImg); err != nil {
		t.Fatal(err)
	}
	pngOut, err := cropAndEncodeAvatar(pngBuf.Bytes(), avatarCropInput{X: 0, Y: 0, Size: 1})
	if err != nil {
		t.Fatalf("crop transparent png: %v", err)
	}
	decPng, _, err := image.Decode(bytes.NewReader(pngOut))
	if err != nil {
		t.Fatal(err)
	}
	pr, pg, pb, _ := decPng.At(128, 128).RGBA()
	diff := absInt(int(pr>>8)-int(avatarBackfillColor.R)) +
		absInt(int(pg>>8)-int(avatarBackfillColor.G)) +
		absInt(int(pb>>8)-int(avatarBackfillColor.B))
	if diff > 15 {
		t.Fatalf("transparent PNG did not backfill cleanly: got (%d,%d,%d), want near (%d,%d,%d)",
			pr>>8, pg>>8, pb>>8, avatarBackfillColor.R, avatarBackfillColor.G, avatarBackfillColor.B)
	}
}

func TestValidCropAndToken(t *testing.T) {
	if !validCrop(avatarCropInput{X: 0, Y: 0, Size: 1}) {
		t.Error("expected full crop to be valid")
	}
	if validCrop(avatarCropInput{X: -0.1, Y: 0, Size: 0.5}) {
		t.Error("expected negative x to be invalid")
	}
	if validCrop(avatarCropInput{X: 0, Y: 0, Size: 0.01}) {
		t.Error("expected tiny crop to be invalid")
	}
	tok, err := newAvatarToken()
	if err != nil {
		t.Fatal(err)
	}
	if !validAvatarToken(tok) {
		t.Errorf("generated token %q should be valid", tok)
	}
	if validAvatarToken("../etc/passwd") || validAvatarToken("ABCDEF0123456789ABCDEF0123456789") {
		t.Error("invalid tokens should be rejected")
	}
}

func TestPickStaticImageURL(t *testing.T) {
	got := pickStaticImageURL("https://danbooru.donmai.us",
		"https://cdn.donmai.us/sample/abc.webp",
		"https://cdn.donmai.us/sample/abc.jpg",
	)
	if got != "https://cdn.donmai.us/sample/abc.jpg" {
		t.Fatalf("got %q, want jpg candidate", got)
	}
	if pickStaticImageURL("https://danbooru.donmai.us", "https://cdn.donmai.us/data/foo.mp4") != "" {
		t.Fatal("expected video URL to be rejected")
	}
}

func absInt(v int) int {
	if v < 0 {
		return -v
	}
	return v
}
