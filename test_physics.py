"""Проверки модели. Запуск из корня проекта: python3 -m unittest."""
import math
import unittest

from physics import BALLS, G, acceleration, at_time, drag_factor, simulate


class FlightChecks(unittest.TestCase):
    def test_school_equations_without_air(self):
        # Сверяем весь полёт и произвольную секунду с точным решением.
        for name in BALLS:
            for angle in (-90, -40, 0, 45, 90):
                for height in (0, 2, 30):
                    vx = 40 * math.cos(math.radians(angle))
                    vy = 40 * math.sin(math.radians(angle))
                    duration = (vy + math.sqrt(vy**2 + 2 * G * height)) / G
                    flight = simulate(name, angle, 40, height, False)
                    end = flight["samples"][-1]
                    with self.subTest(name=name, angle=angle, height=height):
                        self.assertAlmostEqual(end[0], duration, places=8)
                        self.assertAlmostEqual(end[1], vx * duration, places=7)
                        self.assertEqual(end[2], 0)
                        self.assertAlmostEqual(flight["apex"][2], height + max(vy, 0)**2 / (2 * G), places=8)
                        t = duration * 0.53
                        point = at_time(flight, t)
                        self.assertAlmostEqual(point[1], vx * t)
                        self.assertAlmostEqual(point[2], height + vy*t - G*t*t/2)
                        self.assertAlmostEqual(point[4], vy - G*t)

    def test_fall_from_rest_in_air(self):
        # Независимый эталон для вертикального падения с квадратичным
        # сопротивлением. Эта более строгая проверка нужна только разработчику.
        for name, ball in BALLS.items():
            flight = simulate(name, 0, 0, 30, True)
            factor = drag_factor(ball) / ball["mass"]
            limit = math.sqrt(G / factor)
            duration = math.acosh(math.exp(factor * 30)) * limit / G
            t, x, y, vx, vy = flight["samples"][-1]
            self.assertAlmostEqual(t, duration, delta=0.00002)
            self.assertAlmostEqual(vy, -limit * math.tanh(G*duration/limit), delta=0.0001)
            self.assertEqual((x, y, vx), (0, 0, 0))

    def test_drag_direction_and_energy(self):
        # При удвоении скорости сила воздуха возрастает вчетверо.
        for vx, vy in [(3, 4), (3, -4), (0, -5), (0, 0)]:
            ax, ay = acceleration(vx, vy, 1)
            ax2, ay2 = acceleration(2*vx, 2*vy, 1)
            self.assertAlmostEqual(ax2, 4*ax)
            self.assertAlmostEqual(ay2+G, 4*(ay+G))
            self.assertLessEqual(ax*vx + (ay+G)*vy, 0)
        for name in BALLS:
            flight = simulate(name, 45, 20, 2, True)
            energy_before = math.inf
            for _, _, y, vx, vy in flight["samples"]:
                energy = (vx*vx + vy*vy)/2 + G*y  # Энергия на единицу массы.
                self.assertLessEqual(energy, energy_before + 1e-9)
                energy_before = energy
            self.assertLess(flight["samples"][-1][1], simulate(name,45,20,2,False)["samples"][-1][1])

    def test_ground_and_vertical_launch(self):
        for name in BALLS:
            for angle, velocity in [(0, 0), (0, 20), (-90, 20)]:
                flight = simulate(name, angle, velocity, 0, True)
                self.assertEqual(len(flight["samples"]), 1)
                self.assertEqual(at_time(flight, 0)[0], 0)
            flight = simulate(name, 90, 40, 0, True)
            self.assertEqual(flight["samples"][-1][1], 0)
            self.assertAlmostEqual(flight["apex"][4], 0, places=8)

    def test_climb_against_air(self):
        # Независимое точное решение для вертикального подъёма с F = k v².
        for name, ball in BALLS.items():
            with self.subTest(ball=name):
                area = math.pi * ball["diameter"]**2 / 4
                beta = 1.225 * ball["cd"] * area / (2 * ball["mass"])
                v0, h0 = 40, 2
                expected_height = h0 + math.log1p(beta * v0**2 / G) / (2 * beta)
                expected_time = math.atan(v0 * math.sqrt(beta/G)) / math.sqrt(beta*G)
                apex = simulate(name, 90, v0, h0, True)["apex"]
                self.assertAlmostEqual(apex[0], expected_time, delta=0.0001)
                self.assertAlmostEqual(apex[2], expected_height, delta=0.001)

    def test_oblique_drag_components(self):
        # 3-4-5 даёт известный модуль скорости во всех четырёх квадрантах.
        for vx in (-3, 3):
            for vy in (-4, 4):
                ax, ay = acceleration(vx, vy, 0.2)
                self.assertAlmostEqual(ax, -vx)
                self.assertAlmostEqual(ay, -9.81-vy)
