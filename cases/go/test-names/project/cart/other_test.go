package cart

import (
	"testing"

	other "example.com/shop/other"
)

// @verifies scn.cart.3c4d5e6f7a8b.unit Another package's T is not a test
func TestOther(t *other.T) {}

func TestUnqualified(t *T) {}

var _ = testing.Short
