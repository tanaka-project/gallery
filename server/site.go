package main

import (
	"bytes"
	"context"
	"html"
	"io"
	"net/http"
	"net/url"
	"path"
	"slices"
	"strings"
	"time"

	"go.laravel.com/config"
	"go.laravel.com/db"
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

type cardSite struct {
	context func(context.Context) context.Context
	base    string
}

func siteHandler(api http.Handler, hosts []string, assets http.FileSystem, cards cardSite) http.Handler {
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
		if serveUmamiProxy(w, r) {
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
		if strings.HasPrefix(name, "/og/") {
			cards.serve(w, r, name)
			return
		}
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
		board, id := postLink(name)
		if path.Ext(name) != "" || (title == "" && id == 0 && !strings.Contains(r.Header.Get("Accept"), "text/html")) {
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
		publicPost := id > 0 && isCatalogBoard(board)
		if publicPost {
			w.Header().Add("Vary", "Sec-Fetch-Mode")
		}
		if publicPost && r.Header.Get("Sec-Fetch-Mode") != "navigate" {
			ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
			defer cancel()
			meta := fetchPublicPostMeta(ctx, 0, board, id)
			data, err := io.ReadAll(index)
			if err != nil {
				http.Error(w, "Could not load Tanaka.", 500)
				return
			}
			http.ServeContent(w, r, "index.html", time.Time{}, bytes.NewReader(postCard(data, board, id, meta)))
			return
		}
		if title != "" {
			// Crawlers may send */*. Never fetch the album or echo the URL into metadata.
			w.Header().Set("X-Robots-Tag", "noindex, nofollow")
			w.Header().Set("Referrer-Policy", "strict-origin")
			html, err := io.ReadAll(index)
			if err != nil {
				http.Error(w, "Could not load Tanaka.", 500)
				return
			}
			token := path.Base(name)
			if len(token) == 26 && cards.context != nil && cards.base != "" {
				ctx, cancel := context.WithTimeout(cards.context(r.Context()), 2*time.Second)
				defer cancel()
				card, err := db.SelectOne[struct{ Title, ImageToken string }](ctx, "select c.title,c.image_token"+visibleCards+" and c.published and c.link_token=? and c.invitation=?", token, path.Dir(name) == "/albums/invite")
				if err == nil {
					title = card.Title
					html = replaceMeta(html, `property="og:image"`, cards.base+"/og/"+card.ImageToken+".jpg")
					html = replaceMeta(html, `property="og:image:alt"`, "Album preview on Tanaka")
				}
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

// Generic fallback is identical for private, missing and revoked links.
func albumPreview(name string) (string, string) {
	switch path.Dir(name) {
	case "/albums/shared":
		return "Shared album on Tanaka", "Open Tanaka to browse the pictures in this album."
	case "/albums/invite":
		return "Album invitation on Tanaka", "Review the invitation and decide whether to join this album."
	}
	return "", ""
}

func replaceMeta(data []byte, attribute, value string) []byte {
	prefix := []byte("<meta " + attribute + ` content="`)
	start := bytes.Index(data, prefix)
	if start < 0 {
		return data
	}
	start += len(prefix)
	end := bytes.IndexByte(data[start:], '"')
	if end < 0 {
		return data
	}
	return append(append(data[:start:start], html.EscapeString(value)...), data[start+end:]...)
}

func (cards cardSite) serve(w http.ResponseWriter, r *http.Request, name string) {
	token := strings.TrimSuffix(path.Base(name), ".jpg")
	if cards.context == nil || len(token) != 26 || name != "/og/"+token+".jpg" {
		http.NotFound(w, r)
		return
	}
	row, err := db.SelectOne[struct{ Data []byte }](cards.context(r.Context()), "select c.data"+visibleCards+" and c.published and c.image_token=?", token)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("X-Robots-Tag", "noindex")
	http.ServeContent(w, r, "preview.jpg", time.Time{}, bytes.NewReader(row.Data))
}
