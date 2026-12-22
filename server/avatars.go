package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	_ "image/png"
	"io"
	"math"
	"net/http"
	"net/url"
	"path"
	"strings"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/middleware"
	"go.laravel.com/routing"
	"go.laravel.com/web"
)

const (
	avatarOutputSize     = 256
	avatarJPEGQuality    = 88
	avatarMaxSourceBytes = 12 << 20
	avatarMaxDimension   = 12000
	avatarMaxPixels      = 64_000_000
	avatarMinCropSize    = 0.05
)

var avatarBackfillColor = color.RGBA{R: 26, G: 31, B: 45, A: 255}

type userAvatarMeta struct {
	Geometry json.RawMessage `json:"geometry"`
	URL      string          `json:"url"`
	Board    string          `json:"board"`
	PostID   int64           `json:"postId"`
	CropX    float64         `json:"cropX"`
	CropY    float64         `json:"cropY"`
	CropSize float64         `json:"cropSize"`
}

type avatarMetaRow struct {
	Geometry string  `db:"geometry"`
	Token    string  `db:"token"`
	Board    string  `db:"board"`
	PostID   int64   `db:"post_id"`
	CropX    float64 `db:"crop_x"`
	CropY    float64 `db:"crop_y"`
	CropSize float64 `db:"crop_size"`
}

type avatarBlobRow struct {
	ContentType string `db:"content_type"`
	Data        []byte `db:"data"`
}

type avatarCropInput struct {
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
	Size float64 `json:"size"`
}

type avatarSetInput struct {
	Board  string          `json:"board"`
	PostID int64           `json:"postId"`
	Crop   avatarCropInput `json:"crop"`
}

func createUserAvatars(ctx context.Context) error {
	_, err := db.Exec(ctx, `create table user_avatars (
		user_id bigint primary key references users(id) on delete cascade,
		token varchar(48) not null unique,
		board varchar(255) not null,
		post_id bigint not null,
		crop_x double precision not null,
		crop_y double precision not null,
		crop_size double precision not null,
		content_type varchar(32) not null,
		data bytea not null,
		updated_at timestamp(3) with time zone not null default now()
	)`)
	return err
}

func registerAvatarRoutes(route *routing.Router, vision *nakata) {
	accounts := route.Prefix(accountPrefix).JSON()
	accounts.Middleware(middleware.ThrottlePerMinute(15).WithBucket("avatar-set")).Put("/avatar", func(r *web.Request) *web.Response { return processAvatar(r, vision, false) })
	vision.register(accounts)
	accounts.Delete("/avatar", deleteAccountAvatar)
	route.Get("/tanaka-api/avatars/{token}", serveAvatar)
}

func avatarURL(token *string) *string {
	if token == nil || *token == "" {
		return nil
	}
	u := "/tanaka-api/avatars/" + *token
	return &u
}

func loadUserAvatarMeta(ctx context.Context, userID int64) *userAvatarMeta {
	row, err := db.SelectOne[avatarMetaRow](ctx,
		"select token, board, post_id, crop_x, crop_y, crop_size, coalesce(geometry::text, 'null') as geometry from user_avatars where user_id = ?",
		userID)
	if err != nil {
		return nil
	}
	return &userAvatarMeta{
		Geometry: json.RawMessage(row.Geometry),
		URL:      "/tanaka-api/avatars/" + row.Token,
		Board:    row.Board,
		PostID:   row.PostID,
		CropX:    row.CropX,
		CropY:    row.CropY,
		CropSize: row.CropSize,
	}
}

func newAvatarToken() (string, error) {
	var raw [16]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(raw[:]), nil
}

func validAvatarToken(token string) bool {
	if len(token) != 32 {
		return false
	}
	for i := 0; i < len(token); i++ {
		c := token[i]
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f')) {
			return false
		}
	}
	return true
}

func serveAvatar(r *web.Request) *web.Response {
	token := r.PathValue("token")
	if !validAvatarToken(token) {
		return web.Abort(http.StatusNotFound)
	}
	row, err := db.SelectOne[avatarBlobRow](r.Context(),
		"select content_type, data from user_avatars where token = ?", token)
	if errors.Is(err, sql.ErrNoRows) {
		return web.Abort(http.StatusNotFound)
	}
	if err != nil {
		return web.Abort(http.StatusInternalServerError)
	}
	data := row.Data
	return web.Stream(func(w io.Writer) error {
		_, err := w.Write(data)
		return err
	}).
		WithHeader("Content-Type", row.ContentType).
		WithHeader("Cache-Control", "public, max-age=31536000, immutable").
		WithHeader("X-Content-Type-Options", "nosniff")
}

func deleteAccountAvatar(r *web.Request) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	if _, err := db.Exec(r.Context(), "delete from user_avatars where user_id = ?", user.ID); err != nil {
		return problem(http.StatusInternalServerError, "Could not remove your profile picture.")
	}
	return currentAccount(r)
}

func processAvatar(r *web.Request, vision *nakata, preview bool) *web.Response {
	user := auth.User[User](r.Context())
	if user == nil {
		return loginRequired()
	}
	r.Body = http.MaxBytesReader(nil, r.Body, 4096)
	var input avatarSetInput
	if err := r.JSONInto(&input); err != nil {
		return problem(http.StatusBadRequest, "Invalid avatar request.")
	}
	boardKey := strings.ToLower(strings.TrimSpace(input.Board))
	if boardKey == "" || input.PostID <= 0 {
		return problem(http.StatusBadRequest, "Choose a post for your profile picture.")
	}
	if !validCrop(input.Crop) {
		return problem(http.StatusBadRequest, "Invalid crop area.")
	}

	board, err := resolveBoardForServer(r.Context(), user.ID, boardKey)
	if errors.Is(err, sql.ErrNoRows) {
		return problem(http.StatusBadRequest, "That board is not recognized.")
	}
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not look up that board.")
	}

	preferFull := input.Crop.Size < 0.5
	post, err := fetchAvatarSourcePost(r.Context(), board, input.PostID, preferFull)
	if errors.Is(err, errPostMissing) {
		return problem(http.StatusNotFound, "That post could not be found on the board.")
	}
	if err != nil {
		return problem(http.StatusBadGateway, "Could not verify that post on the board.")
	}

	if post.rating != "g" && post.rating != "s" && post.rating != "gs" {
		return problem(http.StatusUnprocessableEntity, "Profile pictures can only use General or Sensitive posts.")
	}
	if post.imageURL == "" {
		return problem(http.StatusUnprocessableEntity, "Pick a static image post (JPEG or PNG) for your profile picture.")
	}

	rawImage, err := fetchAvatarImageBytes(r.Context(), post.imageURL, board.Base)
	if err != nil {
		return problem(http.StatusBadGateway, "Could not download the post image from the board.")
	}

	cropped, err := cropAndEncodeAvatar(rawImage, input.Crop)
	if err != nil {
		return problem(http.StatusUnprocessableEntity, "Could not process that image. Pick a static JPEG or PNG post.")
	}

	if preview {
		return vision.preview(r, cropped)
	}

	token, err := newAvatarToken()
	if err != nil {
		return problem(http.StatusInternalServerError, "Could not save your profile picture.")
	}

	geometry := vision.geometry(r.Context(), cropped)
	if err := saveAvatar(r.Context(), user.ID, token, board.Key, input, cropped, geometry); err != nil {
		return problem(http.StatusInternalServerError, "Could not save your profile picture.")
	}
	return currentAccount(r)
}

func saveAvatar(ctx context.Context, userID int64, token, board string, input avatarSetInput, cropped []byte, geometry *avatarGeometry) error {
	_, err := db.Exec(ctx, `
		insert into user_avatars (user_id, token, board, post_id, crop_x, crop_y, crop_size, content_type, data, geometry, updated_at)
		values (?, ?, ?, ?, ?, ?, ?, 'image/jpeg', ?, ?::jsonb, ?)
		on conflict (user_id) do update set
			token = excluded.token,
			board = excluded.board,
			post_id = excluded.post_id,
			crop_x = excluded.crop_x,
			crop_y = excluded.crop_y,
			crop_size = excluded.crop_size,
			content_type = excluded.content_type,
			data = excluded.data,
			geometry = excluded.geometry,
			updated_at = excluded.updated_at
	`, userID, token, board, input.PostID, input.Crop.X, input.Crop.Y, input.Crop.Size, cropped, geometry.sqlValue(), time.Now().UTC())
	return err
}

func validCrop(c avatarCropInput) bool {
	if math.IsNaN(c.X) || math.IsNaN(c.Y) || math.IsNaN(c.Size) ||
		math.IsInf(c.X, 0) || math.IsInf(c.Y, 0) || math.IsInf(c.Size, 0) {
		return false
	}
	return c.X >= 0 && c.X <= 1 && c.Y >= 0 && c.Y <= 1 && c.Size >= avatarMinCropSize && c.Size <= 1
}

type avatarSourcePost struct {
	rating   string
	imageURL string
}

func isSupportedStaticExt(ext string) bool {
	switch strings.ToLower(strings.TrimPrefix(strings.TrimSpace(ext), ".")) {
	case "jpg", "jpeg", "png":
		return true
	default:
		return false
	}
}

func pickStaticImageURL(base string, candidates ...string) string {
	baseURL, _ := url.Parse(base)
	for _, raw := range candidates {
		raw = strings.TrimSpace(raw)
		if raw == "" {
			continue
		}
		parsed, err := url.Parse(raw)
		if err != nil {
			continue
		}
		if !parsed.IsAbs() && baseURL != nil {
			parsed = baseURL.ResolveReference(parsed)
		}
		if parsed.Scheme != "https" && parsed.Scheme != "http" {
			continue
		}
		if isSupportedStaticExt(path.Ext(parsed.Path)) {
			return parsed.String()
		}
	}
	return ""
}

func fetchAvatarSourcePost(ctx context.Context, board profileBoard, postID int64, preferFull bool) (avatarSourcePost, error) {
	if err := paceBoard(ctx, board.Key); err != nil {
		return avatarSourcePost{}, err
	}
	switch board.Family {
	case "danbooru2":
		body, err := fetchBoardJSON(ctx, board.Base, fmt.Sprintf("/posts/%d.json", postID), nil)
		if err != nil {
			var rejection boardFetchError
			if errors.As(err, &rejection) && rejection.status == http.StatusNotFound {
				return avatarSourcePost{}, errPostMissing
			}
			return avatarSourcePost{}, err
		}
		var post struct {
			ID             int64  `json:"id"`
			Rating         string `json:"rating"`
			FileExt        string `json:"file_ext"`
			LargeFileURL   string `json:"large_file_url"`
			FileURL        string `json:"file_url"`
			PreviewFileURL string `json:"preview_file_url"`
			IsDeleted      bool   `json:"is_deleted"`
			MediaAsset     struct {
				Variants []struct {
					Type string `json:"type"`
					URL  string `json:"url"`
				} `json:"variants"`
			} `json:"media_asset"`
		}
		if err := json.Unmarshal(body, &post); err != nil || post.ID != postID {
			return avatarSourcePost{}, errors.New("unexpected board response")
		}
		if post.IsDeleted {
			return avatarSourcePost{}, errPostMissing
		}
		rating := normalizeBoardRating("danbooru2", post.Rating)
		if !isSupportedStaticExt(post.FileExt) && post.FileExt != "" {
			return avatarSourcePost{rating: rating}, nil
		}
		var candidates []string
		if preferFull {
			candidates = append(candidates, post.FileURL)
			for _, v := range post.MediaAsset.Variants {
				if v.Type == "original" {
					candidates = append(candidates, v.URL)
				}
			}
		}
		candidates = append(candidates, post.LargeFileURL)
		for _, v := range post.MediaAsset.Variants {
			if v.Type == "sample" || v.Type == "720x720" || v.Type == "original" {
				candidates = append(candidates, v.URL)
			}
		}
		candidates = append(candidates, post.FileURL, post.PreviewFileURL)
		return avatarSourcePost{
			rating:   rating,
			imageURL: pickStaticImageURL(board.Base, candidates...),
		}, nil

	case "moebooru":
		query := url.Values{"tags": {fmt.Sprintf("id:%d", postID)}, "limit": {"1"}}
		body, err := fetchBoardJSON(ctx, board.Base, "/post.json", query)
		if err != nil {
			var rejection boardFetchError
			if errors.As(err, &rejection) && rejection.status == http.StatusNotFound {
				return avatarSourcePost{}, errPostMissing
			}
			return avatarSourcePost{}, err
		}
		var posts []struct {
			ID         int64  `json:"id"`
			Rating     string `json:"rating"`
			FileExt    string `json:"file_ext"`
			SampleURL  string `json:"sample_url"`
			FileURL    string `json:"file_url"`
			PreviewURL string `json:"preview_url"`
			Status     string `json:"status"`
		}
		if err := json.Unmarshal(body, &posts); err != nil {
			return avatarSourcePost{}, errors.New("unexpected board response")
		}
		if len(posts) == 0 || posts[0].ID != postID || posts[0].Status == "deleted" {
			return avatarSourcePost{}, errPostMissing
		}
		rating := normalizeBoardRating("moebooru", posts[0].Rating)
		if !isSupportedStaticExt(posts[0].FileExt) && posts[0].FileExt != "" {
			return avatarSourcePost{rating: rating}, nil
		}
		var candidates []string
		if preferFull {
			candidates = []string{posts[0].FileURL, posts[0].SampleURL, posts[0].PreviewURL}
		} else {
			candidates = []string{posts[0].SampleURL, posts[0].FileURL, posts[0].PreviewURL}
		}
		return avatarSourcePost{
			rating:   rating,
			imageURL: pickStaticImageURL(board.Base, candidates...),
		}, nil

	default:
		return avatarSourcePost{}, errors.New("unsupported board family")
	}
}

func fetchAvatarImageBytes(ctx context.Context, imageURL, referer string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, imageURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "image/jpeg,image/png,*/*;q=0.1")
	req.Header.Set("User-Agent", "Tanaka/1.0 (image board browser)")
	if referer != "" {
		req.Header.Set("Referer", referer+"/")
	}
	resp, err := boardProxyClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, boardFetchError{status: resp.StatusCode}
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, avatarMaxSourceBytes+1))
	if err != nil {
		return nil, err
	}
	if len(data) > avatarMaxSourceBytes {
		return nil, errors.New("source image is too large")
	}
	return data, nil
}

func decodeBoardImage(raw []byte) (image.Image, error) {
	cfg, format, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	if format != "jpeg" && format != "png" {
		return nil, errors.New("unsupported image format")
	}
	if cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > avatarMaxDimension || cfg.Height > avatarMaxDimension || int64(cfg.Width)*int64(cfg.Height) > avatarMaxPixels {
		return nil, errors.New("image dimensions out of range")
	}

	src, _, err := image.Decode(bytes.NewReader(raw))
	return src, err
}

func cropAndEncodeAvatar(raw []byte, crop avatarCropInput) ([]byte, error) {
	src, err := decodeBoardImage(raw)
	if err != nil {
		return nil, err
	}
	bounds := src.Bounds()
	w := float64(bounds.Dx())
	h := float64(bounds.Dy())
	minDim := math.Min(w, h)
	side := crop.Size * minDim
	if side < 1 {
		side = 1
	}
	left := crop.X * w
	top := crop.Y * h
	if left < 0 {
		left = 0
	}
	if top < 0 {
		top = 0
	}
	if left+side > w {
		left = math.Max(0, w-side)
	}
	if top+side > h {
		top = math.Max(0, h-side)
	}

	dst := resizeCropSquare(src, float64(bounds.Min.X)+left, float64(bounds.Min.Y)+top, side, avatarOutputSize)
	var out bytes.Buffer
	if err := jpeg.Encode(&out, dst, &jpeg.Options{Quality: avatarJPEGQuality}); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

// resizeCropSquare resamples the square region [srcX, srcX+srcSide) × [srcY, srcY+srcSide)
// into a dstSize×dstSize RGBA image composited over avatarBackfillColor.
// Uses area averaging when downscaling and bilinear interpolation when upscaling.
func resizeCropSquare(src image.Image, srcX, srcY, srcSide float64, dstSize int) *image.RGBA {
	dst := image.NewRGBA(image.Rect(0, 0, dstSize, dstSize))
	resizeBoardCrop(dst, src, srcX, srcY, srcSide/float64(dstSize))
	return dst
}

func resizeBoardCrop(dst *image.RGBA, src image.Image, srcX, srcY, scale float64) {
	bounds := src.Bounds()

	bgR := float64(avatarBackfillColor.R)
	bgG := float64(avatarBackfillColor.G)
	bgB := float64(avatarBackfillColor.B)

	sampleRGBA := func(x, y int) (r, g, b, a float64) {
		if x < bounds.Min.X {
			x = bounds.Min.X
		} else if x >= bounds.Max.X {
			x = bounds.Max.X - 1
		}
		if y < bounds.Min.Y {
			y = bounds.Min.Y
		} else if y >= bounds.Max.Y {
			y = bounds.Max.Y - 1
		}
		cr, cg, cb, ca := src.At(x, y).RGBA()
		return float64(cr) / 257.0, float64(cg) / 257.0, float64(cb) / 257.0, float64(ca) / 65535.0
	}

	for dy := 0; dy < dst.Rect.Dy(); dy++ {
		for dx := 0; dx < dst.Rect.Dx(); dx++ {
			var r, g, b, a float64
			if scale >= 1.0 {
				// Box / area average over the source footprint of this destination pixel.
				x0 := srcX + float64(dx)*scale
				y0 := srcY + float64(dy)*scale
				x1 := x0 + scale
				y1 := y0 + scale

				ix0 := int(math.Floor(x0))
				iy0 := int(math.Floor(y0))
				ix1 := int(math.Ceil(x1))
				iy1 := int(math.Ceil(y1))
				var totalW float64
				for sy := iy0; sy < iy1; sy++ {
					wy := math.Min(float64(sy+1), y1) - math.Max(float64(sy), y0)
					if wy <= 0 {
						continue
					}
					for sx := ix0; sx < ix1; sx++ {
						wx := math.Min(float64(sx+1), x1) - math.Max(float64(sx), x0)
						if wx <= 0 {
							continue
						}
						wt := wx * wy
						sr, sg, sb, sa := sampleRGBA(sx, sy)
						r += sr * wt
						g += sg * wt
						b += sb * wt
						a += sa * wt
						totalW += wt
					}
				}
				if totalW > 0 {
					r /= totalW
					g /= totalW
					b /= totalW
					a /= totalW
				}
			} else {
				// Bilinear interpolation when upscaling.
				fx := srcX + (float64(dx)+0.5)*scale - 0.5
				fy := srcY + (float64(dy)+0.5)*scale - 0.5
				x0 := int(math.Floor(fx))
				y0 := int(math.Floor(fy))
				tx := fx - float64(x0)
				ty := fy - float64(y0)
				r00, g00, b00, a00 := sampleRGBA(x0, y0)
				r10, g10, b10, a10 := sampleRGBA(x0+1, y0)
				r01, g01, b01, a01 := sampleRGBA(x0, y0+1)
				r11, g11, b11, a11 := sampleRGBA(x0+1, y0+1)
				w00 := (1 - tx) * (1 - ty)
				w10 := tx * (1 - ty)
				w01 := (1 - tx) * ty
				w11 := tx * ty
				r = r00*w00 + r10*w10 + r01*w01 + r11*w11
				g = g00*w00 + g10*w10 + g01*w01 + g11*w11
				b = b00*w00 + b10*w10 + b01*w01 + b11*w11
				a = a00*w00 + a10*w10 + a01*w01 + a11*w11
			}

			// Premultiplied alpha composite over avatarBackfillColor.
			invA := 1.0 - a
			outR := clampByte(r + bgR*invA)
			outG := clampByte(g + bgG*invA)
			outB := clampByte(b + bgB*invA)
			dst.SetRGBA(dst.Rect.Min.X+dx, dst.Rect.Min.Y+dy, color.RGBA{R: outR, G: outG, B: outB, A: 255})
		}
	}
}

func clampByte(v float64) uint8 {
	if v <= 0 {
		return 0
	}
	if v >= 255 {
		return 255
	}
	return uint8(math.Round(v))
}
