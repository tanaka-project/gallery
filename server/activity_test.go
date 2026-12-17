package main

import "testing"

func TestCanonicalRating(t *testing.T) {
	cases := []struct {
		in, want string
		ok       bool
	}{
		{"", "", true},
		{"explicit,safe", "safe,explicit", true},
		{"explicit,questionable,sensitive,safe", "safe,sensitive,questionable,explicit", true},
		{"safe,safe", "", false},
		{"general", "", false},
		{"safe,", "", false},
	}
	for _, c := range cases {
		got, ok := canonicalRating(c.in)
		if got != c.want || ok != c.ok {
			t.Errorf("canonicalRating(%q) = %q, %v; want %q, %v", c.in, got, ok, c.want, c.ok)
		}
	}
}

func TestActivityBoardName(t *testing.T) {
	for board, want := range map[string]bool{
		"safebooru.donmai.us":         true,
		"all":                         true,
		"example.com:8080~booru":      true,
		"safebooru":                   true,
		"https://safebooru.donmai.us": false,
		"Example.com":                 false,
		"example.com/booru":           false,
		"":                            false,
	} {
		if got := activityBoardName(board); got != want {
			t.Errorf("activityBoardName(%q) = %v, want %v", board, got, want)
		}
	}
}
