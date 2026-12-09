package main

import "testing"

// review nits: an empty employee group is not FinCom's shape; the cap follows whether this bridge may post
func TestR2525EmptyParentRefused(t *testing.T) {
	ok := `<COSTCENTRE NAME="Test Person" ACTION="Create"><NAME.LIST><NAME>Test Person</NAME></NAME.LIST><PARENT>Staff</PARENT><CATEGORY>Primary Cost Category</CATEGORY><FORPAYROLL>Yes</FORPAYROLL></COSTCENTRE>`
	if why := employeeMasterShape(ok); why != "" {
		t.Fatalf("FinCom's shape refused: %s", why)
	}
	for _, p := range []string{"<PARENT></PARENT>", "<PARENT>  </PARENT>"} {
		x := `<COSTCENTRE NAME="Test Person" ACTION="Create"><NAME.LIST><NAME>Test Person</NAME></NAME.LIST>` + p + `<CATEGORY>Primary Cost Category</CATEGORY><FORPAYROLL>Yes</FORPAYROLL></COSTCENTRE>`
		if employeeMasterShape(x) == "" {
			t.Fatalf("empty parent passed: %q", p)
		}
	}
}
