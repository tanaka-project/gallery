package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"go.laravel.com/db"
)

const (
	maxAlbumPending  = 50
	maxMemberPending = 10
)

var (
	policyRatings = []string{"safe", "sensitive", "questionable", "explicit"}
	policyRules   = []string{"allow", "approve", "block"}
)

// ratingPolicy maps each of the four ratings (safe, sensitive, questionable,
// explicit) to "allow", "approve", or "block".
type ratingPolicy map[string]string

func defaultRatingPolicy() ratingPolicy {
	return ratingPolicy{
		"safe":         "allow",
		"sensitive":    "allow",
		"questionable": "allow",
		"explicit":     "allow",
	}
}

func parseRatingPolicy(raw *string) ratingPolicy {
	policy := defaultRatingPolicy()
	if raw == nil || *raw == "" {
		return policy
	}
	var parsed map[string]string
	if err := json.Unmarshal([]byte(*raw), &parsed); err != nil {
		return policy
	}
	for _, key := range policyRatings {
		if rule, ok := parsed[key]; ok && slices.Contains(policyRules, rule) {
			policy[key] = rule
		}
	}
	return policy
}

func validateRatingPolicy(input map[string]string) (ratingPolicy, error) {
	policy := defaultRatingPolicy()
	for key, rule := range input {
		if !slices.Contains(policyRatings, key) || !slices.Contains(policyRules, rule) {
			return nil, fmt.Errorf("invalid rating rule %q=%q", key, rule)
		}
		policy[key] = rule
	}
	// At least one rating must not be blocked, or an album would reject everything.
	anyOpen := false
	for _, key := range policyRatings {
		if policy[key] != "block" {
			anyOpen = true
			break
		}
	}
	if !anyOpen {
		return nil, errors.New("at least one rating must be allowed or held for approval")
	}
	return policy, nil
}

func (p ratingPolicy) restricted() bool {
	for _, key := range policyRatings {
		if p[key] != "" && p[key] != "allow" {
			return true
		}
	}
	return false
}

// normalized returns nil when every rating is allowed, or the canonical 4-key
// map otherwise.
func (p ratingPolicy) normalized() ratingPolicy {
	if !p.restricted() {
		return nil
	}
	out := defaultRatingPolicy()
	for _, key := range policyRatings {
		if rule := p[key]; slices.Contains(policyRules, rule) {
			out[key] = rule
		}
	}
	return out
}

func (p ratingPolicy) jsonValue() *string {
	norm := p.normalized()
	if norm == nil {
		return nil
	}
	raw, err := json.Marshal(norm)
	if err != nil {
		return nil
	}
	text := string(raw)
	return &text
}

func ruleSeverity(rule string) int {
	switch rule {
	case "block":
		return 2
	case "approve":
		return 1
	default:
		return 0
	}
}

func stricterRule(a, b string) string {
	if ruleSeverity(a) >= ruleSeverity(b) {
		return a
	}
	return b
}

// ruleFor returns "allow", "approve", or "block" for a stored post rating code
// ("g", "s", "q", "e", "gs", or "").
// Moebooru's combined Safe ("gs") takes the stricter of safe and sensitive.
func (p ratingPolicy) ruleFor(code string) string {
	switch code {
	case "g":
		return p["safe"]
	case "s":
		return p["sensitive"]
	case "q":
		return p["questionable"]
	case "e":
		return p["explicit"]
	case "gs":
		return stricterRule(p["safe"], p["sensitive"])
	default:
		if !p.restricted() {
			return "allow"
		}
		return "block"
	}
}

// allowedCodes returns the stored rating codes that are not blocked by p.
func (p ratingPolicy) allowedCodes() []string {
	codes := make([]string, 0, len(postRatings))
	for _, code := range postRatings {
		if p.ruleFor(code) != "block" {
			codes = append(codes, code)
		}
	}
	return codes
}

func ratingLabel(code string) string {
	switch code {
	case "g":
		return "General"
	case "s":
		return "Sensitive"
	case "q":
		return "Questionable"
	case "e":
		return "Explicit"
	case "gs":
		return "General/Sensitive"
	default:
		return "unrated"
	}
}

func createAlbumRatingPolicy(ctx context.Context) error {
	if _, err := db.Exec(ctx, `alter table albums add column ratings jsonb`); err != nil {
		return err
	}
	if _, err := db.Exec(ctx, `alter table album_items
		add column status varchar(16) not null default 'visible',
		add column rating_verified boolean not null default false,
		add column rating_checked_at timestamp(3) with time zone
	`); err != nil {
		return err
	}
	_, err := db.Exec(ctx, `create index album_items_album_status_index on album_items (album_id, status)`)
	return err
}

// --- Server-side rating verification with short cache & per-board pacing ---

type cachedRating struct {
	rating string
	until  time.Time
}

const (
	ratingCacheTTL   = 15 * time.Minute
	ratingBoardGap   = 350 * time.Millisecond
	ratingCacheLimit = 2000
)

var (
	ratingCacheMu sync.Mutex
	ratingCache   = map[string]cachedRating{}

	boardPaceMu   sync.Mutex
	boardLastCall = map[string]time.Time{}
)

func ratingCacheKey(board string, postID int64) string {
	return board + "|" + strconv.FormatInt(postID, 10)
}

func getCachedRating(board string, postID int64) (string, bool) {
	ratingCacheMu.Lock()
	defer ratingCacheMu.Unlock()
	entry, ok := ratingCache[ratingCacheKey(board, postID)]
	if !ok || time.Now().After(entry.until) {
		return "", false
	}
	return entry.rating, true
}

func putCachedRating(board string, postID int64, rating string) {
	ratingCacheMu.Lock()
	defer ratingCacheMu.Unlock()
	now := time.Now()
	if len(ratingCache) >= ratingCacheLimit {
		for k, v := range ratingCache {
			if now.After(v.until) {
				delete(ratingCache, k)
			}
		}
		if len(ratingCache) >= ratingCacheLimit {
			clear(ratingCache)
		}
	}
	ratingCache[ratingCacheKey(board, postID)] = cachedRating{rating: rating, until: now.Add(ratingCacheTTL)}
}

func paceBoard(ctx context.Context, board string) error {
	boardPaceMu.Lock()
	now := time.Now()
	waitUntil := boardLastCall[board].Add(ratingBoardGap)
	if waitUntil.After(now) {
		// Don't reserve slots for requests that cannot outlive the queue.
		if deadline, ok := ctx.Deadline(); ok && !deadline.After(waitUntil) {
			boardPaceMu.Unlock()
			return context.DeadlineExceeded
		}
		boardLastCall[board] = waitUntil
		boardPaceMu.Unlock()
		timer := time.NewTimer(time.Until(waitUntil))
		defer timer.Stop()
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-timer.C:
			return nil
		}
	}
	boardLastCall[board] = now
	boardPaceMu.Unlock()
	return nil
}

var errPostMissing = errors.New("post not found on board")

// resolveBoardForServer finds the base URL and family of a board key from the
// shared boards registry, falling back to the acting user's profile_boards.
func resolveBoardForServer(ctx context.Context, userID int64, key string) (profileBoard, error) {
	row, err := db.SelectOne[profileBoard](ctx, "select key, base, family from boards where key = ?", key)
	if err == nil {
		return row, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return profileBoard{}, err
	}
	return db.SelectOne[profileBoard](ctx, "select key, base, family from profile_boards where user_id = ? and key = ?", userID, key)
}

func normalizeBoardRating(family, raw string) string {
	value := strings.ToLower(strings.TrimSpace(raw))
	if family == "moebooru" {
		switch value {
		case "s", "safe":
			return "gs"
		case "q", "questionable":
			return "q"
		case "e", "explicit":
			return "e"
		}
		return ""
	}
	switch value {
	case "g", "general", "safe":
		return "g"
	case "s", "sensitive":
		return "s"
	case "q", "questionable":
		return "q"
	case "e", "explicit":
		return "e"
	}
	return ""
}

// verifyPostRating reads a post's rating from its board through the SSRF-guarded
// board client. Returns errPostMissing when the board definitively reports 404.
func verifyPostRating(ctx context.Context, userID int64, boardKey string, postID int64) (string, error) {
	if cached, ok := getCachedRating(boardKey, postID); ok {
		return cached, nil
	}
	board, err := resolveBoardForServer(ctx, userID, boardKey)
	if err != nil {
		return "", err
	}
	if err := paceBoard(ctx, board.Key); err != nil {
		return "", err
	}
	var rating string
	switch board.Family {
	case "danbooru2":
		body, err := fetchBoardJSON(ctx, board.Base, fmt.Sprintf("/posts/%d.json", postID), nil)
		if err != nil {
			var rejection boardFetchError
			if errors.As(err, &rejection) && rejection.status == http.StatusNotFound {
				return "", errPostMissing
			}
			return "", err
		}
		var post struct {
			ID     int64  `json:"id"`
			Rating string `json:"rating"`
		}
		if err := json.Unmarshal(body, &post); err != nil || post.ID != postID {
			return "", errors.New("unexpected board response")
		}
		rating = normalizeBoardRating("danbooru2", post.Rating)
	case "moebooru":
		query := url.Values{"tags": {fmt.Sprintf("id:%d", postID)}, "limit": {"1"}}
		body, err := fetchBoardJSON(ctx, board.Base, "/post.json", query)
		if err != nil {
			var rejection boardFetchError
			if errors.As(err, &rejection) && rejection.status == http.StatusNotFound {
				return "", errPostMissing
			}
			return "", err
		}
		var posts []struct {
			ID     int64  `json:"id"`
			Rating string `json:"rating"`
		}
		if err := json.Unmarshal(body, &posts); err != nil {
			return "", errors.New("unexpected board response")
		}
		if len(posts) == 0 {
			return "", errPostMissing
		}
		if posts[0].ID != postID {
			return "", errors.New("unexpected board response")
		}
		rating = normalizeBoardRating("moebooru", posts[0].Rating)
	default:
		return "", errors.New("unsupported board family")
	}
	if rating == "" {
		return "", errors.New("board returned no known rating")
	}
	putCachedRating(boardKey, postID, rating)
	return rating, nil
}
