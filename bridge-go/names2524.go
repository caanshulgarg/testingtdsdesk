package main

// FinCom Bridge 2.5.24 (fix 3, company names with special letters; fix 4, the duplicate check's party): one rule for
// matching a name the bridge holds against a name Tally gives, on both sides: XML entities and numeric character
// references decoded (&amp;, &#201;, &#xC9;), Unicode NFC (an "E" with a combining accent is Tally's precomposed "É"),
// case-folded, and white space (a no-break space included) collapsed to one space with none at either end. For matching
// ONLY: what is sent to Tally is never this key; it is the name exactly as Tally's own list spells it (tallyCo), and
// every character above U+007E goes as a numeric reference (tallyASCII, tally.go).

import (
	"html"
	"strings"

	"golang.org/x/text/cases"
	"golang.org/x/text/unicode/norm"
)

// a name's matching key: lower-case, as companyKey always was for a plain name
func nameFold(s string) string {
	ascii := true
	for i := 0; i < len(s); i++ {
		if s[i] >= 0x80 || s[i] == '&' {
			ascii = false
			break
		}
	}
	if ascii { // a plain ASCII name without "&": exactly as before 2.5.24 (no key kept on disk changes)
		return strings.ToLower(strings.Join(strings.Fields(s), " "))
	}
	u := norm.NFC.String(html.UnescapeString(s))
	u = norm.NFC.String(cases.Fold().String(u))
	return strings.Join(strings.Fields(u), " ")
}
