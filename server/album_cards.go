package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"image"
	"image/draw"
	"image/jpeg"
	"math"
	"net/http"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/web"
)

func createAlbumCards(ctx context.Context) error {
	_, err := db.Exec(ctx, `create table album_cards (
 album_id bigint not null references albums(id) on delete cascade,
 link_token varchar(64) not null,
 invitation boolean not null,
 published boolean not null default false,
 image_token varchar(64) not null unique,
 title text not null,
 first_item bigint not null references album_items(id) on delete cascade,
 second_item bigint references album_items(id) on delete cascade,
 third_item bigint references album_items(id) on delete cascade,
 created_at timestamptz not null default now(),
 data bytea not null,
 primary key (link_token, published)
 )`)
	return err
}

// Both the HTML and the image check the current grant. A cached image URL
// must stop working when the owner resets the link or an invite runs out.
const activeInvite = `inv.revoked_at is null and (inv.expires_at is null or inv.expires_at>now())
 and (inv.max_uses is null or inv.uses<inv.max_uses)`
const visibleCards = ` from album_cards c join albums a on a.id=c.album_id
 where ((not c.invitation and a.share_token=c.link_token) or
 (c.invitation and exists(select 1 from album_invites inv where inv.album_id=a.id and inv.token=c.link_token and ` + activeInvite + `)))
 and coalesce(a.ratings->>'safe','allow') <> 'block'
 and not exists (select 1 from album_items i where i.id in (c.first_item,c.second_item,c.third_item)
 and (i.status <> 'visible' or ((i.rating_verified or a.ratings is not null) and i.rating is distinct from 'g')))`

type cardTarget struct {
	albumAccessRow
	Token      string
	Invitation bool
}

func ownerCardTarget(r *web.Request) (cardTarget, *web.Response) {
	a, _, fail := albumAccess(r, roleOwner)
	if fail != nil {
		return cardTarget{}, fail
	}
	target := cardTarget{albumAccessRow: a}
	if id := r.URL.Query().Get("invite"); id != "" {
		inv, err := db.SelectOne[struct{ Token string }](r.Context(), `select token from album_invites inv where album_id=? and id::text=? and `+activeInvite, a.ID, id)
		if err != nil {
			return target, albumProblem(err)
		}
		target.Token = inv.Token
		target.Invitation = true
	} else if a.ShareToken != nil {
		target.Token = *a.ShareToken
	}
	if target.Token == "" {
		return target, problem(409, "This link is no longer active.")
	}
	return target, nil
}

type cardPreview struct {
	Title      string `json:"title"`
	ImageToken string `json:"key"`
	Data       []byte `json:"image"`
}

func currentAlbumCard(r *web.Request) *web.Response {
	target, fail := ownerCardTarget(r)
	if fail != nil {
		return fail
	}
	card, err := db.SelectOne[cardPreview](r.Context(), "select c.title,c.image_token,c.data"+visibleCards+" and c.link_token=? and c.published", target.Token)
	if errors.Is(err, sql.ErrNoRows) {
		return web.JSON(cardPreview{}).WithHeader("Cache-Control", "no-store")
	}
	if err != nil {
		return albumProblem(err)
	}
	return web.JSON(card).WithHeader("Cache-Control", "no-store")
}

func clearAlbumCard(r *web.Request) *web.Response {
	target, fail := ownerCardTarget(r)
	if fail != nil {
		return fail
	}
	var in struct {
		Token string `json:"token"`
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 1024)
	if r.JSONInto(&in) != nil || in.Token != target.Token {
		return problem(409, "This link changed. Reopen sharing.")
	}
	if _, err := db.Exec(r.Context(), "delete from album_cards where album_id=? and link_token=?", target.ID, target.Token); err != nil {
		return albumProblem(err)
	}
	return web.JSON(map[string]bool{"cleared": true})
}

func publishAlbumCard(r *web.Request) *web.Response {
	target, fail := ownerCardTarget(r)
	if fail != nil {
		return fail
	}
	var in struct {
		Key string `json:"key"`
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 1024)
	if r.JSONInto(&in) != nil || len(in.Key) != 26 {
		return problem(400, "Choose a preview first.")
	}
	err := db.Transaction(r.Context(), func(ctx context.Context) error {
		_, err := db.SelectOne[struct{ ID int64 }](ctx, "select c.album_id as id"+visibleCards+`
   and c.link_token=? and c.image_token=? and not c.published
   and c.created_at>now()-interval '15 minutes' for update of c`, target.Token, in.Key)
		if err != nil {
			return err
		}
		if _, err = db.Exec(ctx, "delete from album_cards where link_token=? and published", target.Token); err != nil {
			return err
		}
		_, err = db.Exec(ctx, "update album_cards set published=true where image_token=?", in.Key)
		return err
	})
	if errors.Is(err, sql.ErrNoRows) {
		return problem(409, "This preview changed or expired. Make another preview.")
	}
	if err != nil {
		return albumProblem(err)
	}
	return web.JSON(map[string]bool{"published": true})
}

// Decode one image at a time and bound concurrent raster work.
var renderingCard = make(chan struct{}, 1)

func prepareAlbumCard(r *web.Request) *web.Response {
	target, fail := ownerCardTarget(r)
	if fail != nil {
		return fail
	}
	var in struct {
		Items []publicAlbumItem `json:"items"`
		Token string            `json:"token"`
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	if r.JSONInto(&in) != nil || len(in.Items) < 1 || len(in.Items) > 3 || target.Token != in.Token {
		return problem(400, "Check the link and choose one to three pictures.")
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	var ids [3]*int64
	card := image.NewRGBA(image.Rect(0, 0, 1200, 630))
	draw.Draw(card, card.Bounds(), image.NewUniform(avatarBackfillColor), image.Point{}, draw.Src)
	for n, item := range in.Items {
		pictureProblem := func(status int, message string) *web.Response {
			return web.JSON(map[string]any{
				"pictureNumber": n + 1,
				"message":       fmt.Sprintf("Picture %d (%s #%d). %s", n+1, item.Board, item.PostID, message),
			}).WithStatus(status)
		}
		source, err := db.SelectOne[struct {
			ID     int64
			Rating *string
		}](ctx, `select id,rating from album_items where album_id=? and board=? and post_id=? and status='visible'`, target.ID, item.Board, item.PostID)
		if errors.Is(err, sql.ErrNoRows) {
			return pictureProblem(404, "This post is no longer available in the album.")
		}
		if err != nil {
			return albumProblem(err)
		}
		if !itemAllowedByPolicy(target.policy(), source.Rating) || target.policy().ruleFor("g") == "block" {
			return pictureProblem(422, "Choose a visible General post.")
		}
		for _, id := range ids[:n] {
			if *id == source.ID {
				return pictureProblem(422, "Choose different pictures.")
			}
		}
		ids[n] = &source.ID
		board, err := resolveBoardForServer(ctx, target.OwnerID, item.Board)
		if err != nil || board.Family != "danbooru2" {
			return pictureProblem(422, "This board cannot verify a General rating.")
		}
		post, err := fetchAvatarSourcePost(ctx, board, item.PostID, false)
		if err != nil || post.rating != "g" || post.imageURL == "" {
			return pictureProblem(422, "Tanaka couldn’t verify a public General image. Try another picture.")
		}
		raw, err := fetchAvatarImageBytes(ctx, post.imageURL, board.Base)
		if err != nil {
			return pictureProblem(502, "Could not download that picture from the board.")
		}
		if err = paintCardPanel(ctx, card, raw, n, len(in.Items)); err != nil {
			return pictureProblem(422, "Choose a smaller JPEG or PNG picture.")
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, card, &jpeg.Options{Quality: 88}); err != nil {
		return problem(500, "Could not render the preview.")
	}
	preview := cardPreview{Title: target.Title, ImageToken: rand.Text(), Data: buf.Bytes()}
	_, err := db.Exec(ctx, `insert into album_cards (album_id,link_token,invitation,image_token,title,first_item,second_item,third_item,data)
 values(?,?,?,?,?,?,?,?,?) on conflict(link_token,published) do update set
 image_token=excluded.image_token,title=excluded.title,first_item=excluded.first_item,
 second_item=excluded.second_item,third_item=excluded.third_item,data=excluded.data,created_at=now()`,
		target.ID, target.Token, target.Invitation, preview.ImageToken, preview.Title, ids[0], ids[1], ids[2], preview.Data)
	if err != nil {
		return albumProblem(err)
	}
	return web.JSON(preview).WithHeader("Cache-Control", "no-store")
}

func paintCardPanel(ctx context.Context, card *image.RGBA, raw []byte, n, count int) error {
	select {
	case renderingCard <- struct{}{}:
		defer func() { <-renderingCard }()
	case <-ctx.Done():
		return ctx.Err()
	}
	src, err := decodeBoardImage(raw)
	if err != nil {
		return err
	}
	box := card.Bounds()
	if count == 2 {
		if n == 0 {
			box.Max.X = 596
		} else {
			box.Min.X = 604
		}
	} else if count == 3 {
		if n == 0 {
			box.Max.X = 690
		} else {
			box.Min.X = 698
			if n == 1 {
				box.Max.Y = 311
			} else {
				box.Min.Y = 319
			}
		}
	}
	w, h := float64(src.Bounds().Dx()), float64(src.Bounds().Dy())
	scale := math.Min(w/float64(box.Dx()), h/float64(box.Dy()))
	resizeBoardCrop(card.SubImage(box).(*image.RGBA), src, (w-scale*float64(box.Dx()))/2, (h-scale*float64(box.Dy()))/2, scale)
	return nil
}

// Access is checked synchronously on every read. Also reclaim stale bytes
// for abandoned drafts, rotated links and expired invitations.
func pruneAlbumCards(ctx context.Context) {
	ticker := time.NewTicker(time.Hour)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			_, _ = db.Exec(ctx, `delete from album_cards old where
    (not old.published and old.created_at<=now()-interval '15 minutes')
    or not exists(select 1 `+visibleCards+` and c.image_token=old.image_token)`)
		}
	}
}
