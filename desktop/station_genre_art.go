package main

import (
	"crypto/sha256"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

// Only the names and hashes of the stock 256px images ship in the app.
// Never reuse server-specific artwork across profiles.
//
//go:embed src/station-genres.json
var stationArtCatalog []byte

type stationImage struct{ Name, File, SHA256 string }

var stationImages = func() map[string]stationImage {
	var records []stationImage
	if err := json.Unmarshal(stationArtCatalog, &records); err != nil {
		panic(err)
	}
	images := make(map[string]stationImage, len(records))
	for _, item := range records {
		images[item.Name] = item
	}
	return images
}()

func (img stationImage) matches(data []byte) bool {
	return img.SHA256 != "" && fmt.Sprintf("%x", sha256.Sum256(data)) == img.SHA256
}

func stationImageDir() string {
	root, err := os.UserCacheDir()
	if err != nil {
		return ""
	}
	return filepath.Join(root, "SynoMusic", "AudioStation")
}

func (img stationImage) cache(data []byte) {
	dir := stationImageDir()
	if dir == "" || !img.matches(data) || os.MkdirAll(dir, 0700) != nil {
		return
	}
	dest := filepath.Join(dir, img.File)
	if prev, err := os.ReadFile(dest); err == nil && img.matches(prev) {
		return
	}
	f, err := os.CreateTemp(dir, ".art-*")
	if err != nil {
		return
	}
	defer os.Remove(f.Name())
	_, err = f.Write(data)
	if closeErr := f.Close(); err == nil && closeErr == nil {
		_ = os.Rename(f.Name(), dest)
	}
}

func (s *Service) CachedStationGenreCovers() map[string]string {
	result := map[string]string{}
	dir := stationImageDir()
	if dir == "" {
		return result
	}
	for name, img := range stationImages {
		data, err := os.ReadFile(filepath.Join(dir, img.File))
		if err == nil && img.matches(data) {
			result[name] = "data:image/png;base64," + base64.StdEncoding.EncodeToString(data)
		}
	}
	return result
}
