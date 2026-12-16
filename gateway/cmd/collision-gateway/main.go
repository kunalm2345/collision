package main

import (
	"context"
	"log"
	"net/http"
	"net/netip"
	"os"
	"time"

	"github.com/kunalm2345/collision/gateway/internal/config"
	"github.com/kunalm2345/collision/gateway/internal/login"
	"github.com/kunalm2345/collision/gateway/internal/proxy"
)

func main() {
	cfg := config.LoadFromEnv()
	if len(cfg.TokenSigningSecret) < 32 {
		log.Fatal("Set COLLISION_TOKEN_SECRET to at least 32 random bytes")
	}
	mux := http.NewServeMux()
	mux.Handle("/", proxy.NewServer(cfg))
	if cfg.Issuer != "" || cfg.ClientID != "" || cfg.ClientSecret != "" || cfg.AdminAPIKey == "" {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		handler, err := login.New(ctx, cfg)
		cancel()
		if err != nil {
			log.Fatal(err)
		}
		mux.Handle("/oauth/", handler)
	}
	var handler http.Handler = mux
	if cidr := os.Getenv("COLLISION_TRUSTED_PROXY_CIDR"); cidr != "" {
		trusted, err := netip.ParsePrefix(cidr)
		if err != nil || trusted.Bits() == 0 {
			log.Fatal("Set COLLISION_TRUSTED_PROXY_CIDR to the reverse proxy network")
		}
		handler = behindProxy(handler, trusted)
	}
	srv := &http.Server{
		Addr:              cfg.ListenAddr,
		Handler:           handler,
		ReadHeaderTimeout: 15 * time.Second,
	}

	log.Printf("collision-gateway listening on %s", cfg.ListenAddr)
	if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatalf("gateway error: %v", err)
	}
}
