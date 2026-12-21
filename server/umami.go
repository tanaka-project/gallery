package main

import (
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"go.laravel.com/config"
)

const maxUmamiBodyBytes = 64 << 10

var (
	umamiBaseURL string
	umamiClient  = &http.Client{Timeout: 5 * time.Second}
)

func configureUmamiProxy(env *config.Env) {
	raw := strings.TrimRight(strings.TrimSpace(env.String("UMAMI_URL", "")), "/")
	if raw == "" {
		umamiBaseURL = ""
		return
	}
	parsed, err := url.Parse(raw)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		umamiBaseURL = ""
		return
	}
	umamiBaseURL = raw
}

func serveUmamiProxy(w http.ResponseWriter, r *http.Request) bool {
	if r.URL.Path != "/t/s.js" && r.URL.Path != "/t/api/send" {
		return false
	}
	if umamiBaseURL == "" {
		w.WriteHeader(http.StatusNoContent)
		return true
	}

	var target string
	switch r.URL.Path {
	case "/t/s.js":
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "Method not allowed.", http.StatusMethodNotAllowed)
			return true
		}
		target = umamiBaseURL + "/script.js"
	case "/t/api/send":
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", "POST")
			http.Error(w, "Method not allowed.", http.StatusMethodNotAllowed)
			return true
		}
		target = umamiBaseURL + "/api/send"
	}

	var body io.Reader
	if r.Method == http.MethodPost {
		body = http.MaxBytesReader(w, r.Body, maxUmamiBodyBytes)
	}
	req, err := http.NewRequestWithContext(r.Context(), r.Method, target, body)
	if err != nil {
		w.WriteHeader(http.StatusBadGateway)
		return true
	}
	for _, header := range []string{"Content-Type", "User-Agent", "Accept-Language", "CF-Connecting-IP", "X-Forwarded-For"} {
		if value := r.Header.Get(header); value != "" {
			req.Header.Set(header, value)
		}
	}
	resp, err := umamiClient.Do(req)
	if err != nil {
		w.WriteHeader(http.StatusBadGateway)
		return true
	}
	defer resp.Body.Close()

	if ct := resp.Header.Get("Content-Type"); ct != "" {
		w.Header().Set("Content-Type", ct)
	}
	if r.URL.Path == "/t/s.js" && resp.StatusCode == http.StatusOK {
		w.Header().Set("Cache-Control", "public, max-age=3600")
	} else {
		w.Header().Set("Cache-Control", "no-store")
	}
	w.WriteHeader(resp.StatusCode)
	_, _ = io.Copy(w, io.LimitReader(resp.Body, 512<<10))
	return true
}
