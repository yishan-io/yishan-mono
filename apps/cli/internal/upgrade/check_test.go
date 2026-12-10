package upgrade

import "testing"

func TestCheckLayout(t *testing.T) {
	home := t.TempDir()
	check, err := CheckLayout(home)
	if err != nil {
		t.Fatal(err)
	}
	if check != (LayoutCheck{Layout: 0, CurrentLayout: CurrentLayout, NeedsUpgrade: true}) {
		t.Fatalf("no marker = %+v", check)
	}
	if err := writeMarker(home, Marker{Layout: CurrentLayout}); err != nil {
		t.Fatal(err)
	}
	check, err = CheckLayout(home)
	if err != nil || check.NeedsUpgrade || check.Layout != CurrentLayout {
		t.Fatalf("current marker = %+v, %v", check, err)
	}
}
