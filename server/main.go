package main

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"strconv"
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

const apiPrefix = "/tanaka-api/testbooru"
const accountPrefix = "/tanaka-api/account"

type boardConnection struct {
	BoardUserID   int64
	BoardUsername string
	EncryptedKey  string
}

type prototype struct {
	board testbooruClient
}

func newApp(board testbooruClient, env *config.Env) (*laravel.App, error) {
	p := &prototype{board: board}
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
			APIPrefix: apiPrefix,
			API: func(route *routing.Router, _ *config.Config) {
				route.Get("/posts", p.searchPosts)
				route.Get("/posts/{post}", p.showPost)
			},
			Web: func(route *routing.Router, _ *config.Config) {
				accounts := route.Prefix(accountPrefix).JSON()
				accounts.Get("", currentAccount)
				accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("signup")).Post("/register", registerAccount)
				accounts.Middleware(middleware.ThrottlePerMinute(10).WithBucket("login")).Post("/login", loginAccount)
				accounts.Post("/logout", logoutAccount)

				board := route.Prefix(apiPrefix).JSON()
				board.Get("/connection", p.connection)
				board.Post("/connection", p.connect)
				board.Delete("/connection", p.disconnect)
				board.Get("/posts/{post}/favorite", p.readFavorite)
				board.Put("/posts/{post}/favorite", p.writeFavorite)
				registerAlbumRoutes(route)
				registerActivityRoutes(route)
			},
		},
	})
}

func appHandler(app *laravel.App) http.Handler {
	return siteHandler(app, trustedHosts(config.NewEnv(nil)), nil)
}

func (p *prototype) connection(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	entry, err := findConnection(r.Context(), user.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return web.JSON(map[string]bool{"connected": false})
	}
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not read the Testbooru connection.")
	}
	return connected(entry.BoardUsername)
}

func findConnection(ctx context.Context, userID int64) (boardConnection, error) {
	return db.SelectOne[boardConnection](ctx, `select board_user_id, board_username, encrypted_key
		from board_connections where user_id = ? and board = ?`, userID, testbooruURL)
}

func (p *prototype) connect(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input credentials
	err := r.JSONInto(&input)
	input.Username = strings.TrimSpace(input.Username)
	input.APIKey = strings.TrimSpace(input.APIKey)
	if err != nil || len(input.Username) == 0 || len(input.Username) > 100 ||
		strings.ContainsAny(input.Username, ":\r\n") || len(input.APIKey) == 0 || len(input.APIKey) > 256 {
		return problem(http.StatusBadRequest, "Enter your Testbooru username and API key.")
	}

	account, err := p.board.profile(r.Context(), input)
	if err != nil {
		return upstreamProblem(err)
	}
	cipher, err := crypt.From(r.Context())
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not protect the Testbooru API key.")
	}
	_, err = db.Exec(r.Context(), `insert into board_connections
		(user_id, board, board_user_id, board_username, encrypted_key)
		values (?, ?, ?, ?, ?) on conflict (user_id, board) do update set
		board_user_id = excluded.board_user_id, board_username = excluded.board_username,
		encrypted_key = excluded.encrypted_key`,
		user.ID, testbooruURL, account.ID, account.Name, cipher.EncryptString(input.APIKey))
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not save the Testbooru connection.")
	}
	return connected(account.Name)
}

func (p *prototype) disconnect(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	_, err := db.Exec(r.Context(), "delete from board_connections where user_id = ? and board = ?", user.ID, testbooruURL)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not disconnect Testbooru.")
	}
	return web.JSON(map[string]bool{"connected": false})
}

func (p *prototype) searchPosts(r *web.Request) *web.Response {
	// Only forward parameters the gallery uses. The upstream enforces its tag limit.
	request := r.URL.Query()
	query := make(url.Values)
	for _, field := range []string{"page", "limit"} {
		value := request.Get(field)
		if value == "" {
			continue
		}
		number, err := strconv.ParseUint(value, 10, 32)
		if err != nil || number == 0 {
			return problem(http.StatusBadRequest, "Page and limit must be positive integers.")
		}
		query.Set(field, strconv.FormatUint(number, 10))
	}
	if tags := strings.TrimSpace(request.Get("tags")); tags != "" {
		query.Set("tags", tags)
	}
	posts, err := p.board.posts(r.Context(), query)
	if err != nil {
		return upstreamProblem(err)
	}
	return web.JSON(posts)
}

func (p *prototype) showPost(r *web.Request) *web.Response {
	postID, err := r.PathInt("post")
	if err != nil || postID < 1 {
		return problem(http.StatusBadRequest, "Invalid Testbooru post ID.")
	}
	post, err := p.board.post(r.Context(), postID)
	if err != nil {
		return upstreamProblem(err)
	}
	return web.JSON(post)
}

func (p *prototype) readFavorite(r *web.Request) *web.Response {
	return p.postFavorite(r, nil)
}

func (p *prototype) writeFavorite(r *web.Request) *web.Response {
	r.Body = http.MaxBytesReader(nil, r.Body, 256)
	var body struct {
		Favorited *bool `json:"favorited"`
	}
	err := r.JSONInto(&body)
	if err != nil || body.Favorited == nil {
		return problem(http.StatusBadRequest, "Favorite state is required.")
	}
	return p.postFavorite(r, body.Favorited)
}

func (p *prototype) postFavorite(r *web.Request, wanted *bool) *web.Response {
	postID, err := r.PathInt("post")
	if err != nil || postID < 1 {
		return problem(http.StatusBadRequest, "Invalid Testbooru post ID.")
	}
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	entry, err := findConnection(r.Context(), user.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusForbidden, "Connect your Testbooru account first.")
	}
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not read the Testbooru connection.")
	}
	cipher, err := crypt.From(r.Context())
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not read the Testbooru connection.")
	}
	key, err := cipher.DecryptString(entry.EncryptedKey)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not read the Testbooru connection.")
	}
	boardAuth := credentials{Username: entry.BoardUsername, APIKey: key}
	var favorited bool
	if wanted == nil {
		favorited, err = p.board.favorite(r.Context(), boardAuth, entry.BoardUserID, postID)
	} else {
		favorited, err = p.board.setFavorite(r.Context(), boardAuth, entry.BoardUserID, postID, *wanted)
	}
	if err != nil {
		return upstreamProblem(err)
	}
	return web.JSON(map[string]bool{"favorited": favorited})
}

func loginRequired() *web.Response {
	return problem(http.StatusUnauthorized, "Sign in to your Tanaka account first.")
}

func connected(username string) *web.Response {
	return web.JSON(map[string]any{"connected": true, "username": username})
}

func problem(status int, message string) *web.Response {
	return web.JSON(map[string]string{"message": message}).WithStatus(status)
}

func upstreamProblem(err error) *web.Response {
	var rejection upstreamError
	if errors.As(err, &rejection) {
		if rejection.challenge {
			return problem(http.StatusBadGateway, "Testbooru returned a Cloudflare challenge. Try again later.")
		}
		switch rejection.status {
		case http.StatusUnauthorized:
			return problem(http.StatusUnauthorized, "Testbooru rejected the username or API key.")
		case http.StatusForbidden:
			return problem(http.StatusForbidden, "Testbooru denied this action. Check the API key permissions.")
		case http.StatusNotFound:
			return problem(http.StatusNotFound, "Testbooru could not find this post.")
		case http.StatusTooManyRequests:
			return problem(http.StatusTooManyRequests, "Testbooru is rate limiting requests. Try again shortly.")
		}
	}
	return problem(http.StatusBadGateway, "Could not confirm the response from Testbooru. Try again.")
}

func main() {
	env := config.ReadEnv(".")
	if env.String("DATABASE_URL", "") == "" || env.String("APP_KEY", "") == "" {
		log.Fatal("Set DATABASE_URL and a stable APP_KEY in server/.env.")
	}
	app, err := newApp(newTestbooruClient(testbooruURL), env)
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
	log.Printf("Tanaka Testbooru prototype listening on http://%s", server.Addr)
	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}
