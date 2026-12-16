// Интерфейс отвечает за поля, график и воспроизведение.
// Все вычисления механики находятся в physics.py. Здесь подключена его браузерная сборка.
import { BALLS, WORLDS, simulate, at_time, speed, drag_factor } from "./browser/physics.js";

const byId = id => document.getElementById(id);
const ballNames = {football: "Футбольный мяч", tennis: "Теннисный мяч", bowling: "Шар для боулинга", custom: "Другой объект"};
const worldNames = {earth: "Земля", mars: "Марс", moon: "Луна"};
const customKeys = ["mass", "diameter", "cd", "area"];
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
const format = (value, digits = 2) => (Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value)
  .toLocaleString("ru-RU", {minimumFractionDigits: digits, maximumFractionDigits: digits});
const parameters = [
  {id: "angle", label: "Угол броска", unit: "°", min: -90, max: 90, start: 45},
  {id: "speed", label: "Начальная скорость", unit: "м/с", min: 0, max: 40, start: 20},
  {id: "height", label: "Начальная высота", unit: "м", min: 0, max: 30, start: 2},
];

let flight, landing, currentTime = 0;
let screenX, screenY, groundY, vectorScale, viewport;
const camera = {zoom:1, x:0, y:0};
const maxZoom = 8;
const paths = new WeakMap();
let comparison = null, settings, activeImpact = null, afterImpact = false;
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

function readSettings() {
  const name = selectedBall();
  const custom = {};
  if (name === "custom") {
    for (const key of customKeys) {
      const field = byId("custom-" + key);
      if (!field.validity.valid) return null;
      custom[key] = field.valueAsNumber || 0;
    }
    custom.diameter /= 100;
  }
  const [angle, velocity, height] = parameters.map(p => byId(p.id).valueAsNumber);
  const world = byId("world").value;
  const gravity = byId("custom-gravity"), density = byId("custom-density");
  let environment = WORLDS[world], worldName = worldNames[world];
  if (world === "custom") {
    if (!gravity.validity.valid || !density.validity.valid) return null;
    environment = {g:gravity.valueAsNumber, rho:density.valueAsNumber};
    worldName = byId("custom-world-name").value.trim() || "Своя планета";
  }
  const air = byId("air").checked && environment.rho > 0;
  const restitution = byId("bounce").checked ? byId("restitution").valueAsNumber : 0;
  return {name, custom, angle, velocity, height, world, worldName, environment, air, restitution};
}

function objectDescription(config) {
  const ball = config.name === "custom" ? config.custom : BALLS[config.name];
  const parts = [`масса ${format(ball.mass, 3)} кг`, `диаметр ${format(ball.diameter * 100, 1)} см`, `Cᴅ = ${format(ball.cd)}`];
  if (ball.area) parts.push(`S = ${format(ball.area, 4)} м²`);
  return parts.join(" · ");
}

function refresh() {
  stop();
  byId("restitution-row").hidden = !byId("bounce").checked;
  byId("restitution-value").textContent = format(byId("restitution").valueAsNumber);
  rangeFill(byId("restitution"));
  byId("custom-world").hidden = byId("world").value !== "custom";
  byId("custom-fields").hidden = selectedBall() !== "custom";
  const next = readSettings();
  byId("setup-error").hidden = next !== null;
  if (!next) {
    byId("setup-error").textContent = "Проверьте параметры объекта и небесного тела. На графике пока предыдущий бросок.";
    byId("play").disabled = true;
    byId("save-comparison").disabled = true;
    return;
  }
  settings = next;
  resume = false;
  activeImpact = null;
  byId("point-tip").hidden = true;
  const {name, angle, velocity, height, world, worldName, environment, air, restitution, custom} = settings;
  byId("air").disabled = environment.rho === 0;
  flight = simulate(name, angle, velocity, height, air, world, restitution, custom, environment);
  landing = flight.samples.at(-1);
  vectorScale = 36 / Math.max(1, flight.samples.reduce((maximum, p) => Math.max(maximum, speed(p[3], p[4])), 0));
  currentTime = 0;
  for (const p of parameters) rangeFill(byId(p.id));
  const first = flight.impacts[0].before;
  byId("distance").textContent = format(first[1]);
  byId("last-distance-row").hidden = flight.impacts.length < 2;
  byId("last-distance").textContent = format(landing[1]);
  byId("peak").textContent = format(flight.apex[2]);
  byId("duration").textContent = format(landing[0]);
  byId("plot-ball").textContent = `${ballNames[name]} · ${worldName}`;
  byId("world-spec").textContent = `g = ${format(environment.g)} м/с² · ρ = ${format(environment.rho, 3)} кг/м³`;
  byId("ball-spec").textContent = objectDescription(settings);
  const b = name === "custom" ? custom : BALLS[name];
  const k = air ? drag_factor(b, environment.rho) : 0;
  byId("ball-data").textContent = `${ballNames[name]} · ${worldName} · ${objectDescription(settings)} · k = ${format(k, 5)} кг/м.`;
  const notes = {limit:"Достигнут предел в 20 отскоков.",slow:"Следующий отскок пропущен: вертикальная скорость меньше 0,35 м/с."};
  byId("flight-note").textContent = notes[flight.stop_reason] || "";
  byId("flight-note").hidden = !notes[flight.stop_reason];
  byId("timeline").max = landing[0];
  byId("timeline").disabled = landing[0] === 0;
  byId("play").disabled = landing[0] === 0;
  byId("save-comparison").disabled = false;
  byId("time-error").textContent = landing[0] === 0 ? "Объект уже на поверхности. Увеличьте высоту или бросьте его вверх." : "";
  byId("impact-select").replaceChildren(new Option("Выбрать касание", ""));
  if (landing[0] > 0 || flight.impacts.length > 1) {
    flight.impacts.forEach((impact, index) => {
      byId("impact-select").add(new Option(`Касание ${index + 1} · ${format(impact.before[0], 3)} с`, index));
    });
  }
  updateComparison();
}

function updateComparison() {
  byId("comparison").hidden = comparison === null;
  byId("save-comparison").textContent = comparison ? "Заменить сохранённый" : "Сохранить для сравнения";
  if (comparison) {
    const {config, flight: saved} = comparison;
    const {name, worldName, environment, angle, velocity, height, air, restitution} = config;
    byId("comparison-settings").textContent = `${ballNames[name]} · ${worldName} · g = ${format(environment.g, 3)} м/с² · ρ = ${format(environment.rho, 3)} кг/м³ · ${format(angle, 1)}° · ${format(velocity, 1)} м/с · высота ${format(height, 1)} м · ${air ? "сопротивление включено" : "сопротивление выключено"} · e = ${format(restitution)}`;
    byId("comparison-object").textContent = objectDescription(config);
    const rows = [
      ["Первое касание", flight.impacts[0].before[1], saved.impacts[0].before[1], "м"],
      ["Последнее касание", landing[1], saved.samples.at(-1)[1], "м"],
      ["Макс. высота", flight.apex[2], saved.apex[2], "м"],
      ["Время полёта", landing[0], saved.samples.at(-1)[0], "с"],
    ];
    const table = byId("comparison-results");
    table.replaceChildren();
    for (const [label, current, previous, unit] of rows) {
      const row = table.insertRow();
      const heading = document.createElement("th");
      heading.scope = "row";
      heading.textContent = label;
      row.appendChild(heading);
      const delta = current - previous;
      const sign = delta >= 0.005 ? "+" : "";
      for (const value of [format(current), format(previous), sign+format(delta)]) {
        row.insertCell().textContent = `${value} ${unit}`;
      }
    }
  }
  fitChart();
}

// Храним путь при масштабе общего вида. При смещении и увеличении
// меняется преобразование SVG, поэтому путь не нужно собирать каждый кадр.
function chartPath(samples, baseScale) {
  const cached = paths.get(samples);
  if (cached?.scale === baseScale) return cached.path;
  let path = "", lastX = -Infinity, lastY = -Infinity;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i][1] * baseScale, y = -samples[i][2] * baseScale;
    // Даже при максимальном увеличении промежуток меньше одного пикселя.
    if (i === samples.length - 1 || Math.hypot(x-lastX, y-lastY) >= 0.8 / maxZoom) {
      path += `${i ? "L" : "M"}${x.toFixed(3)} ${y.toFixed(3)}`;
      lastX = x;
      lastY = y;
    }
  }
  paths.set(samples,{scale:baseScale,path});
  return path;
}

function positionCamera(x, y) {
  const edge = 1 - 1 / camera.zoom;
  camera.x = Math.min(edge, Math.max(0, x));
  camera.y = Math.min(edge, Math.max(0, y));
}

function fitChart() {
  camera.zoom = 1;
  positionCamera(0,0);
  drawChart();
}

function zoomChart(factor) {
  const {left, right, top, bottom} = viewport;
  const [,x,y] = at_time(flight,currentTime);
  const px = screenX(x), py = screenY(y);
  const visible = px >= left && px <= right && py >= top && py <= bottom;
  const anchorX = visible ? (px-left)/(right-left) : 0.5;
  const anchorY = visible ? (bottom-py)/(bottom-top) : 0.5;
  const oldZoom = camera.zoom;
  camera.zoom = Math.max(1, Math.min(maxZoom, oldZoom * factor));
  const difference = 1/oldZoom - 1/camera.zoom;
  positionCamera(camera.x + anchorX*difference, camera.y + anchorY*difference);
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
  const savedCurve = byId("comparison-curve");
  const width = plot.clientWidth, height = plot.clientHeight;
  if (!width || !height) return;
  plot.setAttribute("viewBox", `0 0 ${width} ${height}`);
  grid.replaceChildren(); curve.replaceChildren(); savedCurve.replaceChildren();
  const left = 48, right = width - 42, top = 37;
  const bottom = height - 54;
  const spanX = right-left, spanY = bottom-top;
  viewport = {left,right,top,bottom};
  // Один масштаб по осям сохраняет угол полёта при любом увеличении.
  const saved = comparison?.flight;
  const distance = Math.max(landing[1], saved?.samples.at(-1)[1] ?? 0);
  const peak = Math.max(flight.apex[2], saved?.apex[2] ?? 0);
  const baseScale = Math.min(spanX/Math.max(distance*1.12, 1), spanY/Math.max(peak*1.2, 1));
  const scale = baseScale * camera.zoom;
  const originX = left - camera.x * spanX * camera.zoom;
  groundY = bottom + camera.y * spanY * camera.zoom;
  screenX = x => originX + x * scale;
  screenY = y => groundY - y * scale;
  const minX = camera.x * spanX / baseScale, minY = camera.y * spanY / baseScale;
  const maxX = minX + spanX/scale, maxY = minY + spanY/scale;
  const spacing = niceStep(Math.max(39, spanX/10) / scale);
  byId("zoom-level").textContent = format(camera.zoom, 1).replace(/,0$/, "")+"×";
  byId("zoom-out").disabled = camera.zoom <= 1;
  byId("zoom-in").disabled = camera.zoom >= maxZoom;
  byId("zoom-fit").disabled = camera.zoom === 1;
  plot.classList.toggle("zoomed",camera.zoom > 1);
  const clip = byId("plot-clip-rect");
  for (const [key,value] of Object.entries({x:left-5,y:top-5,width:spanX+10,height:spanY+10})) {
    clip.setAttribute(key,value);
  }
  const transform = `translate(${originX} ${groundY}) scale(${camera.zoom})`;
  const line = (parent, x1, y1, x2, y2, stroke, extra={}) =>
    svgElement(parent, "line", {x1,y1,x2,y2,stroke,...extra});
  const label = (parent, x, y, value, extra={}) =>
    svgElement(parent, "text", {x,y,fill:"#c0d0c1","font-size":12,...extra}, value);
  // Крупные деления подписаны в метрах. Тонкая сетка делит каждое деление на пять.
  for (let i=Math.ceil(minX/(spacing/5)); i*spacing/5 <= maxX; i++) {
    const x = i*spacing/5, px = screenX(x);
    line(grid,px,top,px,bottom,i%5 ? "#273b31" : "#385043");
    if (i%5===0) label(grid,px,bottom+17,Number(x.toPrecision(5)).toLocaleString("ru-RU"),{"text-anchor":"middle"});
  }
  for (let i=Math.ceil(minY/(spacing/5)); i*spacing/5 <= maxY; i++) {
    const y = i*spacing/5, py = screenY(y);
    line(grid,left,py,right,py,i%5 ? "#273b31" : "#385043");
    if (i%5===0) label(grid,left-7,py+4,Number(y.toPrecision(5)).toLocaleString("ru-RU"),{"text-anchor":"end"});
  }
  line(grid,left,top,left,bottom,"#718775");
  line(grid,left,bottom,right,bottom,"#718775");
  label(grid,left,16,"Высота y, м"); label(grid,right,height-2,"Расстояние x, м",{"text-anchor":"end"});
  if (saved) {
    svgElement(savedCurve,"path",{d:chartPath(saved.samples,baseScale), transform,"vector-effect":"non-scaling-stroke", class:"saved-path", fill:"none"});
  }
  svgElement(curve,"path",{d:chartPath(flight.samples,baseScale), transform,"vector-effect":"non-scaling-stroke", fill:"none", stroke:"#cef581","stroke-width":3,"stroke-linejoin":"round"});
  // У вершины ставим ориентир и проводим вертикаль до земли.
  const [ta, xa, ya] = flight.apex;
  if (ta > 0 && landing[0] > ta) {
    const x = screenX(xa), y = screenY(ya);
    line(curve,x,y+5,x,Math.min(groundY,bottom),"#7b926f",{"stroke-dasharray":"3 5"});
    svgElement(curve,"circle",{cx:x,cy:y,r:3.5,fill:"#1c3025",stroke:"#d4ef9b","stroke-width":2});
    label(curve,Math.min(x+7,right-54),y-9,"Вершина",{fill:"#d3e8b4"});
  }
  for (const impact of flight.impacts) {
    svgElement(curve,"circle",{cx:screenX(impact.before[1]),cy:groundY,r:4,fill:"#d8efae",stroke:"#1d3026","stroke-width":2});
  }
  showTime(currentTime);
}

function showTime(seconds) {
  currentTime = Math.max(0, Math.min(seconds, landing[0]));
  const impact = activeImpact === null ? null : flight.impacts[activeImpact];
  const point = impact ? (afterImpact ? impact.after : impact.before) : at_time(flight,currentTime);
  const [t,x,y,vx,vy] = point;
  byId("impact-controls").hidden = byId("impact-select").options.length === 1;
  byId("impact-select").value = activeImpact ?? "";
  byId("impact-side").hidden = !impact?.after;
  byId("before-impact").setAttribute("aria-pressed", !afterImpact);
  byId("after-impact").setAttribute("aria-pressed", afterImpact);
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
  const {left,right,top,bottom} = viewport;
  const visible = cx >= left-1 && cx <= right+1 && cy >= top-1 && cy <= bottom+1;
  byId("jump-impact").disabled = !flight.impacts.some(entry => entry.before[0] > t);
  byId("jump-apex").disabled = flight.apex[0] === 0;
  byId("graph-readings").textContent = `t ${format(t)} с · x ${format(x)} м · y ${format(y)} м · |v| ${format(speed(vx,vy))} м/с`;
  const tip = byId("point-tip");
  tip.style.visibility = visible ? "" : "hidden";
  if (!visible) return;
  if (!tip.hidden) {
    tip.textContent = `t = ${format(t)} с
(x; y) = (${format(x)}; ${format(y)}) м
|v| = ${format(speed(vx,vy))} м/с
vₓ = ${format(vx)} м/с · vᵧ = ${format(vy)} м/с`;
    tip.style.left = Math.max(0, cx + 14 + tip.offsetWidth < byId("plot").clientWidth ? cx + 14 : cx - tip.offsetWidth - 14) + "px";
    tip.style.top = Math.max(0,Math.min(cy - 15, byId("plot").clientHeight-tip.offsetHeight)) + "px";
  }
  drawVectors(marker,cx,cy,vx,vy);
  svgElement(marker,"circle",{cx,cy,r:11,fill:"#c9f281","fill-opacity":0.18});
  svgElement(marker,"circle",{cx,cy,r:5.5,fill:"#e5ffab",stroke:"#31452b","stroke-width":2});
}

function drawVectors(marker, x, y, vx, vy) {
  const dx = vx * vectorScale, dy = -vy * vectorScale;
  function arrow(arrowX, arrowY, id, label) {
    if (Math.hypot(arrowX,arrowY) < 1) return;
    const endX = x + arrowX, endY = y + arrowY;
    svgElement(marker,"line",{x1:x,y1:y,x2:endX,y2:endY,class:`velocity-arrow ${id}`,"marker-end":`url(#arrow-${id})`});
    if (label && Math.hypot(arrowX,arrowY) >= 13) {
      svgElement(marker,"text",{x:endX+4,y:endY-4,class:`velocity-label ${id}`},label);
    }
  }
  if (byId("components").checked) {
    arrow(dx,0,"x","vₓ");
    arrow(0,dy,"y","vᵧ");
  }
  // При чисто вертикальном или горизонтальном движении цветная проекция
  // совпадает с полной стрелкой. Не перекрываем её второй стрелкой.
  if (byId("vectors").checked && (!byId("components").checked || (Math.abs(dx) >= 1 && Math.abs(dy) >= 1))) {
    arrow(dx,dy,"v",byId("components").checked ? "v" : "");
  }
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

function chooseTime(seconds, explain = false, impact = null, after = false) {
  activeImpact = impact;
  afterImpact = after;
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
  activeImpact = null;
  playbackStart = performance.now() - (resume ? currentTime*1000 : 0);
  setPlayLabel("Пауза","pause");
  frame = setTimeout(animate, 20);
});
byId("timeline").addEventListener("input", event => chooseTime(event.target.valueAsNumber));

// При вертикальном броске две точки могут лежать на одном месте.
// Если расстояния почти равны, выбираем момент ближе к текущему времени.
let drag = null, dragged = false;
const plot = byId("plot");
plot.addEventListener("pointerdown", event => {
  dragged = false;
  if (camera.zoom === 1 || event.button !== 0 || !event.isPrimary) return;
  drag = {id:event.pointerId, x:event.clientX, y:event.clientY, startX:camera.x, startY:camera.y};
});
plot.addEventListener("pointermove", event => {
  if (!drag || drag.id !== event.pointerId) return;
  const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
  if (!dragged && Math.hypot(dx,dy) < 5) return;
  if (!dragged) plot.setPointerCapture(event.pointerId);
  dragged = true;
  const {left,right,top,bottom} = viewport;
  positionCamera(drag.startX - dx/((right-left)*camera.zoom),
    drag.startY + dy/((bottom-top)*camera.zoom));
  drawChart();
});
for (const eventName of ["pointerup", "pointercancel", "lostpointercapture", "pointerleave"]) {
  plot.addEventListener(eventName, event => {
    if (drag?.id === event.pointerId && (eventName !== "pointerleave" || !dragged)) drag = null;
  });
}
plot.addEventListener("keydown", event => {
  const direction = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[event.key];
  if (!direction || camera.zoom === 1) return;
  event.preventDefault();
  positionCamera(camera.x + direction[0]*0.1/camera.zoom, camera.y + direction[1]*0.1/camera.zoom);
  drawChart();
});
byId("zoom-in").addEventListener("click", () => zoomChart(1.5));
byId("zoom-out").addEventListener("click", () => zoomChart(1/1.5));
byId("zoom-fit").addEventListener("click", fitChart);

plot.addEventListener("click", event => {
  if (dragged) return;
  const rect = byId("plot").getBoundingClientRect();
  const mx = event.clientX-rect.left, my = event.clientY-rect.top;
  const {left,right,top,bottom} = viewport;
  if (mx < left-6 || mx > right+6 || my < top-6 || my > bottom+6) return;
  let nearby = null, gap = 6;
  flight.impacts.forEach((impact, index) => {
    const distance = Math.hypot(screenX(impact.before[1])-mx, groundY-my);
    if (distance < gap || (distance === gap && nearby !== null &&
        Math.abs(impact.before[0]-currentTime) < Math.abs(flight.impacts[nearby].before[0]-currentTime))) {
      gap = distance;
      nearby = index;
    }
  });
  if (nearby !== null) {
    chooseImpact(nearby);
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
  if (value > 0 && value === displayedEnd) chooseImpact(flight.impacts.length - 1);
  else chooseTime(value, true);
});
function chooseImpact(index) {
  chooseTime(flight.impacts[index].before[0], true, index);
}

byId("jump-start").addEventListener("click", () => chooseTime(0));
byId("jump-apex").addEventListener("click", () => chooseTime(flight.apex[0], true));
byId("jump-impact").addEventListener("click", () => {
  const next = flight.impacts.findIndex(impact => impact.before[0] > currentTime);
  if (next >= 0) chooseImpact(next);
});

byId("impact-select").addEventListener("change", event => {
  if (event.target.value === "") chooseTime(currentTime);
  else chooseImpact(Number(event.target.value));
});
for (const [id, after] of [["before-impact", false], ["after-impact", true]]) {
  byId(id).addEventListener("click", () => chooseTime(currentTime, true, activeImpact, after));
}
for (const input of document.querySelectorAll('input[name="ball"], #air, #world, #bounce, #restitution, #custom-fields input, #custom-world input')) {
  input.addEventListener(input.matches("#restitution, #custom-fields input, #custom-world input") ? "input" : "change", refresh);
}
for (const id of ["vectors", "components"]) {
  byId(id).addEventListener("change", () => showTime(currentTime));
}
byId("save-comparison").addEventListener("click", () => {
  comparison = {flight, config:settings};
  updateComparison();
});
byId("remove-comparison").addEventListener("click", () => {
  comparison = null;
  updateComparison();
  byId("save-comparison").focus();
});
byId("reset").addEventListener("click", () => {
  document.querySelector('input[value="football"]').checked = true;
  byId("air").checked = true;
  byId("bounce").checked = true;
  byId("restitution").value = "0.6";
  byId("world").value = "earth";
  for (const id of ["custom-gravity","custom-density","custom-world-name"]) {
    byId(id).value = byId(id).defaultValue;
  }
  for (const key of customKeys) {
    const field = byId("custom-" + key);
    field.value = field.defaultValue;
  }
  for (const p of parameters) {
    byId(p.id).value = p.start;
    const number = byId(p.id+"-number");
    number.value = p.start;
    number.setCustomValidity("");
  }
  refresh();
});

let themePreference = null;
try { themePreference = localStorage.getItem("trajectory-theme"); } catch {}
function updateTheme() {
  const dark = themePreference ? themePreference === "dark" : systemTheme.matches;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  byId("theme").setAttribute("aria-pressed", dark);
}
byId("theme").addEventListener("click", () => {
  themePreference = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  try { localStorage.setItem("trajectory-theme", themePreference); } catch {}
  updateTheme();
});
systemTheme.addEventListener("change", updateTheme);
updateTheme();

refresh();
new ResizeObserver(drawChart).observe(byId("plot"));
