package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/crypt"
	"go.laravel.com/db"
	"go.laravel.com/middleware"
	"go.laravel.com/routing"
	"go.laravel.com/web"
)

const (
	maxUserWebhooks           = 20
	maxAlbumWebhooks          = 5
	maxWebhookDelaySeconds    = 3600
	maxWebhookNameLen         = 80
	maxWebhookURLLen          = 1024
	maxWebhookFailures        = 5
	maxWebhookEventsPerMinute = 120
	webhookConfigVersion      = 1
)

var (
	webhookFormats      = []string{"discord", "json"}
	webhookPreviewModes = []string{"off", "general", "all"}
	webhookOrigins      = []string{"user", "sync"}
	personalEvents      = []string{
		"favorite.added",
		"favorite.removed",
		"album.item_added",
		"album.item_removed",
		"album.created",
	}
	albumHookEvents = []string{
		"album.item_added",
		"album.item_removed",
		"album.member_joined",
	}
)

type webhookContentConfig struct {
	BoardLink  bool `json:"boardLink"`
	TanakaLink bool `json:"tanakaLink"`
	Tags       bool `json:"tags"`
	AlbumName  bool `json:"albumName"`
	Note       bool `json:"note"`
}

type webhookConfig struct {
	Version      int                  `json:"version"`
	Events       []string             `json:"events"`
	ScopeBoard   string               `json:"scopeBoard,omitempty"`
	ScopeAlbumID *int64               `json:"scopeAlbumId,omitempty"`
	DelaySeconds int                  `json:"delaySeconds"`
	Ratings      []string             `json:"ratings"`
	PreviewMode  string               `json:"previewMode"`
	Content      webhookContentConfig `json:"content"`
	Origins      []string             `json:"origins"`
}

func defaultWebhookConfig(isAlbumHook bool) webhookConfig {
	events := []string{"favorite.added"}
	if isAlbumHook {
		events = []string{"album.item_added"}
	}
	return webhookConfig{
		Version:      webhookConfigVersion,
		Events:       events,
		DelaySeconds: 10,
		Ratings:      slices.Clone(policyRatings),
		PreviewMode:  "general",
		Content: webhookContentConfig{
			BoardLink:  true,
			TanakaLink: true,
			Tags:       false,
			AlbumName:  true,
			Note:       true,
		},
		Origins: []string{"user"},
	}
}

func parseWebhookConfig(raw string, isAlbumHook bool) webhookConfig {
	cfg := defaultWebhookConfig(isAlbumHook)
	if raw == "" {
		return cfg
	}
	var parsed webhookConfig
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
		return cfg
	}
	cfg.Version = webhookConfigVersion
	if parsed.Events != nil {
		cfg.Events = filterAllowedStrings(parsed.Events, allowedEventsFor(isAlbumHook))
	}
	if !isAlbumHook {
		if parsed.ScopeBoard != "" && validBoardKey(parsed.ScopeBoard) {
			cfg.ScopeBoard = parsed.ScopeBoard
		}
		if parsed.ScopeAlbumID != nil && *parsed.ScopeAlbumID > 0 {
			id := *parsed.ScopeAlbumID
			cfg.ScopeAlbumID = &id
		}
	}
	if parsed.DelaySeconds >= 0 && parsed.DelaySeconds <= maxWebhookDelaySeconds {
		cfg.DelaySeconds = parsed.DelaySeconds
	}
	if len(parsed.Ratings) > 0 {
		filtered := filterAllowedStrings(parsed.Ratings, policyRatings)
		if len(filtered) > 0 {
			cfg.Ratings = filtered
		}
	}
	if slices.Contains(webhookPreviewModes, parsed.PreviewMode) {
		cfg.PreviewMode = parsed.PreviewMode
	}
	cfg.Content = parsed.Content
	if !isAlbumHook && len(parsed.Origins) > 0 {
		filtered := filterAllowedStrings(parsed.Origins, webhookOrigins)
		if len(filtered) > 0 {
			cfg.Origins = filtered
		}
	} else {
		cfg.Origins = []string{"user"}
	}
	return cfg
}

func allowedEventsFor(isAlbumHook bool) []string {
	if isAlbumHook {
		return albumHookEvents
	}
	return personalEvents
}

func filterAllowedStrings(values, allowed []string) []string {
	out := make([]string, 0, len(values))
	for _, v := range values {
		if slices.Contains(allowed, v) && !slices.Contains(out, v) {
			out = append(out, v)
		}
	}
	return out
}

func (c webhookConfig) hasEvent(event string) bool {
	return slices.Contains(c.Events, event)
}

func (c webhookConfig) hasOrigin(origin string) bool {
	if origin == "" {
		origin = "user"
	}
	return slices.Contains(c.Origins, origin)
}

func (c webhookConfig) allowsRating(rating string) bool {
	if rating == "" {
		return true
	}
	switch rating {
	case "g":
		return slices.Contains(c.Ratings, "safe")
	case "s":
		return slices.Contains(c.Ratings, "sensitive")
	case "gs":
		return slices.Contains(c.Ratings, "safe") && slices.Contains(c.Ratings, "sensitive")
	case "q":
		return slices.Contains(c.Ratings, "questionable")
	case "e":
		return slices.Contains(c.Ratings, "explicit")
	default:
		return false
	}
}

func (c webhookConfig) allowsPreview(rating string) bool {
	switch c.PreviewMode {
	case "off":
		return false
	case "all":
		return true
	case "general":
		return rating == "g" || rating == "gs"
	default:
		return false
	}
}

func createWebhooks(ctx context.Context) error {
	if _, err := db.Exec(ctx, `
		create table if not exists webhooks (
			id bigserial primary key,
			user_id bigint not null references users(id) on delete cascade,
			album_id bigint references albums(id) on delete cascade,
			name text not null,
			encrypted_url text not null,
			url_hint text not null,
			format text not null,
			encrypted_secret text,
			enabled boolean not null default true,
			failure_count integer not null default 0,
			disabled_reason text,
			config jsonb not null,
			created_at timestamptz not null default now(),
			updated_at timestamptz not null default now()
		)
	`); err != nil {
		return err
	}
	if _, err := db.Exec(ctx, `
		create index if not exists webhooks_user_idx on webhooks (user_id)
	`); err != nil {
		return err
	}
	if _, err := db.Exec(ctx, `
		create index if not exists webhooks_album_idx on webhooks (album_id) where album_id is not null
	`); err != nil {
		return err
	}
	if _, err := db.Exec(ctx, `
		create table if not exists webhook_deliveries (
			id bigserial primary key,
			webhook_id bigint not null references webhooks(id) on delete cascade,
			event text not null,
			origin text not null default 'user',
			actor_id bigint references users(id) on delete set null,
			actor_name text not null default '',
			album_id bigint references albums(id) on delete cascade,
			board text not null default '',
			post_id bigint not null default 0,
			payload jsonb not null default '{}'::jsonb,
			status text not null default 'pending',
			deliver_after timestamptz not null default now(),
			attempts integer not null default 0,
			last_status_code integer,
			last_error text,
			sent_at timestamptz,
			created_at timestamptz not null default now()
		)
	`); err != nil {
		return err
	}
	if _, err := db.Exec(ctx, `
		create index if not exists webhook_deliveries_due_idx
		on webhook_deliveries (deliver_after) where status = 'pending'
	`); err != nil {
		return err
	}
	if _, err := db.Exec(ctx, `
		create index if not exists webhook_deliveries_hook_idx
		on webhook_deliveries (webhook_id, created_at desc)
	`); err != nil {
		return err
	}
	_, err := db.Exec(ctx, `
		create index if not exists webhook_deliveries_cancel_idx
		on webhook_deliveries (webhook_id, event, board, post_id) where status = 'pending'
	`)
	return err
}

// allowInsecureWebhookURLs is set only in tests using httptest.NewServer.
var allowInsecureWebhookURLs = false

func validateWebhookURL(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || len(trimmed) > maxWebhookURLLen {
		return "", errors.New("Enter an HTTPS webhook URL.")
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed.Hostname() == "" || parsed.User != nil {
		return "", errors.New("Enter a valid HTTPS webhook URL.")
	}
	if parsed.Scheme != "https" && !(allowInsecureWebhookURLs && parsed.Scheme == "http") {
		return "", errors.New("Webhook URLs must use https://.")
	}
	return trimmed, nil
}

// maskWebhookURL produces a safe display hint that never reveals the webhook
// token or secret path segments.
func maskWebhookURL(raw string) string {
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Hostname() == "" {
		return "••••"
	}
	host := strings.ToLower(parsed.Host)
	segments := strings.Split(strings.Trim(parsed.Path, "/"), "/")
	if len(segments) >= 4 && (strings.HasSuffix(host, "discord.com") || strings.HasSuffix(host, "discordapp.com")) &&
		segments[0] == "api" && segments[1] == "webhooks" {
		id := segments[2]
		if len(id) > 6 {
			id = id[:6] + "…"
		}
		return host + "/api/webhooks/" + id + "/••••"
	}
	if len(segments) == 0 || (len(segments) == 1 && segments[0] == "") {
		return host
	}
	if len(segments) == 1 {
		return host + "/••••"
	}
	return host + "/" + segments[0] + "/••••"
}

func generateWebhookSecret() (string, error) {
	buf := make([]byte, 24)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return "whsec_" + hex.EncodeToString(buf), nil
}

type webhookRow struct {
	ID              int64     `db:"id"`
	UserID          int64     `db:"user_id"`
	AlbumID         *int64    `db:"album_id"`
	AlbumTitle      *string   `db:"album_title"`
	Name            string    `db:"name"`
	EncryptedURL    string    `db:"encrypted_url"`
	URLHint         string    `db:"url_hint"`
	Format          string    `db:"format"`
	EncryptedSecret *string   `db:"encrypted_secret"`
	Enabled         bool      `db:"enabled"`
	FailureCount    int       `db:"failure_count"`
	DisabledReason  *string   `db:"disabled_reason"`
	ConfigJSON      string    `db:"config_json"`
	CreatedAt       time.Time `db:"created_at"`
	UpdatedAt       time.Time `db:"updated_at"`
}

type webhookView struct {
	ID             int64         `json:"id"`
	AlbumID        *int64        `json:"albumId,omitempty"`
	AlbumTitle     *string       `json:"albumTitle,omitempty"`
	Name           string        `json:"name"`
	URLHint        string        `json:"urlHint"`
	Format         string        `json:"format"`
	HasSecret      bool          `json:"hasSecret"`
	Secret         string        `json:"secret,omitempty"`
	Enabled        bool          `json:"enabled"`
	FailureCount   int           `json:"failureCount"`
	DisabledReason *string       `json:"disabledReason,omitempty"`
	Config         webhookConfig `json:"config"`
	CreatedAt      time.Time     `json:"createdAt"`
	UpdatedAt      time.Time     `json:"updatedAt"`
}

func (row webhookRow) toView(secretOnce string) webhookView {
	isAlbum := row.AlbumID != nil
	return webhookView{
		ID:             row.ID,
		AlbumID:        row.AlbumID,
		AlbumTitle:     row.AlbumTitle,
		Name:           row.Name,
		URLHint:        row.URLHint,
		Format:         row.Format,
		HasSecret:      row.EncryptedSecret != nil && *row.EncryptedSecret != "",
		Secret:         secretOnce,
		Enabled:        row.Enabled,
		FailureCount:   row.FailureCount,
		DisabledReason: row.DisabledReason,
		Config:         parseWebhookConfig(row.ConfigJSON, isAlbum),
		CreatedAt:      row.CreatedAt,
		UpdatedAt:      row.UpdatedAt,
	}
}

type webhookDeliveryView struct {
	ID             int64      `json:"id"`
	Event          string     `json:"event"`
	Origin         string     `json:"origin"`
	ActorName      string     `json:"actorName,omitempty"`
	Board          string     `json:"board,omitempty"`
	PostID         int64      `json:"postId,omitempty"`
	Status         string     `json:"status"`
	DeliverAfter   time.Time  `json:"deliverAfter"`
	Attempts       int        `json:"attempts"`
	LastStatusCode *int       `json:"lastStatusCode,omitempty"`
	LastError      *string    `json:"lastError,omitempty"`
	SentAt         *time.Time `json:"sentAt,omitempty"`
	CreatedAt      time.Time  `json:"createdAt"`
}

func registerWebhookRoutes(route *routing.Router) {
	hooks := route.Prefix("/tanaka-api/webhooks").JSON()
	hooks.Get("", listWebhooks)
	hooks.Middleware(middleware.ThrottlePerMinute(30).WithBucket("webhooks-write")).Post("", createWebhook)
	hooks.Middleware(middleware.ThrottlePerMinute(60).WithBucket("webhooks-write")).Patch("/{webhook}", updateWebhook)
	hooks.Middleware(middleware.ThrottlePerMinute(30).WithBucket("webhooks-write")).Delete("/{webhook}", deleteWebhook)
	hooks.Middleware(middleware.ThrottlePerMinute(15).WithBucket("webhooks-test")).Post("/{webhook}/test", testWebhook)
	hooks.Get("/{webhook}/deliveries", listWebhookDeliveries)
}

func selectWebhookRow(ctx context.Context, userID, webhookID int64) (webhookRow, error) {
	return db.SelectOne[webhookRow](ctx, `
		select w.id, w.user_id, w.album_id, a.title as album_title, w.name,
			w.encrypted_url, w.url_hint, w.format, w.encrypted_secret,
			w.enabled, w.failure_count, w.disabled_reason,
			w.config::text as config_json, w.created_at, w.updated_at
		from webhooks w
		left join albums a on a.id = w.album_id
		where w.id = ? and w.user_id = ?
	`, webhookID, userID)
}

func listWebhooks(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	var albumFilter *int64
	if rawAlbum := r.URL.Query().Get("albumId"); rawAlbum != "" {
		var id int64
		if _, err := fmt.Sscanf(rawAlbum, "%d", &id); err != nil || id < 1 {
			return problem(http.StatusBadRequest, "Invalid album ID.")
		}
		albumFilter = &id
	}

	var (
		rows []webhookRow
		err  error
	)
	if albumFilter != nil {
		rows, err = db.Select[webhookRow](r.Context(), `
			select w.id, w.user_id, w.album_id, a.title as album_title, w.name,
				w.encrypted_url, w.url_hint, w.format, w.encrypted_secret,
				w.enabled, w.failure_count, w.disabled_reason,
				w.config::text as config_json, w.created_at, w.updated_at
			from webhooks w
			left join albums a on a.id = w.album_id
			where w.user_id = ? and w.album_id = ?
			order by w.created_at desc, w.id desc
		`, user.ID, *albumFilter)
	} else {
		rows, err = db.Select[webhookRow](r.Context(), `
			select w.id, w.user_id, w.album_id, a.title as album_title, w.name,
				w.encrypted_url, w.url_hint, w.format, w.encrypted_secret,
				w.enabled, w.failure_count, w.disabled_reason,
				w.config::text as config_json, w.created_at, w.updated_at
			from webhooks w
			left join albums a on a.id = w.album_id
			where w.user_id = ?
			order by w.album_id nulls first, w.created_at desc, w.id desc
		`, user.ID)
	}
	if err != nil {
		return webhookProblem(err)
	}
	out := make([]webhookView, 0, len(rows))
	for _, row := range rows {
		out = append(out, row.toView(""))
	}
	return web.JSON(out).WithHeader("Cache-Control", "no-store")
}

type webhookWriteInput struct {
	AlbumID      *int64         `json:"albumId"`
	Name         *string        `json:"name"`
	URL          *string        `json:"url"`
	Format       *string        `json:"format"`
	Enabled      *bool          `json:"enabled"`
	RotateSecret bool           `json:"rotateSecret"`
	Config       *webhookConfig `json:"config"`
}

func sanitizeWebhookConfig(input *webhookConfig, base webhookConfig, isAlbumHook bool) (webhookConfig, error) {
	cfg := base
	if input == nil {
		return cfg, nil
	}
	cfg.Version = webhookConfigVersion
	if input.Events != nil {
		events := filterAllowedStrings(input.Events, allowedEventsFor(isAlbumHook))
		if len(events) == 0 {
			return cfg, errors.New("Choose at least one event.")
		}
		cfg.Events = events
	}
	if !isAlbumHook {
		board := strings.TrimSpace(input.ScopeBoard)
		if board != "" && !validBoardKey(board) {
			return cfg, errors.New("Choose a valid board scope.")
		}
		cfg.ScopeBoard = board
		if input.ScopeAlbumID != nil && *input.ScopeAlbumID > 0 {
			id := *input.ScopeAlbumID
			cfg.ScopeAlbumID = &id
		} else {
			cfg.ScopeAlbumID = nil
		}
	} else {
		cfg.ScopeBoard = ""
		cfg.ScopeAlbumID = nil
	}
	if input.DelaySeconds < 0 || input.DelaySeconds > maxWebhookDelaySeconds {
		return cfg, fmt.Errorf("Delay must be between 0 and %d seconds.", maxWebhookDelaySeconds)
	}
	cfg.DelaySeconds = input.DelaySeconds
	if input.Ratings != nil {
		ratings := filterAllowedStrings(input.Ratings, policyRatings)
		if len(ratings) == 0 {
			return cfg, errors.New("Allow at least one rating.")
		}
		cfg.Ratings = ratings
	}
	if input.PreviewMode != "" {
		if !slices.Contains(webhookPreviewModes, input.PreviewMode) {
			return cfg, errors.New("Choose a valid preview mode.")
		}
		cfg.PreviewMode = input.PreviewMode
	}
	cfg.Content = input.Content
	if !isAlbumHook {
		if input.Origins != nil {
			origins := filterAllowedStrings(input.Origins, webhookOrigins)
			if len(origins) == 0 {
				origins = []string{"user"}
			}
			cfg.Origins = origins
		}
	} else {
		cfg.Origins = []string{"user"}
	}
	return cfg, nil
}

func defaultWebhookName(format string, albumTitle *string) string {
	if albumTitle != nil && *albumTitle != "" {
		return *albumTitle
	}
	if format == "discord" {
		return "Discord"
	}
	return "Webhook"
}

func createWebhook(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 16<<10)
	var input webhookWriteInput
	if err := r.JSONInto(&input); err != nil {
		return problem(http.StatusBadRequest, "Invalid webhook settings.")
	}
	format := "discord"
	if input.Format != nil && *input.Format != "" {
		format = strings.ToLower(strings.TrimSpace(*input.Format))
	}
	if !slices.Contains(webhookFormats, format) {
		return problem(http.StatusBadRequest, "Choose Discord or JSON format.")
	}
	rawURL := ""
	if input.URL != nil {
		rawURL = *input.URL
	}
	targetURL, err := validateWebhookURL(rawURL)
	if err != nil {
		return problem(http.StatusBadRequest, err.Error())
	}

	var albumTitle *string
	isAlbumHook := input.AlbumID != nil && *input.AlbumID > 0
	if isAlbumHook {
		albumRow, err := db.SelectOne[struct{ Title string }](r.Context(), `
			select title from albums where id = ? and user_id = ?
		`, *input.AlbumID, user.ID)
		if errors.Is(err, sql.ErrNoRows) {
			return problem(http.StatusNotFound, "Album not found.")
		}
		if err != nil {
			return webhookProblem(err)
		}
		albumTitle = &albumRow.Title
	} else {
		input.AlbumID = nil
	}

	// Enforce account and album limits.
	counts, err := db.SelectOne[struct{ Total int }](r.Context(), `
		select count(*) as total from webhooks where user_id = ?
	`, user.ID)
	if err != nil {
		return webhookProblem(err)
	}
	if counts.Total >= maxUserWebhooks {
		return permanentProblem(http.StatusUnprocessableEntity, fmt.Sprintf("You can have up to %d webhooks.", maxUserWebhooks))
	}
	if isAlbumHook {
		albumCounts, err := db.SelectOne[struct{ Total int }](r.Context(), `
			select count(*) as total from webhooks where album_id = ?
		`, *input.AlbumID)
		if err != nil {
			return webhookProblem(err)
		}
		if albumCounts.Total >= maxAlbumWebhooks {
			return permanentProblem(http.StatusUnprocessableEntity, fmt.Sprintf("An album can have up to %d webhooks.", maxAlbumWebhooks))
		}
	}

	name := ""
	if input.Name != nil {
		name = strings.TrimSpace(*input.Name)
	}
	if name == "" {
		name = defaultWebhookName(format, albumTitle)
	}
	if len([]rune(name)) > maxWebhookNameLen {
		return problem(http.StatusBadRequest, fmt.Sprintf("Webhook name can be at most %d characters.", maxWebhookNameLen))
	}

	cfg, err := sanitizeWebhookConfig(input.Config, defaultWebhookConfig(isAlbumHook), isAlbumHook)
	if err != nil {
		return problem(http.StatusBadRequest, err.Error())
	}
	if !isAlbumHook && cfg.ScopeAlbumID != nil {
		// Verify the user has access to the scoped album (owner or member).
		exists, err := db.SelectOne[struct{ OK bool }](r.Context(), `
			select exists(
				select 1 from albums a
				left join album_members m on m.album_id = a.id and m.user_id = ?
				where a.id = ? and (a.user_id = ? or m.user_id is not null)
			) as ok
		`, user.ID, *cfg.ScopeAlbumID, user.ID)
		if err != nil {
			return webhookProblem(err)
		}
		if !exists.OK {
			return problem(http.StatusBadRequest, "Choose an album you belong to.")
		}
	}

	encryptedURL, err := crypt.EncryptString(r.Context(), targetURL)
	if err != nil {
		return webhookProblem(err)
	}
	var encryptedSecret *string
	var plainSecret string
	if format == "json" {
		plainSecret, err = generateWebhookSecret()
		if err != nil {
			return webhookProblem(err)
		}
		enc, err := crypt.EncryptString(r.Context(), plainSecret)
		if err != nil {
			return webhookProblem(err)
		}
		encryptedSecret = &enc
	}

	cfgBytes, err := json.Marshal(cfg)
	if err != nil {
		return webhookProblem(err)
	}
	enabled := true
	if input.Enabled != nil {
		enabled = *input.Enabled
	}

	created, err := db.SelectOne[struct{ ID int64 }](r.Context(), `
		insert into webhooks (user_id, album_id, name, encrypted_url, url_hint, format, encrypted_secret, enabled, config)
		values (?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb)
		returning id
	`, user.ID, input.AlbumID, name, encryptedURL, maskWebhookURL(targetURL), format, encryptedSecret, enabled, string(cfgBytes))
	if err != nil {
		return webhookProblem(err)
	}

	row, err := selectWebhookRow(r.Context(), user.ID, created.ID)
	if err != nil {
		return webhookProblem(err)
	}
	if isAlbumHook {
		notifyAlbum(*input.AlbumID, "settings")
	}
	return web.JSON(row.toView(plainSecret)).WithStatus(http.StatusCreated).WithHeader("Cache-Control", "no-store")
}

func updateWebhook(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	id, err := r.PathInt("webhook")
	if err != nil || id < 1 {
		return problem(http.StatusNotFound, "Webhook not found.")
	}
	existing, err := selectWebhookRow(r.Context(), user.ID, id)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Webhook not found.")
	}
	if err != nil {
		return webhookProblem(err)
	}

	r.Body = http.MaxBytesReader(nil, r.Body, 16<<10)
	var input webhookWriteInput
	if err := r.JSONInto(&input); err != nil {
		return problem(http.StatusBadRequest, "Invalid webhook settings.")
	}

	isAlbumHook := existing.AlbumID != nil
	format := existing.Format
	if input.Format != nil && *input.Format != "" {
		format = strings.ToLower(strings.TrimSpace(*input.Format))
		if !slices.Contains(webhookFormats, format) {
			return problem(http.StatusBadRequest, "Choose Discord or JSON format.")
		}
	}

	name := existing.Name
	if input.Name != nil {
		trimmed := strings.TrimSpace(*input.Name)
		if trimmed == "" {
			trimmed = defaultWebhookName(format, existing.AlbumTitle)
		}
		if len([]rune(trimmed)) > maxWebhookNameLen {
			return problem(http.StatusBadRequest, fmt.Sprintf("Webhook name can be at most %d characters.", maxWebhookNameLen))
		}
		name = trimmed
	}

	encryptedURL := existing.EncryptedURL
	urlHint := existing.URLHint
	urlChanged := false
	if input.URL != nil && strings.TrimSpace(*input.URL) != "" {
		targetURL, err := validateWebhookURL(*input.URL)
		if err != nil {
			return problem(http.StatusBadRequest, err.Error())
		}
		encryptedURL, err = crypt.EncryptString(r.Context(), targetURL)
		if err != nil {
			return webhookProblem(err)
		}
		urlHint = maskWebhookURL(targetURL)
		urlChanged = true
	}

	encryptedSecret := existing.EncryptedSecret
	var plainSecret string
	if format == "json" {
		if input.RotateSecret || encryptedSecret == nil || *encryptedSecret == "" {
			plainSecret, err = generateWebhookSecret()
			if err != nil {
				return webhookProblem(err)
			}
			enc, err := crypt.EncryptString(r.Context(), plainSecret)
			if err != nil {
				return webhookProblem(err)
			}
			encryptedSecret = &enc
		}
	} else {
		encryptedSecret = nil
	}

	cfg := parseWebhookConfig(existing.ConfigJSON, isAlbumHook)
	if input.Config != nil {
		cfg, err = sanitizeWebhookConfig(input.Config, cfg, isAlbumHook)
		if err != nil {
			return problem(http.StatusBadRequest, err.Error())
		}
		if !isAlbumHook && cfg.ScopeAlbumID != nil {
			exists, err := db.SelectOne[struct{ OK bool }](r.Context(), `
				select exists(
					select 1 from albums a
					left join album_members m on m.album_id = a.id and m.user_id = ?
					where a.id = ? and (a.user_id = ? or m.user_id is not null)
				) as ok
			`, user.ID, *cfg.ScopeAlbumID, user.ID)
			if err != nil {
				return webhookProblem(err)
			}
			if !exists.OK {
				return problem(http.StatusBadRequest, "Choose an album you belong to.")
			}
		}
	}
	cfgBytes, err := json.Marshal(cfg)
	if err != nil {
		return webhookProblem(err)
	}

	enabled := existing.Enabled
	failureCount := existing.FailureCount
	disabledReason := existing.DisabledReason
	if urlChanged {
		failureCount = 0
		disabledReason = nil
	}
	if input.Enabled != nil {
		enabled = *input.Enabled
		if enabled && !existing.Enabled {
			failureCount = 0
			disabledReason = nil
		}
	}

	if _, err := db.Exec(r.Context(), `
		update webhooks
		set name = ?, encrypted_url = ?, url_hint = ?, format = ?, encrypted_secret = ?,
			enabled = ?, failure_count = ?, disabled_reason = ?, config = ?::jsonb, updated_at = now()
		where id = ? and user_id = ?
	`, name, encryptedURL, urlHint, format, encryptedSecret, enabled, failureCount, disabledReason, string(cfgBytes), id, user.ID); err != nil {
		return webhookProblem(err)
	}

	updated, err := selectWebhookRow(r.Context(), user.ID, id)
	if err != nil {
		return webhookProblem(err)
	}
	if isAlbumHook {
		notifyAlbum(*existing.AlbumID, "settings")
	}
	return web.JSON(updated.toView(plainSecret)).WithHeader("Cache-Control", "no-store")
}

func deleteWebhook(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	id, err := r.PathInt("webhook")
	if err != nil || id < 1 {
		return problem(http.StatusNotFound, "Webhook not found.")
	}
	existing, err := selectWebhookRow(r.Context(), user.ID, id)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Webhook not found.")
	}
	if err != nil {
		return webhookProblem(err)
	}
	if _, err := db.Exec(r.Context(), "delete from webhooks where id = ? and user_id = ?", id, user.ID); err != nil {
		return webhookProblem(err)
	}
	if existing.AlbumID != nil {
		notifyAlbum(*existing.AlbumID, "settings")
	}
	return web.JSON(map[string]bool{"deleted": true})
}

func listWebhookDeliveries(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	id, err := r.PathInt("webhook")
	if err != nil || id < 1 {
		return problem(http.StatusNotFound, "Webhook not found.")
	}
	if _, err := selectWebhookRow(r.Context(), user.ID, id); errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Webhook not found.")
	} else if err != nil {
		return webhookProblem(err)
	}

	rows, err := db.Select[webhookDeliveryView](r.Context(), `
		select id, event, origin, actor_name, board, post_id, status,
			deliver_after, attempts, last_status_code, last_error, sent_at, created_at
		from webhook_deliveries
		where webhook_id = ?
		order by created_at desc, id desc
		limit 30
	`, id)
	if err != nil {
		return webhookProblem(err)
	}
	if rows == nil {
		rows = []webhookDeliveryView{}
	}
	return web.JSON(rows).WithHeader("Cache-Control", "no-store")
}

func testWebhook(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	id, err := r.PathInt("webhook")
	if err != nil || id < 1 {
		return problem(http.StatusNotFound, "Webhook not found.")
	}
	hook, err := selectWebhookRow(r.Context(), user.ID, id)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Webhook not found.")
	}
	if err != nil {
		return webhookProblem(err)
	}

	result := sendTestWebhook(r.Context(), hook, user)
	return web.JSON(result).WithHeader("Cache-Control", "no-store")
}

func webhookProblem(err error) *web.Response {
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Webhook not found.")
	}
	return problem(http.StatusInternalServerError, "Could not update webhooks.")
}
