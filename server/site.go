package main

import (
	"bytes"
	"io"
	"net/http"
	"net/url"
	"path"
	"slices"
	"strings"
	"time"

	"go.laravel.com/config"
)

func trustedHosts(env *config.Env) []string {
	hosts := []string{"localhost", "127.0.0.1", "::1"}
	for _, host := range strings.Split(env.String("TANAKA_HOSTS", "")+","+env.String("RENDER_EXTERNAL_HOSTNAME", ""), ",") {
		if host = strings.ToLower(strings.TrimSpace(host)); host != "" {
			hosts = append(hosts, host)
		}
	}
	return hosts
}

// contentSecurityPolicy allows scripts only from Tanaka itself. Board media
// and API reads come from arbitrary, user-chosen origins, so images, media and
// connections stay open to any HTTP(S) origin.
const contentSecurityPolicy = "default-src 'self'; script-src 'self'; " +
	"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; " +
	"img-src 'self' data: blob: https: http:; media-src 'self' blob: https: http:; connect-src 'self' https: http:; " +
	"worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"

func siteHandler(api http.Handler, hosts []string, assets http.FileSystem) http.Handler {
	api = http.NewCrossOriginProtection().Handler(api)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-store")
		host := strings.ToLower((&url.URL{Host: r.Host}).Hostname())
		if !slices.Contains(hosts, host) {
			http.Error(w, "Unrecognized host.", http.StatusForbidden)
			return
		}
		if r.URL.Path == "/healthz" && (r.Method == http.MethodGet || r.Method == http.MethodHead) {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if assets == nil || r.URL.Path == "/tanaka-api" || strings.HasPrefix(r.URL.Path, "/tanaka-api/") {
			api.ServeHTTP(w, r)
			return
		}
		w.Header().Set("Content-Security-Policy", contentSecurityPolicy)
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "Method not allowed.", http.StatusMethodNotAllowed)
			return
		}

		name := path.Clean("/" + r.URL.Path)
		if name == "/" {
			name = "/index.html"
		}
		file, err := assets.Open(name)
		if err == nil {
			defer file.Close()
			if info, err := file.Stat(); err == nil && info.Mode().IsRegular() {
				if strings.HasPrefix(name, "/assets/") {
					w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
				} else {
					w.Header().Set("Cache-Control", "no-cache")
				}
				http.ServeContent(w, r, name, info.ModTime(), file)
				return
			}
		}
		title, description := albumPreview(name)
		if path.Ext(name) != "" || (title == "" && !strings.Contains(r.Header.Get("Accept"), "text/html")) {
			http.NotFound(w, r)
			return
		}
		index, err := assets.Open("/index.html")
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer index.Close()
		w.Header().Set("Cache-Control", "no-cache")
		if title != "" {
			// Crawlers may send */*. Never fetch the album or echo the URL into metadata.
			w.Header().Set("X-Robots-Tag", "noindex, nofollow")
			w.Header().Set("Referrer-Policy", "strict-origin")
			html, err := io.ReadAll(index)
			if err != nil {
				http.Error(w, "Could not load Tanaka.", 500)
				return
			}
			html = replaceMeta(html, `property="og:title"`, title)
			html = replaceMeta(html, `property="og:description"`, description)
			html = replaceMeta(html, `name="description"`, description)
			http.ServeContent(w, r, "index.html", time.Time{}, bytes.NewReader(html))
			return
		}
		http.ServeContent(w, r, "index.html", time.Time{}, index)
	})
}

// Only fixed copy is allowed here, even for nonexistent or revoked links.
func albumPreview(name string) (string, string) {
	switch path.Dir(name) {
	case "/albums/shared":
		return "Shared album on Tanaka", "Open Tanaka to browse the pictures in this album."
	case "/albums/invite":
		return "Album invitation on Tanaka", "Review the invitation and decide whether to join this album."
	}
	return "", ""
}

func replaceMeta(html []byte, attribute, value string) []byte {
	prefix := []byte("<meta " + attribute + ` content="`)
	start := bytes.Index(html, prefix)
	if start < 0 {
		return html
	}
	start += len(prefix)
	end := bytes.IndexByte(html[start:], '"')
	if end < 0 {
		return html
	}
	return append(append(html[:start:start], value...), html[start+end:]...)
}
