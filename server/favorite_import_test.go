package main

import (
	"testing"
	"time"
)

func ms(value int64) time.Time { return time.UnixMilli(value) }

func TestPlanFavoriteTimes(t *testing.T) {
	t.Run("keeps the board order with exact and estimated times", func(t *testing.T) {
		// Oldest first: an exact vote time, a post uploaded before the previous
		// favorite, a post uploaded later, and an exact time that contradicts
		// the board order.
		items := []favoriteItem{{ID: 1, At: 1000}, {ID: 2, Posted: 500}, {ID: 3, Posted: 5000}, {ID: 4, At: 4000}}
		plan, floor := planFavoriteTimes(items, nil, time.Time{}, time.Time{}, true)
		want := []plannedFavorite{
			{postID: 1, at: ms(1000), precision: precisionExact, insert: true},
			{postID: 2, at: ms(1001), precision: precisionEstimated, insert: true},
			{postID: 3, at: ms(5000), precision: precisionEstimated, insert: true},
			{postID: 4, at: ms(5001), precision: precisionEstimated, insert: true},
		}
		assertPlan(t, plan, want)
		if !floor.Equal(ms(5001)) {
			t.Fatalf("floor = %v", floor)
		}
	})

	t.Run("continues from the floor of the previous part", func(t *testing.T) {
		plan, _ := planFavoriteTimes([]favoriteItem{{ID: 9}}, nil, ms(7000), time.Time{}, false)
		assertPlan(t, plan, []plannedFavorite{{postID: 9, at: ms(7001), precision: precisionEstimated, insert: true}})
	})

	t.Run("replaces a time only with a more precise one", func(t *testing.T) {
		existing := map[int64]storedFavorite{
			1: {PostID: 1, FavoritedAt: ptr(ms(900)), FavoritedPrecision: precisionExact},
			2: {PostID: 2, FavoritedAt: ptr(ms(99999)), FavoritedPrecision: precisionUnknown},
			3: {PostID: 3, FavoritedAt: ptr(ms(3000)), FavoritedPrecision: precisionEstimated},
		}
		items := []favoriteItem{{ID: 1, Posted: 100}, {ID: 2, Posted: 2000}, {ID: 3, Posted: 2500}, {ID: 4}}
		plan, _ := planFavoriteTimes(items, existing, time.Time{}, time.Time{}, true)
		assertPlan(t, plan, []plannedFavorite{
			{postID: 2, at: ms(2000), precision: precisionEstimated},
			{postID: 4, at: ms(3001), precision: precisionEstimated, insert: true},
		})
	})

	t.Run("puts favorites new since the last sync at its time", func(t *testing.T) {
		existing := map[int64]storedFavorite{1: {PostID: 1, FavoritedAt: ptr(ms(1000)), FavoritedPrecision: precisionEstimated}}
		items := []favoriteItem{{ID: 5, Posted: 10}, {ID: 1, Posted: 10}, {ID: 2, Posted: 20}, {ID: 3, At: 8000}}
		plan, _ := planFavoriteTimes(items, existing, time.Time{}, ms(6000), true)
		assertPlan(t, plan, []plannedFavorite{
			// Older than a favorite Tanaka had, so not new since the last sync.
			{postID: 5, at: ms(10), precision: precisionEstimated, insert: true},
			{postID: 2, at: ms(6000), precision: precisionEstimated, insert: true},
			{postID: 3, at: ms(8000), precision: precisionExact, insert: true},
		})
		// Without a favorite Tanaka already had, the part may be all history.
		plan, _ = planFavoriteTimes([]favoriteItem{{ID: 7, Posted: 20}}, nil, time.Time{}, ms(6000), true)
		assertPlan(t, plan, []plannedFavorite{{postID: 7, at: ms(20), precision: precisionEstimated, insert: true}})
	})

	t.Run("leaves favorites without any time at the end", func(t *testing.T) {
		plan, floor := planFavoriteTimes([]favoriteItem{{ID: 1}, {ID: 2, Posted: 50}, {ID: 3}}, nil, time.Time{}, time.Time{}, true)
		assertPlan(t, plan, []plannedFavorite{
			{postID: 1, insert: true},
			{postID: 2, at: ms(50), precision: precisionEstimated, insert: true},
			{postID: 3, at: ms(51), precision: precisionEstimated, insert: true},
		})
		if !floor.Equal(ms(51)) {
			t.Fatalf("floor = %v", floor)
		}
	})
}

func ptr[T any](value T) *T { return &value }

func assertPlan(t *testing.T, got, want []plannedFavorite) {
	t.Helper()
	if len(got) != len(want) {
		t.Fatalf("plan = %+v, want %+v", got, want)
	}
	for index := range got {
		if got[index].postID != want[index].postID || !got[index].at.Equal(want[index].at) ||
			got[index].precision != want[index].precision || got[index].insert != want[index].insert {
			t.Fatalf("plan[%d] = %+v, want %+v", index, got[index], want[index])
		}
	}
}
