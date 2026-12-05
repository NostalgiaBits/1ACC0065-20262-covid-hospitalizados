package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestHubDifundeYFiltraPorRol(t *testing.T) {
	h := NuevoHub()
	usuario := &cliente{envio: make(chan []byte, 4)}
	admin := &cliente{envio: make(chan []byte, 4), admin: true}
	h.registrar <- usuario
	h.registrar <- admin
	h.Enviar("metricas", 1, false)
	h.Enviar("log", "linea", true)
	if len(recibir(t, admin, 2)) != 2 {
		t.Fatal("el admin debia recibir los dos mensajes")
	}
	if m := recibir(t, usuario, 1); m[0].Tipo != "metricas" {
		t.Fatalf("el usuario recibio %q", m[0].Tipo)
	}
	select {
	case b := <-usuario.envio:
		t.Fatalf("el usuario no debia recibir el log: %s", b)
	case <-time.After(50 * time.Millisecond):
	}
}

func TestHubDescartaClienteLento(t *testing.T) {
	h := NuevoHub()
	lento := &cliente{envio: make(chan []byte)} // sin buffer y nadie lee
	h.registrar <- lento
	h.Enviar("metricas", 1, false)
	inicio := time.Now()
	for h.Conectados() != 0 {
		if time.Since(inicio) > time.Second {
			t.Fatal("el cliente lento no se descarto")
		}
		time.Sleep(5 * time.Millisecond)
	}
	if _, abierto := <-lento.envio; abierto {
		t.Fatal("el canal del cliente descartado debia cerrarse")
	}
}

func recibir(t *testing.T, c *cliente, n int) []Mensaje {
	t.Helper()
	var res []Mensaje
	for len(res) < n {
		select {
		case b := <-c.envio:
			var m Mensaje
			json.Unmarshal(b, &m)
			res = append(res, m)
		case <-time.After(time.Second):
			t.Fatalf("se esperaban %d mensajes, llegaron %d", n, len(res))
		}
	}
	return res
}

func TestWebSocketExigeTokenYEnviaProgreso(t *testing.T) {
	s := servidorPrueba(t)
	s.hub = NuevoHub()
	s.origenes = map[string]bool{"http://localhost:3000": true}
	srv := httptest.NewServer(s)
	defer srv.Close()
	url := "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws"

	if _, r, err := websocket.DefaultDialer.Dial(url+"?token=falso", nil); err == nil || r.StatusCode != http.StatusUnauthorized {
		t.Fatal("sin token valido debia responder 401")
	}
	token := tokenDe(t, s, "admin@prueba.pe", "admin-12345")
	if _, r, err := websocket.DefaultDialer.Dial(url+"?token="+token, http.Header{"Origin": {"http://malicioso.com"}}); err == nil || r == nil || r.StatusCode != http.StatusForbidden {
		t.Fatalf("un origen fuera de la lista debia rechazarse: %v", err)
	}
	conn, _, err := websocket.DefaultDialer.Dial(url+"?token="+token, http.Header{"Origin": {"http://localhost:3000"}})
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	var m Mensaje
	conn.ReadJSON(&m)
	if m.Tipo != "hola" {
		t.Fatalf("primer mensaje %q", m.Tipo)
	}
	for s.hub.Conectados() == 0 {
		time.Sleep(5 * time.Millisecond)
	}
	if w := pedir(s, "POST", "/entrenar", token, map[string]any{"epocas": 5, "tasa": 0.5, "nodos": 2}); w.Code != http.StatusOK {
		t.Fatalf("entrenar: %d %s", w.Code, w.Body)
	}
	tipos := map[string]int{}
	conn.SetReadDeadline(time.Now().Add(3 * time.Second))
	for tipos["entrenamiento_fin"] == 0 {
		if err := conn.ReadJSON(&m); err != nil {
			t.Fatalf("leyendo: %v (recibidos %v)", err, tipos)
		}
		tipos[m.Tipo]++
	}
	if tipos["entrenamiento_inicio"] != 1 || tipos["entrenamiento_epoca"] == 0 {
		t.Fatalf("mensajes recibidos: %v", tipos)
	}
}

func tokenDe(t *testing.T, s *Servidor, email, password string) string {
	t.Helper()
	w := pedir(s, "POST", "/login", "", map[string]string{"email": email, "password": password})
	var r struct{ Token string }
	json.Unmarshal(w.Body.Bytes(), &r)
	if r.Token == "" {
		t.Fatalf("login: %d %s", w.Code, w.Body)
	}
	return r.Token
}

func TestCORSListaBlanca(t *testing.T) {
	s := servidorPrueba(t)
	s.origenes = map[string]bool{"http://localhost:3000": true}
	for origen, permitido := range map[string]bool{"http://localhost:3000": true, "http://malicioso.com": false} {
		r := httptest.NewRequest("OPTIONS", "/predecir", nil)
		r.Header.Set("Origin", origen)
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		if got := w.Header().Get("Access-Control-Allow-Origin") == origen; got != permitido {
			t.Fatalf("%s: permitido=%v, cabecera %q", origen, permitido, w.Header().Get("Access-Control-Allow-Origin"))
		}
		if !permitido && w.Code != http.StatusForbidden {
			t.Fatalf("preflight de origen no permitido: %d", w.Code)
		}
	}
}

func TestLoginLimitaIntentosFallidos(t *testing.T) {
	s := servidorPrueba(t)
	intentos = &limitador{fallidos: map[string][]time.Time{}}
	defer func() { intentos = &limitador{fallidos: map[string][]time.Time{}} }()
	for i := 0; i < maxFallidos; i++ {
		if w := pedir(s, "POST", "/login", "", map[string]string{"email": "admin@prueba.pe", "password": "mala"}); w.Code != http.StatusUnauthorized {
			t.Fatalf("intento %d: %d", i+1, w.Code)
		}
	}
	w := pedir(s, "POST", "/login", "", map[string]string{"email": "admin@prueba.pe", "password": "admin-12345"})
	if w.Code != http.StatusTooManyRequests || w.Header().Get("Retry-After") == "" {
		t.Fatalf("tras %d fallos se esperaba 429 con Retry-After, llego %d", maxFallidos, w.Code)
	}
}

func TestImpactoYSimulacion(t *testing.T) {
	s := servidorPrueba(t)
	var err error
	if s.poblacion, err = CargarPoblacion("../data/muestra_1000.csv", s.cb); err != nil {
		t.Fatal(err)
	}
	w := pedir(s, "GET", "/impacto", "", nil)
	var im Impacto
	json.Unmarshal(w.Body.Bytes(), &im)
	if w.Code != 200 || im.Pacientes == 0 || len(im.PorEdad) != 5 || im.FallecidosDetectados > im.Fallecidos {
		t.Fatalf("impacto: %d %+v", w.Code, im)
	}
	suma := 0
	for _, g := range im.PorEdad {
		suma += g.Pacientes
	}
	if suma != im.Pacientes {
		t.Fatalf("los grupos de edad suman %d de %d", suma, im.Pacientes)
	}
	w = pedir(s, "POST", "/simular", "", map[string]any{"edad_minima": 60, "dosis": 3, "fabricante": "PFIZER"})
	var sim map[string]float64
	json.Unmarshal(w.Body.Bytes(), &sim)
	if w.Code != 200 || sim["fallecidos_esperados_despues"] > sim["fallecidos_esperados_antes"] {
		t.Fatalf("simular: %d %s", w.Code, w.Body)
	}
	if w = pedir(s, "POST", "/simular", "", map[string]any{"dosis": 9}); w.Code != http.StatusBadRequest {
		t.Fatalf("simular con dosis invalida: %d", w.Code)
	}
}
