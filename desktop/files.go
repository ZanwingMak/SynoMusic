package main

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"math"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/dhowden/tag"
	"github.com/egoist/mygo"
	"github.com/hirochachacha/go-smb2"
)

// audioFile 仅索引可播放音频，忽略其他用户文件。
func audioFile(path string) bool {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".mp3", ".m4a", ".aac", ".flac", ".wav", ".aiff", ".aif", ".ogg", ".opus", ".alac":
		return true
	}
	return false
}

// fileID 为本地与文件服务条目创建稳定的非路径标识符。
func fileID(profile, path string) string {
	sum := sha256.Sum256([]byte(profile + ":" + path))
	return profile + ":" + hex.EncodeToString(sum[:16])
}

// localSong 读取本地音频标签，缺失标签时使用文件名。
func localSong(path string) Song {
	song := Song{ID: fileID("local", path), ProfileID: "local", Title: strings.TrimSuffix(filepath.Base(path), filepath.Ext(path)), Album: filepath.Base(filepath.Dir(path)), Path: path, Codec: strings.TrimPrefix(strings.ToLower(filepath.Ext(path)), ".")}
	f, err := os.Open(path)
	if err != nil {
		return song
	}
	defer f.Close()
	metadata, err := tag.ReadFrom(f)
	if err == nil {
		if metadata.Title() != "" {
			song.Title = metadata.Title()
		}
		song.Artist = metadata.Artist()
		song.AlbumArtist = metadata.AlbumArtist()
		song.Year = metadata.Year()
		song.Disc, _ = metadata.Disc()
		if metadata.Album() != "" {
			song.Album = metadata.Album()
		}
		song.Genre = metadata.Genre()
		song.Composer = metadata.Composer()
		song.Track, _ = metadata.Track()
		for name, value := range metadata.Raw() {
			key := strings.ToLower(strings.ReplaceAll(name, " ", "_"))
			gain := replayGainValue(value)
			if gain == nil {
				continue
			}
			switch key {
			case "replaygain_track_gain":
				song.TrackGain = gain
			case "replaygain_album_gain":
				song.AlbumGain = gain
			case "replaygain_track_peak":
				song.TrackPeak = *gain
			case "replaygain_album_peak":
				song.AlbumPeak = *gain
			}
		}
	}
	readLocalAudioInfo(f, &song)
	song.Artwork = "music://localhost/artwork/" + url.PathEscape(song.ID)
	return song
}

// replayGainValue 读取已有 ReplayGain 标签，保留零分贝并拒绝无效数值。
func replayGainValue(value any) *float64 {
	text := strings.Trim(fmt.Sprint(value), "[] \t\r\n")
	fields := strings.Fields(text)
	if len(fields) == 0 {
		return nil
	}
	number, err := strconv.ParseFloat(fields[0], 64)
	if err != nil || math.IsNaN(number) || math.IsInf(number, 0) {
		return nil
	}
	return &number
}

// readLocalAudioInfo 从 WAV 与 FLAC 文件头读取时长和采样率，不解码整首音频。
func readLocalAudioInfo(file *os.File, song *Song) {
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return
	}
	header := make([]byte, 12)
	if _, err := io.ReadFull(file, header); err != nil {
		return
	}
	if string(header[:4]) == "fLaC" {
		if _, err := file.Seek(8, io.SeekStart); err != nil {
			return
		}
		info := make([]byte, 34)
		if _, err := io.ReadFull(file, info); err != nil {
			return
		}
		value := binary.BigEndian.Uint64(info[10:18])
		song.SampleRate = int(value >> 44)
		if song.SampleRate > 0 {
			song.Duration = float64(value&((1<<36)-1)) / float64(song.SampleRate)
		}
		if stat, err := file.Stat(); err == nil && song.Duration > 0 {
			song.Bitrate = int(float64(stat.Size()*8) / song.Duration)
		}
		return
	}
	if string(header[:4]) != "RIFF" || string(header[8:]) != "WAVE" {
		return
	}
	byteRate := uint32(0)
	for count := 0; count < 64; count++ {
		chunk := make([]byte, 8)
		if _, err := io.ReadFull(file, chunk); err != nil {
			return
		}
		size := binary.LittleEndian.Uint32(chunk[4:])
		position, err := file.Seek(0, io.SeekCurrent)
		if err != nil {
			return
		}
		if string(chunk[:4]) == "fmt " && size >= 16 {
			format := make([]byte, 16)
			if _, err = io.ReadFull(file, format); err != nil {
				return
			}
			song.SampleRate = int(binary.LittleEndian.Uint32(format[4:8]))
			byteRate = binary.LittleEndian.Uint32(format[8:12])
			song.Bitrate = int(byteRate) * 8
		}
		if string(chunk[:4]) == "data" && byteRate > 0 {
			song.Duration = float64(size) / float64(byteRate)
			return
		}
		if _, err = file.Seek(position+int64(size)+int64(size%2), io.SeekStart); err != nil {
			return
		}
	}
}

// ImportMusic 通过原生文件选择器导入音频目录，并保留原文件位置。
func (s *Service) ImportMusic() (int, error) {
	paths, err := mygo.Dialog.Open(mygo.OpenDialogOptions{Title: "Import music folder", Directory: true, Multiple: true})
	if err != nil || len(paths) == 0 {
		return 0, err
	}
	return s.importMusicPaths(paths)
}

// ImportMusicFiles 通过原生选择器导入单首或多首音频，不强制选择整个目录。
func (s *Service) ImportMusicFiles() (int, error) {
	paths, err := mygo.Dialog.Open(mygo.OpenDialogOptions{Title: "Import audio files", Multiple: true, Filters: []mygo.FileFilter{{Name: "Audio", Extensions: []string{"mp3", "m4a", "aac", "flac", "wav", "aiff", "aif", "ogg", "opus", "alac"}}}})
	if err != nil || len(paths) == 0 {
		return 0, err
	}
	return s.importMusicPaths(paths)
}

// importMusicPaths 合并文件与目录导入，保存沙盒访问权限并刷新已有歌曲标签。
func (s *Service) importMusicPaths(paths []string) (int, error) {
	if err := rememberLocalAccess(paths); err != nil {
		return 0, err
	}
	songs := []Song{}
	for _, root := range paths {
		err := filepath.WalkDir(root, func(path string, d fs.DirEntry, walkErr error) error {
			if walkErr != nil {
				return walkErr
			}
			if d.IsDir() {
				if strings.HasPrefix(d.Name(), ".") && path != root {
					return filepath.SkipDir
				}
				return nil
			}
			if audioFile(path) {
				songs = append(songs, localSong(path))
			}
			return nil
		})
		if err != nil {
			return 0, err
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	seen := map[string]bool{}
	for _, song := range s.state.Imports {
		seen[song.ID] = true
	}
	count := 0
	for _, song := range songs {
		if !seen[song.ID] {
			song.AddedAt = time.Now().UnixMilli()
			s.state.Imports = append(s.state.Imports, song)
			seen[song.ID] = true
			count++
		} else {
			for index, existing := range s.state.Imports {
				if existing.ID == song.ID {
					song.AddedAt = existing.AddedAt
					s.state.Imports[index] = song
					break
				}
			}
		}
		s.songs[song.ID] = song
	}
	sortedSongs(s.state.Imports)
	return count, s.saveLocked()
}

// webDAVEntry 保留 WebDAV 资源路径和目录标记。
type webDAVEntry struct {
	Href     string `xml:"href"`
	Propstat []struct {
		Status string `xml:"status"`
		Prop   struct {
			ResourceType struct {
				Collection *struct{} `xml:"collection"`
			} `xml:"resourcetype"`
			DisplayName string `xml:"displayname"`
		} `xml:"prop"`
	} `xml:"propstat"`
}

// webDAVEntries 仅向配置的同源服务器发送 PROPFIND 与凭证。
func (c *libraryClient) webDAVEntries(address string) ([]webDAVEntry, error) {
	base, _ := url.Parse(c.base)
	u, err := url.Parse(address)
	if err != nil || u.Host != base.Host || u.Scheme != base.Scheme {
		return nil, errors.New("invalid WebDAV path")
	}
	req, err := c.request("PROPFIND", address, strings.NewReader(`<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:displayname/><d:resourcetype/></d:prop></d:propfind>`))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Depth", "1")
	req.Header.Set("Content-Type", "application/xml")
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, errors.New("WebDAV connection failed")
	}
	defer resp.Body.Close()
	if resp.StatusCode != 207 {
		return nil, fmt.Errorf("WebDAV returned HTTP %d", resp.StatusCode)
	}
	var result struct {
		Responses []webDAVEntry `xml:"response"`
	}
	err = xml.NewDecoder(io.LimitReader(resp.Body, 32<<20)).Decode(&result)
	return result.Responses, err
}

// scanWebDAV 广度优先扫描目录，并阻止循环和跨源资源获取。
func (c *libraryClient) scanWebDAV() ([]Song, error) {
	root, _ := url.Parse(c.base + "/")
	pending := []string{root.String()}
	visited := map[string]bool{}
	songs := []Song{}
	for len(pending) > 0 {
		current := pending[0]
		pending = pending[1:]
		if visited[current] {
			continue
		}
		visited[current] = true
		entries, err := c.webDAVEntries(current)
		if err != nil {
			return nil, err
		}
		for _, entry := range entries {
			ref, err := url.Parse(entry.Href)
			if err != nil {
				continue
			}
			u := root.ResolveReference(ref)
			if u.Host != root.Host || u.Scheme != root.Scheme || !strings.HasPrefix(u.Path, root.Path) {
				continue
			}
			directory := false
			for _, ps := range entry.Propstat {
				if ps.Prop.ResourceType.Collection != nil {
					directory = true
				}
			}
			if directory {
				if !strings.HasSuffix(u.Path, "/") {
					u.Path += "/"
				}
				if !visited[u.String()] {
					pending = append(pending, u.String())
				}
				continue
			}
			if audioFile(u.Path) {
				name := filepath.Base(u.Path)
				songs = append(songs, Song{ID: fileID(c.profile.ID, u.String()), ProfileID: c.profile.ID, Title: strings.TrimSuffix(name, filepath.Ext(name)), Album: filepath.Base(filepath.Dir(u.Path)), Path: u.String(), Codec: strings.TrimPrefix(filepath.Ext(name), ".")})
			}
		}
	}
	sortedSongs(songs)
	return songs, nil
}

// withSMB 打开短生命周期 SMB 会话，确保关闭目录、会话与网络连接。
func (c *libraryClient) withSMB(fn func(*smb2.Share) error) error {
	host := strings.TrimPrefix(c.profile.Host, "smb://")
	host = strings.TrimSuffix(host, "/")
	if u, err := url.Parse("smb://" + host); err == nil {
		host = u.Hostname()
	}
	port := c.profile.Port
	if port <= 0 {
		port = 445
	}
	conn, err := net.DialTimeout("tcp", net.JoinHostPort(host, fmt.Sprint(port)), 12*time.Second)
	if err != nil {
		return errors.New("cannot connect to SMB server")
	}
	defer conn.Close()
	dialer := smb2.Dialer{Initiator: &smb2.NTLMInitiator{User: c.profile.Username, Password: c.password}}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	session, err := dialer.DialContext(ctx, conn)
	if err != nil {
		return errors.New("SMB authentication failed")
	}
	defer session.Logoff()
	shareName := strings.Split(strings.Trim(c.profile.Folder, "/\\"), "/")[0]
	if shareName == "" {
		return errors.New("SMB share name is required")
	}
	share, err := session.Mount(shareName)
	if err != nil {
		return errors.New("SMB share unavailable")
	}
	defer share.Umount()
	return fn(share)
}

// connectSMB 验证共享目录与认证信息。
func connectSMB(p Profile, password string) (*libraryClient, error) {
	c := &libraryClient{profile: p, password: password, http: &http.Client{Timeout: 45 * time.Second}}
	err := c.withSMB(func(share *smb2.Share) error { _, err := share.Stat("."); return err })
	return c, err
}

// scanSMB 递归索引用户选择的 SMB 共享目录。
func (c *libraryClient) scanSMB() ([]Song, error) {
	songs := []Song{}
	err := c.withSMB(func(share *smb2.Share) error {
		folder := strings.Trim(c.profile.Folder, "/\\")
		parts := strings.SplitN(folder, "/", 2)
		root := "."
		if len(parts) == 2 {
			root = parts[1]
		}
		pending := []string{root}
		for len(pending) > 0 {
			folder := pending[0]
			pending = pending[1:]
			entries, err := share.ReadDir(folder)
			if err != nil {
				return err
			}
			for _, info := range entries {
				path := filepath.Join(folder, info.Name())
				if info.IsDir() {
					if !strings.HasPrefix(info.Name(), ".") {
						pending = append(pending, path)
					}
					continue
				}
				if audioFile(path) {
					name := info.Name()
					songs = append(songs, Song{ID: fileID(c.profile.ID, path), ProfileID: c.profile.ID, Title: strings.TrimSuffix(name, filepath.Ext(name)), Album: filepath.Base(filepath.Dir(path)), Path: path, Codec: strings.TrimPrefix(filepath.Ext(name), ".")})
				}
			}
		}
		return nil
	})
	sortedSongs(songs)
	return songs, err
}

// downloadPath 将缓存限制在应用数据目录内，不接受前端指定路径。
func (s *Service) downloadPath(song Song) string {
	sum := sha256.Sum256([]byte(song.ID))
	ext := filepath.Ext(song.Path)
	if !audioFile("file" + ext) {
		ext = ".audio"
	}
	return filepath.Join(s.dir, "Downloads", hex.EncodeToString(sum[:])+ext)
}

// Download 将授权音乐保存到应用缓存，使用临时文件防止中断后留下损坏文件。
func (s *Service) Download(id string) error {
	s.downloadMu.Lock()
	defer s.downloadMu.Unlock()
	s.mu.Lock()
	song, ok := s.songs[id]
	s.mu.Unlock()
	if !ok {
		return errors.New("song not found")
	}
	if song.ProfileID == "local" || song.ProfileID == "radio" {
		return errors.New("this item cannot be downloaded")
	}
	target := s.downloadPath(song)
	if info, err := os.Stat(target); err == nil && info.Size() > 0 {
		return s.rememberDownload(song)
	}
	if err := os.MkdirAll(filepath.Dir(target), 0700); err != nil {
		return err
	}
	temp, err := os.CreateTemp(filepath.Dir(target), "pending-*")
	if err != nil {
		return err
	}
	defer os.Remove(temp.Name())
	var reader io.ReadCloser
	if song.ProfileID == "podcast" {
		client := &http.Client{Timeout: 10 * time.Minute}
		resp, err := client.Get(song.Path)
		if err != nil {
			temp.Close()
			return err
		}
		if resp.StatusCode != 200 {
			resp.Body.Close()
			temp.Close()
			return fmt.Errorf("HTTP %d", resp.StatusCode)
		}
		reader = resp.Body
	} else {
		c, err := s.client(song.ProfileID)
		if err != nil {
			temp.Close()
			return err
		}
		if c.profile.Provider == "smb" {
			err = c.withSMB(func(share *smb2.Share) error {
				file, err := share.Open(song.Path)
				if err != nil {
					return err
				}
				defer file.Close()
				_, err = io.Copy(temp, file)
				return err
			})
			temp.Close()
			if err != nil {
				return err
			}
			if err := os.Rename(temp.Name(), target); err != nil {
				return err
			}
			return s.rememberDownload(song)
		}
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
		defer cancel()
		resp, err := c.openMedia(ctx, song, false, "")
		if err != nil {
			temp.Close()
			return errors.New("download connection failed")
		}
		if resp.StatusCode != 200 {
			resp.Body.Close()
			temp.Close()
			return fmt.Errorf("HTTP %d", resp.StatusCode)
		}
		if strings.Contains(resp.Header.Get("Content-Type"), "application/json") || strings.Contains(resp.Header.Get("Content-Type"), "text/html") {
			resp.Body.Close()
			temp.Close()
			return errors.New("server returned an error instead of audio")
		}
		reader = resp.Body
	}
	defer reader.Close()
	written, err := io.Copy(temp, reader)
	closeErr := temp.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if written == 0 {
		return errors.New("download was empty")
	}
	if err := os.Rename(temp.Name(), target); err != nil {
		return err
	}
	s.cacheArtwork(song)
	return s.rememberDownload(song)
}

// cacheArtwork 尽力保存下载曲目的封面，失败不会回滚已完成的音频下载。
func (s *Service) cacheArtwork(song Song) {
	if song.ProfileID == "local" {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	if a := s.songCovers(song.ProfileID); a != nil {
		if data, _ := a.get(ctx, s, song, nil); len(data) > 0 {
			_ = writeCoverFile(s.downloadPath(song)+".cover", data)
		}
		return
	}
	var response *http.Response
	var err error
	if song.ProfileID == "podcast" {
		if song.Artwork == "" {
			return
		}
		request, requestErr := http.NewRequestWithContext(ctx, "GET", song.Artwork, nil)
		if requestErr != nil {
			return
		}
		response, err = http.DefaultClient.Do(request)
	} else {
		client, clientErr := s.client(song.ProfileID)
		if clientErr != nil {
			return
		}
		response, err = client.openMedia(ctx, song, true, "")
	}
	if err != nil {
		return
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK || !strings.HasPrefix(response.Header.Get("Content-Type"), "image/") {
		return
	}
	data, err := io.ReadAll(io.LimitReader(response.Body, 8<<20+1))
	if err == nil && len(data) > 0 && len(data) <= 8<<20 {
		_ = os.WriteFile(s.downloadPath(song)+".cover", data, 0600)
	}
}

// Downloads 列出已完整缓存的歌曲。
func (s *Service) Downloads() []Song {
	s.mu.Lock()
	defer s.mu.Unlock()
	songs := []Song{}
	for _, song := range s.songs {
		if _, err := os.Stat(s.downloadPath(song)); err == nil {
			songs = append(songs, song)
		}
	}
	sortedSongs(songs)
	return songs
}

// RemoveDownload 仅移除应用自己的缓存，不删除原始文件。
func (s *Service) RemoveDownload(id string) error {
	s.downloadMu.Lock()
	defer s.downloadMu.Unlock()
	s.mu.Lock()
	defer s.mu.Unlock()
	song, ok := s.songs[id]
	if !ok {
		return errors.New("song not found")
	}
	if err := os.Remove(s.downloadPath(song)); err != nil && !os.IsNotExist(err) {
		return err
	}
	_ = os.Remove(s.downloadPath(song) + ".cover")
	result := []Song{}
	for _, cached := range s.state.Cached {
		if cached.ID != id {
			result = append(result, cached)
		}
	}
	s.state.Cached = result
	return s.saveLocked()
}

// serveMedia 为系统 WebView 提供已登记条目的媒体与封面，支持 Range 请求。
func (s *Service) serveMedia(w http.ResponseWriter, r *http.Request) {
	parts := strings.SplitN(strings.TrimPrefix(r.URL.Path, "/"), "/", 2)
	if len(parts) != 2 {
		http.NotFound(w, r)
		return
	}
	id, err := url.PathUnescape(parts[1])
	if err != nil {
		http.NotFound(w, r)
		return
	}
	s.mu.Lock()
	song, ok := s.songs[id]
	s.mu.Unlock()
	if !ok {
		http.NotFound(w, r)
		return
	}
	artwork := parts[0] == "artwork"
	origin := r.Header.Get("Origin")
	allowed := map[string]bool{"mygo://localhost": true, "http://localhost:5173": true, "http://127.0.0.1:5173": true}
	if runtime.GOOS == "windows" {
		allowed["http://mygo.localhost"] = true
	}
	if origin != "" && !allowed[origin] {
		http.Error(w, "origin not allowed", http.StatusForbidden)
		return
	}
	if origin != "" {
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Vary", "Origin")
	}
	if artwork {
		if _, err := os.Stat(s.downloadPath(song) + ".cover"); err == nil {
			http.ServeFile(w, r, s.downloadPath(song)+".cover")
			return
		}
		if a := s.songCovers(song.ProfileID); a != nil {
			data, err := a.get(r.Context(), s, song, nil)
			if len(data) > 0 {
				serveCover(w, r, data)
			} else if errors.Is(err, errNoCover) {
				http.NotFound(w, r)
			} else {
				http.Error(w, "cover unavailable", http.StatusBadGateway)
			}
			return
		}
	}
	if song.ProfileID == "local" {
		if artwork {
			f, err := os.Open(song.Path)
			if err != nil {
				http.NotFound(w, r)
				return
			}
			defer f.Close()
			metadata, err := tag.ReadFrom(f)
			if err != nil || metadata.Picture() == nil {
				http.NotFound(w, r)
				return
			}
			pic := metadata.Picture()
			w.Header().Set("Content-Type", pic.MIMEType)
			w.Write(pic.Data)
			return
		}
		http.ServeFile(w, r, song.Path)
		return
	}
	if !artwork {
		if _, err := os.Stat(s.downloadPath(song)); err == nil {
			http.ServeFile(w, r, s.downloadPath(song))
			return
		}
	}
	address := song.Path
	streamTransport := http.DefaultTransport.(*http.Transport).Clone()
	streamTransport.ResponseHeaderTimeout = 20 * time.Second
	client := &http.Client{Transport: streamTransport}
	var req *http.Request
	var remoteClient *libraryClient
	if song.ProfileID == "radio" || song.ProfileID == "podcast" {
		if artwork {
			address = song.Artwork
		}
		req, err = http.NewRequestWithContext(r.Context(), "GET", address, nil)
	} else {
		c, e := s.client(song.ProfileID)
		if e != nil {
			http.Error(w, "server unavailable", 503)
			return
		}
		if c.profile.Provider == "smb" {
			if artwork {
				http.NotFound(w, r)
				return
			}
			if err = s.Download(id); err != nil {
				http.Error(w, "SMB stream unavailable", 502)
				return
			}
			http.ServeFile(w, r, s.downloadPath(song))
			return
		}
		remoteClient = c
		address = c.mediaAddress(song, artwork)
		if address == "" {
			http.NotFound(w, r)
			return
		}
		req, err = c.request("GET", address, nil)
		if req != nil {
			req = req.WithContext(r.Context())
		}
		streamClient := *c.http
		streamClient.Timeout = 0
		client = &streamClient
	}
	if err != nil {
		http.Error(w, "media unavailable", 502)
		return
	}
	if rangeHeader := r.Header.Get("Range"); rangeHeader != "" {
		req.Header.Set("Range", rangeHeader)
	}
	var resp *http.Response
	if remoteClient != nil {
		resp, err = remoteClient.openMedia(r.Context(), song, artwork, r.Header.Get("Range"))
	} else {
		resp, err = client.Do(req)
	}
	if err != nil {
		http.Error(w, "media unavailable", 502)
		return
	}
	defer resp.Body.Close()
	for _, header := range []string{"Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "Cache-Control"} {
		if v := resp.Header.Get(header); v != "" {
			w.Header().Set(header, v)
		}
	}
	w.WriteHeader(resp.StatusCode)
	_, _ = io.Copy(w, resp.Body)
}

// rememberDownload 保存已下载条目快照，让离线资料跨启动可用。
func (s *Service) rememberDownload(song Song) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, cached := range s.state.Cached {
		if cached.ID == song.ID {
			return nil
		}
	}
	s.state.Cached = append(s.state.Cached, song)
	return s.saveLocked()
}
