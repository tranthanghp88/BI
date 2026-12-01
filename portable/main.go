package main

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	_ "embed"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"syscall"
	"time"
	"unsafe"

	webview "github.com/jchv/go-webview2"
)

//go:embed payload.zip
var payload []byte

func unpack(dir string) error {
	archive, err := zip.NewReader(bytes.NewReader(payload), int64(len(payload)))
	if err != nil {
		return err
	}
	for _, file := range archive.File {
		if !filepath.IsLocal(filepath.FromSlash(file.Name)) {
			return fmt.Errorf("invalid archive path")
		}
		target := filepath.Join(dir, filepath.FromSlash(file.Name))
		if err := os.MkdirAll(filepath.Dir(target), 0700); err != nil {
			return err
		}
		if err := copyFile(file, target); err != nil {
			return err
		}
	}
	return nil
}

func copyFile(file *zip.File, target string) error {
	source, err := file.Open()
	if err != nil {
		return err
	}
	defer source.Close()
	output, err := os.Create(target)
	if err != nil {
		return err
	}
	_, err = io.Copy(output, source)
	closeErr := output.Close()
	if err != nil {
		return err
	}
	return closeErr
}

func runtimeDirectory(profile string) (string, error) {
	root := filepath.Join(profile, "BI-Suc-khoe-sieu-thi", "Runtime")
	version := fmt.Sprintf("%x", sha256.Sum256(payload))
	dir := filepath.Join(root, version)
	if _, err := os.Stat(filepath.Join(dir, "node.exe")); err == nil {
		return dir, nil
	}
	if err := os.MkdirAll(root, 0700); err != nil {
		return "", err
	}
	stage, err := os.MkdirTemp(root, "preparing-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(stage)
	if err := unpack(stage); err != nil {
		return "", err
	}
	if err := os.Rename(stage, dir); err != nil {
		if _, check := os.Stat(filepath.Join(dir, "node.exe")); check != nil {
			return "", err
		}
	}
	return dir, nil
}

func run(ctx context.Context, profile string, ready func(string)) error {
	dir, err := runtimeDirectory(profile)
	if err != nil {
		return err
	}
	state, err := os.MkdirTemp("", "BI-SieuThi-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(state)
	readyFile := filepath.Join(state, "ready-port")
	serverPort := os.Getenv("BI_DESKTOP_PORT")
	if serverPort == "" {
		serverPort = "32188"
	}
	server := exec.CommandContext(ctx, filepath.Join(dir, "node.exe"), "server.js")
	server.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
	server.Dir = dir
	server.Env = append(os.Environ(), "BI_PORTABLE=1", "PORT="+serverPort, "BI_READY_FILE="+readyFile)
	var stderr bytes.Buffer
	server.Stderr = &stderr
	if err := server.Start(); err != nil {
		return err
	}
	done := make(chan error, 1)
	go func() { done <- server.Wait() }()
	defer server.Process.Kill()
	deadline := time.After(30 * time.Second)
	ticker := time.NewTicker(50 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			server.Process.Kill()
			<-done
			return nil
		case err := <-done:
			return fmt.Errorf("Không khởi động được app: %v\n%s", err, stderr.String())
		case <-deadline:
			return fmt.Errorf("app startup timed out")
		case <-ticker.C:
			raw, _ := os.ReadFile(readyFile)
			port, err := strconv.Atoi(string(raw))
			if err != nil || port < 1 || port > 65535 {
				continue
			}
			url := fmt.Sprintf("http://127.0.0.1:%d/", port)
			ready(url)
			select {
			case err := <-done:
				return err
			case <-ctx.Done():
				server.Process.Kill()
				<-done
				return nil
			}
		}
	}
}

func main() {
	runtime.LockOSThread()
	profile, err := os.UserCacheDir()
	if err != nil {
		showError(err.Error())
		return
	}
	window := webview.NewWithOptions(webview.WebViewOptions{
		DataPath:      filepath.Join(profile, "BI-Suc-khoe-sieu-thi", "WebView"),
		WindowOptions: webview.WindowOptions{Title: "BI - Sức khỏe siêu thị (By Trần Văn Thắng - 62117)", Width: 1200, Height: 850, Center: true, IconId: 1},
	})
	if window == nil {
		showError("Không mở được giao diện. Hãy kiểm tra Microsoft Edge WebView2 Runtime.")
		return
	}
	defer window.Destroy()
	window.SetHtml(`<!doctype html><meta charset="utf-8"><body style="background:#f5f7fa;color:#102337;font:18px Segoe UI;padding:48px"><h2>Đang mở BI - Sức khỏe siêu thị</h2><p>Lần mở đầu có thể mất khoảng 30 giây để chuẩn bị bộ quét ảnh.</p></body>`)
	ctx, cancel := context.WithCancel(context.Background())
	finished := make(chan struct{})
	go func() {
		defer close(finished)
		err := run(ctx, profile, func(url string) { window.Dispatch(func() { window.Navigate(url) }) })
		if err != nil && ctx.Err() == nil {
			window.Dispatch(func() { showError(err.Error()); window.Terminate() })
		}
	}()
	window.Run()
	cancel()
	<-finished
}

func showError(message string) {
	text, _ := syscall.UTF16PtrFromString(message)
	title, _ := syscall.UTF16PtrFromString("BI - Sức khỏe siêu thị")
	syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(text)), uintptr(unsafe.Pointer(title)), 0x10)
}
