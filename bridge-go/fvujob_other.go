//go:build !windows

package main

import "os"

// fvuJob: on Windows java is put in a job that ends it when the bridge ends (fvujob_windows.go); elsewhere nothing
func fvuJob(*os.Process) func() { return func() {} }
