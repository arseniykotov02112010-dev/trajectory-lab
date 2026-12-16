"""Модель полёта мяча. В этом файле собраны все физические формулы сайта.
Время измеряется в секундах, расстояние в метрах, масса в килограммах.
Ось x направлена вправо, ось y — вверх. Земля находится на уровне y = 0.
"""

from math import pi, cos, sin, sqrt

G = 9.81       # Ускорение свободного падения у поверхности Земли, м/с².
RHO = 1.225    # Плотность неподвижного воздуха, кг/м³.
STEP = 0.005   # Максимальный расчётный шаг с сопротивлением, с.
MIN_BOUNCE_VY = 0.35  # Отскоки с меньшей вертикальной скоростью пропускаем.
MAX_BOUNCES = 20      # Ограничивает длительность идеально упругого опыта.

# Приближённые условия у поверхности. Луну моделируем без атмосферы.
WORLDS = {
    "earth": {"g": G, "rho": RHO},
    "mars": {"g": 3.71, "rho": 0.020},
    "moon": {"g": 1.62, "rho": 0.0},
}

# Параметры трёх учебных образцов. Cd считаем постоянным в течение полёта.
BALLS = {
    "football": {"mass": 0.430, "diameter": 0.220, "cd": 0.25},
    "tennis": {"mass": 0.057, "diameter": 0.067, "cd": 0.55},
    "bowling": {"mass": 6.800, "diameter": 0.216, "cd": 0.47},
}


def speed(vx, vy):
    """Модуль скорости по теореме Пифагора: v = √(vx² + vy²)."""
    return sqrt(vx * vx + vy * vy)


def drag_factor(ball, rho=RHO):
    """Коэффициент k из формулы силы F = k v², в кг/м."""
    # Воздух встречает круглое сечение мяча, а не всю поверхность сферы.
    area = pi * (ball["diameter"] / 2) ** 2
    if "area" in ball and ball["area"] > 0:
        area = ball["area"]
    return rho * ball["cd"] * area / 2


def acceleration(vx, vy, k_over_m, g=G):
    """Проекции ускорения находятся по второму закону Ньютона: a = F / m."""
    # Сопротивление направлено навстречу движению. Поэтому Fx = −k v vx,
    # Fy = −k v vy. Так сохраняются и направление, и модуль силы k v².
    factor = k_over_m * speed(vx, vy)
    ax = -factor * vx
    ay = -g - factor * vy   # При падении vy < 0, и воздух тормозит падение.
    return ax, ay


def advance(point, dt, k_over_m, g=G):
    """Один небольшой шаг. Каждая точка хранит (t, x, y, vx, vy)."""
    t, x, y, vx, vy = point
    ax, ay = acceleration(vx, vy, k_over_m, g)

    # Из v = v₀ + a Δt оцениваем скорость в середине шага.
    mid_vx = vx + ax * dt / 2
    mid_vy = vy + ay * dt / 2
    # За этот короткий промежуток скорость меняется. Считаем силу ещё раз
    # в середине шага: это точнее, чем брать силу только в его начале.
    mid_ax, mid_ay = acceleration(mid_vx, mid_vy, k_over_m, g)

    # Перемещение равно средней скорости за шаг, умноженной на время.
    # Среднюю скорость здесь приближаем скоростью в середине шага.
    return (t + dt, x + mid_vx * dt, y + mid_vy * dt,
            vx + mid_ax * dt, vy + mid_ay * dt)


def crossing(point, dt, k_over_m, component, g):
    """Уточняем событие внутри шага: приземление (y = 0) или вершину (vy = 0)."""
    # Если знак уже сменился, событие случилось раньше конца шага.
    # Делим отрезок времени пополам и оставляем половину с нужным моментом.
    left, right = 0.0, dt
    for _ in range(32):
        middle = (left + right) / 2
        sample = advance(point, middle, k_over_m, g)
        if sample[component] > 0:
            left = middle
        else:
            right = middle
    return advance(point, (left + right) / 2, k_over_m, g)


def simulate(ball_name, angle, initial_speed, height, air,
             world_name="earth", restitution=0, custom=None, custom_world=None):
    """Рассчитываем бросок и отскоки, сохраняя скорость до и после удара."""
    ball = custom if ball_name == "custom" else BALLS[ball_name]
    world = custom_world if world_name == "custom" else WORLDS[world_name]
    g = world["g"]
    k_over_m = drag_factor(ball, world["rho"]) / ball["mass"] if air else 0
    radians = angle * pi / 180
    vx = initial_speed * cos(radians)
    vy = initial_speed * sin(radians)
    if abs(angle) == 90:
        vx = 0.0
    point = (0.0, 0.0, height, vx, vy)
    samples = [point]
    impacts = []
    apex = point
    stop_reason = "ground"

    while True:
        t, x, y, vx, vy = point
        if y > 0 or vy > 0:
            # При постоянном ускорении advance точно даёт параболу.
            # Для длинных полётов в вакууме достаточно узлов через 0,05 с.
            dt = 0.05 if k_over_m == 0 else STEP
            # При большом S/m сопротивление может быстро изменить скорость.
            # Уменьшаем шаг, чтобы за него сопротивление не успело развернуть тело.
            drag_rate = k_over_m * (speed(vx, vy) + g * STEP)
            if drag_rate * dt > 0.15:
                dt = 0.15 / drag_rate
            following = advance(point, dt, k_over_m, g)
            if vy > 0 and following[4] <= 0:
                top = crossing(point, dt, k_over_m, 4, g)
                if k_over_m == 0:
                    samples.append(top)
                if top[2] > apex[2]:
                    apex = top
            if following[2] > 0:
                point = following
                samples.append(point)
                continue
            t, x, _, vx, vy = crossing(point, dt, k_over_m, 2, g)
            point = (t, x, 0.0, vx, vy)
            samples.append(point)

        # Удар мгновенный. Поверхность гладкая, поэтому vx сохраняется.
        rebound_vy = -restitution * point[4]
        after = None
        if restitution > 0 and rebound_vy >= MIN_BOUNCE_VY:
            if len(impacts) < MAX_BOUNCES:
                after = (point[0], point[1], 0.0, point[3], rebound_vy)
            else:
                stop_reason = "limit"
        elif restitution > 0 and rebound_vy > 0:
            stop_reason = "slow"

        impacts.append({"before": point, "after": after})
        if after is None:
            break
        samples.append(after)
        point = after

    return {"samples": samples, "apex": apex, "impacts": impacts,
            "k_over_m": k_over_m, "g": g, "stop_reason": stop_reason}


def at_time(flight, seconds):
    """Ищем предыдущий узел по времени и досчитываем остаток шага."""
    samples = flight["samples"]
    if seconds < 0:
        return samples[0]
    last = samples[len(samples) - 1]
    if seconds >= last[0]:
        return last
    # В момент отскока два узла имеют одинаковое время. Точный запрос
    # выбирает второй узел со скоростью после удара.
    left, right = 0, len(samples)
    while right - left > 1:
        middle = (left + right) // 2
        if samples[middle][0] <= seconds:
            left = middle
        else:
            right = middle
    point = samples[left]
    return advance(point, seconds - point[0], flight["k_over_m"], flight["g"])
