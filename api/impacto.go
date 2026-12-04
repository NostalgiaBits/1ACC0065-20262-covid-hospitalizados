package main

import (
	"bufio"
	"fmt"
	"math"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"covid-hospitalizados/comun"
)

// pacientes reales del conjunto de prueba (nunca usados para entrenar), con su desenlace
type pacienteReal struct {
	comun.Paciente
	Fallecido bool
}

type Poblacion struct {
	pacientes []pacienteReal
	X         [][]float64

	mu      sync.Mutex
	version int
	cache   *Impacto
}

func CargarPoblacion(ruta string, cb *comun.Codebook) (*Poblacion, error) {
	f, err := os.Open(ruta)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	p := &Poblacion{}
	sc := bufio.NewScanner(f)
	sc.Scan() // encabezado
	for sc.Scan() {
		linea := strings.TrimSpace(sc.Text())
		x := make([]float64, cb.Dimension())
		y, err := cb.Codificar(linea, x)
		if err != nil {
			continue
		}
		c := strings.Split(linea, ",")
		edad, _ := strconv.Atoi(c[1])
		dosis, _ := strconv.Atoi(c[3])
		p.pacientes = append(p.pacientes, pacienteReal{comun.Paciente{Edad: edad, Sexo: c[2], DosisPrevias: dosis, Fabricante: c[4],
			Departamento: c[5], Periodo: c[6]}, y == 1})
		p.X = append(p.X, x)
	}
	if len(p.pacientes) == 0 {
		return nil, fmt.Errorf("%s sin pacientes validos", ruta)
	}
	return p, sc.Err()
}

type Grupo struct {
	Grupo       string  `json:"grupo"`
	Pacientes   int     `json:"pacientes"`
	Fallecidos  int     `json:"fallecidos"`
	TasaReal    float64 `json:"tasa_real"`
	RiesgoMedio float64 `json:"riesgo_medio"`
	Priorizados int     `json:"priorizados"`
}

type Impacto struct {
	Pregunta             string  `json:"pregunta"`
	ModeloVersion        int     `json:"modelo_version"`
	Pacientes            int     `json:"pacientes"`
	Fallecidos           int     `json:"fallecidos"`
	TasaMortalidad       float64 `json:"tasa_mortalidad"`
	Umbral               float64 `json:"umbral"`
	Priorizados          int     `json:"priorizados"`
	FallecidosDetectados int     `json:"fallecidos_detectados"`
	PctDetectados        float64 `json:"pct_detectados"`
	Precision            float64 `json:"precision"`
	FallecidosEsperados  float64 `json:"fallecidos_esperados"`
	PorEdad              []Grupo `json:"por_edad"`
	PorDosis             []Grupo `json:"por_dosis"`
	PorPeriodo           []Grupo `json:"por_periodo"`
	PorDepartamento      []Grupo `json:"por_departamento"`
	Ms                   float64 `json:"ms"`
	Aviso                string  `json:"aviso"`
}

func grupoEdad(e int) string {
	switch {
	case e < 30:
		return "0-29"
	case e < 45:
		return "30-44"
	case e < 60:
		return "45-59"
	case e < 75:
		return "60-74"
	}
	return "75+"
}

func agrupar(pac []pacienteReal, prob []float64, umbral float64, clave func(pacienteReal) string, orden []string) []Grupo {
	idx := map[string]*Grupo{}
	for i, p := range pac {
		k := clave(p)
		g, ok := idx[k]
		if !ok {
			g = &Grupo{Grupo: k}
			idx[k] = g
		}
		g.Pacientes++
		g.RiesgoMedio += prob[i]
		if p.Fallecido {
			g.Fallecidos++
		}
		if prob[i] >= umbral {
			g.Priorizados++
		}
	}
	var res []Grupo
	agregar := func(g *Grupo) {
		g.TasaReal = redondear(float64(g.Fallecidos) / float64(g.Pacientes))
		g.RiesgoMedio = redondear(g.RiesgoMedio / float64(g.Pacientes))
		res = append(res, *g)
	}
	if orden != nil {
		for _, k := range orden {
			if g, ok := idx[k]; ok {
				agregar(g)
			}
		}
		return res
	}
	for _, g := range idx {
		agregar(g)
	}
	sort.Slice(res, func(a, b int) bool { return res[a].TasaReal > res[b].TasaReal })
	return res
}

func umbralDe(m *comun.Modelo) float64 {
	if m.MetricasF1.Umbral > 0 {
		return m.MetricasF1.Umbral
	}
	return 0.5
}

func (pb *Poblacion) calcular(m *comun.Modelo, version int) *Impacto {
	pb.mu.Lock()
	defer pb.mu.Unlock()
	if pb.cache != nil && pb.version == version {
		return pb.cache
	}
	inicio := time.Now()
	prob := comun.Predecir(pb.X, m.Pesos, 4) // en paralelo, como en el entrenamiento
	umbral := umbralDe(m)
	im := &Impacto{Pregunta: "¿A qué pacientes hospitalizados por COVID-19 conviene vigilar más de cerca desde el ingreso?",
		ModeloVersion: version, Pacientes: len(pb.pacientes), Umbral: redondear(umbral), Aviso: aviso}
	for i, p := range pb.pacientes {
		im.FallecidosEsperados += prob[i]
		if p.Fallecido {
			im.Fallecidos++
		}
		if prob[i] >= umbral {
			im.Priorizados++
			if p.Fallecido {
				im.FallecidosDetectados++
			}
		}
	}
	im.TasaMortalidad = redondear(float64(im.Fallecidos) / float64(im.Pacientes))
	im.PctDetectados = redondear(100 * float64(im.FallecidosDetectados) / math.Max(1, float64(im.Fallecidos)))
	im.Precision = redondear(float64(im.FallecidosDetectados) / math.Max(1, float64(im.Priorizados)))
	im.FallecidosEsperados = math.Round(im.FallecidosEsperados)
	im.PorEdad = agrupar(pb.pacientes, prob, umbral, func(p pacienteReal) string { return grupoEdad(p.Edad) },
		[]string{"0-29", "30-44", "45-59", "60-74", "75+"})
	im.PorDosis = agrupar(pb.pacientes, prob, umbral, func(p pacienteReal) string { return strconv.Itoa(min(p.DosisPrevias, 3)) },
		[]string{"0", "1", "2", "3"})
	im.PorPeriodo = agrupar(pb.pacientes, prob, umbral, func(p pacienteReal) string { return p.Periodo },
		[]string{"2020-S1", "2020-S2", "2021-S1", "2021-S2", "2022+"})
	im.PorDepartamento = agrupar(pb.pacientes, prob, umbral, func(p pacienteReal) string { return p.Departamento }, nil)
	im.Ms = redondear(float64(time.Since(inicio).Microseconds()) / 1000)
	pb.cache, pb.version = im, version
	return im
}

func (s *Servidor) verImpacto(w http.ResponseWriter, r *http.Request) {
	if s.poblacion == nil {
		fallo(w, "no hay conjunto de prueba cargado", http.StatusServiceUnavailable)
		return
	}
	m, v := s.vigente()
	responder(w, http.StatusOK, s.poblacion.calcular(m, v))
}

// escenario: los pacientes desde cierta edad con menos dosis de las indicadas pasan a tenerlas
func (s *Servidor) simular(w http.ResponseWriter, r *http.Request) {
	if s.poblacion == nil {
		fallo(w, "no hay conjunto de prueba cargado", http.StatusServiceUnavailable)
		return
	}
	in := struct {
		EdadMinima int    `json:"edad_minima"`
		Dosis      int    `json:"dosis"`
		Fabricante string `json:"fabricante"`
	}{EdadMinima: 60, Dosis: 3, Fabricante: "PFIZER"}
	if r.ContentLength != 0 && !leerJSON(w, r, &in) {
		return
	}
	in.Fabricante = strings.ToUpper(strings.TrimSpace(in.Fabricante))
	valido := false
	for _, f := range s.cb.Fabricante {
		valido = valido || (f == in.Fabricante && f != "NINGUNA")
	}
	if in.EdadMinima < 0 || in.EdadMinima > 120 || in.Dosis < 1 || in.Dosis > 3 || !valido {
		fallo(w, "parametros invalidos: edad_minima 0..120, dosis 1..3 y un fabricante de GET /modelo (no NINGUNA)", http.StatusBadRequest)
		return
	}
	inicio := time.Now()
	m, v := s.vigente()
	pb := s.poblacion
	var cambiados []int
	var X [][]float64
	for i, p := range pb.pacientes {
		if p.Edad >= in.EdadMinima && p.DosisPrevias < in.Dosis {
			q := p.Paciente
			q.DosisPrevias = in.Dosis
			if q.Fabricante == "NINGUNA" {
				q.Fabricante = in.Fabricante
			}
			x := make([]float64, s.cb.Dimension())
			if err := s.cb.CodificarPaciente(q, x); err != nil {
				continue
			}
			cambiados = append(cambiados, i)
			X = append(X, x)
		}
	}
	antes := comun.Predecir(pb.X, m.Pesos, 4)
	despues := comun.Predecir(X, m.Pesos, 4)
	totalAntes, totalDespues := 0.0, 0.0
	for _, p := range antes {
		totalAntes += p
	}
	totalDespues = totalAntes
	for k, i := range cambiados {
		totalDespues += despues[k] - antes[i]
	}
	responder(w, http.StatusOK, map[string]any{"modelo_version": v, "escenario": in, "pacientes": len(pb.pacientes),
		"pacientes_afectados": len(cambiados), "fallecidos_esperados_antes": math.Round(totalAntes),
		"fallecidos_esperados_despues": math.Round(totalDespues), "fallecimientos_evitables": math.Round(totalAntes - totalDespues),
		"reduccion_pct": redondear(100 * (totalAntes - totalDespues) / math.Max(1, totalAntes)),
		"ms":            redondear(float64(time.Since(inicio).Microseconds()) / 1000),
		"advertencia": "Estimacion basada en la asociacion observada entre vacunacion previa y mortalidad en los datos del MINSA; " +
			"no es un efecto causal ni reemplaza un estudio clinico."})
}
