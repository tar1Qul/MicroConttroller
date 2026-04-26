/* ============================================================
   Smart Irrigation Dashboard — JavaScript
   ============================================================ */

// ── ESP32 IP Address — change this to your ESP32's IP ───────
const ESP32_IP = localStorage.getItem('esp32_ip') || '192.168.1.100';
const API_BASE = `http://${ESP32_IP}`;
const POLL_INTERVAL = 2000; // ms

let pollTimer = null;
let isConnected = false;
let lastData = null;
let demoTimer = null;
let demoDataObj = null;

// ── DOM References ──────────────────────────────────────────
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// ── Initialize ──────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // Load saved IP into config input
  const ipInput = $('#config-ip');
  if (ipInput) ipInput.value = ESP32_IP;

  // startPolling(); // Disabled by default so we can show the demo
  loadDemo();        // Automatically start the demo to show all data
});

// ── Polling ─────────────────────────────────────────────────
function startPolling() {
  fetchData(); // immediate first call
  pollTimer = setInterval(fetchData, POLL_INTERVAL);
}

async function fetchData() {
  const currentIP = localStorage.getItem('esp32_ip') || '192.168.1.100';
  const url = `http://${currentIP}/api/data`;

  try {
    const resp = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    lastData = data;
    setConnected(true);
    updateUI(data);
  } catch (err) {
    setConnected(false);
    console.warn('[Dashboard] Fetch error:', err.message);
  }
}

// ── Connection Status ───────────────────────────────────────
function setConnected(status) {
  isConnected = status;
  const badge = $('#connection-badge');
  if (!badge) return;

  if (status) {
    badge.className = 'status-badge online';
    badge.innerHTML = '<span class="status-dot"></span> Online';
  } else {
    badge.className = 'status-badge offline';
    badge.innerHTML = '<span class="status-dot"></span> Offline';
  }
}

// ── Update UI ───────────────────────────────────────────────
function updateUI(d) {
  // ── Soil Moisture Card ──
  setText('#soil-moisture', d.soil.moisture_pct);
  setText('#soil-raw', `Raw ADC: ${d.soil.raw}`);

  const gaugeFill = $('#soil-gauge-fill');
  if (gaugeFill) {
    gaugeFill.style.width = d.soil.moisture_pct + '%';
    gaugeFill.className = 'gauge-fill';
    if (d.soil.moisture_pct < 30) gaugeFill.classList.add('dry');
    else if (d.soil.moisture_pct > 75) gaugeFill.classList.add('wet');
  }

  const condChip = $('#soil-condition');
  if (condChip) {
    const cond = d.soil.condition;
    const chipClass = cond === 'ACIDIC' ? 'danger' : cond === 'ALKALINE' ? 'active' : 'warning';
    condChip.className = `chip ${chipClass}`;
    condChip.textContent = cond;
  }

  const warnChip = $('#soil-warning');
  if (warnChip) {
    warnChip.className = d.soil.warning ? 'chip danger' : 'chip off';
    warnChip.textContent = d.soil.warning ? '⚠ Warning' : '✓ Normal';
  }

  // ── LED Card ──
  setLed('#led-red', d.leds.red, 'on-red');
  setLed('#led-yellow', d.leds.yellow, 'on-yellow');
  setLed('#led-green', d.leds.green, 'on-green');

  // ── Pump Card ──
  const pumpChip = $('#pump-status');
  if (pumpChip) {
    pumpChip.className = d.pump.active ? 'chip active' : 'chip off';
    pumpChip.textContent = d.pump.active ? '● Pump Running' : '○ Pump Off';
  }

  // ── Bird Detection Card ──
  setText('#bird-distance', d.bird.distance_cm.toFixed(1));

  const birdChip = $('#bird-status');
  if (birdChip) {
    birdChip.className = d.bird.detected ? 'chip danger' : 'chip active';
    birdChip.textContent = d.bird.detected ? '🐦 Bird Detected!' : '✓ Clear';
  }

  // ── Servo Card ──
  setText('#servo-angle', d.servo.angle + '°');

  const needle = $('#servo-needle');
  if (needle) {
    // Map 0–180° to -90° to +90° rotation
    const rotation = (d.servo.angle - 90);
    needle.style.transform = `rotate(${rotation}deg)`;
  }

  const servoChip = $('#servo-state');
  if (servoChip) {
    const st = d.servo.state;
    const cls = st === 'IDLE' ? 'info' : st === 'FERTILIZE_1' ? 'active' : 'warning';
    servoChip.className = `chip ${cls}`;
    servoChip.textContent = st === 'IDLE' ? 'Idle' : st === 'FERTILIZE_1' ? 'Fertilizer 1' : 'Fertilizer 2';
  }

  // ── Buzzers Card ──
  setBuzzerStatus('#buzzer1-status', d.buzzers.soil_warning, 'Soil Warning');
  setBuzzerStatus('#buzzer2-status', d.buzzers.bird_alert, 'Bird Alert');

  // ── Weather Card ──
  if (d.weather && d.weather.fetched) {
    setText('#wx-temp', d.weather.temp.toFixed(1));
    setText('#wx-desc', d.weather.description);
    setText('#wx-city', d.weather.city);
    setText('#wx-humidity', d.weather.humidity + '%');
    setText('#wx-wind', d.weather.wind_speed.toFixed(1) + ' m/s');
    setText('#wx-pressure', d.weather.pressure + ' hPa');
    setText('#wx-feels', d.weather.feels_like.toFixed(1) + '°C');

    const wxIcon = $('#wx-icon');
    if (wxIcon) wxIcon.src = `https://openweathermap.org/img/wn/${d.weather.icon}@2x.png`;

    // Rain status chip
    const rainChip = $('#wx-rain');
    if (rainChip) {
      rainChip.className = d.weather.is_raining ? 'chip danger' : 'chip active';
      rainChip.textContent = d.weather.is_raining ? '🌧️ Raining — Cover ON' : '☀️ No Rain';
    }

    // Rain servo angle
    if (d.servo && d.servo.rain_servo_angle !== undefined) {
      setText('#wx-rain-servo', d.servo.rain_servo_angle + '°');
    }
  }

  // ── Manual Mode Banner ──
  const banner = $('#manual-banner');
  if (banner) {
    banner.classList.toggle('show', d.system.manual_mode);
  }

  // ── System Info ──
  setText('#sys-uptime', formatUptime(d.system.uptime_ms));
  setText('#sys-rssi', d.system.wifi_rssi + ' dBm');
  setText('#sys-ip', d.system.ip);
}

// ── Helper: Set Text ────────────────────────────────────────
function setText(sel, val) {
  const el = $(sel);
  if (el) el.textContent = val;
}

// ── Helper: Set LED ─────────────────────────────────────────
function setLed(sel, isOn, className) {
  const el = $(sel);
  if (el) {
    el.className = 'led-dot' + (isOn ? ` ${className}` : '');
  }
}

// ── Helper: Buzzer Status ───────────────────────────────────
function setBuzzerStatus(sel, isActive, label) {
  const el = $(sel);
  if (el) {
    el.className = isActive ? 'chip danger' : 'chip off';
    el.textContent = isActive ? `🔊 ${label}` : `🔇 ${label}`;
  }
}

// ── Helper: Format Uptime ───────────────────────────────────
function formatUptime(ms) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}h ${m}m ${sec}s`;
}

// ── Control Commands ────────────────────────────────────────
async function sendCommand(action) {
  const currentIP = localStorage.getItem('esp32_ip') || '192.168.1.100';
  const url = `http://${currentIP}/api/control`;

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
      signal: AbortSignal.timeout(3000),
    });
    const result = await resp.json();
    if (result.ok) {
      console.log(`[CMD] ${action} → OK`);
      fetchData(); // refresh immediately
    }
  } catch (err) {
    console.error(`[CMD] ${action} failed:`, err.message);
    alert('Command failed — is the ESP32 connected?');
  }
}

// ── Save IP Configuration ───────────────────────────────────
function saveIP() {
  const ipInput = $('#config-ip');
  if (!ipInput) return;

  const newIP = ipInput.value.trim();
  if (!newIP) { alert('Please enter a valid IP address'); return; }

  localStorage.setItem('esp32_ip', newIP);

  // Restart polling with new IP
  clearInterval(pollTimer);
  startPolling();

  console.log(`[CONFIG] IP set to: ${newIP}`);
}

// ── Demo Mode (fills UI with sample data and simulates changes) ──
function loadDemo() {
  if (pollTimer) clearInterval(pollTimer);
  if (demoTimer) clearInterval(demoTimer);

  demoDataObj = {
    system: { uptime_ms: 123456789, wifi_rssi: -42, ip: '192.168.1.100', manual_mode: false },
    soil:   { raw: 2800, moisture_pct: 56, condition: 'NEUTRAL', warning: false },
    pump:   { active: false },
    bird:   { detected: false, distance_cm: 87.3 },
    servo:  { state: 'IDLE', angle: 90, rain_servo_angle: 0 },
    buzzers:{ soil_warning: false, bird_alert: false },
    leds:   { red: false, yellow: true, green: false },
    weather:{ fetched: true, city: 'Dhaka', temp: 32.5, feels_like: 36.1, humidity: 72, wind_speed: 3.8, pressure: 1008, description: 'scattered clouds', icon: '03d', is_raining: false }
  };
  
  setConnected(true);
  updateUI(demoDataObj);

  // Simulate small changes every 25 seconds
  demoTimer = setInterval(() => {
    // 1. Update Uptime
    demoDataObj.system.uptime_ms += 25000;

    // 2. Fluctuate Soil Moisture & pH slightly (-2% to +2%)
    let soilChange = Math.floor(Math.random() * 5) - 2;
    demoDataObj.soil.moisture_pct = Math.max(0, Math.min(100, demoDataObj.soil.moisture_pct + soilChange));
    demoDataObj.soil.raw = Math.floor(4095 - (demoDataObj.soil.moisture_pct / 100 * 4095));
    
    if (demoDataObj.soil.raw > 3500) { demoDataObj.soil.condition = 'ACIDIC'; }
    else if (demoDataObj.soil.raw < 1800) { demoDataObj.soil.condition = 'ALKALINE'; }
    else { demoDataObj.soil.condition = 'NEUTRAL'; }

    // 3. Fluctuate Motion (Bird Distance) slightly (-5cm to +5cm)
    let distChange = (Math.random() * 10) - 5;
    demoDataObj.bird.distance_cm = Math.max(5, Math.min(200, demoDataObj.bird.distance_cm + distChange));
    demoDataObj.bird.detected = (demoDataObj.bird.distance_cm < 30);

    // 4. Fluctuate Humidity slightly (-1% to +1%)
    let humChange = Math.floor(Math.random() * 3) - 1;
    demoDataObj.weather.humidity = Math.max(0, Math.min(100, demoDataObj.weather.humidity + humChange));
    
    // 5. Fluctuate Rain Level (chance to start/stop raining)
    if (Math.random() > 0.9) { 
      demoDataObj.weather.is_raining = !demoDataObj.weather.is_raining;
      demoDataObj.servo.rain_servo_angle = demoDataObj.weather.is_raining ? 180 : 0;
    }

    updateUI(demoDataObj);
  }, 25000); // 25 seconds difference
}
