package main

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/web"
)

// Use an explicit allowlist. New credential or sharing columns must never
// silently become part of the archive. One statement gives a single snapshot.
func exportAccount(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	row, err := db.SelectOne[struct{ Archive string }](r.Context(), `
 select json_build_object(
 'profile', json_build_object('id',u.id,'name',u.name,'email',u.email,'createdAt',u.created_at),
 'avatar', (select row_to_json(a) from (select board,post_id,crop_x,crop_y,crop_size,geometry,content_type,encode(data,'base64') as base64 from user_avatars where user_id=u.id) a),
 'boards', array(select row_to_json(b) from (select key,base,family,created_at from profile_boards where user_id=u.id) b),
 'connections', array(select row_to_json(c) from (select board,board_user_id,board_username,sync_favorites from board_connections where user_id=u.id) c),
 'favorites', array(select row_to_json(f) from (select board,post_id,favorited_at,favorited_precision from profile_favorites where user_id=u.id order by id) f),
 'albums', array(select row_to_json(a) from (select id,title,ratings from albums where user_id=u.id) a),
 'memberships', array(select row_to_json(m) from (select album_id,joined_at from album_members where user_id=u.id) m),
 'items', array(select row_to_json(i) from (select album_id,board,post_id,rating from album_items where added_by=u.id or album_id in (select id from albums where user_id=u.id) order by id) i),
 'history', array(select row_to_json(h) from (select kind,payload::json as item,seen_at,visit,source,source_id,pool_title from gallery_activity where user_id=u.id order by id) h),
 'galleryBookmarks', array(select row_to_json(b) from (select search_key::json as query,payload as mark,created_at from gallery_bookmarks where user_id=u.id) b),
 'poolReading', array(select row_to_json(p) from (select board,pool_id,post_id,updated_at from pool_reading where user_id=u.id) p),
 'pins', array(select row_to_json(p) from (select payload::json as item,pinned_at,in_feed,position from pinned_searches where user_id=u.id order by position asc nulls last, pinned_at desc, id desc) p),
 'webhooks', array(select row_to_json(w) from (select name,album_id,format,enabled,config from webhooks where user_id=u.id) w),
 'devices', array(select row_to_json(d) from (select ip_address,user_agent,last_activity from sessions where user_id=u.id) d)
 )::text as archive from users u where u.id = ?`, user.ID)
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not export your account.")
	}
	return web.JSON(json.RawMessage(row.Archive)).WithHeader("Cache-Control", "private, no-store")
}

func deleteAccount(r *web.Request) *web.Response {
	return deleteWithProof(r, verifyAccountPassword)
}

func deleteAccountPasskey(r *web.Request) *web.Response {
	return deleteWithProof(r, func(r *web.Request) *web.Response { return verifyAccountPasskey(r, "delete") })
}

// Verify inside the destructive request. Neither sign-in nor confirmation
// for another operation authorizes deletion.
func deleteWithProof(r *web.Request, verify func(*web.Request) *web.Response) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	if r.PathValue("user") != strconv.FormatInt(user.ID, 10) {
		return problem(http.StatusConflict, "Your signed-in account changed. Reload before continuing.")
	}
	if failure := verify(r); failure != nil {
		return failure
	}
	type affectedAlbum struct {
		ID    int64
		Owned bool
	}
	var albums []affectedAlbum
	err := db.Transaction(r.Context(), func(ctx context.Context) error {
		var err error
		albums, err = db.Select[affectedAlbum](ctx, `select id, user_id = ? as owned from albums
   where user_id = ? or id in (select album_id from album_members where user_id = ?)`, user.ID, user.ID, user.ID)
		if err != nil {
			return err
		}
		// Other owners' hooks retain an actor name even after the FK is cleared.
		// Owned albums cascade. Contributions elsewhere lose their attribution.
		for _, q := range []string{
			"delete from webhook_deliveries where actor_id = ?",
			"delete from sessions where user_id = ?",
			"delete from users where id = ?",
		} {
			if _, err := db.Exec(ctx, q, user.ID); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not delete your account.")
	}
	historyUndo.Delete(user.ID)
	for _, album := range albums {
		if album.Owned {
			notifyAlbum(album.ID, "deleted")
		} else {
			notifyAlbumUser(album.ID, user.ID, "removed")
			notifyAlbumExcept(album.ID, user.ID, "members")
		}
	}
	return logoutAccount(r)
}
