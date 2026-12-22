package main

import (
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/zalando/go-keyring"
)

func TestDSMDeviceLogin(t *testing.T) {
	keyring.MockInit()
	var requests atomic.Int32
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		if r.URL.RawQuery != "" || r.Method != "POST" {
			t.Error("expected credentials in POST body only")
		}
		if r.FormValue("otp_code") == "123456" && r.FormValue("enable_device_token") == "yes" && r.FormValue("device_name") != "" {
			fmt.Fprint(w, `{"success":true,"data":{"sid":"first","did":"test-device"}}`)
		} else if r.FormValue("device_id") == "test-device" && r.FormValue("device_name") != "" && r.FormValue("otp_code") == "" {
			fmt.Fprint(w, `{"success":true,"data":{"sid":"next"}}`)
		} else {
			fmt.Fprint(w, `{"success":false,"error":{"code":403}}`)
		}
	}))
	defer server.Close()
	previous := http.DefaultTransport
	http.DefaultTransport = server.Client().Transport
	defer func() { http.DefaultTransport = previous }()
	p := Profile{ID: "test", Provider: "synologyAudioStation", Host: server.URL, Username: "user"}
	s := &Service{state: State{Profiles: []Profile{p}}, clients: map[string]*libraryClient{}}
	var wg sync.WaitGroup
	for range 10 {
		wg.Go(func() {
			if _, err := s.client(p.ID); !errors.Is(err, errDSMCode) {
				t.Error("expected OTP request", err)
			}
		})
	}
	wg.Wait()
	if requests.Load() != 1 || !s.NeedsOTP(p.ID) {
		t.Fatal("automatic login was not suspended")
	}
	c, err := connectLibrary(p, "test", "123456", true)
	if err != nil {
		t.Fatal(err)
	}
	if err = c.renewSession("first"); err != nil || c.token != "next" {
		t.Fatal("renewal", err)
	}
	if _, err = connectLibrary(c.profile, "test", "", false); err != nil {
		t.Fatal("restart", err)
	}
	p.Username = "other"
	if _, err = connectLibrary(p, "test", "", false); !errors.Is(err, errDSMCode) {
		t.Fatal("device reused across users")
	}
	p.Username = "user"
	p.IgnoreInvalidCertificate = true
	if _, err = connectLibrary(p, "test", "", false); !errors.Is(err, errDSMCode) {
		t.Fatal("device sent over unverified TLS")
	}
}
