package main

// Migration 247 (the 243 hole): a person's whole Retry of a failed posting that holds entries closed as a duplicate in
// FinCom names the posting's other entries in resend_only. This test takes the posting exactly as tally_post_take_for
// handed it out on a real chain (tests/run_migration247_chain.py writes it, in tally-ingest's take answer: {id,
// company, payload, resendOnly}), hands it on as cloud.go does, and reads what newPostJob put in the posting's
// payload: the items the worker sends. Two ways: a computer with no record of the posting (only the named entries,
// no masters), and the computer that ran it before (its failed record: only the named entries go again, every other
// entry keeps its result and is never sent). Skipped unless the chain test runs it (FINCOM_R247_JOB, FINCOM_R247_OUT).

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestR247TakenJobSendsOnlyResendOnly(t *testing.T) {
	in, out := os.Getenv("FINCOM_R247_JOB"), os.Getenv("FINCOM_R247_OUT")
	if in == "" || out == "" {
		t.Skip("run by tests/run_migration247_chain.py")
	}
	f := newStandTally(t)
	standBridge(t, f, "")
	old := jobWorkerFn
	jobWorkerFn = func(string) {} // what the worker would send is the payload's items; nothing is sent here
	t.Cleanup(func() { jobWorkerFn = old })
	b, err := os.ReadFile(in)
	if err != nil {
		t.Fatal(err)
	}
	var j M
	if err := json.Unmarshal(b, &j); err != nil {
		t.Fatal(err)
	}
	pl := obj(j["payload"])
	// as cloud.go hands a taken posting on (its job M)
	asCloud := func(id string, resend []any) M {
		return M{"jobId": id, "company": str(j["company"]), "masters": arr(pl["masters"]), "vouchers": arr(pl["vouchers"]),
			"released": arr(j["released"]), "resendOnly": resend, "fromCloud": true}
	}
	ids := func(xs []any, field string) []string {
		o := []string{}
		for _, x := range xs {
			if m := obj(x); m != nil {
				o = append(o, str(m[field]))
			}
		}
		return o
	}
	res := M{}
	// 1. no record of it here
	fresh := str(j["id"])
	if _, err := newPostJob(asCloud(fresh, arr(j["resendOnly"]))); err != nil {
		t.Fatal(err)
	}
	d1, _ := jobDir(fresh)
	p1 := readObjFileBak(filepath.Join(d1, "payload.json"))
	res["fresh"] = ids(arr(p1["items"]), "id")
	// 2. the computer that ran it: first sent whole, it failed with a result for every entry, then handed out again
	again := "r247-record-" + fresh[:8]
	if _, err := newPostJob(asCloud(again, nil)); err != nil {
		t.Fatal(err)
	}
	d2, _ := jobDir(again)
	for i := 0; i < 100 && jobAlive(again); i++ { // its (stubbed) worker done: no longer running here
		time.Sleep(20 * time.Millisecond)
	}
	var rs []any
	for _, x := range arr(pl["vouchers"]) {
		rs = append(rs, M{"id": str(obj(x)["id"]), "kind": "voucher", "ok": false, "state": "failed", "message": "made-up refusal"})
	}
	pr := readProgress(d2)
	pr["status"], pr["results"], pr["done"] = "failed", rs, len(rs)
	if err := writeProgress(d2, pr); err != nil {
		t.Fatal(err)
	}
	if _, err := newPostJob(asCloud(again, arr(j["resendOnly"]))); err != nil {
		t.Fatal(err)
	}
	p2 := readObjFileBak(filepath.Join(d2, "payload.json"))
	kept := ids(arr(readProgress(d2)["results"]), "id")
	keptSet := map[string]bool{}
	for _, k := range kept {
		keptSet[k] = true
	}
	sent := []string{}
	for _, k := range ids(arr(p2["items"]), "id") {
		if !keptSet[k] {
			sent = append(sent, k)
		}
	}
	res["record"], res["kept"] = sent, kept
	w, _ := json.Marshal(res)
	if err := os.WriteFile(out, w, 0o644); err != nil {
		t.Fatal(err)
	}
}
