package comun

import (
	"errors"
	"fmt"
	"sync"
	"time"
)

// coordinador del cluster: topologia en estrella, cada nodo solo habla con el coordinador
type Cluster struct {
	Dirs    []string
	Timeout time.Duration

	mu    sync.Mutex
	conns []*Conexion
	turno []sync.Mutex // una peticion a la vez por conexion (entrenamiento y consultas de estado comparten la conexion)
}

type EstadoNodo struct {
	Dir         string    `json:"dir" bson:"dir"`
	Nodo        string    `json:"nodo" bson:"nodo"`
	Activo      bool      `json:"activo" bson:"activo"`
	Filas       int       `json:"filas" bson:"filas"`
	Peticiones  int       `json:"peticiones" bson:"peticiones"`
	MsCalculo   float64   `json:"ms_calculo" bson:"ms_calculo"`
	Fallos      int       `json:"fallos" bson:"fallos"`
	UltimoError string    `json:"ultimo_error,omitempty" bson:"ultimo_error,omitempty"`
	Uso         *Recursos `json:"uso,omitempty" bson:"uso,omitempty"`
}

// avance de una epoca, para informar en tiempo real
type Progreso struct {
	Epoca          int          `json:"epoca"`
	Epocas         int          `json:"epocas"`
	Perdida        float64      `json:"perdida"`
	Ms             float64      `json:"ms"`
	Reasignaciones int          `json:"reasignaciones"`
	Nodos          []EstadoNodo `json:"nodos"`
}

type ResultadoCluster struct {
	Pesos          []float64    `json:"-"`
	Perdidas       []float64    `json:"perdidas"`
	Nodos          []EstadoNodo `json:"nodos"`
	Reasignaciones int          `json:"reasignaciones"`
	Filas          int          `json:"filas"`
	Ms             float64      `json:"ms"`
}

func NuevoCluster(dirs []string, timeout time.Duration) *Cluster {
	return &Cluster{Dirs: dirs, Timeout: timeout, conns: make([]*Conexion, len(dirs)), turno: make([]sync.Mutex, len(dirs))}
}

// devuelve la conexion guardada o abre una nueva (nueva = true). El dial va fuera de c.mu: un nodo caido
// no debe frenar a los demas; turno[i] ya garantiza que solo una goroutine conecta al nodo i.
func (c *Cluster) conexion(i int) (*Conexion, bool, error) {
	c.mu.Lock()
	guardada := c.conns[i]
	c.mu.Unlock()
	if guardada != nil {
		return guardada, false, nil
	}
	conn, err := Conectar(c.Dirs[i], c.Timeout)
	if err != nil {
		return nil, false, err
	}
	c.mu.Lock()
	c.conns[i] = conn
	c.mu.Unlock()
	return conn, true, nil
}

func (c *Cluster) descartar(i int) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.conns[i] != nil {
		c.conns[i].Cerrar()
		c.conns[i] = nil
	}
}

// una peticion a un nodo. Si falla una conexion guardada (el nodo la cerro por inactividad) se reconecta
// y se reintenta una vez; si falla una conexion recien abierta, el nodo esta caido.
func (c *Cluster) pedir(i int, pet Peticion) (Respuesta, error) {
	c.turno[i].Lock()
	defer c.turno[i].Unlock()
	for {
		conn, nueva, err := c.conexion(i)
		if err != nil {
			return Respuesta{}, err
		}
		var res Respuesta
		err = conn.Enviar(pet)
		if err == nil {
			err = conn.Recibir(&res)
		}
		if err != nil {
			c.descartar(i)
			if nueva {
				return res, err
			}
			continue
		}
		if res.Error != "" {
			return res, errors.New(res.Error)
		}
		return res, nil
	}
}

// consulta el estado de todos los nodos en paralelo
func (c *Cluster) Estado() []EstadoNodo {
	estados := make([]EstadoNodo, len(c.Dirs))
	var wg sync.WaitGroup
	for i := range c.Dirs {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			inicio := time.Now()
			res, err := c.pedir(i, Peticion{Op: "salud"})
			estados[i] = EstadoNodo{Dir: c.Dirs[i], Nodo: res.Nodo, Activo: err == nil, Filas: res.Filas,
				MsCalculo: float64(time.Since(inicio).Nanoseconds()) / 1e6, Uso: res.Uso}
			if err != nil {
				estados[i].UltimoError = err.Error()
			}
		}(i)
	}
	wg.Wait()
	return estados
}

type parte struct {
	nodo     int
	ini, fin int
	res      Respuesta
	err      error
}

// descenso de gradiente distribuido: por epoca el coordinador envia w, cada nodo devuelve el gradiente de su rango
// y el coordinador suma en orden de rango y actualiza w (unica escritura de los pesos)
func (c *Cluster) Entrenar(nodos, dim, epocas int, tasa float64, informe func(Progreso)) (*ResultadoCluster, error) {
	if nodos < 1 || nodos > len(c.Dirs) {
		nodos = len(c.Dirs)
	}
	inicio := time.Now()
	r := &ResultadoCluster{Nodos: make([]EstadoNodo, nodos)}
	activos := make([]bool, nodos)
	n := -1
	for i := 0; i < nodos; i++ {
		r.Nodos[i].Dir = c.Dirs[i]
		res, err := c.pedir(i, Peticion{Op: "info"})
		if err != nil {
			r.Nodos[i].UltimoError = err.Error()
			continue
		}
		activos[i] = true
		r.Nodos[i].Nodo, r.Nodos[i].Filas, r.Nodos[i].Activo = res.Nodo, res.Filas, true
		if n == -1 {
			n = res.Filas
		} else if res.Filas != n {
			return nil, fmt.Errorf("los nodos tienen distinto numero de filas (%d y %d)", n, res.Filas)
		}
	}
	if n <= 0 {
		return nil, errors.New("ningun nodo disponible")
	}
	r.Filas = n

	w := make([]float64, dim)
	tam := (n + nodos - 1) / nodos
	for e := 0; e < epocas; e++ {
		// fan-out: un rango disjunto por nodo
		resultados := make(chan parte, nodos)
		var wg sync.WaitGroup
		for k := 0; k < nodos; k++ {
			ini, fin := k*tam, (k+1)*tam
			if fin > n {
				fin = n
			}
			wg.Add(1)
			go func(k, ini, fin int) {
				defer wg.Done()
				p := parte{nodo: k, ini: ini, fin: fin, err: errors.New("nodo inactivo")}
				if activos[k] {
					p.res, p.err = c.pedir(k, Peticion{Op: "gradiente", Pesos: w, Ini: ini, Fin: fin})
				}
				resultados <- p
			}(k, ini, fin)
		}
		go func() { wg.Wait(); close(resultados) }()

		// fan-in
		partes := make([]parte, nodos)
		for p := range resultados {
			partes[p.nodo] = p
		}
		// rangos de nodos caidos: se reasignan al siguiente nodo vivo
		for k := range partes {
			if partes[k].err == nil {
				r.Nodos[k].Peticiones++
				r.Nodos[k].MsCalculo += partes[k].res.Ms
				continue
			}
			if activos[k] {
				activos[k] = false
				r.Nodos[k].Activo = false
				r.Nodos[k].Fallos++
				r.Nodos[k].UltimoError = partes[k].err.Error()
			}
			ok := false
			for j := 1; j < nodos && !ok; j++ {
				otro := (k + j) % nodos
				if !activos[otro] {
					continue
				}
				res, err := c.pedir(otro, Peticion{Op: "gradiente", Pesos: w, Ini: partes[k].ini, Fin: partes[k].fin})
				if err != nil {
					activos[otro] = false
					r.Nodos[otro].Activo = false
					r.Nodos[otro].Fallos++
					r.Nodos[otro].UltimoError = err.Error()
					continue
				}
				partes[k].res, partes[k].err, ok = res, nil, true
				r.Reasignaciones++
				r.Nodos[otro].Peticiones++
				r.Nodos[otro].MsCalculo += res.Ms
			}
			if !ok {
				return nil, fmt.Errorf("epoca %d: no queda ningun nodo para el rango [%d, %d)", e+1, partes[k].ini, partes[k].fin)
			}
		}

		suma := make([]float64, dim)
		perdida := 0.0
		for k := 0; k < nodos; k++ { // orden fijo
			for j := range suma {
				suma[j] += partes[k].res.Grad[j]
			}
			perdida += partes[k].res.Perdida
		}
		for j := range w {
			w[j] -= tasa * suma[j] / float64(n)
		}
		perdida /= float64(n)
		r.Perdidas = append(r.Perdidas, perdida)
		if informe != nil {
			informe(Progreso{Epoca: e + 1, Epocas: epocas, Perdida: perdida, Ms: float64(time.Since(inicio).Nanoseconds()) / 1e6,
				Reasignaciones: r.Reasignaciones, Nodos: append([]EstadoNodo(nil), r.Nodos...)})
		}
	}
	r.Pesos = w
	r.Ms = float64(time.Since(inicio).Nanoseconds()) / 1e6
	return r, nil
}
