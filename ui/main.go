// Servidor de la interfaz: entrega la SPA compilada y reenvia /api y /ws a la API coordinadora,
// asi el navegador solo habla con este puerto.
package main

import (
	"log"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"
)

func entorno(clave, defecto string) string {
	if v := os.Getenv(clave); v != "" {
		return v
	}
	return defecto
}

func main() {
	dir := entorno("WEB_DIR", "web/dist")
	destino, err := url.Parse(entorno("API_URL", "http://localhost:8080"))
	if err != nil {
		log.Fatal("API_URL: ", err)
	}
	proxy := httputil.NewSingleHostReverseProxy(destino) // tambien reenvia el upgrade del WebSocket
	proxy.ErrorHandler = func(w http.ResponseWriter, r *http.Request, err error) {
		log.Printf("api no disponible: %v", err)
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(http.StatusBadGateway)
		w.Write([]byte(`{"error":"la API no responde"}`))
	}

	archivos := http.FileServer(http.Dir(dir))
	mux := http.NewServeMux()
	mux.Handle("/api/", http.StripPrefix("/api", proxy))
	mux.Handle("/ws", proxy)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Content-Security-Policy", "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
		ruta := filepath.Join(dir, filepath.Clean("/"+r.URL.Path))
		if info, err := os.Stat(ruta); err != nil || info.IsDir() {
			// rutas de la SPA (/simular, /impacto, /admin...): las resuelve React Router
			h.Set("Cache-Control", "no-cache")
			http.ServeFile(w, r, filepath.Join(dir, "index.html"))
			return
		}
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			h.Set("Cache-Control", "public, max-age=31536000, immutable")
		}
		archivos.ServeHTTP(w, r)
	})

	puerto := entorno("PUERTO", "3000")
	log.Printf("interfaz en :%s · SPA %s · API %s", puerto, dir, destino)
	srv := &http.Server{Addr: ":" + puerto, Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	log.Fatal(srv.ListenAndServe())
}
