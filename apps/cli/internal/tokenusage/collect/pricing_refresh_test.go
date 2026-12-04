package collect

import (
	"context"
	"testing"
	"time"

	"yishan/apps/cli/internal/workspace/instance"
)

// blockingCatalog refreshes until its context ends, like a slow price fetch.
type blockingCatalog struct {
	started  chan struct{}
	finished chan struct{}
}

func (b *blockingCatalog) EstimateCost(string, int64, int64, int64, int64, int64) int64 { return 0 }
func (b *blockingCatalog) HasPrices() bool                                              { return false }

func (b *blockingCatalog) RefreshIfStale(ctx context.Context) (bool, error) {
	close(b.started)
	<-ctx.Done()
	close(b.finished)
	return false, ctx.Err()
}

// Close cancels a pricing refresh in flight and waits for it, so nothing
// writes the price cache or the store after the collector closed.
func TestCloseCancelsAndWaitsForThePricingRefresh(t *testing.T) {
	catalog := &blockingCatalog{started: make(chan struct{}), finished: make(chan struct{})}
	c := NewCollector(instance.NewRegistry(), nil, catalog, nil)
	c.refreshPricingAndBackfill()
	select {
	case <-catalog.started:
	case <-time.After(5 * time.Second):
		t.Fatal("the refresh did not start")
	}
	c.Close()
	select {
	case <-catalog.finished:
	default:
		t.Fatal("Close returned while the refresh was still running")
	}
	c.refreshPricingAndBackfill() // after Close: does nothing
}
