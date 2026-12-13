package main

import (
	"context"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/crypt"
	"go.laravel.com/db"
	"go.laravel.com/db/postgres"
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
			if behindRender(env) {
				// Render terminates TLS, so every visitor arrives over HTTPS.
				cfg.Session.Secure = config.SecureAlways
			}
		},
		Drivers:    []db.Driver{postgres.Driver},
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
				accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("signup")).Post("/register", registerAccount)
				accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("login")).Post("/login", loginAccount)
				accounts.Post("/logout", logoutAccount)
				accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("confirm-password")).Post("/confirm-password", confirmPassword)

				registerSessionRoutes(route)
				registerAlbumRoutes(route)
				registerProfileBoardRoutes(route)
				registerActivityRoutes(route)
			},
		},
	})
}

func behindRender(env *config.Env) bool {
	return env.String("RENDER", "") != ""
}

// renderProxies are the addresses of Render's proxies. Render does not
// publish them. On staging a request came from a proxy on loopback, which had
// it from an internal proxy at 10.27.102.5, so trusting only the calling proxy
// ("*") left the internal address as the visitor's, and trusting only private
// networks dropped the headers from loopback. With both trusted, the visitor
// is the last public address in X-Forwarded-For, the one Render's edge added.
var renderProxies = []string{"127.0.0.0/8", "::1/128", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "fc00::/7"}

// trustedProxies names the proxies whose X-Forwarded-* headers give the
// visitor's address and scheme. On Render the service is reachable only
// through its proxies, so loopback and the private networks are trusted.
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
	return siteHandler(app, trustedHosts(config.NewEnv(nil)), nil)
}

func loginRequired() *web.Response {
	return problem(http.StatusUnauthorized, "Sign in to your Tanaka account first.")
}

func problem(status int, message string) *web.Response {
	return web.JSON(map[string]string{"message": message}).WithStatus(status)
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
	server := &http.Server{
		Addr: addr, Handler: siteHandler(app, trustedHosts(env), assets),
		ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 30 * time.Second,
	}
	stop, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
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
