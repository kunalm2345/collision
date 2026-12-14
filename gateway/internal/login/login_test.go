package login

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/go-jose/go-jose/v4"
	"github.com/go-jose/go-jose/v4/jwt"
	"golang.org/x/oauth2"

	"github.com/kunalm2345/collision/gateway/internal/auth"
	"github.com/kunalm2345/collision/gateway/internal/config"
)

func TestInstallerSignIn(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	signer, err := jose.NewSigner(jose.SigningKey{Algorithm: jose.RS256, Key: key}, nil)
	if err != nil {
		t.Fatal(err)
	}
	issuer := httptest.NewTLSServer(http.NewServeMux())
	defer issuer.Close()
	mux := issuer.Config.Handler.(*http.ServeMux)
	mux.HandleFunc("/.well-known/openid-configuration", func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(map[string]any{
			"issuer": issuer.URL, "authorization_endpoint": issuer.URL + "/authorize",
			"token_endpoint": issuer.URL + "/token", "jwks_uri": issuer.URL + "/keys", "userinfo_endpoint": issuer.URL + "/userinfo",
			"id_token_signing_alg_values_supported": []string{"RS256"},
		})
	})
	mux.HandleFunc("/keys", func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(jose.JSONWebKeySet{Keys: []jose.JSONWebKey{{Key: &key.PublicKey}}})
	})
	mux.HandleFunc("/userinfo", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]any{"sub": "customer", "email": "user@example.com", "email_verified": true})
	})
	mux.HandleFunc("/token", func(w http.ResponseWriter, r *http.Request) {
		// Our test IdP returns the nonce it received at the authorization endpoint.
		raw, err := jwt.Signed(signer).Claims(map[string]any{
			"iss": issuer.URL, "aud": "web", "sub": "customer", "exp": time.Now().Add(time.Minute).Unix(),
			"nonce": r.FormValue("code"),
		}).Serialize()
		if err != nil {
			t.Error(err)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"id_token": raw, "access_token": "provider-only", "token_type": "Bearer"})
	})

	ctx := oidc.ClientContext(context.Background(), issuer.Client())
	cfg := config.Config{
		PublicURL: "https://install.example.com", VendorName: "Example", VendorID: "example",
		ClientID: "web", ClientSecret: rand.Text(), Issuer: issuer.URL,
		TokenSigningSecret: rand.Text(), DefaultTokenTTL: time.Minute, MaxTurnsPerRun: 8,
	}
	handler, err := New(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	var cookie *http.Cookie
	send := func(method, route string, form url.Values, status int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequestWithContext(ctx, method, route, strings.NewReader(form.Encode()))
		r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		if cookie != nil {
			r.AddCookie(cookie)
		}
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, r)
		if rec.Code != status {
			t.Fatalf("%s expected %d, got %d", r.URL.Path, status, rec.Code)
		}
		return rec
	}
	verifier := oauth2.GenerateVerifier()
	hash := sha256.Sum256([]byte(verifier))
	q := url.Values{"client_id": {"example-cli"}, "response_type": {"code"}, "state": {"cli-state"},
		"code_challenge_method": {"S256"}, "code_challenge": {base64.RawURLEncoding.EncodeToString(hash[:])}}
	q.Set("redirect_uri", "https://example.com/callback")
	send("GET", "/oauth/authorize?"+q.Encode(), nil, 400)
	q.Set("redirect_uri", "http://127.0.0.1:43210/callback")
	start := func(action string) url.Values {
		rec := send("GET", "/oauth/authorize?"+q.Encode(), nil, 200)
		cookie = rec.Result().Cookies()[0]
		found := regexp.MustCompile(`name="request" value="([^"]+)"`).FindStringSubmatch(rec.Body.String())
		if len(found) != 2 || !strings.Contains(rec.Body.String(), "Example Installer") {
			t.Fatal("missing consent screen")
		}
		redirect := send("POST", "/oauth/continue", url.Values{"request": {found[1]}, "action": {action}}, 303)
		location, err := redirect.Result().Location()
		if err != nil {
			t.Fatal(err)
		}
		return location.Query()
	}
	if start("cancel").Get("error") != "access_denied" {
		t.Fatal("cancel failed")
	}
	grant := func() url.Values {
		params := start("allow")
		callback := "/oauth/callback?state=" + params.Get("state") + "&code=" + params.Get("nonce")
		rec := send("GET", callback, nil, 303)
		send("GET", callback, nil, 400)
		location, err := rec.Result().Location()
		if err != nil || location.Query().Get("state") != "cli-state" || location.Query().Get("code") == "" {
			t.Fatal("missing CLI grant")
		}
		return url.Values{"code": {location.Query().Get("code")}, "grant_type": {"authorization_code"},
			"redirect_uri": q["redirect_uri"], "code_verifier": {verifier}, "client_id": q["client_id"]}
	}
	wrong := grant()
	wrong.Set("code_verifier", oauth2.GenerateVerifier())
	send("POST", "/oauth/token", wrong, 400)
	form := grant()
	rec := send("POST", "/oauth/token", form, 200)
	send("POST", "/oauth/token", form, 400)
	var result struct {
		Gateway string `json:"gateway_token"`
		Access  string `json:"access_token"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	claims, err := auth.VerifyToken(result.Gateway, cfg.TokenSigningSecret)
	if err != nil || claims.UserID != "customer" || claims.MaxTurns != 8 || result.Access != result.Gateway {
		t.Fatal("expected a scoped run token")
	}
}
