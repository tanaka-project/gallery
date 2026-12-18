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
	"strings"
	"syscall"
	"time"

	"go.laravel.com/auth"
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
}

func (e boardFetchError) Error() string { return fmt.Sprintf("board responded with %d", e.status) }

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
		return nil, boardFetchError{status: response.StatusCode, challenge: challenge}
	}
	if len(bytes.TrimSpace(payload)) == 0 && method != http.MethodGet {
		return nil, nil
	}
	if !strings.Contains(response.Header.Get("Content-Type"), "json") || !json.Valid(payload) {
		return nil, errors.New("board did not return JSON")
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

func relayBoard(r *web.Request, board profileBoard) *web.Response {
	path := "/" + strings.TrimPrefix(r.PathValue("path"), "/")
	if !allowedBoardPath(board.Family, path) || len(r.URL.RawQuery) > 2048 {
		return problem(http.StatusNotFound, "This board request is not supported.")
	}
	body, err := fetchBoardJSON(r.Context(), board.Base, path, r.URL.Query())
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
	probes := []struct{ family, path string }{{"danbooru2", "/posts.json"}, {"moebooru", "/post.json"}}
	found := make(chan string, len(probes))
	for _, probe := range probes {
		go func() {
			body, err := fetchBoardJSON(ctx, input.Base, probe.path, url.Values{"limit": {"1"}})
			var posts []map[string]any
			if err == nil && json.Unmarshal(body, &posts) == nil {
				found <- probe.family
				return
			}
			found <- ""
		}()
	}
	for range probes {
		if family := <-found; family != "" {
			rememberBoard(r.Context(), input.Base, family, true)
			return web.JSON(map[string]string{"family": family})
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
	case errors.As(err, &rejection) && rejection.status < 500:
		return problem(http.StatusBadGateway, fmt.Sprintf("The board refused the request (%d).", rejection.status))
	default:
		return problem(http.StatusBadGateway, "Could not reach the board.")
	}
}
