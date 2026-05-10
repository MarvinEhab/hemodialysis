import { useState, useEffect, useRef, useCallback } from "react";
import "./App.css";

const NORMAL_RANGES = {
  flow:     { min: 100, max: 450 },
  pressure: { min: 50,  max: 200 },
  temp:     { min: 35.5, max: 38.5 },
  uf:       { min: 0,   max: 480 },
  cond:     { min: 13.0, max: 15.0 },
};

function lerp(a, b, t) { return a + (b - a) * t; }
function rand(min, max) { return min + Math.random() * (max - min); }
function isOutOfRange(val, key) {
  return val < NORMAL_RANGES[key].min || val > NORMAL_RANGES[key].max;
}

function MetricCard({ label, value, unit, barPct, barColor, alarm, icon }) {
  return (
    <div className={`metric-card ${alarm ? "alarm-card" : ""}`}>
      <div className="metric-label">
        <span className="metric-icon">{icon}</span>
        {label}
        {alarm && <span className="alarm-dot">!</span>}
      </div>
      <div className="metric-value">{value}</div>
      <div className="metric-unit">{unit}</div>
      <div className="metric-bar">
        <div
          className="metric-bar-fill"
          style={{
            width: `${Math.min(Math.max(barPct, 0), 100).toFixed(1)}%`,
            background: alarm ? "#E24B4A" : barColor,
          }}
        />
      </div>
    </div>
  );
}

function DetectorCard({ id, name, icon, triggered, statusText }) {
  return (
    <div className={`detector-card ${triggered ? "triggered" : "ok"}`}>
      <div className="detector-icon" style={{ color: triggered ? "#A32D2D" : "#3B6D11" }}>
        {icon}
      </div>
      <div className="detector-name">{name}</div>
      <div className={`detector-status ${triggered ? "status-alert" : "status-ok"}`}>
        {triggered ? "⚠ ALARM" : statusText}
      </div>
    </div>
  );
}

function SliderRow({ label, min, max, step, value, unit, onChange }) {
  return (
    <div className="slider-row">
      <span className="slider-label">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(+e.target.value)} />
      <span className="slider-val">{typeof value === "number" && step < 1 ? value.toFixed(1) : value} {unit}</span>
    </div>
  );
}

export default function App() {
  const [running, setRunning] = useState(false);
  const [sessionSec, setSessionSec] = useState(0);
  const [alarmActive, setAlarmActive] = useState(false);
  const [alarmAcknowledged, setAlarmAcknowledged] = useState(false);

  // Targets (from sliders)
  const [targetFlow, setTargetFlow]   = useState(300);
  const [targetUF,   setTargetUF]     = useState(200);
  const [targetTemp, setTargetTemp]   = useState(37.0);

  // Current simulated values
  const [metrics, setMetrics] = useState({
    flow: 0, pressure: 0, temp: 0, uf: 0, cond: 0, removed: 0,
  });

  // Detectors
  const [detectors, setDetectors] = useState({
    blood: false, air: false, clot: false,
  });

  // Alarm log
  const [alarmLog, setAlarmLog] = useState([
    { time: "--:--", msg: "System ready. Press Start to begin session.", type: "info" },
  ]);

  const metricsRef    = useRef(metrics);
  const runningRef    = useRef(running);
  const detectorsRef  = useRef(detectors);
  const fluidRef      = useRef(0);

  metricsRef.current   = metrics;
  runningRef.current   = running;
  detectorsRef.current = detectors;

  const addLog = useCallback((msg, type = "info") => {
    const now = new Date();
    const t = now.getHours().toString().padStart(2, "0") + ":" + now.getMinutes().toString().padStart(2, "0");
    setAlarmLog(prev => [{ time: t, msg, type }, ...prev].slice(0, 40));
  }, []);

  // Timer
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setSessionSec(s => s + 1), 1000);
    return () => clearInterval(id);
  }, [running]);

  // Simulation loop
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const prev = metricsRef.current;
      const newFlow     = lerp(prev.flow,     targetFlow + rand(-8, 8),   0.35);
      const newPressure = lerp(prev.pressure, 120        + rand(-10, 10), 0.3);
      const newTemp     = lerp(prev.temp,     targetTemp + rand(-0.2, 0.2), 0.25);
      const newUF       = lerp(prev.uf,       targetUF   + rand(-15, 15), 0.3);
      const newCond     = lerp(prev.cond,     13.8       + rand(-0.4, 0.4), 0.3);
      fluidRef.current += newUF / 4500;

      const newMetrics = {
        flow:     newFlow,
        pressure: newPressure,
        temp:     newTemp,
        uf:       newUF,
        cond:     newCond,
        removed:  fluidRef.current,
      };
      setMetrics(newMetrics);

      // Check alarms
      const bloodLeak  = isOutOfRange(newTemp, "temp");
      const airBubble  = isOutOfRange(newCond, "cond");
      const filterClot = isOutOfRange(newPressure, "pressure");

      const prevDet = detectorsRef.current;
      if (bloodLeak  && !prevDet.blood) addLog("⚠ Temp out of range — check dialysate circuit!", "danger");
      if (airBubble  && !prevDet.air)   addLog("⚠ Conductivity abnormal — possible air / leak!", "danger");
      if (filterClot && !prevDet.clot)  addLog("⚠ Venous pressure high — possible filter clotting!", "danger");
      if (!bloodLeak  && prevDet.blood)  addLog("Blood leak detector cleared.", "info");
      if (!airBubble  && prevDet.air)    addLog("Air bubble detector cleared.", "info");
      if (!filterClot && prevDet.clot)   addLog("Filter clotting detector cleared.", "info");

      setDetectors({ blood: bloodLeak, air: airBubble, clot: filterClot });

      const anyAlarm = bloodLeak || airBubble || filterClot;
      setAlarmActive(anyAlarm);
      if (anyAlarm) setAlarmAcknowledged(false);
    }, 800);
    return () => clearInterval(id);
  }, [running, targetFlow, targetUF, targetTemp, addLog]);

  function startMachine() {
    if (running) return;
    fluidRef.current = 0;
    setSessionSec(0);
    setMetrics({ flow: 0, pressure: 0, temp: 0, uf: 0, cond: 0, removed: 0 });
    setDetectors({ blood: false, air: false, clot: false });
    setAlarmActive(false);
    setAlarmAcknowledged(false);
    setRunning(true);
    addLog("Session started.", "info");
  }

  function stopMachine() {
    setRunning(false);
    setMetrics({ flow: 0, pressure: 0, temp: 0, uf: 0, cond: 0, removed: 0 });
    setDetectors({ blood: false, air: false, clot: false });
    setAlarmActive(false);
    addLog("Session stopped by operator.", "info");
  }

  function acknowledgeAlarms() {
    setAlarmAcknowledged(true);
    addLog("Alarms acknowledged by operator.", "warning");
  }

  function triggerTestAlarm() {
    addLog("TEST: Air bubble detected in venous line!", "danger");
    setDetectors(d => ({ ...d, air: true }));
    setAlarmActive(true);
    setAlarmAcknowledged(false);
    setTimeout(() => {
      setDetectors(d => ({ ...d, air: false }));
      setAlarmActive(false);
      addLog("Test alarm cleared.", "info");
    }, 4000);
  }

  const formatTime = (s) => {
    const h = Math.floor(s / 3600).toString().padStart(2, "0");
    const m = Math.floor((s % 3600) / 60).toString().padStart(2, "0");
    const sec = (s % 60).toString().padStart(2, "0");
    return `${h}:${m}:${sec}`;
  };

  const showBanner = alarmActive && !alarmAcknowledged;
  const statusLabel = !running ? "Stopped" : alarmActive ? "ALARM" : "Running";
  const statusClass = !running ? "status-stopped" : alarmActive ? "status-alarm" : "status-running";

  return (
    <div className="app">
      {/* Header */}
      <div className="hd-header">
        <div>
          <div className="hd-title">🩸 Hemodialysis Machine Simulator</div>
          <div className="hd-subtitle">
            Session timer: <strong>{formatTime(sessionSec)}</strong> &nbsp;|&nbsp; Patient: Demo Patient
          </div>
        </div>
        <div className={`status-badge ${statusClass}`}>
          <span className={`dot ${running ? (alarmActive ? "dot-alarm" : "dot-running") : ""}`} />
          {statusLabel}
        </div>
      </div>

      {/* Alarm banner */}
      {showBanner && (
        <div className="alarm-banner">
          ⚠ ALARM: Critical condition detected! Check detectors below.
        </div>
      )}

      {/* Metrics */}
      <div className="metrics-grid">
        <MetricCard label="Blood flow rate"   value={Math.round(metrics.flow)}     unit="ml/min" barPct={metrics.flow / 500 * 100}         barColor="#378ADD" alarm={isOutOfRange(metrics.flow, "flow")}         icon="💉" />
        <MetricCard label="Venous pressure"   value={Math.round(metrics.pressure)} unit="mmHg"   barPct={metrics.pressure / 250 * 100}     barColor="#1D9E75" alarm={isOutOfRange(metrics.pressure, "pressure")} icon="📊" />
        <MetricCard label="Dialysate temp"    value={metrics.temp.toFixed(1)}      unit="°C"     barPct={(metrics.temp - 34) / 6 * 100}    barColor="#EF9F27" alarm={isOutOfRange(metrics.temp, "temp")}         icon="🌡️" />
        <MetricCard label="Ultrafiltration"   value={Math.round(metrics.uf)}       unit="ml/hr"  barPct={metrics.uf / 500 * 100}           barColor="#D4537E" alarm={isOutOfRange(metrics.uf, "uf")}             icon="🧪" />
        <MetricCard label="Conductivity"      value={metrics.cond.toFixed(1)}      unit="mS/cm"  barPct={(metrics.cond - 12) / 4 * 100}    barColor="#7F77DD" alarm={isOutOfRange(metrics.cond, "cond")}         icon="⚡" />
        <MetricCard label="Fluid removed"     value={Math.round(metrics.removed)}  unit="ml"     barPct={metrics.removed / 3000 * 100}     barColor="#185FA5" alarm={metrics.removed > 2500}                      icon="💧" />
      </div>

      {/* Safety Detectors */}
      <div className="section-title">Safety Detectors</div>
      <div className="detectors-grid">
        <DetectorCard id="blood" name="Blood Leak Detector"  icon="🔴" triggered={detectors.blood} statusText="Normal" />
        <DetectorCard id="air"   name="Air Bubble Detector"  icon="🫧" triggered={detectors.air}   statusText="Clear"  />
        <DetectorCard id="clot"  name="Filter Clotting"      icon="🔬" triggered={detectors.clot}  statusText="Normal" />
      </div>

      {/* Sliders */}
      <div className="section-title">Set Parameters</div>
      <div className="slider-section">
        <SliderRow label="Blood flow (ml/min)"     min={100} max={500} step={10}  value={targetFlow} unit="ml/min" onChange={setTargetFlow} />
        <SliderRow label="Ultrafiltration (ml/hr)" min={0}   max={500} step={10}  value={targetUF}   unit="ml/hr"  onChange={setTargetUF}   />
        <SliderRow label="Dialysate temp (°C)"     min={35}  max={40}  step={0.1} value={targetTemp} unit="°C"     onChange={setTargetTemp} />
      </div>

      {/* Controls */}
      <div className="controls-row">
        <button className="ctrl-btn btn-start" onClick={startMachine} disabled={running}>▶ Start Session</button>
        <button className="ctrl-btn btn-stop"  onClick={stopMachine}  disabled={!running}>⏹ Stop Session</button>
        <button className="ctrl-btn btn-ack"   onClick={acknowledgeAlarms}>🔕 Acknowledge Alarms</button>
        <button className="ctrl-btn btn-test"  onClick={triggerTestAlarm}>🧪 Test Alarm</button>
      </div>

      {/* Alarm Log */}
      <div className="section-title">Alarm Log</div>
      <div className="alarm-log">
        {alarmLog.map((entry, i) => (
          <div key={i} className="alarm-entry">
            <span className="alarm-time">{entry.time}</span>
            <span className={`alarm-msg ${entry.type}`}>{entry.msg}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
