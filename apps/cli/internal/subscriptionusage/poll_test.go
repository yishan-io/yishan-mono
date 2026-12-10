package subscriptionusage

import (
	"testing"
	"testing/synctest"
	"time"
)

// countingFeed counts its reads and never has anything new.
type countingFeed struct{ reads int }

func (f *countingFeed) Next() (Reading, bool, error) {
	f.reads++
	return Reading{}, false, nil
}

func TestService_TurnedOffPollsAndReadsNothing(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		claude := &fakePoller{family: FamilyAnthropic}
		feed := &countingFeed{}
		service := NewService(Deps{Pollers: map[Family]Poller{FamilyAnthropic: claude}, Feeds: []Feed{feed}})
		service.SetEnabled(false)
		service.Start()
		defer service.Close()

		time.Sleep(staleAfter + pollCheckInterval)
		synctest.Wait()
		if claude.polls != 0 || feed.reads != 0 {
			t.Errorf("turned off: polls=%d feed reads=%d, want none", claude.polls, feed.reads)
		}
	})
}

func TestService_TurnedBackOnPollsAtOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		claude := &fakePoller{family: FamilyAnthropic}
		feed := &countingFeed{}
		service := NewService(Deps{Pollers: map[Family]Poller{FamilyAnthropic: claude}, Feeds: []Feed{feed}})
		service.SetEnabled(false)
		service.Start()
		defer service.Close()
		time.Sleep(time.Hour)
		synctest.Wait()

		service.SetEnabled(true)
		synctest.Wait()
		if claude.polls != 1 || feed.reads != 1 {
			t.Errorf("turned on: polls=%d feed reads=%d, want one each at once", claude.polls, feed.reads)
		}
	})
}
