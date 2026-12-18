package main

import (
	"sync"
	"time"

	"go.laravel.com/web"
)

type albumEvent struct {
	AlbumID int64  `json:"albumId"`
	Kind    string `json:"kind"`
}

type albumSubscriber struct {
	userID int64
	ch     chan albumEvent
}

// albumEventHub broadcasts lightweight album invalidations to connected
// EventSource listeners. Tanaka runs a single server instance; if it ever
// scales out, Postgres LISTEN/NOTIFY can bridge this hub without changing
// the wire protocol.
type albumEventHub struct {
	mu   sync.Mutex
	subs map[int64]map[*albumSubscriber]struct{}
}

var albumEvents = &albumEventHub{
	subs: make(map[int64]map[*albumSubscriber]struct{}),
}

func (h *albumEventHub) subscribe(albumID, userID int64) (*albumSubscriber, func()) {
	sub := &albumSubscriber{
		userID: userID,
		ch:     make(chan albumEvent, 8),
	}
	h.mu.Lock()
	group := h.subs[albumID]
	if group == nil {
		group = make(map[*albumSubscriber]struct{})
		h.subs[albumID] = group
	}
	group[sub] = struct{}{}
	h.mu.Unlock()

	return sub, func() {
		h.mu.Lock()
		if group := h.subs[albumID]; group != nil {
			delete(group, sub)
			if len(group) == 0 {
				delete(h.subs, albumID)
			}
		}
		h.mu.Unlock()
	}
}

// publish notifies listeners of albumID. When onlyUserID > 0, only that user
// receives the event; when excludeUserID > 0, that user is skipped.
func (h *albumEventHub) publish(albumID int64, kind string, onlyUserID, excludeUserID int64) {
	event := albumEvent{AlbumID: albumID, Kind: kind}
	h.mu.Lock()
	group := h.subs[albumID]
	targets := make([]*albumSubscriber, 0, len(group))
	for sub := range group {
		if onlyUserID > 0 && sub.userID != onlyUserID {
			continue
		}
		if excludeUserID > 0 && sub.userID == excludeUserID {
			continue
		}
		targets = append(targets, sub)
	}
	h.mu.Unlock()

	for _, sub := range targets {
		select {
		case sub.ch <- event:
		default:
			// Buffer already holds an unread invalidation; dropping a duplicate is safe.
		}
	}
}

func notifyAlbum(albumID int64, kind string) {
	albumEvents.publish(albumID, kind, 0, 0)
}

func notifyAlbumUser(albumID, userID int64, kind string) {
	albumEvents.publish(albumID, kind, userID, 0)
}

func notifyAlbumExcept(albumID, excludeUserID int64, kind string) {
	albumEvents.publish(albumID, kind, 0, excludeUserID)
}

const albumEventPing = 25 * time.Second

func streamAlbumEvents(r *web.Request) *web.Response {
	row, user, failure := albumAccess(r, roleMember)
	if failure != nil {
		return failure
	}
	sub, unsubscribe := albumEvents.subscribe(row.ID, user.ID)
	ctx := r.Context()

	return web.StreamEvents(func(send func(web.Event) error) error {
		defer unsubscribe()
		if err := send(web.Event{Name: "ready", Data: map[string]int64{"albumId": row.ID}}); err != nil {
			return nil
		}
		ticker := time.NewTicker(albumEventPing)
		defer ticker.Stop()

		for {
			select {
			case <-ctx.Done():
				return nil
			case <-ticker.C:
				if err := send(web.Event{Name: "ping", Data: ""}); err != nil {
					return nil
				}
			case event := <-sub.ch:
				if err := send(web.Event{Name: "album", Data: event}); err != nil {
					return nil
				}
				if event.Kind == "deleted" || event.Kind == "removed" {
					return nil
				}
			}
		}
	}).WithHeader("Cache-Control", "no-store").WithHeader("X-Accel-Buffering", "no")
}
