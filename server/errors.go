package main

import (
	"fmt"
	"log"
	"net/http"
	"time"

	"github.com/getsentry/sentry-go"
	"go.laravel.com/config"
)

func initErrorTracking(env *config.Env) bool {
	dsn := env.String("SENTRY_DSN", "")
	if dsn == "" {
		return false
	}
	environment := env.String("APP_ENV", "production")
	if environment == "" {
		environment = "production"
	}
	err := sentry.Init(sentry.ClientOptions{
		Dsn:            dsn,
		Environment:    environment,
		Release:        env.String("SENTRY_RELEASE", ""),
		SendDefaultPII: false,
		EnableTracing:  false,
	})
	if err != nil {
		log.Printf("error tracking init failed: %v", err)
		return false
	}
	return true
}

func flushErrorTracking() {
	sentry.Flush(2 * time.Second)
}

type statusRecorder struct {
	http.ResponseWriter
	status int
	wrote  bool
}

func (r *statusRecorder) WriteHeader(code int) {
	if !r.wrote {
		r.status = code
		r.wrote = true
	}
	r.ResponseWriter.WriteHeader(code)
}

func (r *statusRecorder) Write(p []byte) (int, error) {
	if !r.wrote {
		r.status = http.StatusOK
		r.wrote = true
	}
	return r.ResponseWriter.Write(p)
}

func (r *statusRecorder) Flush() {
	if f, ok := r.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

func (r *statusRecorder) Unwrap() http.ResponseWriter {
	return r.ResponseWriter
}

func captureServerErrors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		defer func() {
			if v := recover(); v != nil {
				log.Printf("panic: %s %s: %v", r.Method, r.URL.Path, v)
				hub := sentry.CurrentHub().Clone()
				hub.Scope().SetTag("method", r.Method)
				hub.Scope().SetTag("path", r.URL.Path)
				hub.RecoverWithContext(r.Context(), v)
				if !rec.wrote {
					http.Error(rec, "Internal server error.", http.StatusInternalServerError)
				}
			}
		}()
		next.ServeHTTP(rec, r)
		if rec.status >= 500 {
			log.Printf("http %d: %s %s", rec.status, r.Method, r.URL.Path)
			hub := sentry.CurrentHub().Clone()
			hub.Scope().SetTag("method", r.Method)
			hub.Scope().SetTag("path", r.URL.Path)
			hub.Scope().SetTag("status", fmt.Sprintf("%d", rec.status))
			hub.CaptureMessage(fmt.Sprintf("HTTP %d %s %s", rec.status, r.Method, r.URL.Path))
		}
	})
}
