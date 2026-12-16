"""Проверки модели. Запуск из корня проекта: python3 -m unittest."""
import math
import unittest

from physics import BALLS, G, MAX_BOUNCES, WORLDS, acceleration, at_time, drag_factor, simulate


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

    def test_world_gravity_and_vacuum(self):
        for world, constants in WORLDS.items():
            trajectory = simulate("football", 0, 0, 5, False, world)
            self.assertAlmostEqual(trajectory["samples"][-1][0], math.sqrt(10/constants["g"]), places=8)
        moon = simulate("tennis", 40, 20, 2, True, "moon")
        self.assertEqual(moon, simulate("tennis", 40, 20, 2, False, "moon"))
        mars = simulate("tennis", 40, 20, 2, True, "mars")
        self.assertGreater(mars["k_over_m"], 0)

    def test_impact_discontinuity_and_second_arc(self):
        flight = simulate("football", 20, 22, 2, False, "earth", 0.6)
        first, second = flight["impacts"][:2]
        before, after = first["before"], first["after"]
        self.assertEqual(before[:4], after[:4])
        self.assertLess(before[4], 0)
        self.assertAlmostEqual(after[4], -0.6*before[4])
        t = before[0]
        self.assertAlmostEqual(at_time(flight, t-0.000001)[4], before[4], places=4)
        self.assertEqual(at_time(flight, t), after)
        arc_duration = 2*after[4]/G
        self.assertAlmostEqual(second["before"][0]-t, arc_duration, places=8)
        self.assertAlmostEqual(second["before"][1]-before[1], after[3]*arc_duration, places=7)
        self.assertTrue(all(p[2] >= 0 for p in flight["samples"]))
        self.assertEqual(flight["stop_reason"], "slow")

    def test_limits_and_initial_contact(self):
        flight = simulate("football", 90, 8, 0, False, "moon", 1)
        self.assertEqual(len(flight["impacts"]), MAX_BOUNCES+1)
        self.assertEqual(flight["stop_reason"], "limit")
        down = simulate("football", -90, 4, 0, False, "earth", 0.5)
        self.assertEqual(down["impacts"][0]["before"][0], 0)
        self.assertEqual(at_time(down, 0)[4], 2)
        rest = simulate("football", 0, 0, 0, True, "earth", 1)
        self.assertEqual(len(rest["samples"]), 1)

    def test_custom_area_and_strong_drag(self):
        body = {"mass": 0.01, "diameter": 0.5, "cd": 3, "area": 0.5}
        flight = simulate("custom", 20, 40, 2, True, "earth", 0, body)
        self.assertAlmostEqual(flight["k_over_m"], 1.225*3*0.5/(2*0.01))
        self.assertGreater(flight["samples"][-1][0], 4)
        self.assertTrue(all(p[3] >= 0 and p[2] >= 0 for p in flight["samples"]))
        self.assertEqual(flight["samples"][-1][2], 0)
        circular = simulate("custom", 20, 40, 2, True, "earth", 0, {**body,"area": 0})
        self.assertGreater(circular["samples"][-1][1], flight["samples"][-1][1])

    def test_custom_environment(self):
        world = {"g": 4.0, "rho": 0.0}
        flight = simulate("football", 0, 0, 8, True, "custom", 0.6, custom_world=world)
        self.assertAlmostEqual(flight["impacts"][0]["before"][0], 2.0, places=8)
        self.assertAlmostEqual(at_time(flight, 1.0)[2], 6.0)
        self.assertAlmostEqual(flight["impacts"][0]["after"][4], 4.8, places=8)
        self.assertEqual(flight["k_over_m"], 0)
        dense = simulate("tennis", 30, 20, 2, True, "custom", 0, custom_world={"g":4.0,"rho":4.0})
        vacuum = simulate("tennis", 30, 20, 2, True, "custom", 0, custom_world=world)
        self.assertLess(dense["samples"][-1][1], vacuum["samples"][-1][1])
