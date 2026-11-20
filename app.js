// Интерфейс отвечает за поля, график и воспроизведение.
// Все вычисления механики находятся в physics.py. Здесь подключена его браузерная сборка.
import { BALLS, simulate, at_time, speed, drag_factor } from "./browser/physics.js";

const byId = id => document.getElementById(id);
const ballNames = {football: "Футбольный мяч", tennis: "Теннисный мяч", bowling: "Шар для боулинга"};
const format = (value, digits = 2) => (Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value)
  .toLocaleString("ru-RU", {minimumFractionDigits: digits, maximumFractionDigits: digits});
const parameters = [
  {id: "angle", label: "Угол броска", unit: "°", min: -90, max: 90, start: 45},
  {id: "speed", label: "Начальная скорость", unit: "м/с", min: 0, max: 40, start: 20},
  {id: "height", label: "Начальная высота", unit: "м", min: 0, max: 30, start: 2},
];

let flight, landing, currentTime = 0;
let screenX, screenY, groundY;
let frame = null, playbackStart = 0, resume = false;
const svgNS = "http://www.w3.org/2000/svg";

// Подписи и деления графика рисуем в его фактических экранных размерах.
function svgElement(parent, tag, attributes, text) {
  const element = document.createElementNS(svgNS, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  parent.appendChild(element);
  return element;
}

function rangeFill(input) {
  const fraction = (input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min));
  input.style.setProperty("--fill", (Number.isFinite(fraction) ? fraction * 100 : 0) + "%");
}

// У каждого параметра два равноправных способа ввода: ползунок и точное число.
for (const p of parameters) {
  const row = document.createElement("div");
  row.className = "parameter";
  row.innerHTML = `<div class="param-head"><label for="${p.id}">${p.label}</label>
    <div class="value-box"><input id="${p.id}-number" aria-label="${p.label}, ${p.unit}" type="number"
    step="0.1" min="${p.min}" max="${p.max}" value="${p.start}"><span>${p.unit}</span></div></div>
    <input id="${p.id}" type="range" step="0.1" min="${p.min}" max="${p.max}" value="${p.start}">`;
  byId("parameters").appendChild(row);
  const slider = byId(p.id), number = byId(p.id + "-number");
  slider.addEventListener("input", () => {
    number.value = slider.value;
    number.setCustomValidity("");
    refresh();
  });
  const updateNumber = () => {
    if (!number.value || !number.validity.valid) {
      number.setCustomValidity(`Введите число от ${p.min} до ${p.max} с шагом 0,1.`);
      number.reportValidity();
      return;
    }
    slider.value = number.value;
    refresh();
  };
  number.required = true;
  number.addEventListener("input", () => {
    number.setCustomValidity("");
    if (number.value && number.validity.valid) {
      slider.value = number.value;
      refresh();
    }
  });
  number.addEventListener("change", updateNumber);
}

function selectedBall() {
  return document.querySelector('input[name="ball"]:checked').value;
}

function refresh() {
  stop();
  resume = false;
  byId("point-tip").hidden = true;
  const ball = selectedBall();
  const [angle, velocity, height] = parameters.map(p => byId(p.id).valueAsNumber);
  flight = simulate(ball, angle, velocity, height, byId("air").checked);
  landing = flight.samples.at(-1);
  currentTime = 0;
  for (const p of parameters) rangeFill(byId(p.id));
  byId("distance").textContent = format(landing[1]);
  byId("peak").textContent = format(flight.apex[2]);
  byId("duration").textContent = format(landing[0]);
  byId("plot-ball").textContent = ballNames[ball];
  const b = BALLS[ball];
  byId("ball-spec").textContent = `Масса ${Math.round(b.mass * 1000).toLocaleString("ru-RU")} г · диаметр ${format(b.diameter * 100, 1)} см`;
  byId("ball-data").textContent = `${ballNames[ball]} · масса ${format(b.mass, 3)} кг · диаметр ${format(b.diameter * 100, 1)} см · Cᴅ = ${format(b.cd)} · k = ${format(drag_factor(b), 5)} кг/м.`;
  byId("timeline").max = landing[0];
  byId("timeline").disabled = landing[0] === 0;
  byId("play").disabled = landing[0] === 0;
  byId("time-error").textContent = landing[0] === 0 ? "Мяч уже на земле. Увеличьте высоту или бросьте мяч вверх." : "";
  drawChart();
}

// Округлённый шаг сетки: 1, 2, 5 или 10, умноженные на степень десяти.
function niceStep(value) {
  const power = 10 ** Math.floor(Math.log10(value));
  const base = value / power;
  return (base <= 1 ? 1 : base <= 2 ? 2 : base <= 5 ? 5 : 10) * power;
}

function drawChart() {
  const plot = byId("plot"), grid = byId("grid"), curve = byId("curve");
  const width = plot.clientWidth, height = plot.clientHeight;
  if (!width || !height) return;
  plot.setAttribute("viewBox", `0 0 ${width} ${height}`);
  grid.replaceChildren(); curve.replaceChildren();
  const left = 46, right = width - 16, top = 29;
  groundY = height - 35;
  // Одинаковый масштаб по обеим осям сохраняет действительный угол броска.
  const scale = Math.min((right-left)/Math.max(landing[1]*1.07, 1), (groundY-top)/Math.max(flight.apex[2]*1.15, 1));
  screenX = x => left + x * scale;
  screenY = y => groundY - y * scale;
  const spacing = niceStep(Math.max(39, (right-left)/10) / scale);
  const maxX = (right-left) / scale, maxY = (groundY-top) / scale;
  const line = (parent, x1, y1, x2, y2, stroke, extra={}) =>
    svgElement(parent, "line", {x1,y1,x2,y2,stroke,...extra});
  const label = (parent, x, y, value, extra={}) =>
    svgElement(parent, "text", {x,y,fill:"#c0d0c1","font-size":12,...extra}, value);
  // Крупные деления подписаны в метрах. Тонкая сетка делит каждое деление на пять.
  for (let i=0; i*spacing/5 <= maxX; i++) {
    const x = i*spacing/5, px = screenX(x);
    line(grid,px,top,px,groundY,i%5 ? "#273b31" : "#385043");
    if (i%5===0) label(grid,px,groundY+17,Number(x.toPrecision(5)).toLocaleString("ru-RU"),{"text-anchor":"middle"});
  }
  for (let i=0; i*spacing/5 <= maxY; i++) {
    const y = i*spacing/5, py = screenY(y);
    line(grid,left,py,right,py,i%5 ? "#273b31" : "#385043");
    if (i%5===0) label(grid,left-7,py+4,Number(y.toPrecision(5)).toLocaleString("ru-RU"),{"text-anchor":"end"});
  }
  line(grid,left,top,left,groundY,"#718775");
  line(grid,left,groundY,right,groundY,"#718775");
  label(grid,left,16,"Высота y, м"); label(grid,right,height-2,"Расстояние x, м",{"text-anchor":"end"});
  const path = flight.samples.map((p,i) => (i ? "L":"M") + screenX(p[1]).toFixed(2) + " " + screenY(p[2]).toFixed(2)).join(" ");
  svgElement(curve,"path",{d:path,fill:"none",stroke:"#cef581","stroke-width":3,"stroke-linejoin":"round"});
  // У вершины ставим ориентир и проводим вертикаль до земли.
  const [ta, xa, ya] = flight.apex;
  if (ta > 0 && landing[0] > ta) {
    const x = screenX(xa), y = screenY(ya);
    line(curve,x,y+5,x,groundY,"#7b926f",{"stroke-dasharray":"3 5"});
    svgElement(curve,"circle",{cx:x,cy:y,r:3.5,fill:"#1c3025",stroke:"#d4ef9b","stroke-width":2});
    label(curve,Math.min(x+7,right-54),y-9,"Вершина",{fill:"#d3e8b4"});
  }
  svgElement(curve,"circle",{cx:screenX(landing[1]),cy:groundY,r:4,fill:"#d8efae",stroke:"#1d3026","stroke-width":2});
  showTime(currentTime);
}

function showTime(seconds) {
  currentTime = Math.max(0, Math.min(seconds, landing[0]));
  const [t,x,y,vx,vy] = at_time(flight,currentTime);
  byId("timeline").value = t;
  rangeFill(byId("timeline"));
  byId("timeline").setAttribute("aria-valuetext",format(t)+" с");
  byId("moment").textContent = format(t)+" с";
  if (document.activeElement !== byId("seconds")) byId("seconds").value = format(t);
  for (const [id, value] of Object.entries({px:x,py:y,pv:speed(vx,vy),pvx:vx,pvy:vy})) byId(id).textContent = format(value);
  const marker = byId("marker");
  marker.replaceChildren();
  const cx = screenX(x), cy = screenY(y);
  // Подсказка возле выбранной точки особенно удобна на телефоне.
  const tip = byId("point-tip");
  if (!tip.hidden) {
    tip.textContent = `t = ${format(t)} с
(x; y) = (${format(x)}; ${format(y)}) м
|v| = ${format(speed(vx,vy))} м/с
vₓ = ${format(vx)} м/с · vᵧ = ${format(vy)} м/с`;
    tip.style.left = Math.max(0, cx + 14 + tip.offsetWidth < byId("plot").clientWidth ? cx + 14 : cx - tip.offsetWidth - 14) + "px";
    tip.style.top = Math.max(0,Math.min(cy - 15, byId("plot").clientHeight-tip.offsetHeight)) + "px";
  }
  svgElement(marker,"circle",{cx,cy,r:11,fill:"#c9f281","fill-opacity":0.18});
  svgElement(marker,"circle",{cx,cy,r:5.5,fill:"#e5ffab",stroke:"#31452b","stroke-width":2});
}

function setPlayLabel(text, icon) {
  byId("play").querySelector("span").textContent = text;
  byId("play").querySelector("use").setAttribute("href","#i-"+icon);
}

function stop() {
  if (frame !== null) clearTimeout(frame);
  frame = null;
  setPlayLabel("Пуск","play");
}

function chooseTime(seconds, explain = false) {
  byId("point-tip").hidden = !explain;
  stop();
  resume = seconds > 0 && seconds < landing[0];
  setPlayLabel(resume ? "Продолжить" : "Пуск","play");
  byId("time-error").textContent = "";
  showTime(seconds);
}

// Время анимации берём из часов браузера, поэтому скорость полёта
// не зависит от частоты обновления экрана.
function animate() {
  const elapsed = (performance.now()-playbackStart)/1000;
  showTime(elapsed);
  if (elapsed >= landing[0]) {
    stop(); resume = false; setPlayLabel("Ещё раз","play");
  } else {
    frame = setTimeout(animate, 20);
  }
}

byId("play").addEventListener("click", () => {
  for (const p of parameters) if (!byId(p.id+"-number").reportValidity()) return;
  if (frame !== null) { chooseTime(currentTime); return; }
  byId("time-error").textContent = "";
  byId("point-tip").hidden = true;
  playbackStart = performance.now() - (resume ? currentTime*1000 : 0);
  setPlayLabel("Пауза","pause");
  frame = setTimeout(animate, 20);
});
byId("timeline").addEventListener("input", event => chooseTime(event.target.valueAsNumber));

// При вертикальном броске две точки могут лежать на одном месте.
// Если расстояния почти равны, выбираем момент ближе к текущему времени.
byId("plot").addEventListener("click", event => {
  const rect = byId("plot").getBoundingClientRect();
  const mx = event.clientX-rect.left, my = event.clientY-rect.top;
  // Весь кружок приземления выбирает само касание. Координаты мыши
  // округляются до пикселя и могут оказаться чуть раньше последнего узла.
  if (Math.hypot(screenX(landing[1])-mx, groundY-my) <= 4) {
    chooseTime(landing[0], true);
    return;
  }
  let closest = Infinity, chosen = currentTime;
  for (const [t,x,y] of flight.samples) {
    const distance = Math.hypot(screenX(x)-mx,screenY(y)-my);
    if (distance < closest-0.02 || (Math.abs(distance-closest)<=0.02 && Math.abs(t-currentTime)<Math.abs(chosen-currentTime))) {
      closest=distance; chosen=t;
    }
  }
  chooseTime(chosen, true);
});

byId("seek").addEventListener("submit", event => {
  event.preventDefault();
  const raw = byId("seconds").value.trim().replace(",",".");
  const value = Number(raw);
  // Округлённое время касания, показанное на экране, тоже ведёт к точке касания.
  const displayedEnd = Number(landing[0].toFixed(2));
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw) || !Number.isFinite(value) || (value>landing[0] && value!==displayedEnd)) {
    byId("time-error").textContent = `Введите время от 0 до ${format(landing[0])} с.`;
    byId("seconds").focus();
    return;
  }
  chooseTime(value, true);
});
for (const input of document.querySelectorAll('input[name="ball"], #air')) input.addEventListener("change",refresh);
byId("reset").addEventListener("click", () => {
  document.querySelector('input[value="football"]').checked = true;
  byId("air").checked = true;
  for (const p of parameters) {
    byId(p.id).value = p.start;
    const number = byId(p.id+"-number");
    number.value = p.start;
    number.setCustomValidity("");
  }
  refresh();
});

refresh();
new ResizeObserver(drawChart).observe(byId("plot"));
