package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime/multipart"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"syscall"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/middleware"
	"go.laravel.com/routing"
	"go.laravel.com/web"
)

const (
	reverseSearchMaxBody  = 5 << 20
	reverseSearchMaxImage = 4 << 20
	reverseSearchMaxFetch = 12 << 20
	reverseSearchMaxKey   = 256
	reverseSearchMaxResp  = 2 << 20
)

var (
	saucenaoEndpoint    = "https://saucenao.com/search.php"
	reverseSearchClient = &http.Client{
		Timeout: 15 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	reverseImageFetchClient = newReverseImageFetchClient()
)

func newReverseImageFetchClient() *http.Client {
	dialer := &net.Dialer{
		Timeout: 5 * time.Second,
		// Control runs after DNS resolution, so a hostname or redirect cannot reach a private address.
		Control: func(_, address string, _ syscall.RawConn) error {
			host, _, err := net.SplitHostPort(address)
			if err != nil {
				return err
			}
			ip, err := netip.ParseAddr(host)
			if err != nil || !allowAddress(ip) {
				return errPrivateAddress
			}
			return nil
		},
	}
	transport := &http.Transport{
		Proxy:                 nil,
		DialContext:           dialer.DialContext,
		TLSHandshakeTimeout:   5 * time.Second,
		ResponseHeaderTimeout: 10 * time.Second,
		MaxIdleConnsPerHost:   4,
		IdleConnTimeout:       30 * time.Second,
	}
	return &http.Client{
		Timeout:   15 * time.Second,
		Transport: transport,
		CheckRedirect: func(next *http.Request, via []*http.Request) error {
			if len(via) >= 3 || (next.URL.Scheme != "http" && next.URL.Scheme != "https") || next.URL.Host == "" {
				return http.ErrUseLastResponse
			}
			return nil
		},
	}
}

func createProfileServiceSecrets(ctx context.Context) error {
	_, err := db.Exec(ctx, `create table profile_service_secrets (
		user_id bigint not null references users (id) on delete cascade,
		service varchar(32) not null,
		encrypted_key text not null,
		updated_at timestamp(3) with time zone not null default now(),
		primary key (user_id, service)
	)`)
	return err
}

func allowedServiceSecret(service string) bool {
	return service == "saucenao"
}

func validVaultCiphertext(blob string) bool {
	if !strings.HasPrefix(blob, "v2.") || len(blob) > 2048 {
		return false
	}
	parts := strings.Split(blob, ".")
	return len(parts) == 3 && len(parts[1]) > 0 && len(parts[2]) > 0
}

func registerReverseSearchRoutes(route *routing.Router) {
	profile := route.Prefix("/tanaka-api/profile").JSON()
	profile.Get("/services", listServiceSecrets)
	services := profile.Middleware(middleware.ThrottlePerMinute(20).WithBucket("service-secret"))
	services.Put("/services/{service}", saveServiceSecret)
	services.Delete("/services/{service}", deleteServiceSecret)

	// Multipart upload route: do not wrap in .JSON() so form uploads pass cleanly,
	// while still sitting in the web middleware group (session + CSRF).
	reverse := route.Prefix("/tanaka-api/reverse-search")
	reverse.Middleware(middleware.ThrottlePerMinute(12).WithBucket("reverse-search")).Post("/saucenao", searchSauceNAO).
		Limits(web.Limits{Uploads: reverseSearchMaxBody, Files: 1})
	reverse.Middleware(middleware.ThrottlePerMinute(20).WithBucket("reverse-search-fetch")).Post("/fetch-image", fetchReverseSearchImage)
}

func listServiceSecrets(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	rows, err := db.Select[struct {
		Service      string `db:"service"`
		EncryptedKey string `db:"encrypted_key"`
	}](r.Context(), "select service, encrypted_key from profile_service_secrets where user_id = ?", user.ID)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not load your saved service keys.")
	}
	result := make(map[string]string, len(rows))
	for _, row := range rows {
		result[row.Service] = row.EncryptedKey
	}
	return web.JSON(result).WithHeader("Cache-Control", "no-store")
}

func saveServiceSecret(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	service := r.PathValue("service")
	if !allowedServiceSecret(service) {
		return problem(http.StatusNotFound, "This service is not supported.")
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		Secret string `json:"secret"`
	}
	if err := r.JSONInto(&input); err != nil || !validVaultCiphertext(input.Secret) {
		return problem(http.StatusBadRequest, "Provide an encrypted service key.")
	}
	if _, err := db.Exec(r.Context(), `
		insert into profile_service_secrets (user_id, service, encrypted_key, updated_at)
		values (?, ?, ?, now())
		on conflict (user_id, service) do update
		set encrypted_key = excluded.encrypted_key, updated_at = now()
	`, user.ID, service, input.Secret); err != nil {
		return problem(http.StatusInternalServerError, "Could not save your service key.")
	}
	return web.JSON(map[string]bool{"saved": true}).WithHeader("Cache-Control", "no-store")
}

func deleteServiceSecret(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	service := r.PathValue("service")
	if !allowedServiceSecret(service) {
		return problem(http.StatusNotFound, "This service is not supported.")
	}
	if _, err := db.Exec(r.Context(), "delete from profile_service_secrets where user_id = ? and service = ?", user.ID, service); err != nil {
		return problem(http.StatusInternalServerError, "Could not remove your service key.")
	}
	return web.JSON(map[string]bool{"removed": true}).WithHeader("Cache-Control", "no-store")
}

func imageExtension(data []byte) (string, bool) {
	switch {
	case len(data) >= 3 && data[0] == 0xff && data[1] == 0xd8 && data[2] == 0xff:
		return ".jpg", true
	case len(data) >= 8 && string(data[:8]) == "\x89PNG\r\n\x1a\n":
		return ".png", true
	case len(data) >= 12 && string(data[:4]) == "RIFF" && string(data[8:12]) == "WEBP":
		return ".webp", true
	case len(data) >= 6 && (string(data[:6]) == "GIF87a" || string(data[:6]) == "GIF89a"):
		return ".gif", true
	default:
		return "", false
	}
}

func imageContentType(ext string) string {
	switch ext {
	case ".jpg":
		return "image/jpeg"
	case ".png":
		return "image/png"
	case ".webp":
		return "image/webp"
	case ".gif":
		return "image/gif"
	default:
		return "application/octet-stream"
	}
}

func parseReverseImageURL(raw string) (*url.URL, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || len(trimmed) > 2048 {
		return nil, false
	}
	u, err := url.Parse(trimmed)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil {
		return nil, false
	}
	return u, true
}

func reverseImageReferer(host string) string {
	h := strings.ToLower(strings.TrimSuffix(host, "."))
	if h == "pximg.net" || strings.HasSuffix(h, ".pximg.net") {
		return "https://www.pixiv.net/"
	}
	return ""
}

func fetchReverseSearchImageBytes(ctx context.Context, target *url.URL) ([]byte, string, int, string) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target.String(), nil)
	if err != nil {
		return nil, "", http.StatusBadRequest, "Provide a valid http or https image URL."
	}
	req.Header.Set("Accept", "image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5")
	req.Header.Set("User-Agent", "Tanaka/1.0 (image board browser)")
	if ref := reverseImageReferer(target.Hostname()); ref != "" {
		req.Header.Set("Referer", ref)
	}

	resp, err := reverseImageFetchClient.Do(req)
	if err != nil {
		if errors.Is(err, errPrivateAddress) {
			return nil, "", http.StatusBadRequest, "That address cannot be fetched."
		}
		if errors.Is(err, context.DeadlineExceeded) {
			return nil, "", http.StatusGatewayTimeout, "The image host took too long to respond."
		}
		return nil, "", http.StatusBadGateway, "Could not fetch that image URL."
	}
	defer resp.Body.Close()

	switch resp.StatusCode {
	case http.StatusNotFound, http.StatusGone:
		return nil, "", http.StatusNotFound, "No image was found at that URL."
	case http.StatusUnauthorized, http.StatusForbidden:
		return nil, "", http.StatusBadGateway, "The image host refused the request."
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return nil, "", http.StatusBadGateway, "The image host returned an unexpected error."
	}

	data, err := io.ReadAll(io.LimitReader(resp.Body, reverseSearchMaxFetch+1))
	if err != nil {
		return nil, "", http.StatusBadGateway, "Could not read the image from that URL."
	}
	if len(data) == 0 || len(data) > reverseSearchMaxFetch {
		return nil, "", http.StatusRequestEntityTooLarge, "Image must be 12 MB or smaller."
	}
	ext, ok := imageExtension(data)
	if !ok {
		return nil, "", http.StatusUnsupportedMediaType, "That URL did not return a JPEG, PNG, WebP, or GIF image. Paste a direct image link."
	}
	return data, imageContentType(ext), http.StatusOK, ""
}

func fetchReverseSearchImage(r *web.Request) *web.Response {
	if auth.User[User](r.Context()) == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		URL string `json:"url"`
	}
	if err := r.JSONInto(&input); err != nil {
		return problem(http.StatusBadRequest, "Provide an image URL.")
	}
	target, ok := parseReverseImageURL(input.URL)
	if !ok {
		return problem(http.StatusBadRequest, "Provide a valid http or https image URL.")
	}
	data, contentType, status, msg := fetchReverseSearchImageBytes(r.Context(), target)
	if status != http.StatusOK {
		return problem(status, msg)
	}
	return web.Stream(func(w io.Writer) error {
		_, err := w.Write(data)
		return err
	}).
		WithHeader("Content-Type", contentType).
		WithHeader("Cache-Control", "private, no-store").
		WithHeader("X-Content-Type-Options", "nosniff")
}

func validSauceNAOKey(key string) bool {
	if len(key) < 8 || len(key) > reverseSearchMaxKey {
		return false
	}
	for _, r := range key {
		if r <= 0x20 || r >= 0x7f {
			return false
		}
	}
	return true
}

type reverseSearchMatch struct {
	Similarity  float64 `json:"similarity"`
	Board       string  `json:"board,omitempty"`
	PostID      int64   `json:"postId,omitempty"`
	ExternalURL string  `json:"externalUrl,omitempty"`
	SourceName  string  `json:"sourceName,omitempty"`
	Title       string  `json:"title,omitempty"`
	Author      string  `json:"author,omitempty"`
}

type reverseSearchLimits struct {
	ShortRemaining *int `json:"shortRemaining,omitempty"`
	LongRemaining  *int `json:"longRemaining,omitempty"`
}

type reverseSearchResponse struct {
	Matches []reverseSearchMatch `json:"matches"`
	Limits  reverseSearchLimits  `json:"limits"`
}

type saucenaoRawResponse struct {
	Header struct {
		Status         int    `json:"status"`
		Message        string `json:"message"`
		ShortRemaining *int   `json:"short_remaining"`
		LongRemaining  *int   `json:"long_remaining"`
	} `json:"header"`
	Results []struct {
		Header struct {
			Similarity string `json:"similarity"`
			IndexID    int    `json:"index_id"`
			IndexName  string `json:"index_name"`
		} `json:"header"`
		Data struct {
			ExtURLs    []string `json:"ext_urls"`
			Title      string   `json:"title"`
			Creator    any      `json:"creator"`
			MemberName string   `json:"member_name"`
			AuthorName string   `json:"author_name"`
			DanbooruID *int64   `json:"danbooru_id"`
			YandereID  *int64   `json:"yandere_id"`
			KonachanID *int64   `json:"konachan_id"`
			GelbooruID *int64   `json:"gelbooru_id"`
			PixivID    *int64   `json:"pixiv_id"`
		} `json:"data"`
	} `json:"results"`
}

func firstCreator(creator any, fallbacks ...string) string {
	switch v := creator.(type) {
	case string:
		if s := strings.TrimSpace(v); s != "" {
			return s
		}
	case []any:
		parts := make([]string, 0, len(v))
		for _, item := range v {
			if s, ok := item.(string); ok && strings.TrimSpace(s) != "" {
				parts = append(parts, strings.TrimSpace(s))
			}
		}
		if len(parts) > 0 {
			return strings.Join(parts, ", ")
		}
	}
	for _, f := range fallbacks {
		if s := strings.TrimSpace(f); s != "" {
			return s
		}
	}
	return ""
}

func cleanSauceNAOSourceName(indexName string) string {
	// SauceNAO index names look like "Index #9: Danbooru - 12345.jpg"
	s := strings.TrimSpace(indexName)
	if idx := strings.Index(s, ":"); idx >= 0 {
		s = strings.TrimSpace(s[idx+1:])
	}
	if idx := strings.Index(s, " - "); idx >= 0 {
		s = strings.TrimSpace(s[:idx])
	}
	return s
}

func normalizeSauceNAO(raw saucenaoRawResponse) reverseSearchResponse {
	matches := make([]reverseSearchMatch, 0, len(raw.Results))
	for _, item := range raw.Results {
		sim, err := strconv.ParseFloat(strings.TrimSpace(item.Header.Similarity), 64)
		if err != nil {
			continue
		}
		title := strings.TrimSpace(item.Data.Title)
		author := firstCreator(item.Data.Creator, item.Data.MemberName, item.Data.AuthorName)
		sourceName := cleanSauceNAOSourceName(item.Header.IndexName)
		var extURL string
		for _, candidate := range item.Data.ExtURLs {
			u, err := url.Parse(strings.TrimSpace(candidate))
			if err == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Host != "" {
				extURL = u.String()
				break
			}
		}

		emittedBoard := false
		if item.Data.DanbooruID != nil && *item.Data.DanbooruID > 0 {
			matches = append(matches, reverseSearchMatch{
				Similarity: sim,
				Board:      "danbooru.donmai.us",
				PostID:     *item.Data.DanbooruID,
				SourceName: "Danbooru",
				Title:      title,
				Author:     author,
			})
			emittedBoard = true
		}
		if item.Data.YandereID != nil && *item.Data.YandereID > 0 {
			matches = append(matches, reverseSearchMatch{
				Similarity: sim,
				Board:      "yande.re",
				PostID:     *item.Data.YandereID,
				SourceName: "yande.re",
				Title:      title,
				Author:     author,
			})
			emittedBoard = true
		}
		if item.Data.KonachanID != nil && *item.Data.KonachanID > 0 {
			matches = append(matches, reverseSearchMatch{
				Similarity: sim,
				Board:      "konachan.com",
				PostID:     *item.Data.KonachanID,
				SourceName: "Konachan.com",
				Title:      title,
				Author:     author,
			})
			emittedBoard = true
		}
		if !emittedBoard && extURL != "" {
			matches = append(matches, reverseSearchMatch{
				Similarity:  sim,
				ExternalURL: extURL,
				SourceName:  sourceName,
				Title:       title,
				Author:      author,
			})
		}
	}
	return reverseSearchResponse{
		Matches: matches,
		Limits: reverseSearchLimits{
			ShortRemaining: raw.Header.ShortRemaining,
			LongRemaining:  raw.Header.LongRemaining,
		},
	}
}

func searchSauceNAO(r *web.Request) *web.Response {
	if auth.User[User](r.Context()) == nil {
		return loginRequired()
	}
	return proxySauceNAO(r)
}

func proxySauceNAO(r *web.Request) *web.Response {
	// Routing already parsed multipart input and stored the upload in a temporary file.
	var form struct {
		APIKey string      `json:"api_key"`
		File   *web.Upload `json:"file"`
	}
	if err := r.BindInto(&form); err != nil {
		return web.Fail(err)
	}
	apiKey := strings.TrimSpace(form.APIKey)
	if !validSauceNAOKey(apiKey) {
		return problem(http.StatusBadRequest, "Provide a valid SauceNAO API key.")
	}
	if form.File == nil {
		return problem(http.StatusBadRequest, "Attach an image file to search.")
	}
	file, err := form.File.Open()
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not open the uploaded image.")
	}
	defer file.Close()
	imageBytes, err := io.ReadAll(io.LimitReader(file, reverseSearchMaxImage+1))
	if err != nil {
		return problem(http.StatusBadRequest, "Could not read the uploaded image.")
	}
	if len(imageBytes) == 0 || len(imageBytes) > reverseSearchMaxImage {
		return problem(http.StatusRequestEntityTooLarge, "Image must be 4 MB or smaller.")
	}
	ext, ok := imageExtension(imageBytes)
	if !ok {
		return problem(http.StatusUnsupportedMediaType, "Only JPEG, PNG, WebP, and GIF images are supported.")
	}

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	for k, v := range map[string]string{
		"output_type": "2",
		"numres":      "10",
		"db":          "999",
		"api_key":     apiKey,
	} {
		if err := writer.WriteField(k, v); err != nil {
			return problem(http.StatusInternalServerError, "Could not prepare the SauceNAO request.")
		}
	}
	part, err := writer.CreateFormFile("file", "image"+ext)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not prepare the SauceNAO request.")
	}
	if _, err := part.Write(imageBytes); err != nil {
		return problem(http.StatusInternalServerError, "Could not prepare the SauceNAO request.")
	}
	if err := writer.Close(); err != nil {
		return problem(http.StatusInternalServerError, "Could not prepare the SauceNAO request.")
	}

	req, err := http.NewRequestWithContext(r.Context(), http.MethodPost, saucenaoEndpoint, &body)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not prepare the SauceNAO request.")
	}
	req.Header.Set("Content-Type", writer.FormDataContentType())
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "Tanaka/1.0 (image board browser)")

	resp, err := reverseSearchClient.Do(req)
	if err != nil {
		// Never expose url.Error details that could include upstream paths or state.
		if errors.Is(err, context.DeadlineExceeded) {
			return problem(http.StatusGatewayTimeout, "SauceNAO took too long to respond. Try again in a moment.")
		}
		return problem(http.StatusBadGateway, "Could not reach SauceNAO.")
	}
	defer resp.Body.Close()

	payload, err := io.ReadAll(io.LimitReader(resp.Body, reverseSearchMaxResp+1))
	if err != nil || len(payload) > reverseSearchMaxResp {
		return problem(http.StatusBadGateway, "Could not read SauceNAO's response.")
	}
	switch resp.StatusCode {
	case http.StatusForbidden, http.StatusUnauthorized:
		return problem(http.StatusUnauthorized, "SauceNAO rejected your API key. Check it in Preferences.")
	case http.StatusTooManyRequests:
		return problem(http.StatusTooManyRequests, "SauceNAO rate limit reached. Try again shortly or tomorrow.")
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return problem(http.StatusBadGateway, "SauceNAO returned an unexpected error.")
	}

	var parsed saucenaoRawResponse
	if err := json.Unmarshal(payload, &parsed); err != nil {
		return problem(http.StatusBadGateway, "SauceNAO did not return valid JSON.")
	}
	if parsed.Header.Status < 0 {
		if parsed.Header.Status == -2 || (parsed.Header.LongRemaining != nil && *parsed.Header.LongRemaining <= 0) || (parsed.Header.ShortRemaining != nil && *parsed.Header.ShortRemaining <= 0) {
			return problem(http.StatusTooManyRequests, "SauceNAO rate limit reached. Try again shortly or tomorrow.")
		}
		return problem(http.StatusBadGateway, "SauceNAO could not search this image.")
	}

	return web.JSON(normalizeSauceNAO(parsed)).WithHeader("Cache-Control", "private, no-store")
}
