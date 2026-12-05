package main

import (
	"net/http"
	"strings"
	"sync"

	"covid-hospitalizados/comun"
)

// ultimas lineas del log en memoria; cada linea nueva se envia a los administradores conectados
type Bitacora struct {
	mu     sync.Mutex
	lineas []string
	pos    int
	hub    *Hub
}

const lineasBitacora = 300

func (b *Bitacora) Write(p []byte) (int, error) {
	linea := strings.TrimRight(string(p), "\n")
	b.mu.Lock()
	if len(b.lineas) < lineasBitacora {
		b.lineas = append(b.lineas, linea)
	} else {
		b.lineas[b.pos] = linea
		b.pos = (b.pos + 1) % lineasBitacora
	}
	b.mu.Unlock()
	b.hub.Intentar("log", linea, true)
	return len(p), nil
}

func (b *Bitacora) Ultimas(n int) []string {
	b.mu.Lock()
	defer b.mu.Unlock()
	orden := append(append([]string(nil), b.lineas[b.pos:]...), b.lineas[:b.pos]...)
	if n < len(orden) {
		orden = orden[len(orden)-n:]
	}
	return orden
}

func (s *Servidor) verLogs(w http.ResponseWriter, r *http.Request, c *Claims) {
	if s.bitacora == nil {
		responder(w, http.StatusOK, []string{})
		return
	}
	responder(w, http.StatusOK, s.bitacora.Ultimas(limite(r, 100)))
}

func usoAPI() comun.Recursos { return comun.UsoRecursos() }
