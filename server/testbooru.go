package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/url"
	"strconv"
	"time"
)

const testbooruURL = "https://testbooru.donmai.us"

type credentials struct {
	Username string `json:"username"`
	APIKey   string `json:"apiKey"`
}

type boardUser struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

type testbooruClient struct {
	baseURL string
	http    *http.Client
}

func newTestbooruClient(baseURL string) testbooruClient {
	return testbooruClient{
		baseURL: baseURL,
		http: &http.Client{
			Timeout: 8 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}
}

type upstreamError struct {
	status    int
	challenge bool
}

func (e upstreamError) Error() string {
	return fmt.Sprintf("Testbooru returned HTTP %d", e.status)
}

func (c testbooruClient) request(ctx context.Context, method, path string, auth credentials, userID int64, data, result any) error {
	var body io.Reader
	if data != nil {
		payload, err := json.Marshal(data)
		if err != nil {
			return err
		}
		body = bytes.NewReader(payload)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, body)
	if err != nil {
		return err
	}
	agent := "Tanaka Gallery/Testbooru prototype"
	if userID > 0 {
		agent += fmt.Sprintf(" (user #%d)", userID)
	}
	req.Header.Set("User-Agent", agent)
	req.Header.Set("Accept", "application/json")
	if auth.APIKey != "" {
		req.SetBasicAuth(auth.Username, auth.APIKey)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}

	res, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 || res.Header.Get("cf-mitigated") == "challenge" {
		return upstreamError{status: res.StatusCode, challenge: res.Header.Get("cf-mitigated") == "challenge"}
	}
	if result == nil {
		return nil
	}
	contentType, _, _ := mime.ParseMediaType(res.Header.Get("Content-Type"))
	if contentType != "application/json" {
		return errors.New("Testbooru response was not JSON")
	}
	const maxResponseSize = 8 << 20
	payload, err := io.ReadAll(io.LimitReader(res.Body, maxResponseSize+1))
	if err != nil {
		return err
	}
	if len(payload) > maxResponseSize {
		return errors.New("Testbooru response was too large")
	}
	return json.Unmarshal(payload, result)
}

// Keep the board's JSON shape while zen-bridge still handles normalization in the client.
func (c testbooruClient) posts(ctx context.Context, query url.Values) ([]json.RawMessage, error) {
	var posts []json.RawMessage
	err := c.request(ctx, http.MethodGet, "/posts.json?"+query.Encode(), credentials{}, 0, nil, &posts)
	if posts == nil {
		posts = []json.RawMessage{}
	}
	return posts, err
}

func (c testbooruClient) post(ctx context.Context, postID int64) (json.RawMessage, error) {
	var post json.RawMessage
	err := c.request(ctx, http.MethodGet, fmt.Sprintf("/posts/%d.json", postID), credentials{}, 0, nil, &post)
	return post, err
}

func (c testbooruClient) profile(ctx context.Context, auth credentials) (boardUser, error) {
	var user boardUser
	err := c.request(ctx, http.MethodGet, "/profile.json", auth, 0, nil, &user)
	if err == nil && (user.ID <= 0 || user.Name == "") {
		err = errors.New("Testbooru response did not contain a profile")
	}
	return user, err
}

func (c testbooruClient) favorite(ctx context.Context, auth credentials, userID, postID int64) (bool, error) {
	query := url.Values{
		"post_id": {strconv.FormatInt(postID, 10)},
		"user_id": {strconv.FormatInt(userID, 10)},
		"limit":   {"1"},
	}
	var favorites []struct {
		PostID int64 `json:"post_id"`
		UserID int64 `json:"user_id"`
	}
	if err := c.request(ctx, http.MethodGet, "/favorites.json?"+query.Encode(), auth, userID, nil, &favorites); err != nil {
		return false, err
	}
	return len(favorites) != 0 && favorites[0].PostID == postID && favorites[0].UserID == userID, nil
}

func (c testbooruClient) setFavorite(ctx context.Context, auth credentials, userID, postID int64, wanted bool) (bool, error) {
	currently, err := c.favorite(ctx, auth, userID, postID)
	if err != nil || currently == wanted {
		return currently, err
	}

	if wanted {
		err = c.request(ctx, http.MethodPost, "/favorites.json", auth, userID, map[string]int64{"post_id": postID}, nil)
	} else {
		err = c.request(ctx, http.MethodDelete, fmt.Sprintf("/favorites/%d.json", postID), auth, userID, nil, nil)
	}
	var responseError upstreamError
	if err != nil && (!errors.As(err, &responseError) || responseError.challenge ||
		(wanted && responseError.status != http.StatusUnprocessableEntity && responseError.status != http.StatusConflict) ||
		(!wanted && responseError.status != http.StatusNotFound)) {
		return false, err
	}

	confirmed, confirmationError := c.favorite(ctx, auth, userID, postID)
	if confirmationError == nil && confirmed != wanted {
		confirmationError = errors.New("could not confirm favorite status on Testbooru")
	}
	return confirmed, confirmationError
}
