package main

import (
	"context"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"slices"
	"strings"
	"syscall"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/crypt"
	"go.laravel.com/db"
	"go.laravel.com/db/postgres"
	"go.laravel.com/mail"
	"go.laravel.com/middleware"
	"go.laravel.com/routing"
	"go.laravel.com/web"
)

const accountPrefix = "/tanaka-api/account"

// sessionLifetime is how long a session lasts without a request.
const sessionLifetime = 8 * time.Hour

func newApp(env *config.Env) (*laravel.App, error) {
	return laravel.New(laravel.Options{
		Env: env,
		Configure: func(cfg *config.Config, env *config.Env) {
			cfg.App.Cipher = crypt.AES256GCM
			cfg.Session.Driver = "database"
			if cfg.Database.URL == "" {
				cfg.Session.Driver = "memory"
			}
			cfg.Session.Cookie = "tanaka_session"
			cfg.Session.Path = "/tanaka-api"
			cfg.Session.HTTPOnly = true
			cfg.Session.SameSite = http.SameSiteLaxMode
			cfg.Session.Lifetime = sessionLifetime
			cfg.Session.Encrypt = true
			configureMail(cfg, env)
			if behindRender(env) {
				// Render terminates TLS, so every visitor arrives over HTTPS.
				cfg.Session.Secure = config.SecureAlways
			}
		},
		Drivers:    []db.Driver{postgres.Driver},
		Mailers:    map[string]mail.Transport{"memory": testOutbox},
		Migrations: migrations,
		Middleware: func(m *laravel.Middleware, _ *config.Config) {
			m.Replace(middleware.TrustHosts{Hosts: trustedHosts(env)})
			m.Web.Append(auth.Session[User]{})
			m.Proxies = trustedProxies(env)
		},
		Routes: laravel.Routes{
			Web: func(route *routing.Router, _ *config.Config) {
				accounts := route.Prefix(accountPrefix).JSON()
				accounts.Get("", currentAccount)
				accounts.Middleware(middleware.ThrottlePerMinute(20).WithBucket("account-name")).Put("/name", updateAccountName)
				accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("signup")).Post("/register", registerAccount)
				accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("login")).Post("/login", loginAccount)
				accounts.Post("/logout", logoutAccount)
				accounts.Middleware(recentAuth).Post("/export", exportAccount)
				accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("confirm-password")).Delete("/data/{user}", deleteAccount)
				accounts.Middleware(middleware.ThrottlePerMinute(20).WithBucket("passkey-confirm")).Delete("/data/{user}/passkey", deleteAccountPasskey)
				accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("confirm-password")).Post("/confirm-password", confirmPassword)

				registerSessionRoutes(route)
				registerPasskeyRoutes(route)
				registerSignupRoutes(route)
				registerRecoveryRoutes(route)
				registerPasswordRoutes(route)
				registerMailRoutes(route)
				registerAlbumRoutes(route)
				registerProfileBoardRoutes(route)
				registerFavoriteSearchRoutes(route)
				registerActivityRoutes(route)
				registerWebhookRoutes(route)
				registerReverseSearchRoutes(route)
				registerAvatarRoutes(route, newNakata(env))
			},
		},
	})
}

func behindRender(env *config.Env) bool {
	return env.String("RENDER", "") != ""
}

// renderProxies are the addresses in front of Tanaka on Render, which does not
// publish them. On staging a request came from a proxy on loopback, which had
// it from an internal proxy at 10.27.102.5, which had it from Cloudflare
// (172.68.213.200). With all of them trusted, the visitor is the last address
// in X-Forwarded-For that is none of these: the one Cloudflare added.
//
// A request sent through a Cloudflare Worker arrives from Cloudflare with
// whatever X-Forwarded-For the Worker set, so the address can be forged that
// way. Only the per-address sign-in limit and the device list rely on it.
var renderProxies = slices.Concat(
	[]string{"127.0.0.0/8", "::1/128", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "fc00::/7"},
	cloudflareNetworks,
)

// cloudflareNetworks is Cloudflare's published list
// (https://www.cloudflare.com/ips-v4/ and /ips-v6/, read 2026-12-13).
var cloudflareNetworks = []string{
	"173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18",
	"108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17",
	"162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
	"2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32",
	"2a06:98c0::/29", "2c0f:f248::/32",
}

// trustedProxies names the proxies whose X-Forwarded-* headers give the
// visitor's address and scheme. On Render the service is reachable only
// through its proxies and Cloudflare, so loopback, the private networks and
// Cloudflare are trusted.
// TANAKA_TRUSTED_PROXIES (comma-separated addresses or networks) overrides
// this.
func trustedProxies(env *config.Env) []string {
	if list := env.String("TANAKA_TRUSTED_PROXIES", ""); list != "" {
		var proxies []string
		for _, proxy := range strings.Split(list, ",") {
			if proxy = strings.TrimSpace(proxy); proxy != "" {
				proxies = append(proxies, proxy)
			}
		}
		return proxies
	}
	if behindRender(env) {
		return renderProxies
	}
	return nil
}

func appHandler(app *laravel.App) http.Handler {
	return siteHandler(app, trustedHosts(config.NewEnv(nil)), nil, cardSite{})
}

func loginRequired() *web.Response {
	return problem(http.StatusUnauthorized, "Sign in to your Tanaka account first.")
}

func problem(status int, message string) *web.Response {
	return web.JSON(map[string]string{"message": message}).WithStatus(status)
}

func permanentProblem(status int, message string) *web.Response {
	return web.JSON(map[string]any{"message": message, "permanent": true}).WithStatus(status)
}

func main() {
	env := config.ReadEnv(".")
	if env.String("DATABASE_URL", "") == "" || env.String("APP_KEY", "") == "" {
		log.Fatal("Set DATABASE_URL and a stable APP_KEY in server/.env.")
	}
	app, err := newApp(env)
	if err != nil {
		log.Fatal(err)
	}
	defer app.Close()
	if len(os.Args) > 1 && os.Args[1] == "nakata:backfill-avatars" {
		ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
		defer cancel()
		if err := newNakata(env).runBackfill(app.Context(ctx), os.Args[2:]); err != nil {
			log.Fatal(err)
		}
		return
	}
	if len(os.Args) > 1 {
		if err := app.Run(context.Background()); err != nil {
			log.Fatal(err)
		}
		return
	}
	addr := "127.0.0.1:8081"
	if port := env.String("PORT", ""); port != "" {
		addr = net.JoinHostPort("0.0.0.0", port)
	}
	var assets http.FileSystem
	if dir := env.String("TANAKA_WEB_ROOT", ""); dir != "" {
		file, err := os.Stat(dir + "/index.html")
		if err != nil || !file.Mode().IsRegular() {
			log.Fatal("TANAKA_WEB_ROOT must contain the built client index.html")
		}
		assets = http.Dir(dir)
	}
	if initErrorTracking(env) {
		defer flushErrorTracking()
	}
	configureWebhookSiteBase(env)
	configureUmamiProxy(env)
	server := &http.Server{
		Addr:              addr,
		Handler:           captureServerErrors(siteHandler(app, trustedHosts(env), assets, cardSite{context: app.Context, base: webhookSiteBase})),
		ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 30 * time.Second,
	}
	stop, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	go runWebhookWorker(app.Context(stop))
	go pruneAlbumCards(app.Context(stop))
	if env.String("TANAKA_PROBE", "") == "1" {
		go runBoardProbe(stop, env)
	}
	go func() {
		<-stop.Done()
		ctx, done := context.WithTimeout(context.Background(), 5*time.Second)
		defer done()
		if err := server.Shutdown(ctx); err != nil {
			_ = server.Close()
		}
	}()
	log.Printf("Tanaka listening on http://%s", server.Addr)
	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}
