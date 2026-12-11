// Bridge 2.5.26 (next-fix-payroll-xml, 11-Dec-2026): a journal's lines to Tally's payroll ledgers split by employee.
package main

// Tally keeps a line to a pay head (or a payable used in payroll) split by employee: the line's CATEGORYALLOCATIONS.LIST,
// one a cost category, each with its COSTCENTREALLOCATIONS.LIST (one an employee). FinCom's payroll journal now sends
// them (app/src/lib/asstEntries.js centresXml). Tally refuses a voucher whose break-up does not total its line ("Cost
// Break-up Total does not match for ledger (under Category …)"), so the bridge holds a posting to the same rule before
// it is sent: inside a ledger line only, each category's centres named, each once, non-zero, signed as the line, and adding up to
// the line to the paisa, the category's ISDEEMEDPOSITIVE the line's. A voucher with none is untouched. No AI.

import (
	"html"
	"math"
	"regexp"
	"strconv"
	"strings"
)

var (
	reCaLine   = regexp.MustCompile(`(?s)<ALLLEDGERENTRIES\.LIST>(.*?)</ALLLEDGERENTRIES\.LIST>`)
	reCaCat    = regexp.MustCompile(`(?s)<CATEGORYALLOCATIONS\.LIST>(.*?)</CATEGORYALLOCATIONS\.LIST>`)
	reCaCentre = regexp.MustCompile(`(?s)<COSTCENTREALLOCATIONS\.LIST>\s*<NAME>([^<]*)</NAME>\s*<AMOUNT>\s*(-?\d+(?:\.\d{1,2})?)\s*</AMOUNT>\s*</COSTCENTREALLOCATIONS\.LIST>`)
	reCaAny    = regexp.MustCompile(`(?i)<\s*/?\s*(CATEGORYALLOCATIONS|COSTCENTREALLOCATIONS)\.LIST\b`)
)

func caPaise(s string) (int64, bool) {
	f, err := strconv.ParseFloat(strings.TrimSpace(s), 64)
	if err != nil || math.IsNaN(f) || math.Abs(f) > 1e12 {
		return 0, false
	}
	return int64(math.Round(f * 100)), true
}

// "" when x carries no cost allocation, or each one is a whole break-up of its ledger line; else why not, in plain words
func costAllocShape(x string) string {
	if !reCaAny.MatchString(x) {
		return ""
	}
	const why = "An entry's split by employee (cost centres) does not add up to its ledger line, so it was not sent to Tally."
	cats, centres := 0, 0
	for _, ln := range reCaLine.FindAllStringSubmatch(x, -1) {
		body := ln[1]
		head := body
		if i := strings.Index(body, "<CATEGORYALLOCATIONS.LIST>"); i >= 0 {
			head = body[:i]
		} else if reCaAny.MatchString(body) {
			return why
		} else {
			continue
		}
		line, ok := caPaise(tagRaw(head, "AMOUNT"))
		dp := tagRaw(head, "ISDEEMEDPOSITIVE")
		if !ok || line == 0 || (dp != "Yes" && dp != "No") || (dp == "Yes") != (line < 0) {
			return why
		}
		rest := body[len(head):]
		cs := reCaCat.FindAllStringSubmatch(rest, -1)
		for _, c := range cs {
			in := c[1]
			cat := strings.TrimSpace(tagRaw(in, "CATEGORY"))
			if cat == "" || tagRaw(in, "ISDEEMEDPOSITIVE") != dp {
				return why
			}
			var sum int64
			ms := reCaCentre.FindAllStringSubmatch(in, -1)
			if len(ms) == 0 || len(ms) != strings.Count(in, "<COSTCENTREALLOCATIONS.LIST>") {
				return why
			}
			seen := map[string]bool{}
			for _, m := range ms {
				p, ok := caPaise(m[2])
				if !ok || p == 0 || (p < 0) != (line < 0) || strings.TrimSpace(m[1]) == "" {
					return why
				}
				// (review of 0301fd88d) an employee once a category, names compared as FinCom compares them (case and
				// spacing folded), as the app's journalCentres merges them
				k := foldName(html.UnescapeString(m[1]))
				if seen[k] {
					return why
				}
				seen[k] = true
				sum += p
			}
			if sum != line {
				return why
			}
			cats++
			centres += len(ms)
		}
		// nothing after the categories but white space: the break-up closes the line
		if strings.TrimSpace(reCaCat.ReplaceAllString(rest, "")) != "" {
			return why
		}
	}
	// every allocation inside a ledger line and checked (any other spelling or place of the tags: refused)
	if len(reCaAny.FindAllString(x, -1)) != 2*(cats+centres) {
		return why
	}
	return ""
}
