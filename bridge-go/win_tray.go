//go:build windows

// The tray icon, in the signed-in owner's session (the service starts it; installed just for one user, its supervisor
// does): green when the bridge reaches Tally and FinCom, red when not; its tooltip says the mode first ("Test mode: reading
// only, not posting" or "Main bridge: reading and posting"). Its menu: Open FinCom, Test connection, Show log, Switch to
// main bridge (test mode), Status, Connect FinCom, Pause, Restart, Check for updates, Clear notifications, Send install
// log, Quit; and Windows notifications for "Bridge offline", "Tally not open" and the like, each through the gate in
// notices.go (2.3.5): once per problem, never again once dismissed or cleared. On Windows 11 it keeps itself shown next
// to the clock. It also tells the service how long the keyboard and mouse have been idle and whether Tally is in front (a service cannot
// see that), and hands over bridge 1.15.0's computer key, which only this Windows user can open.
package main

import (
	_ "embed"
	"encoding/binary"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

//go:embed icons/green.ico
var icoGreen []byte

//go:embed icons/red.ico
var icoRed []byte

var (
	shell32                 = windows.NewLazySystemDLL("shell32.dll")
	pShellNotifyIcon        = shell32.NewProc("Shell_NotifyIconW")
	pShellExecute           = shell32.NewProc("ShellExecuteW")
	pRegisterClassEx        = user32.NewProc("RegisterClassExW")
	pCreateWindowEx         = user32.NewProc("CreateWindowExW")
	pDefWindowProc          = user32.NewProc("DefWindowProcW")
	pGetMessage             = user32.NewProc("GetMessageW")
	pTranslateMessage       = user32.NewProc("TranslateMessage")
	pDispatchMessage        = user32.NewProc("DispatchMessageW")
	pPostQuitMessage        = user32.NewProc("PostQuitMessage")
	pCreatePopupMenu        = user32.NewProc("CreatePopupMenu")
	pAppendMenu             = user32.NewProc("AppendMenuW")
	pTrackPopupMenu         = user32.NewProc("TrackPopupMenu")
	pSetForegroundWindow    = user32.NewProc("SetForegroundWindow")
	pDestroyMenu            = user32.NewProc("DestroyMenu")
	pRegisterWindowMessage  = user32.NewProc("RegisterWindowMessageW")
	pCreateIconFromResource = user32.NewProc("CreateIconFromResourceEx")
	pMessageBox             = user32.NewProc("MessageBoxW")
	pPostMessage            = user32.NewProc("PostMessageW")
	pFindWindow             = user32.NewProc("FindWindowW")
	pGetCursorPos           = user32.NewProc("GetCursorPos")
	pGetSystemMetrics       = user32.NewProc("GetSystemMetrics")
)

const (
	wmCommand     = 0x0111
	wmDestroy     = 0x0002
	wmNull        = 0x0000
	wmApp         = 0x8000
	wmTray        = wmApp + 1
	wmShowStatus  = wmApp + 3
	wmRButtonUp   = 0x0205
	wmLButtonDbl  = 0x0203
	nimAdd        = 0
	nimModify     = 1
	nimDelete     = 2
	nifMessage    = 1
	nifIcon       = 2
	nifTip        = 4
	nifInfo       = 0x10
	mfString      = 0
	mfGrayed      = 1
	mfSeparator   = 0x800
	mfChecked     = 8
	tpmRightBtn   = 2
	tpmReturnCmd  = 0x100
	trayClass     = "FinComBridgeTray"
	mbIconInfo    = 0x40
	mbIconWarning = 0x30
)

type notifyIconData struct {
	CbSize           uint32
	HWnd             uintptr
	UID              uint32
	UFlags           uint32
	UCallbackMessage uint32
	HIcon            uintptr
	SzTip            [128]uint16
	DwState          uint32
	DwStateMask      uint32
	SzInfo           [256]uint16
	UVersion         uint32
	SzInfoTitle      [64]uint16
	DwInfoFlags      uint32
	GuidItem         windows.GUID
	HBalloonIcon     uintptr
}
type wndClassEx struct {
	cbSize        uint32
	style         uint32
	lpfnWndProc   uintptr
	cbClsExtra    int32
	cbWndExtra    int32
	hInstance     uintptr
	hIcon         uintptr
	hCursor       uintptr
	hbrBackground uintptr
	lpszMenuName  *uint16
	lpszClassName *uint16
	hIconSm       uintptr
}
type msgT struct {
	hwnd    uintptr
	message uint32
	wParam  uintptr
	lParam  uintptr
	time    uint32
	pt      struct{ x, y int32 }
	private uint32
}

func u16(s string) *uint16 { p, _ := windows.UTF16PtrFromString(s); return p }
func copyU16(dst []uint16, s string) {
	u, _ := windows.UTF16FromString(s)
	if len(u) > len(dst) {
		u = u[:len(dst)-1]
		u = append(u, 0)
	}
	copy(dst, u)
}

// an icon from an .ico file in memory, at the size Windows uses for the tray
func iconFrom(ico []byte) uintptr {
	want := 16
	if s, _, _ := pGetSystemMetrics.Call(49); s > 0 { // SM_CXSMICON
		want = int(s)
	}
	n := int(binary.LittleEndian.Uint16(ico[4:]))
	best, bestSize := -1, 0
	for i := 0; i < n; i++ {
		e := ico[6+16*i:]
		w := int(e[0])
		if w == 0 {
			w = 256
		}
		if best < 0 || (w >= want && (bestSize < want || w < bestSize)) || (bestSize < want && w > bestSize) {
			best, bestSize = i, w
		}
	}
	e := ico[6+16*best:]
	size, off := binary.LittleEndian.Uint32(e[8:]), binary.LittleEndian.Uint32(e[12:])
	h, _, _ := pCreateIconFromResource.Call(uintptr(unsafe.Pointer(&ico[off])), uintptr(size), 1, 0x00030000, uintptr(bestSize), uintptr(bestSize), 0)
	return h
}

type tray struct {
	mu        sync.Mutex
	hwnd      uintptr
	nid       notifyIconData
	green     uintptr
	red       uintptr
	st        M
	reachable bool
	started   time.Time
	tallySeen bool
	gate      *noticeGate // every balloon goes through it (notices.go)
	opening   atomic.Bool // 2.4.6: the first start's opening of FinCom on its way (one at a time)
}

var tr = &tray{started: time.Now()}
var taskbarCreated uintptr

// --- talking to the service
func trayCall(method, path string, body any) M {
	loadConfigRO()
	// 2.4.7: the key is never sent: a one-use proof for this request and its body sealed (pairopen.go trayRequest), and
	// only to a program on the port that proved it holds the key; another Windows user's program that took the port gets
	// nothing usable. No Origin header: the bridge refuses the tray's addresses to web pages
	return trayRequest(method, path, body, 15*time.Second, 20*time.Second)
}

// 2.4.6 (pairopen.go): what the tray opens FinCom with: this session, never the service, only the bridge's owner
func trayPairEnv() pairOpenEnv {
	// the bridge's owner by the Windows account's SID (the install's OwnerSid), not by the session's user name
	own := cfgS("OwnerSid")
	return pairOpenEnv{
		call:   trayCall,
		open:   openURL,
		show:   showMessage,
		verify: trayBridgeIsOwn,
		facts:  browserFacts{Session: ownSession(), Service: isWindowsService(), OwnerOK: own != "" && strings.EqualFold(own, userSID())},
	}
}

// 2.4.6: the program on the bridge's port is this install's bridge (this user's own process for an install just for
// me; the FinCom Bridge service's process for all users), never another user's program squatting on the port: checked
// before the first start opens FinCom by itself
func trayBridgeIsOwn() bool { return bridgeIsOwnOn(toInt(cfg("Port")), perUserInstall()) }

func bridgeIsOwnOn(port int, perUser bool) bool {
	rows, err := tcpTable()
	if err != nil {
		return false
	}
	pid := listenerPidFrom(rows, port)
	if pid == 0 {
		return false
	}
	if perUser {
		sid, err := processSID(pid)
		return err == nil && strings.EqualFold(sid, userSID())
	}
	return pid == servicePID()
}

// the FinCom Bridge service's process id (0 when not running); a standard user may ask the service manager this
func servicePID() int {
	m, err := windows.OpenSCManager(nil, nil, windows.SC_MANAGER_CONNECT)
	if err != nil {
		return 0
	}
	defer windows.CloseServiceHandle(m)
	s, err := windows.OpenService(m, u16(serviceName), windows.SERVICE_QUERY_STATUS)
	if err != nil {
		return 0
	}
	defer windows.CloseServiceHandle(s)
	var st windows.SERVICE_STATUS_PROCESS
	var need uint32
	if windows.QueryServiceStatusEx(s, windows.SC_STATUS_PROCESS_INFO, (*byte)(unsafe.Pointer(&st)), uint32(unsafe.Sizeof(st)), &need) != nil {
		return 0
	}
	return int(st.ProcessId)
}

// FinCom's address the bridge was installed for (its status says it), else the review site
func trayFinComURL(st M) string {
	if st != nil && str(st["fincomUrl"]) != "" {
		return str(st["fincomUrl"])
	}
	return "https://staging.fincom.live/review/"
}

func (t *tray) setIcon(green bool, tip string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.nid.UFlags = nifIcon | nifTip | nifMessage
	t.nid.HIcon = t.red
	if green {
		t.nid.HIcon = t.green
	}
	t.nid.SzTip = [128]uint16{}
	copyU16(t.nid.SzTip[:], tip)
	pShellNotifyIcon.Call(nimModify, uintptr(unsafe.Pointer(&t.nid)))
}
func (t *tray) balloon(title, text string, warn bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.nid.UFlags = nifInfo
	t.nid.SzInfo, t.nid.SzInfoTitle = [256]uint16{}, [64]uint16{}
	copyU16(t.nid.SzInfo[:], text)
	copyU16(t.nid.SzInfoTitle[:], title)
	t.nid.DwInfoFlags = 1
	if warn {
		t.nid.DwInfoFlags = 2
	}
	pShellNotifyIcon.Call(nimModify, uintptr(unsafe.Pointer(&t.nid)))
}

// the balloon on screen taken away ("Clear notifications"): an empty text with NIF_INFO
func (t *tray) hideBalloon() {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.nid.UFlags = nifInfo
	t.nid.SzInfo, t.nid.SzInfoTitle = [256]uint16{}, [64]uint16{}
	pShellNotifyIcon.Call(nimModify, uintptr(unsafe.Pointer(&t.nid)))
}

// 2.3.5: the gate every balloon goes through, on this Windows user's file of notifications shown and cleared
func (t *tray) openGate() {
	t.gate = newNoticeGate(openNoticeStore(noticeFile(), time.Now), computerName(), time.Now,
		func(title, text string, warn bool) { t.balloon(title, text, warn) }, t.hideBalloon)
}

// the answer to the person's own click in the menu: once per click
func (t *tray) reply(title, text string, warn bool) { t.gate.Reply(title, text, warn) }

// the problems of this look at the bridge, each through the gate
func (t *tray) check(st M) {
	for _, p := range trayProblems(trayFacts{St: st, StartFailed: startFailedText(), Up: time.Since(t.started), TallySeen: t.tallySeen,
		OfficeHours: officeHours(), RestartsBy: restartsBy()}) {
		t.gate.Check(p)
	}
}

func (t *tray) poll() {
	keyTried, ownChecked, verTried, shortcutTried := time.Time{}, time.Time{}, time.Time{}, time.Time{}
	for {
		trayCall("POST", "/tray/idle", M{"idleSec": localIdleSec(), "tallyFront": localFrontIsTally(), "session": ownSession()})
		st := trayCall("GET", "/tray/status", nil)
		t.mu.Lock()
		t.st, t.reachable = st, st != nil
		t.mu.Unlock()
		if st == nil && startFailedText() != "" {
			// 2.3.0: the bridge found no free port (9100..9199) and stopped: its one message, shown once
			msg := startFailedText()
			t.setIcon(false, cutRunes(msg, 127))
			t.check(nil)
		} else if st == nil {
			t.setIcon(false, trayTip(nil))
			t.check(nil)
			// 2.4.7: a bridge of another version (a rollback, or the icon started before an update finished) cannot take
			// this icon's proofs: when the program on disk is that version, the icon starts again from it (a program on the
			// port cannot change the program on disk, so it cannot make the icon restart for nothing)
			if p := pingLocal(toInt(cfg("Port")), 2*time.Second); p != nil && truthy(p["yours"]) && str(p["version"]) != "" && str(p["version"]) != BridgeVersion && time.Since(verTried) > time.Minute {
				verTried = time.Now()
				if exe, err := os.Executable(); err == nil && exeVersionFn(exe) == str(p["version"]) {
					restartTray()
				}
			}
			// switched to main (or installed again): the install's record names other settings, on another port; the icon
			// starts again from them
			if c := installedConfig(); !trayConfigGiven && c != "" && exists(c) && !strings.EqualFold(c, ConfigPath) {
				restartTray()
			}
		} else {
			if str(st["version"]) != BridgeVersion && !truthy(obj(st["update"])["applying"]) {
				restartTray() // the bridge was updated: the icon starts again from the new program
			}
			tally, online, pausedNow := truthy(st["tallyOpen"]), truthy(st["online"]), truthy(st["paused"])
			if tally {
				t.tallySeen = true
			}
			t.setIcon(tally && online && !pausedNow, trayTip(st))
			// down, FinCom refused this computer's id (Fix 2c), offline, Tally not open: trayProblems (notices.go)
			t.check(st)
			// 2.4.6: the first start after the setup: FinCom opens with the code, once per install (pairopen.go)
			// (the port's program checked at most once a minute before the take, so the take never goes to another user's
			// program on the port; and again right before FinCom opens, env.verify, for one that took the port meanwhile)
			if truthy(st["pairOpenReady"]) && time.Since(ownChecked) > time.Minute && t.opening.CompareAndSwap(false, true) {
				ownChecked = time.Now()
				go func(u string) {
					defer t.opening.Store(false)
					if pairOpenAskedHere() && trayBridgeIsOwn() {
						trayFirstOpen(trayPairEnv(), u)
					}
				}(trayFinComURL(st))
			}
			// 2.5.43: this login's Tally lost its port to the shared tally.ini: the "Tally (FinCom)" shortcut on this
			// login's desktop (unless the person removed it), looked at most every 10 minutes
			if truthy(st["tallyLaunch"]) && time.Since(shortcutTried) > 10*time.Minute {
				shortcutTried = time.Now()
				go placeShortcut(false)
			}
			// bridge 1.15.0's computer key, protected for this Windows user: handed to the service, which cannot open it
			if truthy(st["needKey"]) && time.Since(keyTried) > 10*time.Minute {
				keyTried = time.Now()
				handOverKey()
			}
		}
		time.Sleep(5 * time.Second)
	}
}

func handOverKey() {
	for _, f := range []string{"tds-bridge.config.json", "go-bridge.config.json"} {
		c := newOrdered()
		if c.UnmarshalText(readText(Home+`\`+f)) != nil {
			continue
		}
		for _, k := range []string{"CloudKey", "CloudKeyGo"} {
			if v := str(c.Get(k)); strings.HasPrefix(v, "dpapi:") {
				if key := unprotectKey(v); key != "" {
					trayCall("POST", "/tray/cloudkey", M{"key": key})
					return
				}
			}
		}
	}
}

func restartTray() {
	exe, _ := os.Executable()
	if trayMutex != 0 {
		windows.CloseHandle(trayMutex) // free for the new icon, which would otherwise find this one and end
		trayMutex = 0
	}
	c := exec.Command(exe, "tray")
	_ = c.Start()
	tr.mu.Lock()
	pShellNotifyIcon.Call(nimDelete, uintptr(unsafe.Pointer(&tr.nid)))
	tr.mu.Unlock()
	exitDrained(0)
}

func shellOpen(file, params string) {
	var p *uint16
	if params != "" {
		p = u16(params)
	}
	pShellExecute.Call(0, uintptr(unsafe.Pointer(u16("open"))), uintptr(unsafe.Pointer(u16(file))), uintptr(unsafe.Pointer(p)), 0, 1)
}
func msgBox(title, text string, icon uintptr) {
	pMessageBox.Call(0, uintptr(unsafe.Pointer(u16(text))), uintptr(unsafe.Pointer(u16(title))), icon|0x00040000) // MB_TOPMOST
}

// a Yes/No question; true for Yes
func yesNo(title, text string) bool {
	r, _, _ := pMessageBox.Call(0, uintptr(unsafe.Pointer(u16(text))), uintptr(unsafe.Pointer(u16(title))), 0x4|0x20|0x100|0x00040000) // MB_YESNO, MB_ICONQUESTION, MB_DEFBUTTON2, MB_TOPMOST
	return r == 6                                                                                                                      // IDYES
}

// for commands run outside the tray (sendlog): a message box, a web page, the folder with a file selected
func showMessage(title, text string, warn bool) {
	icon := uintptr(mbIconInfo)
	if warn {
		icon = mbIconWarning
	}
	msgBox(title, text, icon)
}
func openURL(u string)      { shellOpen(u, "") }
func showInFolder(f string) { shellOpen("explorer.exe", `/select,"`+f+`"`) }

func (t *tray) statusText() string {
	t.mu.Lock()
	st := t.st
	t.mu.Unlock()
	if st == nil {
		if msg := startFailedText(); strings.Contains(msg, "Another FinCom Bridge already runs") {
			return msg + "." // review M3: a second bridge on the same settings
		} else if msg != "" {
			return msg + ".\n\nEach Windows user's FinCom Bridge takes its own port of 9100-9199. Close a program that holds them, then sign out and in again."
		}
		if perUserInstall() {
			return "FinCom Bridge (installed just for you) is not answering on this computer.\n\n" + restartsBy() + ". If this stays, choose Restart, or see the log."
		}
		return "The FinCom Bridge service is not answering on this computer.\n\nWindows starts it again by itself. If this stays, choose Restart, or see the log."
	}
	var b strings.Builder
	fmt.Fprintf(&b, "FinCom Bridge %s, working for %s\n", str(st["version"]), str(st["owner"]))
	b.WriteString(modeWords(st) + "; FinCom knows this bridge as " + str(st["bridgeId"]) + ".\n")
	switch str(st["runMode"]) {
	case "user":
		b.WriteString("Runs just for you (installed without an administrator): starts when you sign in, runs while you are signed in.\n")
	case "service":
		b.WriteString("Runs as a Windows service for all users: starts with Windows.\n")
	}
	if truthy(st["testMode"]) {
		b.WriteString("TEST MODE beside bridge 1.15.0: reads Tally and sends to FinCom as a shadow; never posts.\n")
	} else if r := str(st["readOnly"]); r != "" {
		b.WriteString(r + "\n")
	}
	b.WriteString("\n")
	// 2.3.1: only the owner's stop from FinCom stops reading (the bridge never stops itself; a request not answered in
	// time is tried again by itself)
	if rs := obj(st["readStopped"]); rs != nil {
		b.WriteString("READING STOPPED From FinCom at " + strings.Replace(str(rs["at"]), "T", " ", 1) + ": " + str(rs["reason"]) + ". Nothing is read from Tally (no background reading, no Update now, no ledger lists); postings still work. It is resumed from FinCom (Resume reading for this computer), not from here.\n")
	}
	if truthy(st["paused"]) {
		b.WriteString("Background reading paused: opening a client in FinCom, the ledger chooser's refresh, the ledger list after a posting and the nightly catch-up do not read Tally. Postings and Update now (with the ledger list) still work.\n")
	}
	fmt.Fprintf(&b, "Reads Tally only when needed: a client opened in FinCom, Update now, a posting, the ledger list (a new ledger posted, or FinCom's ledger chooser), and the nightly catch-up at %s (only when Tally is open and nobody has used FinCom for 15 minutes; KeepDailyAt in the settings).\n", str(st["nightlyAt"]))
	if l := str(st["lastRead"]); l != "" {
		fmt.Fprintf(&b, "Last read from Tally: %s\n", strings.Replace(l, "T", " ", 1))
	}
	fmt.Fprintf(&b, "Requests sent to Tally since the bridge started: %d", toInt(st["tallyRequests"]))
	if l := str(st["tallyLastRequest"]); l != "" {
		fmt.Fprintf(&b, " (the last at %s)", strings.Replace(l, "T", " ", 1))
	}
	b.WriteString("\n")
	if na := str(st["notAnsweringSince"]); na != "" {
		fmt.Fprintf(&b, "Tally: not answering since %s (open; nothing more is asked of it until a posting, Update now or another event)\n", strings.Replace(na, "T", " ", 1))
	} else if str(st["tallyState"]) == "busy" {
		fmt.Fprintf(&b, "Tally: busy since %s (open, answers slowly; asked again quietly) (%s)\n", str(st["busySince"]), strings.Join(strs(st["companies"]), ", "))
	} else if truthy(st["tallyOpen"]) {
		fmt.Fprintf(&b, "Tally: open (%s)\n", strings.Join(strs(st["companies"]), ", "))
	} else {
		b.WriteString("Tally: not open in your Windows session\n")
	}
	switch {
	case !truthy(st["cloudConnected"]):
		b.WriteString("FinCom: this computer is not connected yet (FinCom > Settings > Tally Bridge)\n")
	case truthy(st["online"]):
		fmt.Fprintf(&b, "FinCom: online (last heartbeat %s)\n", str(st["lastBeat"]))
	default:
		fmt.Fprintf(&b, "FinCom: OFFLINE since %s; changes wait on this computer\n", str(st["beatFailed"]))
	}
	w := obj(st["wake"])
	fmt.Fprintf(&b, "Wake-up channel: %s\n", map[bool]string{true: "connected", false: "not connected (the heartbeat carries on)"}[truthy(w["joined"])])
	if l := str(st["posting"]); l != "" {
		b.WriteString("Posting: " + l + "\n")
	}
	if truthy(st["updating"]) {
		b.WriteString("Update from Tally: running now\n")
	}
	if sh := obj(st["shadow"]); truthy(st["testMode"]) && sh != nil {
		fmt.Fprintf(&b, "Shadow check: %d day(s) the same as bridge 1.15.0's, %d different\n", toInt(sh["same"]), toInt(sh["differ"]))
	}
	if u := obj(st["update"]); u != nil && str(u["message"]) != "" {
		b.WriteString("Updates: " + str(u["message"]) + "\n")
	}
	fmt.Fprintf(&b, "\nAddress for FinCom: http://127.0.0.1:%d\nLog: %s", toInt(st["port"]), str(st["log"]))
	return b.String()
}

func (t *tray) menu() {
	t.mu.Lock()
	st := t.st
	t.mu.Unlock()
	m, _, _ := pCreatePopupMenu.Call()
	add := func(id int, text string, flags uintptr) {
		pAppendMenu.Call(m, flags, uintptr(id), uintptr(unsafe.Pointer(u16(text))))
	}
	add(1, trayTip(st), mfGrayed)
	pAppendMenu.Call(m, mfSeparator, 0, 0)
	add(2, "Open FinCom", mfString)
	add(11, "Test connection", mfString)
	add(16, "Measure Tally (for FinCom support)", mfString)
	add(26, "Test reading old days (read-only)", mfString) // ROUND 103 (1d): the owner's check before older entries are switched on
	add(27, fastMeasureMenuText, mfString)                 // next-fast-measure: before FastEntries is switched on (fastmeasure.go)
	// round 21 (2.1.10): the five trial items only while the owner's "Trial tools on this computer" is on in FinCom
	for _, it := range trayTrialItems(st) {
		add(it.id, it.text, mfString)
	}
	// 2.5.43 (opentally1229.go): on a computer several logins share, this login's Tally started on its own port
	if iniSharedFn() || truthy(st["tallyLaunch"]) {
		add(31, "Open Tally (FinCom)", mfString)
		if exists(shortcutPath()) {
			add(32, "Remove the Tally (FinCom) shortcut from the desktop", mfString)
		}
	}
	add(5, "Show log", mfString)
	switch {
	case st != nil && truthy(st["testMode"]) && truthy(st["switching"]):
		add(13, "Switching to the main bridge...", mfGrayed)
	case st != nil && truthy(st["testMode"]):
		add(12, "Switch to main bridge...", mfString)
	case st != nil:
		add(13, "Main bridge: reading and posting", mfGrayed)
	}
	pAppendMenu.Call(m, mfSeparator, 0, 0)
	add(10, "Status...", mfString)
	add(7, "Connect FinCom on this computer...", mfString)
	if rs := obj(st["readStopped"]); st != nil && rs != nil {
		// a stop made from FinCom is lifted in FinCom only (2.3.1: the only stop there is; never a manual resume here)
		add(17, "Reading stopped from FinCom (resume it in FinCom)", mfGrayed)
	}
	if st != nil && truthy(st["paused"]) {
		add(3, "Resume background reading", mfString)
	} else {
		add(3, "Pause background reading", mfString)
	}
	if st != nil {
		add(15, "Nightly catch-up at "+str(st["nightlyAt"]), mfGrayed)
	}
	add(4, "Restart", mfString)
	add(6, "Check for updates", mfString)
	add(23, "Roll back to the previous version", mfString) // 2.2.0: always shown; asks yes/no first
	if st != nil && truthy(st["testMode"]) {
		add(8, "Compare with bridge 1.15.0", mfString)
	}
	add(29, "Disconnect a browser...", mfString) // 2.5.16: one paired browser's key removed (browserkeys.go)
	add(28, "Confirm the FVU...", mfString)      // 2.5.16: the FVU set on this computer, its fingerprint recorded (fvu.go)
	add(14, "Send install log to FinCom", mfString)
	if _, ok := supportWhatsAppURL(); ok {
		add(30, "Get help on WhatsApp", mfString) // 2.5.41 (tray_text.go)
	}
	add(25, "Clear notifications", mfString) // 2.3.5: every current one cleared, never shown again for the same problem
	pAppendMenu.Call(m, mfSeparator, 0, 0)
	add(9, trayHideWords(str(st["runMode"])), mfString) // 2.5.19 (R1): true for the way the bridge runs (trayquit2519.go)
	var pt struct{ x, y int32 }
	pGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	pSetForegroundWindow.Call(t.hwnd)
	id, _, _ := pTrackPopupMenu.Call(m, tpmRightBtn|tpmReturnCmd, uintptr(pt.x), uintptr(pt.y), 0, t.hwnd, 0)
	pPostMessage.Call(t.hwnd, wmNull, 0, 0)
	pDestroyMenu.Call(m)
	go t.command(int(id), st)
}

func (t *tray) command(id int, st M) {
	switch id {
	case 2:
		u := "https://staging.fincom.live/review/"
		if st != nil && str(st["fincomUrl"]) != "" {
			u = str(st["fincomUrl"])
		}
		shellOpen(u, "")
	case 10:
		msgBox("FinCom Bridge", t.statusText(), mbIconInfo)
	case 31:
		_ = placeShortcut(false) // (review L10: not again once the person removed it)
		t.reply("Tally (FinCom)", "Opening your Tally on your own port; it connects to FinCom on its own.", false)
		if ok, words := openTallyFinCom(""); words != "" {
			msgBox("Tally (FinCom)", words, map[bool]uintptr{true: mbIconInfo, false: mbIconWarning}[ok])
		}
	case 32:
		if why := removeShortcut(); why != "" {
			msgBox("Tally (FinCom)", "The shortcut could not be removed: "+why, mbIconWarning)
		} else {
			msgBox("Tally (FinCom)", "The Tally (FinCom) shortcut was removed from your desktop. FinCom Bridge does not put it back by itself; Open Tally (FinCom) in this menu still works.", mbIconInfo)
		}
	case 30:
		if u, ok := supportWhatsAppURL(); ok {
			openURL(u)
		}
	case 29:
		title := "FinCom Bridge - Disconnect a browser"
		r := trayCall("GET", "/tray/browsers", nil)
		if r == nil {
			msgBox(title, "The bridge is not answering, so nothing was changed.", mbIconWarning)
			return
		}
		list := arr(r["browsers"])
		if len(list) == 0 {
			msgBox(title, "No browser is connected to FinCom Bridge on this computer.", mbIconInfo)
			return
		}
		for _, x := range list {
			b := obj(x)
			when := ""
			if at := str(b["at"]); at != "" {
				when = "\nConnected: " + strings.Replace(at, "T", " ", 1)
			}
			if u := str(b["used"]); u != "" {
				when += "\nLast used: " + strings.Replace(u, "T", " ", 1)
			}
			if !yesNo(title, "Disconnect "+str(b["name"])+"?"+when+"\n\nThat browser stops reaching this bridge until it connects again (Connect FinCom on this computer...). Other browsers stay connected. Nothing in Tally or in FinCom is changed.\n\nNo: the next browser, if any.") {
				continue
			}
			if p := trayCall("POST", "/tray/browsers", M{"remove": str(b["id"])}); p == nil || p["ok"] != true {
				msgBox(title, "It could not be disconnected; nothing was changed.", mbIconWarning)
				return
			}
			t.reply("FinCom Bridge", str(b["name"])+" is disconnected from this computer.", false)
		}
	case 28:
		// 2.5.42: FVU 1.2 (Forms 138, 140, 143, 144: tax year 2026-27 on) and the older FVU (FY up to 2025-26), each
		// confirmed on its own; one that is not installed is only mentioned when neither is
		title := "FinCom Bridge - Confirm the FVU"
		r := trayCall("GET", "/tray/fvu", nil)
		if r == nil {
			msgBox(title, "The bridge is not answering.", mbIconWarning)
			return
		}
		var said, missing []string
		for _, f := range []struct {
			look   M
			regime string
			years  string
		}{{obj(r["v12"]), "12", "Forms 138, 140, 143 and 144, tax year 2026-27 on"}, {r, "", "24Q, 26Q, 27Q and 27EQ, up to FY 2025-26"}} {
			name := or(str(f.look["label"]), "FVU") + " (" + f.years + ")"
			switch {
			case f.look["ok"] != true:
				missing = append(missing, name+": "+str(f.look["error"]))
			case truthy(f.look["confirmed"]):
				said = append(said, name+" is already used:\n"+str(f.look["path"]))
			default:
				was := ""
				if truthy(f.look["pinned"]) {
					was = "\n\nThis file has changed since you last said Yes. That is normal after you install a new FVU version. If you did not, choose No and tell FinCom support."
				}
				if !yesNo(title, "Is this the "+name+" (Protean's file checking program) that you installed?\n\n"+str(f.look["path"])+"\n\nYes: FinCom's Check with FVU may use it on this computer. If the file changes later, FinCom Bridge asks you again."+was+"\n\n(Its fingerprint, for FinCom support: "+str(f.look["sha256"])+")") {
					continue
				}
				p := trayCall("POST", "/tray/fvu", M{"sha256": str(f.look["sha256"]), "regime": f.regime})
				if p == nil || p["ok"] != true {
					msgBox(title, or(str(p["error"]), "The bridge is not answering."), mbIconWarning)
					return
				}
				said = append(said, "Done: Check with FVU in FinCom now uses this "+name+".")
			}
		}
		switch {
		case len(said) > 0:
			t.reply("FinCom Bridge", strings.Join(said, "\n\n"), false)
		default:
			msgBox(title, strings.Join(missing, "\n\n"), mbIconWarning)
		}
	case 7:
		// 2.4.6: FinCom opens with the code filled in (#pair=), only FinCom's own sites (pairopen.go)
		trayConnectNow(trayPairEnv(), trayFinComURL(st))
	case 3:
		on := !(st != nil && truthy(st["paused"]))
		trayCall("POST", "/tray/pause", M{"on": on})
		if on {
			t.reply("Background reading paused", "Opening a client in FinCom and the nightly catch-up do not read Tally until you choose Resume. Postings and Update now still work.", false)
		} else {
			t.reply("FinCom Bridge", "Background reading resumed.", false)
		}
	case 17:
		r := trayCall("POST", "/tray/resume-reading", M{})
		if r == nil {
			msgBox("FinCom Bridge", "The bridge is not answering, so reading could not be resumed.", mbIconWarning)
			return
		}
		if truthy(r["byFinCom"]) {
			msgBox("FinCom Bridge", "Reading was stopped from FinCom: resume it in FinCom (Resume reading for this computer).", mbIconInfo)
			return
		}
		t.reply("FinCom Bridge", "Reading from Tally resumed.", false)
	case 4:
		if trayCall("POST", "/tray/restart", M{}) == nil {
			if perUserInstall() {
				// the supervisor gone too (ended in the Task Manager): started again here, as at sign-in
				exe, _ := os.Executable()
				_ = exec.Command(exe, "user").Start()
				t.reply("FinCom Bridge", "Starting the bridge; it is back in a few seconds.", false)
				return
			}
			msgBox("FinCom Bridge", "The bridge is not answering. Windows starts it again by itself within a minute; if not, restart the computer.", mbIconWarning)
			return
		}
		t.reply("FinCom Bridge", "Starting again; it is back in a few seconds.", false)
	case 5:
		f := ""
		if st != nil {
			f = str(st["log"])
		}
		if f == "" {
			loadConfigRO()
			f = logFile()
		}
		shellOpen("notepad.exe", `"`+f+`"`)
	case 6:
		t.reply("FinCom Bridge", "Checking for updates...", false)
		r := trayCall("POST", "/tray/update", M{})
		if r == nil {
			t.reply("FinCom Bridge", "The bridge is not answering.", true)
			return
		}
		t.reply("FinCom Bridge updates", str(r["message"]), false)
	case 8:
		exe, _ := os.Executable()
		shellOpen("cmd.exe", `/k ""`+exe+`" compare"`)
	case 11:
		t.reply("FinCom Bridge", "Testing the connection: the bridge, Tally and FinCom (up to half a minute)...", false)
		loadConfigRO()
		port := toInt(cfg("Port"))
		ping := pingLocal(port, 10*time.Second)
		var chk M
		if ping != nil {
			chk = trayCall("POST", "/tray/check", M{})
		}
		rep := connectionReport(port, ping, chk)
		icon := uintptr(mbIconInfo)
		if strings.Contains(rep, "NOT ") || strings.Contains(rep, "not checked") || strings.Contains(rep, "refused") || strings.Contains(rep, "not connected") {
			icon = mbIconWarning
		}
		msgBox("FinCom Bridge - Test connection", rep, icon)
	case 16:
		// one request at a time through the bridge's queue; the report opens when it is done
		r := trayCall("POST", "/tray/measure", M{})
		if r == nil || r["ok"] == false {
			why := "The bridge is not answering."
			if r != nil {
				why = str(r["error"])
			}
			msgBox("FinCom Bridge - Measure Tally", why, mbIconWarning)
			return
		}
		t.reply("FinCom Bridge", "Measuring "+str(r["company"])+" for FinCom support: one request at a time, a few minutes. The report opens when it is done.", false)
		for i := 0; i < 900; i++ {
			time.Sleep(2 * time.Second)
			s := trayCall("GET", "/tray/measure", nil)
			if s == nil {
				continue
			}
			if str(s["state"]) == "done" {
				openFile(str(s["file"]))
				return
			}
			if str(s["state"]) == "failed" {
				msgBox("FinCom Bridge - Measure Tally", "Not measured: "+str(s["error"]), mbIconWarning)
				return
			}
		}
	case 26:
		// ROUND 103 (1d): three days' lists of a past month, one at a time, read only (oldtest.go); the smallest company
		// open is suggested first, the person says yes to one
		title := "FinCom Bridge - Test reading old days"
		pv := trayCall("POST", "/tray/oldtest", M{"preview": true})
		if pv == nil {
			msgBox(title, "The bridge is not answering.", mbIconWarning)
			return
		}
		if pv["ok"] != true {
			msgBox(title, str(pv["error"]), mbIconWarning)
			return
		}
		days := toStrings(pv["days"])
		company := ""
		for i, x := range arr(pv["companies"]) {
			if i >= 5 {
				break
			}
			c := obj(x)
			size := ""
			if i == 0 {
				size = " (it looks the smallest open)"
			}
			if yesNo(title, "Test reading old days on "+str(c["company"])+size+"?\n\nRead only: FinCom Bridge asks Tally for the list of entries of three days ("+strings.Join(days, ", ")+"), one at a time, and stops at once if Tally takes longer than 2 seconds. Nothing is changed, kept or posted.\n\nNo: suggest the next company.") {
				company = str(c["company"])
				break
			}
		}
		if company == "" {
			return
		}
		r := trayCall("POST", "/tray/oldtest", M{"company": company})
		if r == nil || r["ok"] != true {
			msgBox(title, or(str(r["error"]), "The bridge is not answering."), mbIconWarning)
			return
		}
		var s M
		for i := 0; i < 150; i++ {
			time.Sleep(2 * time.Second)
			s = trayCall("GET", "/tray/oldtest", nil)
			if s != nil && str(s["state"]) != "running" {
				break
			}
		}
		if s == nil || str(s["state"]) == "running" {
			msgBox(title, "The test is still running; its lines are in Show log when it ends.", mbIconWarning)
			return
		}
		if str(s["state"]) == "failed" {
			msgBox(title, "Not tested: "+str(s["error"]), mbIconWarning)
			return
		}
		msgBox(title, company+"\n\nOld-days test: "+str(s["line"])+"\n\nFinCom shows this on its Tally page. Nothing was changed, kept or posted.", mbIconInfo)
	case 27:
		// next-fast-measure: the fast read's two requests timed on the company open in Tally, alone (fastmeasure.go); read
		// only. The bridge names the company and gives the yes/no's words; it starts only with the confirm sent after it
		title := "FinCom Bridge - Measure the fast read"
		pv := trayCall("POST", "/tray/fastmeasure", M{"preview": true})
		if pv == nil || pv["ok"] != true {
			why := "The bridge is not answering."
			if pv != nil {
				why = str(pv["error"])
			}
			msgBox(title, why, mbIconWarning)
			return
		}
		company := str(pv["company"])
		if !yesNo(title, str(pv["confirm"])) {
			return
		}
		r := trayCall("POST", "/tray/fastmeasure", M{"company": company, "confirm": true})
		if r == nil || r["ok"] != true {
			why := "The bridge is not answering."
			if r != nil {
				why = str(r["error"])
			}
			msgBox(title, why, mbIconWarning)
			return
		}
		t.reply("FinCom Bridge", fastMeasureRunningText(company), false)
		var s M
		for i := 0; i < 900; i++ {
			time.Sleep(2 * time.Second)
			s = trayCall("GET", "/tray/fastmeasure", nil)
			if s != nil && str(s["state"]) != "running" {
				break
			}
		}
		if s == nil || str(s["state"]) == "running" {
			msgBox(title, "The measurement is still running; its result is in Show log when it ends.", mbIconWarning)
			return
		}
		sent := "FinCom has the result."
		if s["sent"] != true {
			sent = "FinCom did not take the result; it is in Show log: send the log's last lines to FinCom."
		}
		icon := uintptr(mbIconInfo)
		if s["pass"] != true {
			icon = mbIconWarning
		}
		msgBox(title, company+"\n\n"+str(s["line"])+"\n\n"+sent+" Nothing was changed in Tally.", icon)
	case 18:
		// round 13: three requests for one day, one after the other (up to 60 s each, plus the wait for Tally behind a
		// copier or posting request); 13b: started in the bridge and polled, as Measure Tally is
		// round 19 (review finding 13): a yes/no naming the company first (it may be real books)
		pv := trayCall("POST", "/tray/readtest", M{"preview": true})
		if pv == nil {
			msgBox("FinCom Bridge - Test reading from Tally", "The bridge is not answering.", mbIconWarning)
			return
		}
		if pv["ok"] != true {
			msgBox("FinCom Bridge - Test reading from Tally", str(pv["error"]), mbIconWarning)
			return
		}
		if !yesNo("FinCom Bridge - Test reading from Tally", "Test reading from Tally on the company "+str(pv["company"])+"?\n\nThe test asks Tally for one day's entries in four date forms, a few small requests, one at a time (up to a few minutes). It changes nothing in Tally or in FinCom.") {
			return
		}
		r := trayCall("POST", "/tray/readtest", M{"company": str(pv["company"])})
		if r == nil {
			msgBox("FinCom Bridge - Test reading from Tally", "The bridge is not answering.", mbIconWarning)
			return
		}
		if r["ok"] != true {
			msgBox("FinCom Bridge - Test reading from Tally", str(r["error"]), mbIconWarning)
			return
		}
		t.reply("FinCom Bridge", "Testing reading from Tally: "+str(r["company"])+", "+str(r["day"])+": three requests, one at a time, up to a few minutes. The result opens when it is done.", false)
		var s M
		for i := 0; i < 450; i++ {
			time.Sleep(2 * time.Second)
			s = trayCall("GET", "/tray/readtest", nil)
			if s == nil {
				continue
			}
			if str(s["state"]) == "done" {
				break
			}
			if str(s["state"]) == "failed" {
				msgBox("FinCom Bridge - Test reading from Tally", "Not tested: "+str(s["error"]), mbIconWarning)
				return
			}
		}
		if s == nil || str(s["state"]) != "done" {
			msgBox("FinCom Bridge - Test reading from Tally", "The test is still running after 15 minutes; its lines are in Show log when it ends.", mbIconWarning)
			return
		}
		r = s
		var lines []string
		for _, x := range arr(r["results"]) {
			m := obj(x)
			if e := str(m["error"]); e != "" {
				lines = append(lines, str(m["label"])+": not answered: "+e)
				continue
			}
			lines = append(lines, fmt.Sprintf("%s: %d vouchers, %d bytes, %.1f s", str(m["label"]), toInt(m["vouchers"]), toInt(m["bytes"]), num(m["seconds"])))
		}
		// round 18: which date form answered the anchor day with exactly its entries (nothing is changed by the test)
		lines = append(lines, "", "Dates on this Tally: "+str(r["passed"])+" (the form that answered "+str(r["day"])+" with exactly its entries; nothing was changed)")
		lines = append(lines, "", "The full lines, with the answer heads, are in Show log. Send that log to FinCom.")
		msgBox("FinCom Bridge - Test reading from Tally", str(r["company"])+", "+str(r["day"])+"\n\n"+strings.Join(lines, "\n"), mbIconInfo)
	case 24:
		// 2.2.2 (the owner's request; NWS144 cannot run PowerShell): the forms of the fetch check (2.3.4: B, D, E and F; A and C removed) for one voucher, one
		// at a time (fetchtest.go). It asks the voucher's type, number and date, then a yes/no naming the company
		title := "FinCom Bridge - Test fetching an entry"
		pv := trayCall("POST", "/tray/fetchtest", M{"preview": true})
		if pv == nil || pv["ok"] != true {
			why := "The bridge is not answering."
			if pv != nil {
				why = str(pv["error"])
			}
			msgBox(title, why, mbIconWarning)
			return
		}
		company := str(pv["company"])
		typ, ok := inputBox(title, "Voucher type (as Tally shows it), in "+company+":", "Receipt")
		if !ok {
			return
		}
		no, ok := inputBox(title, "Voucher number:", "212")
		if !ok {
			return
		}
		date, ok := inputBox(title, "Voucher date (as 05-Oct-2026):", "05-Oct-2026")
		if !ok {
			return
		}
		if !yesNo(title, "Test fetching "+typ+" "+no+" of "+date+" from the company "+company+"?\n\nSix small requests for this one voucher, one at a time (each up to 25 s). It changes nothing in Tally or in FinCom.") {
			return
		}
		r := trayCall("POST", "/tray/fetchtest", M{"company": company, "type": typ, "number": no, "date": date})
		if r == nil || r["ok"] != true {
			why := "The bridge is not answering."
			if r != nil {
				why = str(r["error"])
			}
			msgBox(title, why, mbIconWarning)
			return
		}
		t.reply("FinCom Bridge", "Test fetching an entry: "+company+", "+typ+" "+no+": four requests, one at a time. The result opens when it is done.", false)
		for i := 0; i < 450; i++ {
			time.Sleep(2 * time.Second)
			s := trayCall("GET", "/tray/fetchtest", nil)
			if s == nil {
				continue
			}
			switch str(s["state"]) {
			case "needMaster":
				// none of A, B, F found it: the person may type its MasterID; Cancel skips C, D and E
				for {
					mid, ok := inputBox(title, str(s["question"]), "")
					if !ok || strings.TrimSpace(mid) == "" {
						trayCall("POST", "/tray/fetchtest", M{"skip": true})
						break
					}
					a := trayCall("POST", "/tray/fetchtest", M{"masterId": strings.TrimSpace(mid)})
					if a == nil || a["ok"] == true {
						break
					}
					msgBox(title, str(a["error"]), mbIconWarning)
				}
			case "failed":
				msgBox(title, "Not tested: "+str(s["error"]), mbIconWarning)
				return
			case "done":
				msgBox(title, company+", "+typ+" "+no+", "+date+"\n\n"+str(s["summary"])+"\n\nThe full lines, with the answer heads, are in Show log. Send that log to FinCom.", mbIconInfo)
				return
			}
		}
		msgBox(title, "The test is still running after 15 minutes; its lines are in Show log when it ends.", mbIconWarning)
	case 19, 20:
		// round 18: the recorder trial (recorder.go); a person's choice in the tray only
		title, path := "FinCom Bridge - Recorder trial", "/tray/recorder-note"
		var r M
		if id == 20 {
			// round 22 (the 2.1.10 reviews' Medium 3 / S3): a yes/no first, in the bridge's words: the companies whose
			// recorder lines would be sent and what a line holds; sent only on Yes
			pv := trayCall("POST", "/tray/recorder-send", M{"preview": true})
			if pv == nil || pv["ok"] != true {
				why := "The bridge is not answering."
				if pv != nil {
					why = str(pv["error"])
				}
				msgBox(title, why, mbIconWarning)
				return
			}
			if !yesNo(title, str(pv["confirm"])) {
				return
			}
			r = trayCall("POST", "/tray/recorder-send", M{"confirm": true})
		} else {
			r = trayCall("POST", path, M{})
		}
		switch {
		case r == nil:
			msgBox(title, "The bridge is not answering.", mbIconWarning)
		case r["ok"] != true:
			msgBox(title, str(r["error"]), mbIconWarning)
		case id == 19:
			msgBox(title, "Noted in "+str(r["file"])+":\n\n"+strings.Join(strs(r["lines"]), "\n"), mbIconInfo)
		default:
			msgBox(title, fmt.Sprintf("Sent to FinCom support: %d lines in %d files (reference %s).", toInt(r["lines"]), toInt(r["files"]), or(str(r["ref"]), "-")), mbIconInfo)
		}
	case 21:
		// round 19: the open company's holding file held (share mode 0) for 30 s: save a voucher in it meanwhile (round
		// 21: any company, the one open in Tally; the bridge names it)
		title := "FinCom Bridge - Recorder trial"
		r := trayCall("POST", "/tray/recorder-lock", M{})
		switch {
		case r == nil:
			msgBox(title, "The bridge is not answering.", mbIconWarning)
		case r["ok"] != true:
			msgBox(title, str(r["error"]), mbIconWarning)
		default:
			msgBox(title, "The holding file "+str(r["file"])+" is locked for 30 seconds from now.\n\nSave one voucher (narration starting TRIAL) in the company open in Tally now and note whether the save waited, whether a message appeared. After the 30 seconds, choose Recorder trial: send results.", mbIconInfo)
		}
	case 22:
		// round 19: the time saving: 100 journals posted one per request, timed (round 21: on the company open in Tally,
		// named in the yes/no; narration and ledgers marked TRIAL)
		title := "FinCom Bridge - Recorder trial: time saving"
		pv := trayCall("POST", "/tray/recorder-bench", M{"preview": true})
		if pv == nil || pv["ok"] != true {
			why := "The bridge is not answering."
			if pv != nil {
				why = str(pv["error"])
			}
			msgBox(title, why, mbIconWarning)
			return
		}
		company := str(pv["company"])
		if !yesNo(title, str(pv["confirm"])+"\n\n(50 journals of 2 lines and 50 of 50 lines, narration \"TRIAL FinCom bench <n>\", on the ledgers TRIAL Bench Dr and TRIAL Bench Cr; each save is timed.)") {
			return
		}
		r := trayCall("POST", "/tray/recorder-bench", M{"company": company, "confirm": true}) // round 22: the bridge starts only with it
		if r == nil || r["ok"] != true {
			why := "The bridge is not answering."
			if r != nil {
				why = str(r["error"])
			}
			msgBox(title, why, mbIconWarning)
			return
		}
		t.reply("FinCom Bridge", "Time saving on "+company+": 100 TRIAL journals, one at a time. The result opens when it is done.", false)
		for i := 0; i < 900; i++ {
			time.Sleep(2 * time.Second)
			s := trayCall("GET", "/tray/recorder-bench", nil)
			if s == nil {
				continue
			}
			if str(s["state"]) == "done" {
				msgBox(title, company+", per save (milliseconds):\n\n"+strings.Join(strs(s["lines"]), "\n")+"\n\nThe same lines are in Show log.", mbIconInfo)
				return
			}
			if str(s["state"]) == "failed" {
				msgBox(title, "Stopped: "+str(s["error"]), mbIconWarning)
				return
			}
		}
	case 12:
		if !yesNo("FinCom Bridge", "Make FinCom Bridge "+BridgeVersion+" the main bridge on this computer? Bridge 1.15.0 is stopped and no longer starts; FinCom Bridge then reads and posts. Its pairing, settings and copy are kept.") {
			return
		}
		r := trayCall("POST", "/tray/makemain", M{})
		switch {
		case r == nil:
			msgBox("FinCom Bridge", "The bridge is not answering, so it could not be made the main bridge. Choose Restart, then try again.", mbIconWarning)
		case r["ok"] != true:
			msgBox("FinCom Bridge", str(r["error"]), mbIconWarning)
		default:
			t.reply("FinCom Bridge", "Becoming the main bridge: bridge 1.15.0 is stopped and FinCom Bridge starts again on its own. The icon is back in about a minute.", false)
		}
	case 23:
		// 2.2.0: the kept previous program put back (update.go rollBackBridge); the question names the version
		title := "FinCom Bridge - Roll back"
		pv := trayCall("POST", "/tray/rollback", M{"preview": true})
		if pv == nil || pv["ok"] != true {
			why := "The bridge is not answering."
			if pv != nil {
				why = str(pv["error"])
			}
			msgBox(title, why, mbIconWarning)
			return
		}
		if !yesNo(title, str(pv["confirm"])) {
			return
		}
		if r := trayCall("POST", "/tray/rollback", M{"confirm": true}); r == nil || r["ok"] != true {
			why := "The bridge is not answering."
			if r != nil {
				why = str(r["error"])
			}
			msgBox(title, why, mbIconWarning)
			return
		}
		t.reply("FinCom Bridge", "Rolling back to "+or(str(pv["version"]), "the previous version")+"; the bridge is back in a few seconds.", false)
	case 14:
		// sendlog shows its own message (sent, with the reference; or what to do)
		exe, _ := os.Executable()
		c := exec.Command(exe, "sendlog")
		hideWindow(c)
		if err := c.Start(); err != nil {
			msgBox("FinCom Bridge", "The install log could not be sent: "+err.Error(), mbIconWarning)
		}
	case 25:
		msgBox("FinCom Bridge - Clear notifications", clearedWords(t.gate.ClearAll()), mbIconInfo)
	case 9:
		trayCall("POST", "/tray/quit", M{"session": ownSession()})
		if trayQuitEv != 0 {
			_ = windows.SetEvent(trayQuitEv) // the supervisor does not bring the icon back until the next start
		}
		t.mu.Lock()
		pShellNotifyIcon.Call(nimDelete, uintptr(unsafe.Pointer(&t.nid)))
		t.mu.Unlock()
		pPostQuitMessage.Call(0)
		exitDrained(0)
	}
}

func wndProc(hwnd, msg, wp, lp uintptr) uintptr {
	switch {
	case msg == wmTray:
		switch lp & 0xffff {
		case wmRButtonUp:
			tr.menu()
		case wmLButtonDbl:
			go msgBox("FinCom Bridge", tr.statusText(), mbIconInfo)
		case ninBalloonTimeout, ninBalloonUserClick:
			// closed with X or clicked: the gate records the problem shown as dismissed (2.3.5); off this thread, so
			// the window never waits on the gate while it shows a balloon
			if g := tr.gate; g != nil {
				go g.BalloonEvent(lp & 0xffff)
			}
		}
		return 0
	case msg == wmShowStatus:
		go msgBox("FinCom Bridge", tr.statusText(), mbIconInfo)
		return 0
	case taskbarCreated != 0 && msg == taskbarCreated:
		tr.mu.Lock()
		tr.nid.UFlags = nifIcon | nifTip | nifMessage
		pShellNotifyIcon.Call(nimAdd, uintptr(unsafe.Pointer(&tr.nid)))
		tr.mu.Unlock()
		return 0
	case msg == wmDestroy:
		pPostQuitMessage.Call(0)
		return 0
	}
	r, _, _ := pDefWindowProc.Call(hwnd, msg, wp, lp)
	return r
}

var (
	trayMutex       windows.Handle
	trayQuitEv      windows.Handle // installed just for one user: Quit tells the supervisor so
	trayConfigGiven bool           // started with --config (by the per-user supervisor): it names the settings
)

// Always visible next to the clock: Windows 11 hides new tray icons behind the ^ arrow. Its setting for each icon is
// HKCU\Control Panel\NotifyIconSettings\<id> (ExecutablePath, IsPromoted); the key appears once the icon was added, so
// it is looked for a few times. Best effort, said once in the log. Windows 10 keeps it in one binary value (TrayNotify)
// that cannot be changed safely: left alone there; the setup's last page says where the icon is.
func keepPromoted() {
	exe, _ := os.Executable()
	for _, wait := range []time.Duration{3 * time.Second, 15 * time.Second, time.Minute, 5 * time.Minute} {
		time.Sleep(wait)
		k, err := registry.OpenKey(registry.CURRENT_USER, `Control Panel\NotifyIconSettings`, registry.ENUMERATE_SUB_KEYS)
		if err != nil {
			return // not Windows 11
		}
		names, _ := k.ReadSubKeyNames(0)
		k.Close()
		for _, n := range names {
			sk, err := registry.OpenKey(registry.CURRENT_USER, `Control Panel\NotifyIconSettings\`+n, registry.QUERY_VALUE|registry.SET_VALUE)
			if err != nil {
				continue
			}
			p, _, _ := sk.GetStringValue("ExecutablePath")
			if sameProgramPath(p, exe, os.Getenv) {
				v, _, err := sk.GetIntegerValue("IsPromoted")
				if err != nil || v != 1 {
					if err := sk.SetDWordValue("IsPromoted", 1); err == nil {
						writeLog("Tray icon: set to show next to the clock always (Windows 11)")
					} else {
						writeLog("Tray icon: Windows 11 did not let it show always next to the clock: " + err.Error())
					}
				}
				sk.Close()
				return
			}
			sk.Close()
		}
	}
}

func runTray(args []string) int {
	runtime.LockOSThread()
	trayConfigGiven = flagValue(args, "config") != ""
	setPaths(flagValue(args, "config"), flagValue(args, "home"))
	loadConfigRO()
	if d := userInstallDir(); d != "" && !perUserInstall() {
		logFileOverride = filepath.Join(d, "tray.log") // 2.5.16: never the service's own log (servicestate.go)
	}
	if o := cfgS("Owner"); o != "" && !sameUser(o, currentUser()) {
		return 0 // the bridge works for another Windows user of this computer
	}
	// one icon per session: a second start (the Start menu, the desktop) shows the status of the first; the
	// supervisor's own checks (--quiet) show nothing
	var err error
	if trayMutex, err = windows.CreateMutex(nil, false, u16(`Local\FinComBridgeTray`)); err == windows.ERROR_ALREADY_EXISTS {
		if contains(args, "--quiet") {
			return 0
		}
		if h, _, _ := pFindWindow.Call(uintptr(unsafe.Pointer(u16(trayClass))), 0); h != 0 {
			pPostMessage.Call(h, wmShowStatus, 0, 0)
		}
		return 0
	}
	if perUserInstall() {
		trayQuitEv = userEvent("TrayQuit")
		_ = windows.ResetEvent(trayQuitEv) // started (again) by hand: the icon is wanted
		// the setup or the uninstaller stops this user's bridge: the icon goes too, so the program can be replaced
		go func() {
			<-whenSet(userEvent("Stop"))
			tr.mu.Lock()
			pShellNotifyIcon.Call(nimDelete, uintptr(unsafe.Pointer(&tr.nid)))
			tr.mu.Unlock()
			exitDrained(0)
		}()
	}
	hinst, _, _ := windows.NewLazySystemDLL("kernel32.dll").NewProc("GetModuleHandleW").Call(0)
	wc := wndClassEx{cbSize: uint32(unsafe.Sizeof(wndClassEx{})), lpfnWndProc: windows.NewCallback(wndProc), hInstance: hinst, lpszClassName: u16(trayClass)}
	pRegisterClassEx.Call(uintptr(unsafe.Pointer(&wc)))
	hwnd, _, _ := pCreateWindowEx.Call(0, uintptr(unsafe.Pointer(u16(trayClass))), uintptr(unsafe.Pointer(u16("FinCom Bridge"))), 0, 0, 0, 0, 0, 0, 0, hinst, 0)
	taskbarCreated, _, _ = pRegisterWindowMessage.Call(uintptr(unsafe.Pointer(u16("TaskbarCreated"))))
	tr.hwnd, tr.green, tr.red = hwnd, iconFrom(icoGreen), iconFrom(icoRed)
	tr.openGate()
	tr.nid = notifyIconData{HWnd: hwnd, UID: 1, UFlags: nifIcon | nifTip | nifMessage, UCallbackMessage: wmTray, HIcon: tr.red}
	tr.nid.CbSize = uint32(unsafe.Sizeof(tr.nid))
	copyU16(tr.nid.SzTip[:], "FinCom Bridge: starting")
	pShellNotifyIcon.Call(nimAdd, uintptr(unsafe.Pointer(&tr.nid)))
	go tr.poll()
	go keepPromoted()
	var m msgT
	for {
		r, _, _ := pGetMessage.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 {
			break
		}
		pTranslateMessage.Call(uintptr(unsafe.Pointer(&m)))
		pDispatchMessage.Call(uintptr(unsafe.Pointer(&m)))
	}
	pShellNotifyIcon.Call(nimDelete, uintptr(unsafe.Pointer(&tr.nid)))
	return 0
}

// who starts the bridge again when it stops, for the icon's messages
func restartsBy() string {
	if perUserInstall() {
		return "FinCom Bridge starts it again by itself while you are signed in"
	}
	return "Windows starts it again by itself"
}

func currentUser() string {
	return wtsString(uint32(ownSession()), wtsUserName)
}
