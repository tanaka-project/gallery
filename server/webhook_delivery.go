package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"go.laravel.com/config"
	"go.laravel.com/crypt"
	"go.laravel.com/db"
)

const (
	webhookUserAgent        = "Tanaka-Webhook/1.0"
	webhookHTTPTimeout      = 10 * time.Second
	webhookResponseMaxBytes = 4096
	webhookPollInterval     = 2 * time.Second
	webhookPruneInterval    = 6 * time.Hour
	webhookRetentionDays    = 7
	webhookMaxRetryAge      = 24 * time.Hour
	webhookMaxBatchDiscord  = 10
	webhookMaxBatchJSON     = 25
	webhookEmbedColor       = 0xF57C51 // Tanaka sunset accent
)

var (
	errWebhookPrivateAddress = errors.New("webhook address is not public")
	errWebhookRedirect       = errors.New("webhook redirects are not allowed")
)

// newWebhookHTTPClient builds an HTTP client that resolves the target host
// once, refuses loopback/private/link-local/metadata addresses via Control,
// and never follows redirects.
func newWebhookHTTPClient() *http.Client {
	dialer := &net.Dialer{
		Timeout: 5 * time.Second,
		Control: func(_, address string, _ syscall.RawConn) error {
			host, _, err := net.SplitHostPort(address)
			if err != nil {
				return err
			}
			ip, err := netip.ParseAddr(host)
			if err != nil || !allowAddress(ip) {
				return errWebhookPrivateAddress
			}
			return nil
		},
	}
	transport := &http.Transport{
		Proxy:                 nil,
		DialContext:           dialer.DialContext,
		TLSHandshakeTimeout:   5 * time.Second,
		ResponseHeaderTimeout: 8 * time.Second,
		MaxIdleConnsPerHost:   4,
		IdleConnTimeout:       30 * time.Second,
	}
	return &http.Client{
		Timeout:   webhookHTTPTimeout,
		Transport: transport,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return errWebhookRedirect
		},
	}
}

var (
	webhookHTTPClient = newWebhookHTTPClient()
	webhookSiteBase   = ""
	webhookWake       = make(chan struct{}, 1)
)

func configureWebhookSiteBase(env *config.Env) {
	if raw := strings.TrimRight(strings.TrimSpace(env.String("TANAKA_PUBLIC_URL", "")), "/"); raw != "" {
		webhookSiteBase = raw
		return
	}
	if raw := strings.TrimRight(strings.TrimSpace(env.String("APP_URL", "")), "/"); raw != "" {
		webhookSiteBase = raw
		return
	}
	for _, host := range trustedHosts(env) {
		if host != "localhost" && host != "127.0.0.1" && host != "::1" {
			webhookSiteBase = "https://" + host
			return
		}
	}
	webhookSiteBase = ""
}

func wakeWebhookWorker() {
	select {
	case webhookWake <- struct{}{}:
	default:
	}
}

// --- Event payload snapshot stored in webhook_deliveries.payload ---

type webhookEventPayload struct {
	AlbumTitle      string   `json:"albumTitle,omitempty"`
	Rating          string   `json:"rating,omitempty"`
	RatingVerified  bool     `json:"ratingVerified,omitempty"`
	ApprovedByOwner bool     `json:"approvedByOwner,omitempty"`
	Tags            []string `json:"tags,omitempty"`
	Note            string   `json:"note,omitempty"`
	Sample          bool     `json:"sample,omitempty"`
}

type webhookEnqueueEvent struct {
	Event     string
	Origin    string
	ActorID   int64
	ActorName string
	AlbumID   *int64
	Board     string
	PostID    int64
	Payload   webhookEventPayload
}

// enqueuePersonalWebhooks queues deliveries for all enabled personal hooks of
// userID that match the event, origin, scope, and rating.
func enqueuePersonalWebhooks(ctx context.Context, userID int64, ev webhookEnqueueEvent) error {
	if ev.Origin == "" {
		ev.Origin = "user"
	}
	hooks, err := db.Select[webhookRow](ctx, `
		select id, user_id, album_id, null::text as album_title, name,
			encrypted_url, url_hint, format, encrypted_secret,
			enabled, failure_count, disabled_reason,
			config::text as config_json, created_at, updated_at
		from webhooks
		where user_id = ? and album_id is null and enabled = true
	`, userID)
	if err != nil {
		return err
	}
	return enqueueForHooks(ctx, hooks, ev)
}

// enqueueAlbumWebhooks queues deliveries for all enabled album hooks of
// albumID that match the event.
func enqueueAlbumWebhooks(ctx context.Context, albumID int64, ev webhookEnqueueEvent) error {
	if ev.Origin == "" {
		ev.Origin = "user"
	}
	hooks, err := db.Select[webhookRow](ctx, `
		select id, user_id, album_id, null::text as album_title, name,
			encrypted_url, url_hint, format, encrypted_secret,
			enabled, failure_count, disabled_reason,
			config::text as config_json, created_at, updated_at
		from webhooks
		where album_id = ? and enabled = true
	`, albumID)
	if err != nil {
		return err
	}
	return enqueueForHooks(ctx, hooks, ev)
}

func enqueueForHooks(ctx context.Context, hooks []webhookRow, ev webhookEnqueueEvent) error {
	if len(hooks) == 0 {
		return nil
	}
	payloadBytes, err := json.Marshal(ev.Payload)
	if err != nil {
		return err
	}
	var actorPtr *int64
	if ev.ActorID > 0 {
		id := ev.ActorID
		actorPtr = &id
	}
	wake := false
	for _, hook := range hooks {
		isAlbum := hook.AlbumID != nil
		cfg := parseWebhookConfig(hook.ConfigJSON, isAlbum)
		if !cfg.hasEvent(ev.Event) {
			continue
		}
		if !isAlbum && !cfg.hasOrigin(ev.Origin) {
			continue
		}
		if !isAlbum && cfg.ScopeBoard != "" && ev.Board != "" && cfg.ScopeBoard != ev.Board {
			continue
		}
		if !isAlbum && cfg.ScopeAlbumID != nil && ev.AlbumID != nil && *cfg.ScopeAlbumID != *ev.AlbumID {
			continue
		}
		if !isAlbum && cfg.ScopeAlbumID != nil && ev.AlbumID == nil &&
			(ev.Event == "album.item_added" || ev.Event == "album.item_removed" || ev.Event == "album.created") {
			continue
		}
		if ev.PostID > 0 && ev.Payload.Rating != "" && !cfg.allowsRating(ev.Payload.Rating) {
			continue
		}
		// Per-hook rate limit (events queued in the last minute).
		recent, err := db.SelectOne[struct{ Count int }](ctx, `
			select count(*) as count from webhook_deliveries
			where webhook_id = ? and created_at > now() - interval '1 minute'
		`, hook.ID)
		if err != nil {
			return err
		}
		if recent.Count >= maxWebhookEventsPerMinute {
			continue
		}
		if _, err := db.Exec(ctx, `
			insert into webhook_deliveries
				(webhook_id, event, origin, actor_id, actor_name, album_id, board, post_id, payload, status, deliver_after)
			values (?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, 'pending', now() + ? * interval '1 second')
		`, hook.ID, ev.Event, ev.Origin, actorPtr, ev.ActorName, ev.AlbumID, ev.Board, ev.PostID, string(payloadBytes), cfg.DelaySeconds); err != nil {
			return err
		}
		if cfg.DelaySeconds == 0 {
			wake = true
		}
	}
	if wake {
		wakeWebhookWorker()
	}
	return nil
}

// handleFavoriteRemoved cancels any pending favorite.added deliveries for the
// user's personal hooks; for hooks where nothing was cancelled, it enqueues
// favorite.removed if the hook subscribes to it.
func handleFavoriteRemoved(ctx context.Context, user *User, board string, postID int64) error {
	hooks, err := db.Select[webhookRow](ctx, `
		select id, user_id, album_id, null::text as album_title, name,
			encrypted_url, url_hint, format, encrypted_secret,
			enabled, failure_count, disabled_reason,
			config::text as config_json, created_at, updated_at
		from webhooks
		where user_id = ? and album_id is null and enabled = true
	`, user.ID)
	if err != nil || len(hooks) == 0 {
		return err
	}
	ev := webhookEnqueueEvent{
		Event:     "favorite.removed",
		Origin:    "user",
		ActorID:   user.ID,
		ActorName: user.Name,
		Board:     board,
		PostID:    postID,
	}
	var toNotify []webhookRow
	for _, hook := range hooks {
		res, err := db.Exec(ctx, `
			delete from webhook_deliveries
			where webhook_id = ? and event = 'favorite.added'
				and board = ? and post_id = ? and status = 'pending'
		`, hook.ID, board, postID)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n > 0 {
			// Cancelled before delivery: for the receiver, nothing happened.
			continue
		}
		toNotify = append(toNotify, hook)
	}
	return enqueueForHooks(ctx, toNotify, ev)
}

// handleAlbumItemRemoved cancels pending album.item_added rows for both the
// album's hooks and the acting user's personal hooks, then emits
// album.item_removed only for hooks that did not have a pending add cancelled.
func handleAlbumItemRemoved(ctx context.Context, user *User, albumID int64, albumTitle, board string, postID int64) error {
	hooks, err := db.Select[webhookRow](ctx, `
		select id, user_id, album_id, null::text as album_title, name,
			encrypted_url, url_hint, format, encrypted_secret,
			enabled, failure_count, disabled_reason,
			config::text as config_json, created_at, updated_at
		from webhooks
		where enabled = true and (album_id = ? or (user_id = ? and album_id is null))
	`, albumID, user.ID)
	if err != nil || len(hooks) == 0 {
		return err
	}
	idCopy := albumID
	ev := webhookEnqueueEvent{
		Event:     "album.item_removed",
		Origin:    "user",
		ActorID:   user.ID,
		ActorName: user.Name,
		AlbumID:   &idCopy,
		Board:     board,
		PostID:    postID,
		Payload:   webhookEventPayload{AlbumTitle: albumTitle},
	}
	var toNotify []webhookRow
	for _, hook := range hooks {
		res, err := db.Exec(ctx, `
			delete from webhook_deliveries
			where webhook_id = ? and event = 'album.item_added'
				and album_id = ? and board = ? and post_id = ? and status = 'pending'
		`, hook.ID, albumID, board, postID)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n > 0 {
			continue
		}
		toNotify = append(toNotify, hook)
	}
	return enqueueForHooks(ctx, toNotify, ev)
}

// --- Public post metadata fetcher (preview URL, source URL, rating, tags) ---

type publicPostMeta struct {
	Artist, FileURL, PosterURL string
	Unavailable                bool
	SourceURL                  string
	PreviewURL                 string
	Rating                     string
	Tags                       []string
}

type cachedPostMeta struct {
	meta  publicPostMeta
	until time.Time
}

var (
	postMetaCacheMu sync.Mutex
	postMetaCache   = map[string]cachedPostMeta{}
)

func boardPostURL(board profileBoard, postID int64) string {
	base := strings.TrimRight(board.Base, "/")
	if board.Family == "moebooru" {
		return fmt.Sprintf("%s/post/show/%d", base, postID)
	}
	return fmt.Sprintf("%s/posts/%d", base, postID)
}

func tanakaPostURL(boardKey string, postID int64) string {
	if webhookSiteBase == "" {
		return ""
	}
	return fmt.Sprintf("%s/posts/%s/%d", webhookSiteBase, url.PathEscape(boardKey), postID)
}

func tanakaAlbumURL(albumID int64, shareToken *string) string {
	if webhookSiteBase == "" {
		return ""
	}
	if shareToken != nil && *shareToken != "" {
		return fmt.Sprintf("%s/albums/shared/%s", webhookSiteBase, url.PathEscape(*shareToken))
	}
	return fmt.Sprintf("%s/albums/%d", webhookSiteBase, albumID)
}

func postMetaBoard(ctx context.Context, userID int64, key string) (profileBoard, error) {
	for _, b := range catalogBoards {
		if boardKey(b.Base) == key {
			return profileBoard{Key: key, Base: b.Base, Family: b.Family}, nil
		}
	}
	if userID == 0 {
		return profileBoard{}, errors.New("unknown public board")
	}
	return resolveBoardForServer(ctx, userID, key)
}

// fetchPublicPostMeta reads public post details (source URL, preview URL,
// rating, and top tags) from the board's public API with a short in-memory
// cache. It never sends board credentials.
func fetchPublicPostMeta(ctx context.Context, userID int64, boardKey string, postID int64) publicPostMeta {
	key := ratingCacheKey(boardKey, postID)
	postMetaCacheMu.Lock()
	if cached, ok := postMetaCache[key]; ok && time.Now().Before(cached.until) {
		postMetaCacheMu.Unlock()
		return cached.meta
	}
	postMetaCacheMu.Unlock()

	board, err := postMetaBoard(ctx, userID, boardKey)
	if err != nil {
		return publicPostMeta{}
	}
	meta := publicPostMeta{
		SourceURL: boardPostURL(board, postID),
	}
	if err := paceBoard(ctx, board.Key); err != nil {
		return meta
	}

	switch board.Family {
	case "danbooru2":
		body, err := fetchBoardJSON(ctx, board.Base, fmt.Sprintf("/posts/%d.json", postID), nil)
		if err != nil {
			return meta
		}
		var post struct {
			ID              int64  `json:"id"`
			Rating          string `json:"rating"`
			PreviewFileURL  string `json:"preview_file_url"`
			LargeFileURL    string `json:"large_file_url"`
			TagString       string `json:"tag_string"`
			TagStringArtist string `json:"tag_string_artist"`
			FileURL         string `json:"file_url"`
			Deleted         bool   `json:"is_deleted"`
			Banned          bool   `json:"is_banned"`
		}
		if err := json.Unmarshal(body, &post); err == nil && post.ID == postID {
			meta.Rating = normalizeBoardRating("danbooru2", post.Rating)
			meta.PreviewURL = firstHTTPSURL(post.LargeFileURL, post.PreviewFileURL)
			meta.Tags = splitLimitTags(post.TagString, 12)
			meta.Artist = post.TagStringArtist
			meta.FileURL, meta.PosterURL = post.FileURL, post.PreviewFileURL
			meta.Unavailable = post.Deleted || post.Banned
		}
	case "moebooru":
		query := url.Values{"tags": {fmt.Sprintf("id:%d", postID)}, "limit": {"1"}}
		body, err := fetchBoardJSON(ctx, board.Base, "/post.json", query)
		if err != nil {
			return meta
		}
		var posts []struct {
			ID         int64  `json:"id"`
			Rating     string `json:"rating"`
			SampleURL  string `json:"sample_url"`
			FileURL    string `json:"file_url"`
			Status     string `json:"status"`
			PreviewURL string `json:"preview_url"`
			Tags       string `json:"tags"`
		}
		if err := json.Unmarshal(body, &posts); err == nil && len(posts) > 0 && posts[0].ID == postID {
			meta.Rating = normalizeBoardRating("moebooru", posts[0].Rating)
			meta.PreviewURL = firstHTTPSURL(posts[0].SampleURL, posts[0].PreviewURL)
			meta.Tags = splitLimitTags(posts[0].Tags, 12)
			meta.FileURL, meta.PosterURL = posts[0].FileURL, posts[0].PreviewURL
			meta.Unavailable = posts[0].Status != "" && posts[0].Status != "active"
		}
	}

	postMetaCacheMu.Lock()
	if len(postMetaCache) >= ratingCacheLimit {
		clear(postMetaCache)
	}
	postMetaCache[key] = cachedPostMeta{meta: meta, until: time.Now().Add(ratingCacheTTL)}
	postMetaCacheMu.Unlock()
	return meta
}

func firstHTTPSURL(candidates ...string) string {
	for _, raw := range candidates {
		raw = strings.TrimSpace(raw)
		if strings.HasPrefix(raw, "https://") {
			return raw
		}
	}
	return ""
}

func splitLimitTags(raw string, max int) []string {
	fields := strings.Fields(raw)
	if len(fields) > max {
		fields = fields[:max]
	}
	return fields
}

// --- Delivery record & pre-delivery checks ---

type deliveryRow struct {
	ID         int64     `db:"id"`
	WebhookID  int64     `db:"webhook_id"`
	Event      string    `db:"event"`
	Origin     string    `db:"origin"`
	ActorID    *int64    `db:"actor_id"`
	ActorName  string    `db:"actor_name"`
	AlbumID    *int64    `db:"album_id"`
	Board      string    `db:"board"`
	PostID     int64     `db:"post_id"`
	PayloadStr string    `db:"payload_str"`
	Attempts   int       `db:"attempts"`
	CreatedAt  time.Time `db:"created_at"`
}

type resolvedDeliveryItem struct {
	Row        deliveryRow
	Payload    webhookEventPayload
	Rating     string
	SourceURL  string
	TanakaURL  string
	AlbumURL   string
	PreviewURL string
	Tags       []string
}

// prepareDeliveryBatch validates every row in the batch against current album
// membership, album rating policy, and hook rating filter. Rows that fail the
// re-check are returned in `dropped` and never sent.
func prepareDeliveryBatch(ctx context.Context, hook webhookRow, cfg webhookConfig, rows []deliveryRow) (sendable []resolvedDeliveryItem, dropped []int64) {
	isAlbumHook := hook.AlbumID != nil

	var (
		albumOwnerID    int64
		albumTitle      string
		albumShareToken *string
		albumPolicy     ratingPolicy
		albumExists     bool
	)
	if isAlbumHook {
		row, err := db.SelectOne[struct {
			OwnerID     int64   `db:"user_id"`
			Title       string  `db:"title"`
			ShareToken  *string `db:"share_token"`
			RatingsJSON *string `db:"ratings_json"`
		}](ctx, `select user_id, title, share_token, ratings::text as ratings_json from albums where id = ?`, *hook.AlbumID)
		if err != nil {
			// Album disappeared; drop all pending rows.
			for _, r := range rows {
				dropped = append(dropped, r.ID)
			}
			return nil, dropped
		}
		albumOwnerID = row.OwnerID
		albumTitle = row.Title
		albumShareToken = row.ShareToken
		albumPolicy = parseRatingPolicy(row.RatingsJSON)
		albumExists = true
	}

	for _, row := range rows {
		var payload webhookEventPayload
		_ = json.Unmarshal([]byte(row.PayloadStr), &payload)
		if albumExists && payload.AlbumTitle == "" {
			payload.AlbumTitle = albumTitle
		}

		rating := payload.Rating

		// Re-check album rules right before delivery for album hooks.
		if isAlbumHook && row.Event == "album.item_added" && row.PostID > 0 {
			// 1. Item must still exist and be visible (never send pending).
			item, err := db.SelectOne[struct {
				Status         string  `db:"status"`
				Rating         *string `db:"rating"`
				RatingVerified bool    `db:"rating_verified"`
				AddedBy        *int64  `db:"added_by"`
			}](ctx, `
				select status, rating, rating_verified, added_by
				from album_items
				where album_id = ? and board = ? and post_id = ?
			`, *hook.AlbumID, row.Board, row.PostID)
			if err != nil || item.Status != "visible" {
				dropped = append(dropped, row.ID)
				continue
			}
			if item.Rating != nil && *item.Rating != "" {
				rating = *item.Rating
			}

			// 2. If added by a non-owner member, ensure they are still a member
			// and (when policy is restricted) the rating was verified or approved.
			isOwnerAction := row.ActorID != nil && *row.ActorID == albumOwnerID
			if !isOwnerAction {
				if row.ActorID == nil {
					dropped = append(dropped, row.ID)
					continue
				}
				stillMember, err := db.SelectOne[struct{ OK bool }](ctx, `
					select exists(select 1 from album_members where album_id = ? and user_id = ?) as ok
				`, *hook.AlbumID, *row.ActorID)
				if err != nil || !stillMember.OK {
					dropped = append(dropped, row.ID)
					continue
				}
				if albumPolicy.restricted() && !item.RatingVerified && !payload.ApprovedByOwner {
					dropped = append(dropped, row.ID)
					continue
				}
			}

			// 3. Album rating policy is a hard ceiling, re-checked at send time.
			var ratingPtr *string
			if rating != "" {
				ratingPtr = &rating
			}
			if !itemAllowedByPolicy(albumPolicy, ratingPtr) {
				dropped = append(dropped, row.ID)
				continue
			}
		}

		// Re-check hook's own rating filter.
		if row.PostID > 0 && rating != "" && !cfg.allowsRating(rating) {
			dropped = append(dropped, row.ID)
			continue
		}

		resolved := resolvedDeliveryItem{
			Row:     row,
			Payload: payload,
			Rating:  rating,
		}

		// Fetch public board metadata only after policy and rating checks pass.
		if row.PostID > 0 && row.Board != "" && !payload.Sample {
			meta := fetchPublicPostMeta(ctx, hook.UserID, row.Board, row.PostID)
			// If rating wasn't known earlier and board gave us one, re-check filters!
			if resolved.Rating == "" && meta.Rating != "" {
				resolved.Rating = meta.Rating
				if isAlbumHook && albumPolicy.restricted() {
					r := resolved.Rating
					if !itemAllowedByPolicy(albumPolicy, &r) {
						dropped = append(dropped, row.ID)
						continue
					}
				}
				if !cfg.allowsRating(resolved.Rating) {
					dropped = append(dropped, row.ID)
					continue
				}
			}
			if cfg.Content.BoardLink {
				resolved.SourceURL = meta.SourceURL
			}
			if cfg.Content.TanakaLink {
				resolved.TanakaURL = tanakaPostURL(row.Board, row.PostID)
			}
			if cfg.allowsPreview(resolved.Rating) && meta.PreviewURL != "" {
				resolved.PreviewURL = meta.PreviewURL
			}
			if cfg.Content.Tags {
				if len(payload.Tags) > 0 {
					resolved.Tags = payload.Tags
				} else {
					resolved.Tags = meta.Tags
				}
			}
		}

		// Resolve album link when Tanaka links are enabled: uses the public
		// read-only share link if active, otherwise the member album page.
		if row.AlbumID != nil && cfg.Content.TanakaLink {
			token := albumShareToken
			if !albumExists {
				if a, err := db.SelectOne[struct{ ShareToken *string }](ctx, "select share_token from albums where id = ?", *row.AlbumID); err == nil {
					token = a.ShareToken
				}
			}
			resolved.AlbumURL = tanakaAlbumURL(*row.AlbumID, token)
			if resolved.TanakaURL == "" {
				resolved.TanakaURL = resolved.AlbumURL
			}
		}

		sendable = append(sendable, resolved)
	}
	return sendable, dropped
}

// --- Payload builders (Discord & JSON) ---

func buildWebhookBody(hook webhookRow, cfg webhookConfig, items []resolvedDeliveryItem) ([]byte, string, error) {
	if hook.Format == "discord" {
		body, err := buildDiscordPayload(hook, cfg, items)
		return body, "application/json", err
	}
	body, err := buildJSONPayload(hook, cfg, items)
	return body, "application/json", err
}

func eventTitle(item resolvedDeliveryItem) string {
	switch item.Row.Event {
	case "favorite.added":
		return fmt.Sprintf("Favorited #%d on %s", item.Row.PostID, item.Row.Board)
	case "favorite.removed":
		return fmt.Sprintf("Unfavorited #%d on %s", item.Row.PostID, item.Row.Board)
	case "album.item_added":
		if item.Payload.AlbumTitle != "" {
			return fmt.Sprintf("Added #%d to %s", item.Row.PostID, item.Payload.AlbumTitle)
		}
		return fmt.Sprintf("Added #%d to album", item.Row.PostID)
	case "album.item_removed":
		if item.Payload.AlbumTitle != "" {
			return fmt.Sprintf("Removed #%d from %s", item.Row.PostID, item.Payload.AlbumTitle)
		}
		return fmt.Sprintf("Removed #%d from album", item.Row.PostID)
	case "album.created":
		return fmt.Sprintf("Created album %s", item.Payload.AlbumTitle)
	case "album.member_joined":
		if item.Payload.AlbumTitle != "" {
			return fmt.Sprintf("%s joined %s", item.Row.ActorName, item.Payload.AlbumTitle)
		}
		return fmt.Sprintf("%s joined the album", item.Row.ActorName)
	case "webhook.test":
		return "Test message from Tanaka"
	default:
		return item.Row.Event
	}
}

func buildDiscordPayload(hook webhookRow, cfg webhookConfig, items []resolvedDeliveryItem) ([]byte, error) {
	type discordImage struct {
		URL string `json:"url"`
	}
	type discordFooter struct {
		IconURL string `json:"icon_url,omitempty"`
		Text    string `json:"text"`
	}
	type discordEmbed struct {
		Title       string         `json:"title,omitempty"`
		URL         string         `json:"url,omitempty"`
		Description string         `json:"description,omitempty"`
		Color       int            `json:"color,omitempty"`
		Image       *discordImage  `json:"image,omitempty"`
		Footer      *discordFooter `json:"footer,omitempty"`
		Timestamp   string         `json:"timestamp,omitempty"`
	}

	embeds := make([]discordEmbed, 0, len(items))
	for _, item := range items {
		embed := discordEmbed{
			Title:     eventTitle(item),
			Color:     webhookEmbedColor,
			Timestamp: item.Row.CreatedAt.UTC().Format(time.RFC3339),
		}
		if item.TanakaURL != "" {
			embed.URL = item.TanakaURL
		} else if item.SourceURL != "" {
			embed.URL = item.SourceURL
		}

		var lines []string
		if item.Row.Event == "webhook.test" {
			lines = append(lines, "Everything is wired up. Future events for this webhook will land here.")
		}
		var links []string
		if item.SourceURL != "" && cfg.Content.BoardLink {
			links = append(links, fmt.Sprintf("[Source on %s](%s)", item.Row.Board, item.SourceURL))
		}
		if item.TanakaURL != "" && cfg.Content.TanakaLink {
			links = append(links, fmt.Sprintf("[Open in Tanaka](%s)", item.TanakaURL))
		}
		if len(links) > 0 {
			lines = append(lines, strings.Join(links, " · "))
		}
		if cfg.Content.AlbumName && item.Payload.AlbumTitle != "" &&
			(item.Row.Event == "album.item_added" || item.Row.Event == "album.item_removed") {
			if item.AlbumURL != "" {
				lines = append(lines, fmt.Sprintf("Album: **[%s](%s)**", item.Payload.AlbumTitle, item.AlbumURL))
			} else {
				lines = append(lines, "Album: **"+item.Payload.AlbumTitle+"**")
			}
		}
		if cfg.Content.Note && item.Payload.Note != "" {
			lines = append(lines, item.Payload.Note)
		}
		if cfg.Content.Tags && len(item.Tags) > 0 {
			tagText := strings.Join(item.Tags, " ")
			if len(tagText) > 200 {
				tagText = tagText[:197] + "…"
			}
			lines = append(lines, "`"+tagText+"`")
		}
		embed.Description = strings.Join(lines, "\n")

		if item.PreviewURL != "" {
			embed.Image = &discordImage{URL: item.PreviewURL}
		}

		var footerParts []string
		if item.Row.ActorName != "" {
			footerParts = append(footerParts, item.Row.ActorName)
		}
		if item.Rating != "" {
			footerParts = append(footerParts, "rating: "+item.Rating)
		}
		if webhookSiteBase != "" {
			if len(footerParts) == 0 {
				footerParts = append(footerParts, "Tanaka")
			}
			embed.Footer = &discordFooter{IconURL: webhookSiteBase + "/icon-192.png", Text: strings.Join(footerParts, " · ")}
		} else if len(footerParts) > 0 {
			embed.Footer = &discordFooter{Text: strings.Join(footerParts, " · ")}
		}
		embeds = append(embeds, embed)
	}

	payload := map[string]any{
		"username": "Tanaka",
		"embeds":   embeds,
	}
	if webhookSiteBase != "" {
		payload["avatar_url"] = webhookSiteBase + "/icon-512.png"
	}
	if len(items) > 1 {
		payload["content"] = fmt.Sprintf("%d updates from %s", len(items), hook.Name)
	}
	return json.Marshal(payload)
}

func buildJSONPayload(hook webhookRow, cfg webhookConfig, items []resolvedDeliveryItem) ([]byte, error) {
	type jsonItem struct {
		ID         int64    `json:"id"`
		Event      string   `json:"event"`
		Origin     string   `json:"origin"`
		OccurredAt string   `json:"occurredAt"`
		Actor      string   `json:"actor,omitempty"`
		Board      string   `json:"board,omitempty"`
		PostID     int64    `json:"postId,omitempty"`
		AlbumID    *int64   `json:"albumId,omitempty"`
		AlbumTitle string   `json:"albumTitle,omitempty"`
		AlbumURL   string   `json:"albumUrl,omitempty"`
		Rating     string   `json:"rating,omitempty"`
		SourceURL  string   `json:"sourceUrl,omitempty"`
		TanakaURL  string   `json:"tanakaUrl,omitempty"`
		PreviewURL string   `json:"previewUrl,omitempty"`
		Tags       []string `json:"tags,omitempty"`
		Note       string   `json:"note,omitempty"`
	}

	out := make([]jsonItem, 0, len(items))
	for _, item := range items {
		entry := jsonItem{
			ID:         item.Row.ID,
			Event:      item.Row.Event,
			Origin:     item.Row.Origin,
			OccurredAt: item.Row.CreatedAt.UTC().Format(time.RFC3339),
			Actor:      item.Row.ActorName,
			Board:      item.Row.Board,
			PostID:     item.Row.PostID,
			AlbumID:    item.Row.AlbumID,
			Rating:     item.Rating,
			SourceURL:  item.SourceURL,
			TanakaURL:  item.TanakaURL,
			PreviewURL: item.PreviewURL,
		}
		if cfg.Content.AlbumName {
			entry.AlbumTitle = item.Payload.AlbumTitle
		}
		if item.AlbumURL != "" {
			entry.AlbumURL = item.AlbumURL
		}
		if cfg.Content.Tags && len(item.Tags) > 0 {
			entry.Tags = item.Tags
		}
		if cfg.Content.Note && item.Payload.Note != "" {
			entry.Note = item.Payload.Note
		}
		out = append(out, entry)
	}

	envelope := map[string]any{
		"webhookId": hook.ID,
		"event":     items[0].Row.Event,
		"sentAt":    time.Now().UTC().Format(time.RFC3339),
		"items":     out,
	}
	return json.Marshal(envelope)
}

func signWebhookBody(secret string, body []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(body)
	return "sha256=" + hex.EncodeToString(mac.Sum(nil))
}

// --- HTTP sending ---

type webhookSendOutcome struct {
	OK          bool          `json:"ok"`
	StatusCode  int           `json:"statusCode,omitempty"`
	Error       string        `json:"error,omitempty"`
	RetryAfter  time.Duration `json:"-"`
	Permanent4x bool          `json:"-"`
}

func postWebhookHTTP(ctx context.Context, targetURL, contentType, eventName string, deliveryID int64, secret string, body []byte) webhookSendOutcome {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, targetURL, bytes.NewReader(body))
	if err != nil {
		return webhookSendOutcome{Error: "Invalid webhook URL.", Permanent4x: true}
	}
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("User-Agent", webhookUserAgent)
	req.Header.Set("X-Tanaka-Event", eventName)
	if deliveryID > 0 {
		req.Header.Set("X-Tanaka-Delivery", strconv.FormatInt(deliveryID, 10))
	}
	if secret != "" {
		req.Header.Set("X-Tanaka-Signature", signWebhookBody(secret, body))
	}

	resp, err := webhookHTTPClient.Do(req)
	if err != nil {
		return webhookSendOutcome{Error: sanitizeWebhookError(err)}
	}
	defer resp.Body.Close()
	snippetBytes, _ := io.ReadAll(io.LimitReader(resp.Body, webhookResponseMaxBytes))
	snippet := limitText(string(snippetBytes), 160)

	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		return webhookSendOutcome{OK: true, StatusCode: resp.StatusCode}
	}
	if resp.StatusCode == http.StatusTooManyRequests {
		retryAfter := parseRetryAfter(resp.Header.Get("Retry-After"))
		return webhookSendOutcome{
			StatusCode: resp.StatusCode,
			Error:      formatHTTPError(resp.StatusCode, snippet),
			RetryAfter: retryAfter,
		}
	}
	if resp.StatusCode >= 400 && resp.StatusCode < 500 {
		return webhookSendOutcome{
			StatusCode:  resp.StatusCode,
			Error:       formatHTTPError(resp.StatusCode, snippet),
			Permanent4x: true,
		}
	}
	return webhookSendOutcome{
		StatusCode: resp.StatusCode,
		Error:      formatHTTPError(resp.StatusCode, snippet),
	}
}

func formatHTTPError(status int, snippet string) string {
	if snippet == "" {
		return fmt.Sprintf("HTTP %d", status)
	}
	return fmt.Sprintf("HTTP %d: %s", status, snippet)
}

func sanitizeWebhookError(err error) string {
	switch {
	case errors.Is(err, errWebhookPrivateAddress):
		return "Refused private or local address"
	case errors.Is(err, errWebhookRedirect):
		return "Redirects are not allowed"
	case errors.Is(err, context.DeadlineExceeded):
		return "Request timed out"
	}
	var netErr net.Error
	if errors.As(err, &netErr) && netErr.Timeout() {
		return "Request timed out"
	}
	// Never include the webhook URL in error text.
	var urlErr *url.Error
	if errors.As(err, &urlErr) && urlErr.Err != nil {
		return limitText(urlErr.Err.Error(), 120)
	}
	return limitText(err.Error(), 120)
}

func parseRetryAfter(raw string) time.Duration {
	if raw = strings.TrimSpace(raw); raw == "" {
		return 15 * time.Second
	}
	if secs, err := strconv.ParseFloat(raw, 64); err == nil && secs > 0 {
		d := time.Duration(secs * float64(time.Second))
		return min(max(d, time.Second), 5*time.Minute)
	}
	if when, err := http.ParseTime(raw); err == nil {
		d := time.Until(when)
		return min(max(d, time.Second), 5*time.Minute)
	}
	return 15 * time.Second
}

func retryBackoff(attempts int) time.Duration {
	steps := []time.Duration{
		30 * time.Second,
		2 * time.Minute,
		10 * time.Minute,
		30 * time.Minute,
		time.Hour,
		3 * time.Hour,
		6 * time.Hour,
	}
	if attempts < 1 {
		return steps[0]
	}
	if attempts-1 >= len(steps) {
		return steps[len(steps)-1]
	}
	return steps[attempts-1]
}

// sendTestWebhook sends an immediate test event using the hook's real format
// and records the result in webhook_deliveries.
func sendTestWebhook(ctx context.Context, hook webhookRow, user *User) webhookSendOutcome {
	targetURL, err := crypt.DecryptString(ctx, hook.EncryptedURL)
	if err != nil {
		return webhookSendOutcome{Error: "Could not read webhook URL."}
	}
	var secret string
	if hook.Format == "json" && hook.EncryptedSecret != nil && *hook.EncryptedSecret != "" {
		secret, _ = crypt.DecryptString(ctx, *hook.EncryptedSecret)
	}

	cfg := parseWebhookConfig(hook.ConfigJSON, hook.AlbumID != nil)
	now := time.Now().UTC()
	item := resolvedDeliveryItem{
		Row: deliveryRow{
			Event:     "webhook.test",
			Origin:    "user",
			ActorID:   &user.ID,
			ActorName: user.Name,
			AlbumID:   hook.AlbumID,
			CreatedAt: now,
		},
		Payload: webhookEventPayload{
			Sample: true,
		},
	}
	if hook.AlbumTitle != nil {
		item.Payload.AlbumTitle = *hook.AlbumTitle
	}

	body, contentType, err := buildWebhookBody(hook, cfg, []resolvedDeliveryItem{item})
	if err != nil {
		return webhookSendOutcome{Error: "Could not build test payload."}
	}

	outcome := postWebhookHTTP(ctx, targetURL, contentType, "webhook.test", 0, secret, body)

	status := "failed"
	var sentAt *time.Time
	var statusCode *int
	var lastErr *string
	if outcome.StatusCode > 0 {
		code := outcome.StatusCode
		statusCode = &code
	}
	if outcome.OK {
		status = "sent"
		sentAt = &now
	} else if outcome.Error != "" {
		msg := outcome.Error
		lastErr = &msg
	}
	_, _ = db.Exec(ctx, `
		insert into webhook_deliveries
			(webhook_id, event, origin, actor_id, actor_name, album_id, payload, status, deliver_after, attempts, last_status_code, last_error, sent_at)
		values (?, 'webhook.test', 'user', ?, ?, ?, '{"sample":true}'::jsonb, ?, now(), 1, ?, ?, ?)
	`, hook.ID, user.ID, user.Name, hook.AlbumID, status, statusCode, lastErr, sentAt)

	return outcome
}

// --- Background delivery worker ---

func runWebhookWorker(ctx context.Context) {
	poll := time.NewTicker(webhookPollInterval)
	defer poll.Stop()
	prune := time.NewTicker(webhookPruneInterval)
	defer prune.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-poll.C:
			drainDueWebhooks(ctx)
		case <-webhookWake:
			drainDueWebhooks(ctx)
		case <-prune.C:
			_, _ = db.Exec(ctx, `
				delete from webhook_deliveries
				where status != 'pending' and created_at < now() - ? * interval '1 day'
			`, webhookRetentionDays)
		}
	}
}

func drainDueWebhooks(ctx context.Context) {
	for i := 0; i < 50; i++ {
		if ctx.Err() != nil {
			return
		}
		processed, err := processNextWebhookBatch(ctx)
		if err != nil {
			log.Printf("webhook worker: %v", err)
			return
		}
		if !processed {
			return
		}
	}
}

// processNextWebhookBatch claims one due webhook's pending rows using
// FOR UPDATE SKIP LOCKED, delivers them, and updates delivery + hook status.
// Returns true if work was processed.
func processNextWebhookBatch(ctx context.Context) (bool, error) {
	var processed bool
	err := db.Transaction(ctx, func(txCtx context.Context) error {
		// Find the oldest due pending row that is not locked by another worker.
		seed, err := db.SelectOne[struct {
			ID        int64 `db:"id"`
			WebhookID int64 `db:"webhook_id"`
		}](txCtx, `
			select id, webhook_id
			from webhook_deliveries
			where status = 'pending' and deliver_after <= now()
			order by deliver_after asc, id asc
			limit 1
			for update skip locked
		`)
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		processed = true

		hook, err := db.SelectOne[webhookRow](txCtx, `
			select w.id, w.user_id, w.album_id, a.title as album_title, w.name,
				w.encrypted_url, w.url_hint, w.format, w.encrypted_secret,
				w.enabled, w.failure_count, w.disabled_reason,
				w.config::text as config_json, w.created_at, w.updated_at
			from webhooks w
			left join albums a on a.id = w.album_id
			where w.id = ?
			for update of w
		`, seed.WebhookID)
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}

		cfg := parseWebhookConfig(hook.ConfigJSON, hook.AlbumID != nil)
		batchLimit := 1
		if cfg.DelaySeconds > 0 {
			if hook.Format == "discord" {
				batchLimit = webhookMaxBatchDiscord
			} else {
				batchLimit = webhookMaxBatchJSON
			}
		}

		var rows []deliveryRow
		if batchLimit == 1 {
			rows, err = db.Select[deliveryRow](txCtx, `
				select id, webhook_id, event, origin, actor_id, actor_name, album_id,
					board, post_id, payload::text as payload_str, attempts, created_at
				from webhook_deliveries
				where id = ?
			`, seed.ID)
		} else {
			rows, err = db.Select[deliveryRow](txCtx, `
				select id, webhook_id, event, origin, actor_id, actor_name, album_id,
					board, post_id, payload::text as payload_str, attempts, created_at
				from webhook_deliveries
				where webhook_id = ? and status = 'pending' and deliver_after <= now()
				order by deliver_after asc, id asc
				limit ?
				for update skip locked
			`, hook.ID, batchLimit)
		}
		if err != nil || len(rows) == 0 {
			return err
		}

		if !hook.Enabled {
			return markDeliveriesDropped(txCtx, deliveryIDs(rows), "Webhook disabled")
		}

		sendable, droppedIDs := prepareDeliveryBatch(txCtx, hook, cfg, rows)
		if len(droppedIDs) > 0 {
			if err := markDeliveriesDropped(txCtx, droppedIDs, "Filtered or removed before delivery"); err != nil {
				return err
			}
		}
		if len(sendable) == 0 {
			return nil
		}

		targetURL, err := crypt.DecryptString(txCtx, hook.EncryptedURL)
		if err != nil {
			return markDeliveriesFailed(txCtx, hook, sendable, webhookSendOutcome{
				Error: "Could not decrypt webhook URL", Permanent4x: true,
			})
		}
		var secret string
		if hook.Format == "json" && hook.EncryptedSecret != nil && *hook.EncryptedSecret != "" {
			secret, _ = crypt.DecryptString(txCtx, *hook.EncryptedSecret)
		}

		body, contentType, err := buildWebhookBody(hook, cfg, sendable)
		if err != nil {
			return markDeliveriesFailed(txCtx, hook, sendable, webhookSendOutcome{
				Error: "Could not build payload", Permanent4x: true,
			})
		}

		outcome := postWebhookHTTP(txCtx, targetURL, contentType, sendable[0].Row.Event, sendable[0].Row.ID, secret, body)
		if outcome.OK {
			return markDeliveriesSent(txCtx, hook.ID, sendable, outcome.StatusCode)
		}
		return markDeliveriesFailed(txCtx, hook, sendable, outcome)
	})
	return processed, err
}

func deliveryIDs(rows []deliveryRow) []int64 {
	ids := make([]int64, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	return ids
}

func markDeliveriesDropped(ctx context.Context, ids []int64, reason string) error {
	for _, id := range ids {
		if _, err := db.Exec(ctx, `
			update webhook_deliveries
			set status = 'dropped', last_error = ?
			where id = ?
		`, reason, id); err != nil {
			return err
		}
	}
	return nil
}

func markDeliveriesSent(ctx context.Context, webhookID int64, items []resolvedDeliveryItem, statusCode int) error {
	for _, item := range items {
		if _, err := db.Exec(ctx, `
			update webhook_deliveries
			set status = 'sent', attempts = attempts + 1, last_status_code = ?, last_error = null, sent_at = now()
			where id = ?
		`, statusCode, item.Row.ID); err != nil {
			return err
		}
	}
	_, err := db.Exec(ctx, `
		update webhooks set failure_count = 0, disabled_reason = null where id = ? and failure_count > 0
	`, webhookID)
	return err
}

func markDeliveriesFailed(ctx context.Context, hook webhookRow, items []resolvedDeliveryItem, outcome webhookSendOutcome) error {
	var statusCode *int
	if outcome.StatusCode > 0 {
		code := outcome.StatusCode
		statusCode = &code
	}
	var lastErr *string
	if outcome.Error != "" {
		msg := outcome.Error
		lastErr = &msg
	}

	now := time.Now()
	permanentFailure := false

	for _, item := range items {
		nextAttempts := item.Row.Attempts + 1
		tooOld := now.Sub(item.Row.CreatedAt) >= webhookMaxRetryAge
		if outcome.Permanent4x || tooOld {
			permanentFailure = true
			if _, err := db.Exec(ctx, `
				update webhook_deliveries
				set status = 'failed', attempts = ?, last_status_code = ?, last_error = ?
				where id = ?
			`, nextAttempts, statusCode, lastErr, item.Row.ID); err != nil {
				return err
			}
			continue
		}
		delay := outcome.RetryAfter
		if delay == 0 {
			delay = retryBackoff(nextAttempts)
		}
		if _, err := db.Exec(ctx, `
			update webhook_deliveries
			set attempts = ?, last_status_code = ?, last_error = ?,
				deliver_after = now() + ? * interval '1 second'
			where id = ?
		`, nextAttempts, statusCode, lastErr, int(delay.Seconds()), item.Row.ID); err != nil {
			return err
		}
	}

	if permanentFailure {
		nextFailures := hook.FailureCount + 1
		if nextFailures >= maxWebhookFailures {
			reason := fmt.Sprintf("Disabled after %d failed deliveries", nextFailures)
			if outcome.Error != "" {
				reason += " (" + outcome.Error + ")"
			}
			if _, err := db.Exec(ctx, `
				update webhooks
				set enabled = false, failure_count = ?, disabled_reason = ?, updated_at = now()
				where id = ?
			`, nextFailures, reason, hook.ID); err != nil {
				return err
			}
		} else {
			if _, err := db.Exec(ctx, `
				update webhooks set failure_count = ?, updated_at = now() where id = ?
			`, nextFailures, hook.ID); err != nil {
				return err
			}
		}
	}
	return nil
}
