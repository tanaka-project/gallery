package main

import (
	"context"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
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

func newApp(env *config.Env) (*laravel.App, error) {
	return laravel.New(laravel.Options{
		Env: env,
		Configure: func(cfg *config.Config, _ *config.Env) {
			cfg.App.Cipher = crypt.AES256GCM
			cfg.Session.Driver = "database"
			if cfg.Database.URL == "" {
				cfg.Session.Driver = "memory"
			}
			cfg.Session.Cookie = "tanaka_session"
			cfg.Session.Path = "/tanaka-api"
			cfg.Session.HTTPOnly = true
			cfg.Session.SameSite = http.SameSiteLaxMode
			cfg.Session.Lifetime = 8 * time.Hour
			cfg.Session.Encrypt = true
		},
		Drivers:    []db.Driver{postgres.Driver},
		Migrations: migrations,
		Middleware: func(m *laravel.Middleware, _ *config.Config) {
			m.Replace(middleware.TrustHosts{Hosts: trustedHosts(env)})
			m.Web.Append(auth.Session[User]{})
		},
		Routes: laravel.Routes{
			Web: func(route *routing.Router, _ *config.Config) {
				accounts := route.Prefix(accountPrefix).JSON()
				accounts.Get("", currentAccount)
				accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("signup")).Post("/register", registerAccount)
				accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("login")).Post("/login", loginAccount)
				accounts.Post("/logout", logoutAccount)
				accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("confirm-password")).Post("/confirm-password", confirmPassword)

				registerAlbumRoutes(route)
				registerProfileBoardRoutes(route)
				registerActivityRoutes(route)
			},
		},
	})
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
