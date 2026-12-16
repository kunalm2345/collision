package main

import (
	"net"
	"net/http"
	"net/netip"
)

// Apply the same client address to OAuth and model request quotas. The configured
// reverse proxy must overwrite X-Real-IP with a single verified client address.
func behindProxy(next http.Handler, trusted netip.Prefix) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		peer, err := netip.ParseAddrPort(r.RemoteAddr)
		if err == nil && trusted.Contains(peer.Addr().Unmap()) {
			client, err := netip.ParseAddr(r.Header.Get("X-Real-IP"))
			if err == nil && client.Zone() == "" {
				r.RemoteAddr = net.JoinHostPort(client.Unmap().String(), "0")
			}
		}
		next.ServeHTTP(w, r)
	})
}
