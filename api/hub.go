package main

import (
	"encoding/json"
	"net/http"
	"sync/atomic"
	"time"

	"github.com/gorilla/websocket"
)

// mensaje en tiempo real hacia el frontend
type Mensaje struct {
	Tipo  string `json:"tipo"`
	Datos any    `json:"datos"`
	Hora  string `json:"hora"`
}

type cliente struct {
	envio chan []byte
	admin bool
}

type difusion struct {
	datos     []byte
	soloAdmin bool
}

// una sola goroutine (correr) es duena del conjunto de clientes: todo llega por canales, sin mutex
type Hub struct {
	registrar  chan *cliente
	salir      chan *cliente
	difundir   chan difusion
	conectados atomic.Int64
}

func NuevoHub() *Hub {
	h := &Hub{registrar: make(chan *cliente), salir: make(chan *cliente), difundir: make(chan difusion, 256)}
	go h.correr()
	return h
}

func (h *Hub) correr() {
	clientes := map[*cliente]bool{}
	quitar := func(c *cliente) {
		if clientes[c] {
			delete(clientes, c)
			close(c.envio)
			h.conectados.Add(-1)
		}
	}
	for {
		select {
		case c := <-h.registrar:
			clientes[c] = true
			h.conectados.Add(1)
		case c := <-h.salir:
			quitar(c)
		case d := <-h.difundir:
			for c := range clientes {
				if d.soloAdmin && !c.admin {
					continue
				}
				select {
				case c.envio <- d.datos:
				default: // cliente lento: se descarta para no frenar a los demas
					quitar(c)
				}
			}
		}
	}
}

func empaquetar(tipo string, datos any) []byte {
	b, _ := json.Marshal(Mensaje{Tipo: tipo, Datos: datos, Hora: time.Now().Format(time.RFC3339Nano)})
	return b
}

// Enviar espera lugar en la cola (eventos que no se deben perder)
func (h *Hub) Enviar(tipo string, datos any, soloAdmin bool) {
	if h == nil || h.conectados.Load() == 0 {
		return
	}
	h.difundir <- difusion{empaquetar(tipo, datos), soloAdmin}
}

// Intentar descarta el mensaje si la cola esta llena (logs y metricas)
func (h *Hub) Intentar(tipo string, datos any, soloAdmin bool) {
	if h == nil || h.conectados.Load() == 0 {
		return
	}
	select {
	case h.difundir <- difusion{empaquetar(tipo, datos), soloAdmin}:
	default:
	}
}

func (h *Hub) Conectados() int64 {
	if h == nil {
		return 0
	}
	return h.conectados.Load()
}

// GET /ws?token=<JWT>: el navegador no puede enviar Authorization en el WebSocket, el token va en la URL
func (s *Servidor) ws(w http.ResponseWriter, r *http.Request) {
	claims, err := s.validarToken(r.URL.Query().Get("token"))
	if err != nil {
		fallo(w, "token invalido o expirado", http.StatusUnauthorized)
		return
	}
	mejorador := websocket.Upgrader{ReadBufferSize: 1024, WriteBufferSize: 8192,
		CheckOrigin: func(r *http.Request) bool { return s.origenPermitido(r.Header.Get("Origin")) }}
	conn, err := mejorador.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	c := &cliente{envio: make(chan []byte, 256), admin: claims.Rol == "admin"}
	_, version := s.vigente()
	c.envio <- empaquetar("hola", map[string]any{"email": claims.Subject, "rol": claims.Rol, "modelo_version": version})
	s.hub.registrar <- c
	go escritor(conn, c)

	// lector: el cliente no envia datos, solo se detecta el cierre y se responden los ping
	conn.SetReadLimit(1024)
	conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	conn.SetPongHandler(func(string) error { return conn.SetReadDeadline(time.Now().Add(60 * time.Second)) })
	for {
		if _, _, err := conn.ReadMessage(); err != nil {
			break
		}
	}
	s.hub.salir <- c
}

func escritor(conn *websocket.Conn, c *cliente) {
	ping := time.NewTicker(25 * time.Second)
	defer func() {
		ping.Stop()
		conn.Close()
	}()
	for {
		select {
		case b, ok := <-c.envio:
			conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if !ok {
				conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := conn.WriteMessage(websocket.TextMessage, b); err != nil {
				return
			}
		case <-ping.C:
			conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

// cada 2 s: latencias, predicciones por segundo y estado de los nodos (solo si hay alguien conectado)
func (s *Servidor) difundirMetricas(cada time.Duration) {
	t := time.NewTicker(cada)
	defer t.Stop()
	var antes int64
	ultima := time.Now()
	for ahora := range t.C {
		res := s.metricas.Resumen()
		total, _ := res["predicciones"].(int64)
		pps := float64(total-antes) / ahora.Sub(ultima).Seconds()
		antes, ultima = total, ahora
		if s.hub.Conectados() == 0 {
			continue
		}
		nodos := s.cluster.Estado()
		activos := 0
		for _, n := range nodos {
			if n.Activo {
				activos++
			}
		}
		res["predicciones_por_seg"] = redondear(pps)
		res["nodos"] = nodos
		res["nodos_activos"] = activos
		res["api"] = usoAPI()
		res["clientes_ws"] = s.hub.Conectados()
		res["entrenando"] = !s.libre()
		s.hub.Intentar("metricas", res, false)
	}
}

func (s *Servidor) libre() bool {
	if s.entrenando.TryLock() {
		s.entrenando.Unlock()
		return true
	}
	return false
}
