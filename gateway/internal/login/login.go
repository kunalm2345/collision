// Package login bridges the native CLI's PKCE flow to a customer's OIDC web client.
package login

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"html/template"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"golang.org/x/oauth2"

	"github.com/kunalm2345/collision/gateway/internal/antispam"
	"github.com/kunalm2345/collision/gateway/internal/auth"
	"github.com/kunalm2345/collision/gateway/internal/config"
)

//go:embed authorize.html
var screen string
var page = template.Must(template.New("authorize").Parse(screen))
var challengePattern = regexp.MustCompile("^[a-zA-Z0-9_-]{43}$")

const cookieName = "__Host-collision-login"

type request struct {
	redirect, state, challenge string
	browser, verifier, nonce   string
	subject, peer              string
	expires                    time.Time
}

type server struct {
	cfg      config.Config
	client   oauth2.Config
	provider *oidc.Provider
	verifier *oidc.IDTokenVerifier
	guard    *antispam.Guard
	mu       sync.Mutex
	pending  map[string]request
}

func New(ctx context.Context, cfg config.Config) (http.Handler, error) {
	origin, err := url.Parse(cfg.PublicURL)
	if err != nil || origin.Scheme != "https" || origin.Host == "" || cfg.PublicURL != "https://"+origin.Host ||
		!strings.HasPrefix(cfg.Issuer, "https://") || cfg.ClientID == "" || cfg.ClientSecret == "" ||
		cfg.VendorName == "" || cfg.VendorID == "" {
		return nil, errors.New("configure an HTTPS COLLISION_PUBLIC_URL origin, vendor name and ID, and OIDC issuer and client credentials")
	}
	provider, err := oidc.NewProvider(ctx, cfg.Issuer)
	if err != nil {
		return nil, err
	}
	s := &server{
		cfg: cfg,
		client: oauth2.Config{
			Endpoint: provider.Endpoint(), ClientID: cfg.ClientID, ClientSecret: cfg.ClientSecret,
			RedirectURL: cfg.PublicURL + "/oauth/callback", Scopes: []string{oidc.ScopeOpenID, "email"},
		},
		provider: provider,
		verifier: provider.Verifier(&oidc.Config{ClientID: cfg.ClientID}),
		guard:    antispam.NewGuard(antispam.Options{BlockedEmailDomains: cfg.BlockedEmailDomains}),
		pending:  make(map[string]request),
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /oauth/authorize", s.authorize)
	mux.HandleFunc("POST /oauth/continue", s.consent)
	mux.HandleFunc("GET /oauth/callback", s.callback)
	mux.HandleFunc("POST /oauth/token", s.token)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
		r.Body = http.MaxBytesReader(w, r.Body, 8192)
		mux.ServeHTTP(w, r)
	}), nil
}

// Every transition consumes the previous handle. Only the final code goes to the CLI.
func (s *server) save(stage string, item request, ttl time.Duration) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	active := 0
	for k, v := range s.pending {
		if !now.Before(v.expires) {
			delete(s.pending, k)
		} else if v.peer == item.peer && v.subject == "" {
			active++
		}
	}
	if len(s.pending) >= 4096 || (item.subject == "" && active >= 64) {
		return ""
	}
	key := rand.Text()
	item.expires = now.Add(ttl)
	s.pending[stage+key] = item
	return key
}

func (s *server) take(stage, key string) (request, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	item, ok := s.pending[stage+key]
	delete(s.pending, stage+key)
	return item, ok && time.Now().Before(item.expires)
}

func (s *server) authorize(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	item := request{redirect: q.Get("redirect_uri"), state: q.Get("state"), challenge: q.Get("code_challenge"), browser: rand.Text()}
	uri, err := url.Parse(item.redirect)
	if err != nil {
		http.Error(w, "Invalid callback", 400)
		return
	}
	port, err := strconv.Atoi(uri.Port())
	if err != nil || port < 1 || port > 65535 || item.redirect != "http://127.0.0.1:"+strconv.Itoa(port)+"/callback" ||
		q.Get("client_id") != s.cfg.VendorID+"-cli" || q.Get("response_type") != "code" ||
		q.Get("code_challenge_method") != "S256" || !challengePattern.MatchString(item.challenge) ||
		item.state == "" || len(item.state) > 256 {
		http.Error(w, "Invalid authorization request", 400)
		return
	}
	item.peer, _, _ = net.SplitHostPort(r.RemoteAddr)
	key := s.save("consent:", item, 5*time.Minute)
	if key == "" {
		http.Error(w, "Login busy", 503)
		return
	}
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: item.browser, Path: "/", Secure: true, HttpOnly: true, SameSite: http.SameSiteLaxMode, MaxAge: 600})
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_ = page.Execute(w, map[string]string{"Name": s.cfg.VendorName, "Request": key})
}

func finish(w http.ResponseWriter, r *http.Request, item request, code string) {
	q := url.Values{"state": {item.state}}
	if code == "" {
		q.Set("error", "access_denied")
	} else {
		q.Set("code", code)
	}
	http.Redirect(w, r, item.redirect+"?"+q.Encode(), http.StatusSeeOther)
}

func browserMatches(r *http.Request, item request) bool {
	c, err := r.Cookie(cookieName)
	return err == nil && c.Value == item.browser
}

func (s *server) consent(w http.ResponseWriter, r *http.Request) {
	item, ok := s.take("consent:", r.PostFormValue("request"))
	if !ok || !browserMatches(r, item) {
		http.Error(w, "Restart sign-in from the terminal", 400)
		return
	}
	if r.PostFormValue("action") != "allow" {
		finish(w, r, item, "")
		return
	}
	item.verifier = oauth2.GenerateVerifier()
	item.nonce = rand.Text()
	state := s.save("oidc:", item, 5*time.Minute)
	if state == "" {
		http.Error(w, "Login busy", 503)
		return
	}
	location := s.client.AuthCodeURL(state, oauth2.S256ChallengeOption(item.verifier), oidc.Nonce(item.nonce))
	http.Redirect(w, r, location, http.StatusSeeOther)
}

func (s *server) callback(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	item, ok := s.take("oidc:", query.Get("state"))
	if !ok || !browserMatches(r, item) {
		http.Error(w, "Restart sign-in from the terminal", 400)
		return
	}
	if query.Get("code") == "" {
		finish(w, r, item, "")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	tokens, err := s.client.Exchange(ctx, query.Get("code"), oauth2.VerifierOption(item.verifier))
	if err != nil {
		finish(w, r, item, "")
		return
	}
	raw, _ := tokens.Extra("id_token").(string)
	id, err := s.verifier.Verify(ctx, raw)
	var claims struct {
		Email    string `json:"email"`
		Verified *bool  `json:"email_verified"`
	}
	if err != nil || id.Subject == "" || id.Nonce != item.nonce || id.Claims(&claims) != nil {
		finish(w, r, item, "")
		return
	}
	if claims.Email == "" || claims.Verified == nil {
		info, err := s.provider.UserInfo(ctx, oauth2.StaticTokenSource(tokens))
		if err != nil || info.Subject != id.Subject || !info.EmailVerified {
			finish(w, r, item, "")
			return
		}
		claims.Email = info.Email
		claims.Verified = &info.EmailVerified
	}
	if !*claims.Verified || claims.Email == "" || s.guard.CheckEmail(claims.Email) != nil {
		finish(w, r, item, "")
		return
	}
	item.subject = id.Subject
	finish(w, r, item, s.save("code:", item, time.Minute))
}

func (s *server) token(w http.ResponseWriter, r *http.Request) {
	item, ok := s.take("code:", r.PostFormValue("code"))
	hash := sha256.Sum256([]byte(r.PostFormValue("code_verifier")))
	if !ok || r.PostFormValue("grant_type") != "authorization_code" ||
		r.PostFormValue("client_id") != s.cfg.VendorID+"-cli" || r.PostFormValue("redirect_uri") != item.redirect ||
		base64.RawURLEncoding.EncodeToString(hash[:]) != item.challenge {
		http.Error(w, "Invalid or expired grant", 400)
		return
	}
	token, err := auth.MintToken(auth.RunClaims{
		RunID: rand.Text(), UserID: item.subject, VendorID: s.cfg.VendorID,
		MaxTurns: s.cfg.MaxTurnsPerRun, Exp: time.Now().Add(s.cfg.DefaultTokenTTL).Unix(),
	}, s.cfg.TokenSigningSecret)
	if err != nil {
		http.Error(w, "Could not issue run token", 500)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"token_type": "Bearer", "expires_in": int(s.cfg.DefaultTokenTTL.Seconds()),
		"access_token": token, "gateway_token": token,
	})
}
