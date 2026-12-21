package main

import (
	"encoding/json"
	"errors"
	"net/url"
	"strings"

	"github.com/zalando/go-keyring"
)

const dsmDeviceService = "app.synomusic.SynoMusic.desktop.dsm-device"
const dsmDeviceName = "Syno Music Desktop"

var errDSMCode = errors.New("Synology verification code required")

// Stored only in the system keyring. Never export the device token in a profile.
type dsmDevice struct {
	Host, User, Path, ID string
	Port                 int
}

func deviceFor(p Profile, id string) dsmDevice {
	return dsmDevice{strings.ToLower(p.Host), p.Username, p.BasePath, id, p.Port}
}

func (c *libraryClient) loginDSM(otp string, remember bool) error {
	p := c.profile
	secure := p.Scheme == "https" && !p.IgnoreInvalidCertificate
	otp = strings.TrimSpace(otp)
	form := url.Values{"api": {"SYNO.API.Auth"}, "method": {"Login"}, "version": {"6"}, "account": {p.Username}, "passwd": {c.password}, "session": {"AudioStation"}, "format": {"sid"}}
	if otp != "" {
		form.Set("otp_code", otp)
		if remember {
			if !secure {
				return errors.New("Remembering this device requires HTTPS with a trusted certificate")
			}
			form.Set("enable_device_token", "yes")
			form.Set("device_name", dsmDeviceName)
		}
	} else if secure {
		if raw, err := keyring.Get(dsmDeviceService, p.ID); err == nil {
			var device dsmDevice
			if json.Unmarshal([]byte(raw), &device) == nil && device.ID != "" && device == deviceFor(p, device.ID) {
				form.Set("device_name", dsmDeviceName)
				form.Set("device_id", device.ID)
			}
		}
	}
	result, err := c.doJSONRequest("POST", "/webapi/entry.cgi", nil, form)
	if err != nil {
		return err
	}
	data := obj(result["data"])
	sid, _ := data["sid"].(string)
	if !boolean(result["success"]) || sid == "" {
		switch int(number(obj(result["error"])["code"])) {
		case 403:
			return errDSMCode
		case 404:
			if otp == "" {
				return errDSMCode
			}
			return errors.New("Invalid verification code. Enter a fresh code from your authenticator.")
		}
		return errors.New("Audio Station login failed; check account, permissions and OTP")
	}
	c.token = sid
	if otp != "" && remember {
		did, _ := data["did"].(string)
		if did == "" {
			c.closeSession()
			return errors.New("DSM did not issue a device token. Try again without remembering this device.")
		}
		raw, err := json.Marshal(deviceFor(p, did))
		if err != nil || keyring.Set(dsmDeviceService, p.ID, string(raw)) != nil {
			c.closeSession()
			return errors.New("Cannot save the DSM device token. Try again without remembering this device.")
		}
	} else if otp != "" {
		_ = keyring.Delete(dsmDeviceService, p.ID)
	}
	return nil
}

// Media requests use a separate transport, so the player needs this status
// when a stream fails after its session has expired.
func (s *Service) NeedsOTP(id string) bool {
	s.mu.Lock()
	c := s.clients[id]
	pending := s.pendingOTP[id]
	s.mu.Unlock()
	if c == nil {
		return pending
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.needsOTP
}
