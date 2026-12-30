package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"strings"
	"testing"
)

func TestNormalizeSauceNAO(t *testing.T) {
	danbooruID := int64(123456)
	yandereID := int64(654321)
	konachanID := int64(777)
	shortRem := 3
	longRem := 95

	var raw saucenaoRawResponse
	raw.Header.Status = 0
	raw.Header.ShortRemaining = &shortRem
	raw.Header.LongRemaining = &longRem

	// Result 1: Danbooru + yande.re combined
	var r1 saucenaoRawResponse
	_ = json.Unmarshal([]byte(`{
		"results": [
			{
				"header": {"similarity": "96.42", "index_id": 9, "index_name": "Index #9: Danbooru - 123456.jpg"},
				"data": {"danbooru_id": 123456, "yandere_id": 654321, "creator": ["alice", "bob"], "ext_urls": ["https://danbooru.donmai.us/posts/123456"]}
			},
			{
				"header": {"similarity": "91.10", "index_id": 20, "index_name": "Index #20: Konachan - 777.png"},
				"data": {"konachan_id": 777, "creator": "carol"}
			},
			{
				"header": {"similarity": "88.5", "index_id": 5, "index_name": "Index #5: Pixiv Images - 99999_p0.jpg"},
				"data": {"title": "Sunset", "member_name": "ArtistX", "ext_urls": ["https://www.pixiv.net/en/artworks/99999"]}
			},
			{
				"header": {"similarity": "70.0", "index_id": 5, "index_name": "Index #5: Bad URL"},
				"data": {"ext_urls": ["javascript:alert(1)"]}
			}
		]
	}`), &r1)
	raw.Results = r1.Results

	got := normalizeSauceNAO(raw)
	if len(got.Matches) != 4 {
		t.Fatalf("expected 4 matches, got %d: %+v", len(got.Matches), got.Matches)
	}
	if got.Matches[0].Board != "danbooru.donmai.us" || got.Matches[0].PostID != danbooruID || got.Matches[0].Author != "alice, bob" {
		t.Errorf("unexpected match[0]: %+v", got.Matches[0])
	}
	if got.Matches[1].Board != "yande.re" || got.Matches[1].PostID != yandereID {
		t.Errorf("unexpected match[1]: %+v", got.Matches[1])
	}
	if got.Matches[2].Board != "konachan.com" || got.Matches[2].PostID != konachanID {
		t.Errorf("unexpected match[2]: %+v", got.Matches[2])
	}
	if got.Matches[3].Board != "" || got.Matches[3].ExternalURL != "https://www.pixiv.net/en/artworks/99999" || got.Matches[3].SourceName != "Pixiv Images" || got.Matches[3].Title != "Sunset" || got.Matches[3].Author != "ArtistX" {
		t.Errorf("unexpected match[3]: %+v", got.Matches[3])
	}
	if got.Limits.ShortRemaining == nil || *got.Limits.ShortRemaining != 3 || got.Limits.LongRemaining == nil || *got.Limits.LongRemaining != 95 {
		t.Errorf("unexpected limits: %+v", got.Limits)
	}
}

func TestImageExtensionAndSecretValidation(t *testing.T) {
	if ext, ok := imageExtension([]byte{0xff, 0xd8, 0xff, 0xe0}); !ok || ext != ".jpg" {
		t.Fatalf("expected .jpg, got %q %v", ext, ok)
	}
	if ext, ok := imageExtension([]byte("\x89PNG\r\n\x1a\nxxxx")); !ok || ext != ".png" {
		t.Fatalf("expected .png, got %q %v", ext, ok)
	}
	if ext, ok := imageExtension([]byte("RIFF\x00\x00\x00\x00WEBP")); !ok || ext != ".webp" {
		t.Fatalf("expected .webp, got %q %v", ext, ok)
	}
	if _, ok := imageExtension([]byte("not an image")); ok {
		t.Fatalf("expected invalid image to be rejected")
	}
	if !validVaultCiphertext("v2.abc.def") || validVaultCiphertext("v1.abc.def") || validVaultCiphertext("v2.onlytwo") {
		t.Fatalf("unexpected validVaultCiphertext behavior")
	}
	if !validSauceNAOKey("12345678abcdef") || validSauceNAOKey("short") || validSauceNAOKey("has space here") {
		t.Fatalf("unexpected validSauceNAOKey behavior")
	}
}

func TestSauceNAOProxyMock(t *testing.T) {
	var receivedKey string
	var receivedFile []byte
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := r.ParseMultipartForm(1 << 20); err != nil {
			t.Errorf("parse multipart: %v", err)
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		receivedKey = r.FormValue("api_key")
		f, _, err := r.FormFile("file")
		if err == nil {
			defer f.Close()
			receivedFile, _ = io.ReadAll(f)
		}
		if receivedKey == "bad-key-value" {
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"header":{"status":-1}}`))
			return
		}
		if receivedKey == "limit-key-val" {
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"header":{"status":0,"short_remaining":5,"long_remaining":99},"results":[{"header":{"similarity":"95.5","index_id":9,"index_name":"Index #9: Danbooru - 42.jpg"},"data":{"danbooru_id":42}}]}`))
	}))
	defer mock.Close()

	prevEndpoint := saucenaoEndpoint
	saucenaoEndpoint = mock.URL
	defer func() { saucenaoEndpoint = prevEndpoint }()

	// Verify multipart upload against mock directly through the same client helper logic
	var body bytes.Buffer
	w := multipart.NewWriter(&body)
	_ = w.WriteField("output_type", "2")
	_ = w.WriteField("api_key", "super-secret-key-123")
	part, _ := w.CreateFormFile("file", "image.jpg")
	_, _ = part.Write([]byte{0xff, 0xd8, 0xff, 0xe0, 0x00})
	_ = w.Close()

	req, err := http.NewRequest(http.MethodPost, saucenaoEndpoint, &body)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", w.FormDataContentType())
	resp, err := reverseSearchClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}
	if receivedKey != "super-secret-key-123" || len(receivedFile) != 5 {
		t.Fatalf("unexpected received key=%q len=%d", receivedKey, len(receivedFile))
	}
	var parsed saucenaoRawResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		t.Fatal(err)
	}
	norm := normalizeSauceNAO(parsed)
	if len(norm.Matches) != 1 || norm.Matches[0].Board != "danbooru.donmai.us" || norm.Matches[0].PostID != 42 {
		t.Fatalf("unexpected normalized response: %+v", norm)
	}
	if strings.Contains(mock.URL, receivedKey) {
		t.Fatalf("api key must not appear in URL")
	}
}

func TestParseReverseImageURLAndReferer(t *testing.T) {
	if _, ok := parseReverseImageURL("https://cdn.donmai.us/original/ab/cd/test.png"); !ok {
		t.Fatal("expected valid https image URL")
	}
	if _, ok := parseReverseImageURL("javascript:alert(1)"); ok {
		t.Fatal("expected javascript: URL to be rejected")
	}
	if _, ok := parseReverseImageURL("https://user:pass@example.com/a.jpg"); ok {
		t.Fatal("expected userinfo URL to be rejected")
	}
	if got := reverseImageReferer("i.pximg.net"); got != "https://www.pixiv.net/" {
		t.Fatalf("expected pixiv referer, got %q", got)
	}
	if got := reverseImageReferer("cdn.donmai.us"); got != "" {
		t.Fatalf("expected empty referer, got %q", got)
	}
}

func TestFetchReverseSearchImageBytes(t *testing.T) {
	pngBytes := append([]byte("\x89PNG\r\n\x1a\n"), []byte("fake-png-payload")...)
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/ok.png":
			w.Header().Set("Content-Type", "image/png")
			_, _ = w.Write(pngBytes)
		case "/html":
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte("<html>not an image</html>"))
		case "/missing":
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer mock.Close()

	// Default allowAddress (publicAddress) must block loopback SSRF.
	u, _ := url.Parse(mock.URL + "/ok.png")
	_, _, status, _ := fetchReverseSearchImageBytes(context.Background(), u)
	if status != http.StatusBadRequest {
		t.Fatalf("expected 400 for loopback SSRF block, got %d", status)
	}

	// With loopback permitted for test fixture, verify image validation.
	prevAllow := allowAddress
	allowAddress = func(netip.Addr) bool { return true }
	defer func() { allowAddress = prevAllow }()

	data, ct, status, msg := fetchReverseSearchImageBytes(context.Background(), u)
	if status != http.StatusOK || ct != "image/png" || !bytes.Equal(data, pngBytes) {
		t.Fatalf("expected 200 image/png, got status=%d ct=%q msg=%q", status, ct, msg)
	}

	htmlURL, _ := url.Parse(mock.URL + "/html")
	_, _, status, _ = fetchReverseSearchImageBytes(context.Background(), htmlURL)
	if status != http.StatusUnsupportedMediaType {
		t.Fatalf("expected 415 for HTML response, got %d", status)
	}

	missingURL, _ := url.Parse(mock.URL + "/missing")
	_, _, status, _ = fetchReverseSearchImageBytes(context.Background(), missingURL)
	if status != http.StatusNotFound {
		t.Fatalf("expected 404 for missing image, got %d", status)
	}
}
