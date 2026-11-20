"""Модель полёта мяча. В этом файле собраны все физические формулы сайта.
Время измеряется в секундах, расстояние в метрах, масса в килограммах.
Ось x направлена вправо, ось y — вверх. Земля находится на уровне y = 0.
"""

from math import pi, cos, sin, sqrt

G = 9.81       # Ускорение свободного падения у поверхности Земли, м/с².
RHO = 1.225    # Плотность неподвижного воздуха, кг/м³.
STEP = 0.005   # За один расчётный шаг проходит 5 миллисекунд.

# Параметры трёх учебных образцов. Cd считаем постоянным в течение полёта.
BALLS = {
    "football": {"mass": 0.430, "diameter": 0.220, "cd": 0.25},
    "tennis": {"mass": 0.057, "diameter": 0.067, "cd": 0.55},
    "bowling": {"mass": 6.800, "diameter": 0.216, "cd": 0.47},
}


def speed(vx, vy):
    """Модуль скорости по теореме Пифагора: v = √(vx² + vy²)."""
    return sqrt(vx * vx + vy * vy)


def drag_factor(ball):
    """Коэффициент k из формулы силы F = k v², в кг/м."""
    # Воздух встречает круглое сечение мяча, а не всю поверхность сферы.
    area = pi * (ball["diameter"] / 2) ** 2
    return RHO * ball["cd"] * area / 2


def acceleration(vx, vy, k_over_m):
    """Проекции ускорения находятся по второму закону Ньютона: a = F / m."""
    # Сопротивление направлено навстречу движению. Поэтому Fx = −k v vx,
    # Fy = −k v vy. Так сохраняются и направление, и модуль силы k v².
    factor = k_over_m * speed(vx, vy)
    ax = -factor * vx
    ay = -G - factor * vy   # При падении vy < 0, и воздух тормозит падение.
    return ax, ay


def advance(point, dt, k_over_m):
    """Один небольшой шаг. Каждая точка хранит (t, x, y, vx, vy)."""
    t, x, y, vx, vy = point
    ax, ay = acceleration(vx, vy, k_over_m)

    # Из v = v₀ + a Δt оцениваем скорость в середине шага.
    mid_vx = vx + ax * dt / 2
    mid_vy = vy + ay * dt / 2
    # За этот короткий промежуток скорость меняется. Считаем силу ещё раз
    # в середине шага: это точнее, чем брать силу только в его начале.
    mid_ax, mid_ay = acceleration(mid_vx, mid_vy, k_over_m)

    # Перемещение равно средней скорости за шаг, умноженной на время.
    # Среднюю скорость здесь приближаем скоростью в середине шага.
    return (t + dt, x + mid_vx * dt, y + mid_vy * dt,
            vx + mid_ax * dt, vy + mid_ay * dt)


def crossing(point, dt, k_over_m, component):
    """Уточняем событие внутри шага: приземление (y = 0) или вершину (vy = 0)."""
    # Если знак уже сменился, событие случилось раньше конца шага.
    # Делим отрезок времени пополам и оставляем половину с нужным моментом.
    left, right = 0.0, dt
    for _ in range(32):
        middle = (left + right) / 2
        sample = advance(point, middle, k_over_m)
        if sample[component] > 0:
            left = middle
        else:
            right = middle
    return advance(point, (left + right) / 2, k_over_m)


def simulate(ball_name, angle, initial_speed, height, air):
    """Полёт от момента броска до первого контакта с ровной землёй."""
    ball = BALLS[ball_name]
    k_over_m = drag_factor(ball) / ball["mass"] if air else 0
    # Угол на странице задан в градусах, sin и cos принимают радианы.
    radians = angle * pi / 180
    vx = initial_speed * cos(radians)
    vy = initial_speed * sin(radians)
    if abs(angle) == 90:
        vx = 0.0  # У вертикального броска нет горизонтального перемещения.
    point = (0.0, 0.0, height, vx, vy)
    samples = [point]
    apex = point
    while point[2] > 0 or point[4] > 0:
        following = advance(point, STEP, k_over_m)
        if point[4] > 0 and following[4] <= 0:
            apex = crossing(point, STEP, k_over_m, 4)
        if following[2] <= 0:
            t, x, _, vx, vy = crossing(point, STEP, k_over_m, 2)
            samples.append((t, x, 0.0, vx, vy))
            break
        samples.append(following)
        point = following
    return {"samples": samples, "apex": apex, "k_over_m": k_over_m}


def at_time(flight, seconds):
    """Получаем точку в заданную секунду с той же точностью, что и график."""
    samples = flight["samples"]
    last = samples[len(samples) - 1]
    if seconds >= last[0]:
        return last
    if seconds <= 0:
        return samples[0]
    # Все полные шаги одинаковы. От ближайшего предыдущего узла делаем
    # короткий шаг ровно до введённого времени. Последний шаг может быть короче.
    index = min(int(seconds / STEP), len(samples) - 2)
    point = samples[index]
    return advance(point, seconds - point[0], flight["k_over_m"])
