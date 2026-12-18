package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"go.laravel.com/config"
)

// The board probe records what each board answers the server, from wherever
// it runs. A board can refuse a deployment's address while it answers a
// browser at home (docs/technical/boards.md), and the refusal has several
// causes: a Cloudflare challenge, a block at the board, a firewall or a rate
// limit. Each leaves a different mark in the log. Set TANAKA_PROBE=1 to run
// it. It does nothing otherwise, takes no input and sends no credentials.

type probeTarget struct{ name, base, api string }

var probeTargets = []probeTarget{
	{"danbooru", "https://danbooru.donmai.us", "/posts.json?limit=1"},
	{"safebooru", "https://safebooru.donmai.us", "/posts.json?limit=1"},
	{"testbooru", "https://testbooru.donmai.us", "/posts.json?limit=1"},
	{"konachan.com", "https://konachan.com", "/post.json?limit=1"},
	{"konachan.net", "https://konachan.net", "/post.json?limit=1"},
	{"yande.re", "https://yande.re", "/post.json?limit=1"},
}

// Every request in a cycle is paced, and the cycles are bounded, so the probe
// cannot cost the boards or Tanaka's address a reputation of its own.
const (
	probeRelayAgent    = "Tanaka/1.0 (image board browser)"
	probeDefaultEvery  = 15 * time.Minute
	probeDefaultCycles = 96
	probeSpacing       = 2 * time.Second
	probeSnippet       = 100
)

type probeResult struct {
	Time        string `json:"t"`
	Cycle       int    `json:"cycle"`
	Board       string `json:"board"`
	Kind        string `json:"kind"`   // api, trace or egress
	Agent       string `json:"agent"`  // relay or contact
	Client      string `json:"client"` // relay (as the relay is built: HTTP/1.1) or h2
	Proto       string `json:"proto,omitempty"`
	Status      int    `json:"status,omitempty"`
	Mitigated   string `json:"cfMitigated,omitempty"`
	Ray         string `json:"cfRay,omitempty"`
	Server      string `json:"server,omitempty"`
	ContentType string `json:"contentType,omitempty"`
	Bytes       int    `json:"bytes,omitempty"`
	Millis      int64  `json:"ms"`
	Error       string `json:"error,omitempty"`
	Snippet     string `json:"snippet,omitempty"`
	Title       string `json:"title,omitempty"`   // <title> of an HTML answer
	CFError     string `json:"cfError,omitempty"` // Cloudflare's error code, such as 1020
	Seen        string `json:"seen,omitempty"`    // what Cloudflare reports about the request
}

// probeClient is the relay's own client, or with h2 the same one allowed to
// speak HTTP/2. A transport with its own dialer (the relay's, which refuses
// private addresses) falls back to HTTP/1.1 unless told otherwise, so the relay
// does not look like a browser's connection to a board that tells them apart.
func probeClient(h2 bool) *http.Client {
	client := newBoardProxyClient()
	client.Transport.(*http.Transport).ForceAttemptHTTP2 = h2
	return client
}

func probeError(err error) string {
	switch {
	case errors.Is(err, context.DeadlineExceeded):
		return "timeout"
	case errors.Is(err, errPrivateAddress):
		return "private address"
	}
	var netErr net.Error
	if errors.As(err, &netErr) && netErr.Timeout() {
		return "timeout"
	}
	message := err.Error()
	for _, kind := range []string{"connection reset", "no such host", "tls:", "connection refused", "EOF"} {
		if strings.Contains(message, kind) {
			return kind
		}
	}
	return limitText(message, 120)
}

func limitText(text string, n int) string {
	text = strings.Join(strings.Fields(text), " ")
	var out strings.Builder
	for _, r := range text {
		if r < 32 || r > 126 {
			r = '?'
		}
		if out.Len() >= n {
			break
		}
		out.WriteRune(r)
	}
	return out.String()
}

var (
	pageTitle   = regexp.MustCompile(`(?is)<title[^>]*>(.*?)</title>`)
	pageCFError = regexp.MustCompile(`(?i)cf-error-code[^>]*>\s*(\d{3,4})\s*<`)
)

// pageMarks reads what an HTML refusal says about itself: its title and, on
// Cloudflare's block pages, the error code (1020 is a firewall rule, 1006 to
// 1008 a banned address, 1010 a banned browser signature, 1015 a rate limit).
func pageMarks(body string) (title, code string) {
	if match := pageTitle.FindStringSubmatch(body); match != nil {
		title = limitText(match[1], 100)
	}
	if match := pageCFError.FindStringSubmatch(body); match != nil {
		code = match[1]
	}
	return title, code
}

// traceSummary keeps the lines of Cloudflare's /cdn-cgi/trace that say what it
// saw: the address, the data center, the country and the protocols.
func traceSummary(body string) string {
	var keep []string
	for _, line := range strings.Split(body, "\n") {
		key, _, _ := strings.Cut(line, "=")
		switch key {
		case "ip", "colo", "loc", "http", "tls", "warp":
			keep = append(keep, strings.TrimSpace(line))
		}
	}
	return strings.Join(keep, " ")
}

func probeOnce(ctx context.Context, client *http.Client, address, agent string, result probeResult) (done probeResult) {
	started := time.Now()
	result.Time = started.UTC().Format(time.RFC3339)
	defer func() { done.Millis = time.Since(started).Milliseconds() }()
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		result.Error = "bad request"
		return result
	}
	request.Header.Set("Accept", "application/json")
	request.Header.Set("User-Agent", agent)
	response, err := client.Do(request)
	if err != nil {
		if failure, ok := errors.AsType[*url.Error](err); ok {
			err = failure.Err
		}
		result.Error = probeError(err)
		return result
	}
	defer response.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(response.Body, 16384))
	result.Proto = response.Proto
	result.Status = response.StatusCode
	result.Mitigated = response.Header.Get("cf-mitigated")
	result.Ray = response.Header.Get("cf-ray")
	result.Server = response.Header.Get("server")
	result.ContentType = limitText(response.Header.Get("content-type"), 40)
	result.Bytes = len(body)
	if result.Kind != "api" {
		result.Seen = traceSummary(string(body))
	} else if response.StatusCode != http.StatusOK || !json.Valid(body) {
		result.Snippet = limitText(string(body), probeSnippet)
		result.Title, result.CFError = pageMarks(string(body))
	}
	return result
}

// runBoardProbe reads TANAKA_PROBE_EVERY (a duration, at least one minute),
// TANAKA_PROBE_CYCLES and TANAKA_PROBE_CONTACT (an https URL for the contact
// agent, "Tanaka/1.0 (+URL)", the form Danbooru asks bots to use).
func runBoardProbe(ctx context.Context, env *config.Env) {
	every := probeDefaultEvery
	if parsed, err := time.ParseDuration(env.String("TANAKA_PROBE_EVERY", "")); err == nil && parsed >= time.Minute {
		every = parsed
	}
	cycles := env.Int("TANAKA_PROBE_CYCLES", probeDefaultCycles)
	contact := env.String("TANAKA_PROBE_CONTACT", "")
	contactAgent := ""
	if strings.HasPrefix(contact, "https://") && !strings.ContainsAny(contact, " ()\r\n") {
		contactAgent = "Tanaka/1.0 (+" + contact + ")"
	}
	log.Printf("probe start every=%s cycles=%d contact=%t", every, cycles, contactAgent != "")
	relay, h2 := probeClient(false), probeClient(true)
	emit := func(result probeResult) {
		line, _ := json.Marshal(result)
		log.Printf("probe %s", line)
	}
	pause := func() bool {
		select {
		case <-ctx.Done():
			return false
		case <-time.After(probeSpacing):
			return true
		}
	}
	for cycle := 0; cycle < cycles; cycle++ {
		// The first cycle and every fourth after it add the comparisons:
		// the contact agent, HTTP/2 and the trace of each board.
		wide := cycle%4 == 0
		emit(probeOnce(ctx, relay, "https://www.cloudflare.com/cdn-cgi/trace", probeRelayAgent,
			probeResult{Cycle: cycle, Board: "cloudflare", Kind: "egress", Agent: "relay", Client: "relay"}))
		for _, target := range probeTargets {
			if !pause() {
				return
			}
			emit(probeOnce(ctx, relay, target.base+target.api, probeRelayAgent,
				probeResult{Cycle: cycle, Board: target.name, Kind: "api", Agent: "relay", Client: "relay"}))
			if !wide {
				continue
			}
			if !pause() {
				return
			}
			emit(probeOnce(ctx, relay, target.base+"/cdn-cgi/trace", probeRelayAgent,
				probeResult{Cycle: cycle, Board: target.name, Kind: "trace", Agent: "relay", Client: "relay"}))
			if !pause() {
				return
			}
			emit(probeOnce(ctx, h2, target.base+target.api, probeRelayAgent,
				probeResult{Cycle: cycle, Board: target.name, Kind: "api", Agent: "relay", Client: "h2"}))
			if contactAgent != "" {
				if !pause() {
					return
				}
				emit(probeOnce(ctx, relay, target.base+target.api, contactAgent,
					probeResult{Cycle: cycle, Board: target.name, Kind: "api", Agent: "contact", Client: "relay"}))
			}
		}
		if cycle == cycles-1 {
			break
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(every):
		}
	}
	log.Print("probe done")
}
