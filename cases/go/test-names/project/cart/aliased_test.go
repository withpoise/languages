package cart

import tst "testing"

// @verifies scn.cart.1a2b3c4d5e6f.unit The testing package under an alias
func TestAliased(t *tst.T) {}

func TestResult(t *tst.T) error { return nil }

func Test_underscore(*tst.T) {}
