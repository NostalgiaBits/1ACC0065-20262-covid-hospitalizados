package comun

import (
	"math"
	"os"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

// uso de CPU y memoria del proceso; la CPU se mide entre dos lecturas de /proc/self/stat (Linux), -1 si no se puede
type Recursos struct {
	CPU        float64 `json:"cpu_pct" bson:"cpu_pct"`
	MemMB      float64 `json:"mem_mb" bson:"mem_mb"`
	Goroutines int     `json:"goroutines" bson:"goroutines"`
}

var cpu struct {
	sync.Mutex
	ticks, pct float64
	hora       time.Time
	iniciado   bool
}

func ticksCPU() (float64, bool) {
	b, err := os.ReadFile("/proc/self/stat")
	if err != nil {
		return 0, false
	}
	s := string(b)
	i := strings.LastIndexByte(s, ')')
	if i < 0 || i+2 > len(s) {
		return 0, false
	}
	campos := strings.Fields(s[i+2:])
	if len(campos) < 13 {
		return 0, false
	}
	u, err1 := strconv.ParseFloat(campos[11], 64)
	k, err2 := strconv.ParseFloat(campos[12], 64)
	return u + k, err1 == nil && err2 == nil
}

func UsoRecursos() Recursos {
	var m runtime.MemStats
	runtime.ReadMemStats(&m)
	r := Recursos{CPU: -1, MemMB: math.Round(float64(m.Sys)/(1<<20)*10) / 10, Goroutines: runtime.NumGoroutine()}
	t, ok := ticksCPU()
	if !ok {
		return r
	}
	cpu.Lock()
	defer cpu.Unlock()
	ahora := time.Now()
	if !cpu.iniciado {
		cpu.ticks, cpu.hora, cpu.iniciado, cpu.pct = t, ahora, true, 0
	} else if dt := ahora.Sub(cpu.hora).Seconds(); dt >= 0.5 {
		cpu.pct = math.Round((t-cpu.ticks)/100/dt*1000) / 10 // 100 ticks por segundo; 100 % = un nucleo
		cpu.ticks, cpu.hora = t, ahora
	}
	r.CPU = cpu.pct
	return r
}
