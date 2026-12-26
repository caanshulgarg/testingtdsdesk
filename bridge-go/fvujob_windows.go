//go:build windows

package main

import (
	"os"
	"unsafe"

	"golang.org/x/sys/windows"
)

// fvuJob puts the FVU's java in a job object that kills it when the job's last handle closes: when the run ends (the
// returned func) or when the bridge itself ends mid-run (Windows closes the bridge's handles), so no java is left
// running. A job that cannot be made is logged and the run goes on (its own time limit still stops java)
func fvuJob(p *os.Process) func() {
	job, err := windows.CreateJobObject(nil, nil)
	if err != nil {
		writeLog("FVU: no job object for java: " + err.Error())
		return func() {}
	}
	info := windows.JOBOBJECT_EXTENDED_LIMIT_INFORMATION{}
	info.BasicLimitInformation.LimitFlags = windows.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
	if _, err = windows.SetInformationJobObject(job, windows.JobObjectExtendedLimitInformation, uintptr(unsafe.Pointer(&info)), uint32(unsafe.Sizeof(info))); err == nil {
		var h windows.Handle
		if h, err = windows.OpenProcess(windows.PROCESS_SET_QUOTA|windows.PROCESS_TERMINATE, false, uint32(p.Pid)); err == nil {
			err = windows.AssignProcessToJobObject(job, h)
			windows.CloseHandle(h)
		}
	}
	if err != nil {
		writeLog("FVU: java not put in a job object: " + err.Error())
	}
	return func() { windows.CloseHandle(job) }
}
