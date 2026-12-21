package main

import (
	"bytes"
	"fmt"
	"html"
	"net/url"
	"path"
	"regexp"
	"strconv"
	"strings"
)

func postLink(name string) (string, int64) {
	rest, ok := strings.CutPrefix(name, "/posts/")
	board, raw, found := strings.Cut(rest, "/")
	if !ok || !found || board == "" || strings.HasPrefix(raw, "+") {
		return "", 0
	}
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || id <= 0 {
		return "", 0
	}
	return board, id
}

var defaultImageSize = regexp.MustCompile(`<meta property="og:image:(width|height)" content="[0-9]+"[^>]*>`)

func mediaExtension(raw string) string {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil {
		return ""
	}
	return strings.ToLower(path.Ext(u.Path))
}

func postCard(data []byte, board string, id int64, m publicPostMeta) []byte {
	if m.Unavailable || (m.Rating != "g" && m.Rating != "s" && m.Rating != "gs") {
		return data
	}
	fileType := mediaExtension(m.FileURL)
	image := ""
	if fileType == ".gif" {
		image = m.FileURL
	}
	for _, candidate := range []string{m.PreviewURL, m.PosterURL, m.FileURL} {
		if image != "" {
			break
		}
		switch mediaExtension(candidate) {
		case ".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif":
			image = candidate
		}
	}
	if image == "" {
		return data
	}
	title := fmt.Sprintf("%s · #%d", board, id)
	description := "Open in Tanaka"
	if m.Artist != "" {
		description = "Art by " + strings.Join(strings.Fields(m.Artist), ", ")
	}
	data = defaultImageSize.ReplaceAll(data, nil)
	data = replaceMeta(data, `property="og:title"`, title)
	data = replaceMeta(data, `property="og:image"`, image)
	data = replaceMeta(data, `property="og:image:alt"`, title)
	data = replaceMeta(data, `property="og:description"`, description)
	data = replaceMeta(data, `name="description"`, description)
	if fileType == ".mp4" || fileType == ".webm" {
		data = replaceMeta(data, `property="og:type"`, "video.other")
		video := fmt.Sprintf(`<meta property="og:video" content="%s"><meta property="og:video:type" content="video/%s"></head>`, html.EscapeString(m.FileURL), fileType[1:])
		data = bytes.Replace(data, []byte("</head>"), []byte(video), 1)
	}
	return data
}
