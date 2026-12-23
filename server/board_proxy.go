package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/web"
)

// Boards are arbitrary user-supplied origins and some omit CORS headers, so the
// browser cannot always read them directly. The owner can then read them
// through this proxy instead. It only forwards known read-only API paths and
// only connects to public addresses, which keeps it from reaching the host
// or its private network.

const boardProxyLimit = 4 << 20

var danbooruPostPath = regexp.MustCompile(`^/posts/[1-9][0-9]{0,11}\.json$`)

func allowedBoardPath(family, path string) bool {
	switch family {
	case "danbooru2":
		return path == "/posts.json" || path == "/autocomplete.json" || path == "/wiki_pages.json" || path == "/media_assets.json" || path == "/tags.json" || path == "/artists.json" || path == "/post_flags.json" || path == "/artist_commentaries.json" || path == "/comments.json" || path == "/notes.json" || path == "/pools.json" || danbooruPostPath.MatchString(path)
	case "moebooru":
		return path == "/post.json" || path == "/wiki.json" || path == "/tag.json" || path == "/artist.json" || path == "/comment.json" || path == "/note.json" || path == "/pool/show.json" || path == "/pool.json"
	}
	return false
}

// publicAddress reports whether an upstream address is routable on the public
// internet. Loopback, private, link-local, shared and documentation ranges are
// refused.
func publicAddress(ip netip.Addr) bool {
	ip = ip.Unmap()
	if !ip.IsValid() || ip.IsLoopback() || ip.IsPrivate() || ip.IsUnspecified() || ip.IsMulticast() ||
		ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsInterfaceLocalMulticast() {
		return false
	}
	for _, prefix := range blockedPrefixes {
		if prefix.Contains(ip) {
			return false
		}
	}
	return true
}

var blockedPrefixes = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"),
	netip.MustParsePrefix("100.64.0.0/10"),
	netip.MustParsePrefix("192.0.0.0/24"),
	netip.MustParsePrefix("192.0.2.0/24"),
	netip.MustParsePrefix("198.18.0.0/15"),
	netip.MustParsePrefix("198.51.100.0/24"),
	netip.MustParsePrefix("203.0.113.0/24"),
	netip.MustParsePrefix("240.0.0.0/4"),
	netip.MustParsePrefix("64:ff9b::/96"),
	netip.MustParsePrefix("2001:db8::/32"),
}

var errPrivateAddress = errors.New("board address is not public")

// allowAddress is replaced in tests that serve a fixture on loopback.
var allowAddress = publicAddress

func newBoardProxyClient() *http.Client {
	dialer := &net.Dialer{
		Timeout: 5 * time.Second,
		// Control runs after DNS resolution, so a hostname cannot rebind to a private address.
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
		ResponseHeaderTimeout: 8 * time.Second,
		MaxIdleConnsPerHost:   4,
		IdleConnTimeout:       60 * time.Second,
	}
	return &http.Client{
		Timeout:   12 * time.Second,
		Transport: transport,
		CheckRedirect: func(next *http.Request, via []*http.Request) error {
			if len(via) >= 3 || next.URL.Host != via[0].URL.Host || next.URL.Scheme != via[0].URL.Scheme {
				return http.ErrUseLastResponse
			}
			return nil
		},
	}
}

var boardProxyClient = newBoardProxyClient()

type boardFetchError struct {
	status    int
	challenge bool
	message   string
}

func (e boardFetchError) Error() string { return fmt.Sprintf("board responded with %d", e.status) }

func boardErrorMessage(payload []byte, contentType string) string {
	if len(payload) == 0 || !strings.Contains(contentType, "json") {
		return ""
	}
	var body struct {
		Message string `json:"message"`
	}
	if err := json.Unmarshal(payload, &body); err != nil {
		return ""
	}
	message := strings.TrimSpace(body.Message)
	if message == "" || len([]rune(message)) > 300 {
		return ""
	}
	return message
}

// boardCall describes one request to a board. Body is sent as JSON and form
// as a form body; set at most one. Username and apiKey, when set, are sent as
// HTTP basic auth.
type boardCall struct {
	method   string
	path     string
	query    url.Values
	body     any
	form     url.Values
	username string
	apiKey   string
	signed   bool
	origin   string
	onCors   func(*bool)
}

func corsAllowedHeader(acao, origin string) bool {
	acao = strings.TrimSpace(acao)
	if acao == "" {
		return false
	}
	return acao == "*" || strings.EqualFold(acao, origin)
}

func classifyRelayStatus(err error) string {
	if err == nil {
		return relayStatusOK
	}
	if errors.Is(err, errPrivateAddress) {
		return ""
	}
	var rejection boardFetchError
	if errors.As(err, &rejection) {
		switch {
		case rejection.challenge:
			return relayStatusChallenge
		case rejection.status == http.StatusUnauthorized || rejection.status == http.StatusUnprocessableEntity || rejection.status == http.StatusNotFound:
			return relayStatusOK
		case rejection.status == http.StatusForbidden:
			if rejection.message != "" {
				return relayStatusOK
			}
			return relayStatusBlocked
		case rejection.status >= 500:
			return relayStatusUnreachable
		default:
			return relayStatusOK
		}
	}
	return relayStatusUnreachable
}

// callBoard sends a request to base+path and returns the JSON body, or nil for
// an empty success. Non-JSON responses, such as a challenge page, are errors.
func callBoard(ctx context.Context, base string, call boardCall) (json.RawMessage, error) {
	target, err := url.Parse(base + call.path)
	if err != nil {
		return nil, err
	}
	target.RawQuery = call.query.Encode()
	var body io.Reader
	contentType := ""
	switch {
	case call.form != nil:
		body, contentType = strings.NewReader(call.form.Encode()), "application/x-www-form-urlencoded"
	case call.body != nil:
		payload, err := json.Marshal(call.body)
		if err != nil {
			return nil, err
		}
		body, contentType = bytes.NewReader(payload), "application/json"
	}
	method := call.method
	if method == "" {
		method = http.MethodGet
	}
	request, err := http.NewRequestWithContext(ctx, method, target.String(), body)
	if err != nil {
		return nil, err
	}
	request.Header.Set("Accept", "application/json")
	request.Header.Set("User-Agent", "Tanaka/1.0 (image board browser)")
	if call.origin != "" {
		request.Header.Set("Origin", call.origin)
	}
	if contentType != "" {
		request.Header.Set("Content-Type", contentType)
	}
	if call.apiKey != "" {
		request.SetBasicAuth(call.username, call.apiKey)
	}
	response, err := boardProxyClient.Do(request)
	if err != nil {
		// A url.Error quotes the whole URL, whose query can hold an account's
		// credentials, so only the cause is kept.
		if failure, ok := errors.AsType[*url.Error](err); ok {
			return nil, failure.Err
		}
		return nil, err
	}
	defer response.Body.Close()
	payload, err := io.ReadAll(io.LimitReader(response.Body, boardProxyLimit+1))
	if err != nil {
		return nil, err
	}
	if len(payload) > boardProxyLimit {
		return nil, errors.New("board response is too large")
	}
	challenge := response.Header.Get("cf-mitigated") == "challenge"
	if response.StatusCode < 200 || response.StatusCode > 299 || challenge {
		failure := boardFetchError{status: response.StatusCode, challenge: challenge}
		if !challenge && !call.signed && call.apiKey == "" && call.form == nil && call.body == nil &&
			(response.StatusCode == http.StatusUnauthorized || response.StatusCode == http.StatusForbidden || response.StatusCode == http.StatusUnprocessableEntity) {
			failure.message = boardErrorMessage(payload, response.Header.Get("Content-Type"))
		}
		return nil, failure
	}
	if len(bytes.TrimSpace(payload)) == 0 && method != http.MethodGet {
		return nil, nil
	}
	if !strings.Contains(response.Header.Get("Content-Type"), "json") || !json.Valid(payload) {
		return nil, errors.New("board did not return JSON")
	}
	if call.origin != "" && call.onCors != nil {
		allowed := corsAllowedHeader(response.Header.Get("Access-Control-Allow-Origin"), call.origin)
		call.onCors(&allowed)
	}
	return payload, nil
}

// fetchBoardJSON reads a public board API path.
func fetchBoardJSON(ctx context.Context, base, path string, query url.Values) (json.RawMessage, error) {
	return callBoard(ctx, base, boardCall{path: path, query: query})
}

func proxyProfileBoard(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	board, err := ownedBoard(r.Context(), user.ID, r.PathValue("board"))
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Board not found.")
	}
	if err != nil {
		return profileBoardProblem()
	}
	return relayBoard(r, board)
}

func proxySignedProfileBoard(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	board, err := ownedBoard(r.Context(), user.ID, r.PathValue("board"))
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Board not found.")
	}
	if err != nil {
		return profileBoardProblem()
	}
	allowed, err := db.SelectOne[struct{ AllowRelayReads bool }](r.Context(),
		"select allow_relay_reads from board_connections where user_id = ? and board = ?", user.ID, board.Key)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && !allowed.AllowRelayReads) {
		return problem(http.StatusForbidden, "Reading with this account through Tanaka is turned off.")
	}
	if err != nil {
		return profileBoardProblem()
	}
	path := "/" + strings.TrimPrefix(r.PathValue("path"), "/")
	if !allowedBoardPath(board.Family, path) || len(r.URL.RawQuery) > 2048 {
		return problem(http.StatusNotFound, "This board request is not supported.")
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		Username string `json:"username"`
		Secret   string `json:"secret"`
	}
	if err := r.JSONInto(&input); err != nil || strings.TrimSpace(input.Username) == "" || input.Secret == "" {
		return problem(http.StatusBadRequest, "Missing board credentials.")
	}
	query := r.URL.Query()
	switch board.Family {
	case "danbooru2":
		query.Set("login", input.Username)
		query.Set("api_key", input.Secret)
	case "moebooru":
		account := boardAccount{username: input.Username, secret: input.Secret}
		for name, values := range account.credentials() {
			for _, value := range values {
				query.Set(name, value)
			}
		}
	default:
		return problem(http.StatusNotFound, "This board request is not supported.")
	}
	body, err := callBoard(r.Context(), board.Base, boardCall{
		path:   path,
		query:  query,
		signed: true,
	})
	if err != nil {
		return boardProxyProblem(err)
	}
	return web.JSON(body).WithHeader("Cache-Control", "private, no-store")
}

// relayLinkedBoard reads a board that is not in the user's list, such as one
// opened from a shared link. The key names an HTTPS board of the given family.
func relayLinkedBoard(r *web.Request) *web.Response {
	if auth.User[User](r.Context()) == nil {
		return loginRequired()
	}
	key, family := r.PathValue("board"), r.PathValue("family")
	if !validBoardKey(key) || (family != "danbooru2" && family != "moebooru") {
		return problem(http.StatusNotFound, "Board not found.")
	}
	return relayBoard(r, profileBoard{Key: key, Base: "https://" + strings.ReplaceAll(key, "~", "/"), Family: family})
}

const (
	sharedRelayMaxIDs    = 100
	sharedRelayCacheTTL  = 5 * time.Minute
	sharedRelayCacheSize = 100
)

type cachedRelayResponse struct {
	body  json.RawMessage
	until time.Time
}

var (
	sharedRelayCacheMu sync.Mutex
	sharedRelayCache   = map[string]cachedRelayResponse{}
)

func getCachedRelay(key string) (json.RawMessage, bool) {
	sharedRelayCacheMu.Lock()
	defer sharedRelayCacheMu.Unlock()
	entry, ok := sharedRelayCache[key]
	if !ok || time.Now().After(entry.until) {
		return nil, false
	}
	return entry.body, true
}

func putCachedRelay(key string, body json.RawMessage) {
	sharedRelayCacheMu.Lock()
	defer sharedRelayCacheMu.Unlock()
	now := time.Now()
	if len(sharedRelayCache) >= sharedRelayCacheSize {
		for k, v := range sharedRelayCache {
			if now.After(v.until) {
				delete(sharedRelayCache, k)
			}
		}
		if len(sharedRelayCache) >= sharedRelayCacheSize {
			clear(sharedRelayCache)
		}
	}
	sharedRelayCache[key] = cachedRelayResponse{body: body, until: now.Add(sharedRelayCacheTTL)}
}

func parsePostIDList(raw string) ([]int64, bool) {
	if raw == "" {
		return nil, false
	}
	parts := strings.Split(raw, ",")
	if len(parts) == 0 || len(parts) > sharedRelayMaxIDs {
		return nil, false
	}
	ids := make([]int64, 0, len(parts))
	seen := make(map[int64]bool, len(parts))
	for _, part := range parts {
		if part == "" {
			return nil, false
		}
		id, err := strconv.ParseInt(part, 10, 64)
		if err != nil || id < 1 || id > 9007199254740991 {
			return nil, false
		}
		if !seen[id] {
			seen[id] = true
			ids = append(ids, id)
		}
	}
	return ids, len(ids) > 0
}

func joinPostIDs(ids []int64) string {
	parts := make([]string, len(ids))
	for i, id := range ids {
		parts[i] = strconv.FormatInt(id, 10)
	}
	return strings.Join(parts, ",")
}

func pgInt64Array(values []int64) string {
	return "{" + joinPostIDs(values) + "}"
}

// parseSharedAlbumBoardRequest restricts anonymous shared-album relay calls to
// post-by-ID reads and reconstructs a clean upstream query from the validated
// IDs so the endpoint cannot be used as an open board proxy.
func parseSharedAlbumBoardRequest(family, path string, query url.Values) ([]int64, string, url.Values, bool) {
	switch family {
	case "danbooru2":
		if danbooruPostPath.MatchString(path) {
			rawID := strings.TrimSuffix(strings.TrimPrefix(path, "/posts/"), ".json")
			id, err := strconv.ParseInt(rawID, 10, 64)
			if err != nil || id < 1 || id > 9007199254740991 {
				return nil, "", nil, false
			}
			return []int64{id}, path, nil, true
		}
		if path != "/posts.json" {
			return nil, "", nil, false
		}
		var ids []int64
		statusAny := false
		for _, term := range strings.Fields(query.Get("tags")) {
			switch {
			case strings.HasPrefix(term, "id:") && ids == nil:
				parsed, ok := parsePostIDList(strings.TrimPrefix(term, "id:"))
				if !ok {
					return nil, "", nil, false
				}
				ids = parsed
			case term == "status:any" && !statusAny:
				statusAny = true
			default:
				return nil, "", nil, false
			}
		}
		if len(ids) == 0 {
			return nil, "", nil, false
		}
		tags := "id:" + joinPostIDs(ids)
		if statusAny {
			tags += " status:any"
		}
		upstream := url.Values{
			"tags":  {tags},
			"limit": {strconv.Itoa(len(ids))},
		}
		return ids, "/posts.json", upstream, true

	case "moebooru":
		if path != "/post.json" {
			return nil, "", nil, false
		}
		terms := strings.Fields(query.Get("tags"))
		if len(terms) != 1 || !strings.HasPrefix(terms[0], "id:") {
			return nil, "", nil, false
		}
		ids, ok := parsePostIDList(strings.TrimPrefix(terms[0], "id:"))
		if !ok {
			return nil, "", nil, false
		}
		upstream := url.Values{
			"api_version":   {"2"},
			"include_pools": {"1"},
			"include_tags":  {"1"},
			"tags":          {"id:" + joinPostIDs(ids)},
			"limit":         {strconv.Itoa(len(ids))},
		}
		return ids, "/post.json", upstream, true
	}
	return nil, "", nil, false
}

// relaySharedAlbumBoard lets an anonymous reader of a shared album read post
// metadata from boards that omit CORS headers or use plain HTTP, strictly
// limited to visible, policy-allowed posts in that album.
func relaySharedAlbumBoard(r *web.Request) *web.Response {
	token := r.PathValue("token")
	key := r.PathValue("board")
	if len(token) != 26 || !validBoardKey(key) || len(r.URL.RawQuery) > 2048 {
		return problem(http.StatusNotFound, "This board request is not supported.")
	}
	album, err := db.SelectOne[struct {
		ID          int64
		UserID      int64
		RatingsJSON *string
	}](r.Context(), "select id, user_id, ratings::text as ratings_json from albums where share_token = ?", token)
	if err != nil {
		return albumProblem(err)
	}
	board, err := resolveBoardForServer(r.Context(), album.UserID, key)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusNotFound, "Board not found.")
	}
	if err != nil {
		return profileBoardProblem()
	}
	path := "/" + strings.TrimPrefix(r.PathValue("path"), "/")
	ids, upstreamPath, upstreamQuery, ok := parseSharedAlbumBoardRequest(board.Family, path, r.URL.Query())
	if !ok {
		return problem(http.StatusNotFound, "This board request is not supported.")
	}
	rows, err := db.Select[struct {
		PostID int64
		Rating *string
	}](r.Context(), `
		select post_id, rating from album_items
		where album_id = ? and board = ? and status = 'visible' and post_id = any(?::bigint[])
	`, album.ID, board.Key, pgInt64Array(ids))
	if err != nil {
		return albumProblem(err)
	}
	policy := parseRatingPolicy(album.RatingsJSON)
	allowed := make(map[int64]bool, len(rows))
	for _, row := range rows {
		if itemAllowedByPolicy(policy, row.Rating) {
			allowed[row.PostID] = true
		}
	}
	for _, id := range ids {
		if !allowed[id] {
			return problem(http.StatusNotFound, "This board request is not supported.")
		}
	}
	cacheKey := board.Key + "|" + upstreamPath + "?" + upstreamQuery.Encode()
	if cached, ok := getCachedRelay(cacheKey); ok {
		return web.JSON(cached).WithHeader("Cache-Control", "private, max-age=60")
	}
	body, err := fetchBoardJSON(r.Context(), board.Base, upstreamPath, upstreamQuery)
	if err != nil {
		return boardProxyProblem(err)
	}
	putCachedRelay(cacheKey, body)
	return web.JSON(body).WithHeader("Cache-Control", "private, max-age=60")
}

func requestOrigin(r *web.Request) string {
	if origin := strings.TrimSpace(r.Header.Get("Origin")); origin != "" {
		return origin
	}
	if r.Host == "" {
		return ""
	}
	scheme := "https"
	if proto := strings.TrimSpace(r.Header.Get("X-Forwarded-Proto")); proto != "" {
		scheme = strings.ToLower(strings.TrimSpace(strings.Split(proto, ",")[0]))
	} else if r.TLS == nil {
		scheme = "http"
	}
	return scheme + "://" + r.Host
}

// loadBoardEntryWithCapabilities returns cached fresh capability metadata for
// a newly saved board, running one quick probe if either check is missing or stale.
func loadBoardEntryWithCapabilities(r *web.Request, board profileBoard) boardListEntry {
	readRow := func() (relayStatus *string, relayAt *time.Time, corsReads *bool, corsAt *time.Time) {
		row, err := db.SelectOne[struct {
			RelayStatus    *string
			RelayCheckedAt *time.Time
			CorsReads      *bool
			CorsCheckedAt  *time.Time
		}](r.Context(), `
			select relay_status, relay_checked_at, cors_reads, cors_checked_at
			from boards where key = ?
		`, board.Key)
		if err != nil {
			return nil, nil, nil, nil
		}
		return row.RelayStatus, row.RelayCheckedAt, row.CorsReads, row.CorsCheckedAt
	}

	now := time.Now().UTC()
	rs, rAt, cr, cAt := readRow()
	freshRS, freshRTS := freshRelayStatus(rs, rAt, now)
	freshCR, freshCTS := freshCorsReads(cr, cAt, now)

	shouldProbe := freshRS == nil || (*freshRS == relayStatusOK && freshCR == nil)
	if shouldProbe {
		path := "/posts.json"
		if board.Family == "moebooru" {
			path = "/post.json"
		}
		ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		defer cancel()
		var cors *bool
		_, err := callBoard(ctx, board.Base, boardCall{
			path:   path,
			query:  url.Values{"limit": {"1"}},
			origin: requestOrigin(r),
			onCors: func(allowed *bool) { cors = allowed },
		})
		if status := classifyRelayStatus(err); status != "" {
			recordBoardObservation(r.Context(), board.Key, status, cors)
		}
		now = time.Now().UTC()
		rs, rAt, cr, cAt = readRow()
		freshRS, freshRTS = freshRelayStatus(rs, rAt, now)
		freshCR, freshCTS = freshCorsReads(cr, cAt, now)
	}

	return boardListEntry{
		profileBoard:   board,
		RelayStatus:    freshRS,
		RelayCheckedAt: freshRTS,
		CorsReads:      freshCR,
		CorsCheckedAt:  freshCTS,
	}
}

func relayBoard(r *web.Request, board profileBoard) *web.Response {
	path := "/" + strings.TrimPrefix(r.PathValue("path"), "/")
	if !allowedBoardPath(board.Family, path) || len(r.URL.RawQuery) > 2048 {
		return problem(http.StatusNotFound, "This board request is not supported.")
	}
	var corsReads *bool
	origin := requestOrigin(r)
	body, err := callBoard(r.Context(), board.Base, boardCall{
		path:   path,
		query:  r.URL.Query(),
		origin: origin,
		onCors: func(allowed *bool) { corsReads = allowed },
	})
	if status := classifyRelayStatus(err); status != "" {
		recordBoardObservation(r.Context(), board.Key, status, corsReads)
	}
	if err != nil {
		return boardProxyProblem(err)
	}
	return web.JSON(body).WithHeader("Cache-Control", "private, no-store")
}

func detectProfileBoard(r *web.Request) *web.Response {
	if auth.User[User](r.Context()) == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input struct {
		Base string `json:"base"`
	}
	if err := r.JSONInto(&input); err != nil || !validProfileBase(input.Base) {
		return problem(http.StatusBadRequest, "Enter an HTTP(S) board URL.")
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	origin := requestOrigin(r)
	type probeResult struct {
		family    string
		corsReads *bool
	}
	probes := []struct{ family, path string }{{"danbooru2", "/posts.json"}, {"moebooru", "/post.json"}}
	found := make(chan probeResult, len(probes))
	for _, probe := range probes {
		go func() {
			var corsReads *bool
			body, err := callBoard(ctx, input.Base, boardCall{
				path:   probe.path,
				query:  url.Values{"limit": {"1"}},
				origin: origin,
				onCors: func(allowed *bool) { corsReads = allowed },
			})
			var posts []map[string]any
			if err == nil && json.Unmarshal(body, &posts) == nil {
				found <- probeResult{family: probe.family, corsReads: corsReads}
				return
			}
			found <- probeResult{}
		}()
	}
	for range probes {
		if result := <-found; result.family != "" {
			rememberBoard(r.Context(), input.Base, result.family, true)
			recordBoardObservation(r.Context(), boardKey(input.Base), relayStatusOK, result.corsReads)
			return web.JSON(map[string]string{"family": result.family})
		}
	}
	return problem(http.StatusUnprocessableEntity, "Could not detect the board. Choose Danbooru2 or Moebooru and try again.")
}

func boardProxyProblem(err error) *web.Response {
	var rejection boardFetchError
	switch {
	case errors.Is(err, errPrivateAddress):
		return problem(http.StatusForbidden, "This board address is not reachable from Tanaka.")
	case errors.As(err, &rejection) && rejection.status == http.StatusNotFound:
		return problem(http.StatusNotFound, "The board did not find this item.")
	case errors.As(err, &rejection) && rejection.challenge:
		return problem(http.StatusBadGateway, "The board asked Tanaka for a security check. Try again in a bit.")
	case errors.As(err, &rejection) && rejection.status == http.StatusForbidden && rejection.message == "":
		return problem(http.StatusBadGateway, "The board is blocking requests from Tanaka.")
	case errors.As(err, &rejection) && !rejection.challenge &&
		(rejection.status == http.StatusUnauthorized || rejection.status == http.StatusForbidden || rejection.status == http.StatusUnprocessableEntity):
		message := rejection.message
		if message == "" {
			message = fmt.Sprintf("The board refused the request (%d).", rejection.status)
		}
		return problem(rejection.status, message)
	case errors.As(err, &rejection) && rejection.status < 500:
		return problem(http.StatusBadGateway, fmt.Sprintf("The board refused the request (%d).", rejection.status))
	default:
		return problem(http.StatusBadGateway, "Could not reach the board.")
	}
}
