package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"
)

func TestProbeOnceRecordsWhatTheBoardSays(t *testing.T) {
	var agents []string
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		agents = append(agents, r.UserAgent())
		switch r.URL.Path {
		case "/ok.json":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[{"id":1}]`))
		case "/challenge":
			w.Header().Set("cf-mitigated", "challenge")
			w.Header().Set("cf-ray", "abc-FRA")
			w.Header().Set("Content-Type", "text/html")
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte("<html>\n  Just a moment...\x00\x01</html>"))
		case "/banned":
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`<!DOCTYPE html><html><head><title>Access denied | board used Cloudflare to restrict access</title></head><body><h1><span class="cf-error-type">Error</span> <span class="cf-error-code">1020</span></h1></body></html>`))
		case "/cdn-cgi/trace":
			_, _ = w.Write([]byte("fl=1\nip=203.0.113.9\ncolo=FRA\nloc=DE\nhttp=http/2\ntls=TLSv1.3\nuag=secret\n"))
		case "/slow":
			time.Sleep(200 * time.Millisecond)
		}
	}))
	defer upstream.Close()
	allowAddress = func(netip.Addr) bool { return true }
	defer func() { allowAddress = publicAddress }()
	client := probeClient(false)

	ok := probeOnce(context.Background(), client, upstream.URL+"/ok.json", "agent/1", probeResult{Kind: "api"})
	if ok.Status != 200 || ok.Snippet != "" || ok.Error != "" || ok.Bytes != 10 {
		t.Fatalf("JSON answer = %+v", ok)
	}
	blocked := probeOnce(context.Background(), client, upstream.URL+"/challenge", "agent/1", probeResult{Kind: "api"})
	if blocked.Status != 403 || blocked.Mitigated != "challenge" || blocked.Ray != "abc-FRA" ||
		blocked.Snippet != "<html> Just a moment...??</html>" || blocked.Title != "" || blocked.CFError != "" {
		t.Fatalf("challenge = %+v", blocked)
	}
	banned := probeOnce(context.Background(), client, upstream.URL+"/banned", "agent/1", probeResult{Kind: "api"})
	if banned.Status != 403 || banned.Mitigated != "" || banned.CFError != "1020" ||
		banned.Title != "Access denied | board used Cloudflare to restrict access" {
		t.Fatalf("block page = %+v", banned)
	}
	trace := probeOnce(context.Background(), client, upstream.URL+"/cdn-cgi/trace", "agent/1", probeResult{Kind: "trace"})
	if trace.Seen != "ip=203.0.113.9 colo=FRA loc=DE http=http/2 tls=TLSv1.3" || strings.Contains(trace.Seen, "secret") {
		t.Fatalf("trace summary = %q", trace.Seen)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	if slow := probeOnce(ctx, client, upstream.URL+"/slow", "agent/1", probeResult{Kind: "api"}); slow.Error != "timeout" {
		t.Fatalf("slow answer = %+v", slow)
	}
	for _, agent := range agents {
		if agent != "agent/1" {
			t.Fatalf("agent sent = %q", agent)
		}
	}
	// The relay's client speaks HTTP/1.1 (the probe must match it), the h2
	// variant is allowed to upgrade, and both refuse private addresses.
	if relay := probeOnce(context.Background(), probeClient(false), upstream.URL+"/ok.json", "agent/1", probeResult{Kind: "api"}); relay.Proto != "HTTP/1.1" || relay.Millis < 0 {
		t.Fatalf("relay proto = %+v", relay)
	}
	if slow := probeOnce(context.Background(), probeClient(true), upstream.URL+"/slow", "agent/1", probeResult{Kind: "api"}); slow.Millis < 150 {
		t.Fatalf("duration was not recorded: %+v", slow)
	}
	allowAddress = publicAddress
	if refused := probeOnce(context.Background(), probeClient(false), upstream.URL+"/ok.json", "agent/1", probeResult{Kind: "api"}); refused.Error != "private address" {
		t.Fatalf("loopback probe = %+v", refused)
	}
}
