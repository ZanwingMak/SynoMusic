package main

import (
	"encoding/base64"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

func (s *Service) genreClient(profileID string) (*libraryClient, error) {
	c, err := s.client(profileID)
	if err != nil {
		return nil, err
	}
	if c.profile.Provider != "synologyAudioStation" {
		return nil, errors.New("unsupported genre source")
	}
	return c, nil
}

// Audio Station's home categories are distinct from literal Genre.list tags.
func (s *Service) StationGenres(profileID string) ([]string, error) {
	c, err := s.genreClient(profileID)
	if err != nil {
		return nil, err
	}
	q := url.Values{"api": {"SYNO.AudioStation.Genre"}, "version": {"3"}, "method": {"list_default_genre"}, "library": {"shared"}, "_sid": {c.sessionToken()}}
	result, err := c.jsonRequest("GET", "/webapi/AudioStation/genre.cgi", q, nil)
	if err != nil {
		return nil, err
	}
	items := arr(obj(result["data"])["default_genres"])
	if !boolean(result["success"]) || items == nil {
		return nil, errors.New("Audio Station genre list unavailable")
	}
	names := []string{}
	seen := map[string]bool{}
	for _, item := range items {
		name := str(obj(item)["name"])
		if strings.TrimSpace(name) == "" {
			return nil, errors.New("invalid Audio Station genre")
		}
		if !seen[name] {
			names = append(names, name)
			seen[name] = true
		}
	}
	return names, nil
}

// Only return IDs so queue operations still use the existing library's tracks.
func (s *Service) StationGenreSongs(profileID, genre string) ([]string, error) {
	c, err := s.genreClient(profileID)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(genre) == "" {
		return nil, errors.New("missing genre filter")
	}
	const limit = 500
	q := url.Values{"api": {"SYNO.AudioStation.Song"}, "method": {"list"}, "library": {"shared"}, "version": {"3"}, "genre_filter": {genre}, "limit": {strconv.Itoa(limit)}, "sort_by": {"title"}, "sort_direction": {"ASC"}}
	ids := []string{}
	seen := map[string]bool{}
	for offset := 0; ; {
		q.Set("_sid", c.sessionToken())
		q.Set("offset", strconv.Itoa(offset))
		result, err := c.jsonRequest("GET", "/webapi/AudioStation/song.cgi", q, nil)
		if err != nil {
			return nil, err
		}
		data := obj(result["data"])
		items := arr(data["songs"])
		if !boolean(result["success"]) || items == nil {
			return nil, errors.New("Audio Station genre filter unavailable")
		}
		previous := len(ids)
		for _, item := range items {
			id := str(obj(item)["id"])
			if id == "" {
				return nil, errors.New("missing Audio Station song ID")
			}
			if !seen[id] {
				seen[id] = true
				ids = append(ids, profileID+":"+id)
			}
		}
		offset += len(items)
		total := int(number(data["total"]))
		if len(items) > 0 && len(ids) == previous {
			return nil, errors.New("repeated Audio Station page")
		}
		if total > 0 && offset >= total || total == 0 && len(items) < limit {
			return ids, nil
		}
		if len(items) == 0 {
			return nil, errors.New("incomplete Audio Station page")
		}
	}
}

// Keep session-bearing URLs inside the native client.
func (s *Service) StationGenreCover(profileID, genre string) (string, error) {
	c, err := s.genreClient(profileID)
	if err != nil {
		return "", err
	}
	q := url.Values{"api": {"SYNO.AudioStation.Cover"}, "method": {"getcover"}, "version": {"3"}, "view": {"default"}, "default_genre_name": {genre}, "library": {"shared"}, "is_hr": {"true"}, "output_default": {"true"}, "_sid": {c.sessionToken()}}
	req, err := c.request("GET", c.base+"/webapi/AudioStation/cover.cgi?"+q.Encode(), nil)
	unavailable := errors.New("Audio Station genre cover unavailable")
	if err != nil {
		return "", unavailable
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return "", unavailable
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", unavailable
	}
	const maxSize = 2 << 20
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxSize+1))
	if err != nil || len(data) > maxSize {
		return "", unavailable
	}
	mime := http.DetectContentType(data)
	switch mime {
	case "image/jpeg", "image/png", "image/webp":
		stationImages[genre].cache(data)
		return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(data), nil
	}
	return "", unavailable
}
