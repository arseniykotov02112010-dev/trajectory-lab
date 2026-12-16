// Transcrypt'ed from Python, 2026-12-16 11:18:30
import {AssertionError, AttributeError, BaseException, DeprecationWarning, Exception, IndexError, IterableError, KeyError, NotImplementedError, RuntimeWarning, StopIteration, UserWarning, ValueError, Warning, __JsIterator__, __PyIterator__, __Terminal__, __add__, __and__, __call__, __class__, __envir__, __eq__, __floordiv__, __ge__, __get__, __getcm__, __getitem__, __getslice__, __getsm__, __gt__, __i__, __iadd__, __iand__, __idiv__, __ijsmod__, __ilshift__, __imatmul__, __imod__, __imul__, __in__, __init__, __ior__, __ipow__, __irshift__, __isub__, __ixor__, __jsUsePyNext__, __jsmod__, __k__, __kwargtrans__, __le__, __lshift__, __lt__, __matmul__, __mergefields__, __mergekwargtrans__, __mod__, __mul__, __ne__, __neg__, __nest__, __or__, __pow__, __pragma__, __pyUseJsNext__, __rshift__, __setitem__, __setproperty__, __setslice__, __sort__, __specialattrib__, __sub__, __super__, __t__, __terminal__, __truediv__, __withblock__, __xor__, _sort, abs, all, any, assert, bin, bool, bytearray, bytes, callable, chr, delattr, dict, dir, divmod, filter, float, getattr, hasattr, hex, input, int, isinstance, issubclass, len, list, map, max, min, object, oct, ord, pow, print, property, py_TypeError, py_enumerate, py_iter, py_metatype, py_next, py_reversed, py_typeof, range, repr, round, set, setattr, sorted, str, sum, tuple, zip} from './org.transcrypt.__runtime__.js';
import {cos, pi, sin, sqrt} from './math.js';
var __name__ = '__main__';
export var G = 9.81;
export var RHO = 1.225;
export var STEP = 0.005;
export var MIN_BOUNCE_VY = 0.35;
export var MAX_BOUNCES = 20;
export var WORLDS = dict ({'earth': dict ({'g': G, 'rho': RHO}), 'mars': dict ({'g': 3.71, 'rho': 0.02}), 'moon': dict ({'g': 1.62, 'rho': 0.0})});
export var BALLS = dict ({'football': dict ({'mass': 0.43, 'diameter': 0.22, 'cd': 0.25}), 'tennis': dict ({'mass': 0.057, 'diameter': 0.067, 'cd': 0.55}), 'bowling': dict ({'mass': 6.8, 'diameter': 0.216, 'cd': 0.47})});
export var speed = function (vx, vy) {
	return sqrt (vx * vx + vy * vy);
};
export var drag_factor = function (ball, rho) {
	if (typeof rho == 'undefined' || (rho != null && rho.hasOwnProperty ("__kwargtrans__"))) {;
		var rho = RHO;
	};
	var area = pi * Math.pow (ball ['diameter'] / 2, 2);
	if (__in__ ('area', ball) && ball ['area'] > 0) {
		var area = ball ['area'];
	}
	return ((rho * ball ['cd']) * area) / 2;
};
export var acceleration = function (vx, vy, k_over_m, g) {
	if (typeof g == 'undefined' || (g != null && g.hasOwnProperty ("__kwargtrans__"))) {;
		var g = G;
	};
	var factor = k_over_m * speed (vx, vy);
	var ax = -(factor) * vx;
	var ay = -(g) - factor * vy;
	return tuple ([ax, ay]);
};
export var advance = function (point, dt, k_over_m, g) {
	if (typeof g == 'undefined' || (g != null && g.hasOwnProperty ("__kwargtrans__"))) {;
		var g = G;
	};
	var __left0__ = point;
	var t = __left0__ [0];
	var x = __left0__ [1];
	var y = __left0__ [2];
	var vx = __left0__ [3];
	var vy = __left0__ [4];
	var __left0__ = acceleration (vx, vy, k_over_m, g);
	var ax = __left0__ [0];
	var ay = __left0__ [1];
	var mid_vx = vx + (ax * dt) / 2;
	var mid_vy = vy + (ay * dt) / 2;
	var __left0__ = acceleration (mid_vx, mid_vy, k_over_m, g);
	var mid_ax = __left0__ [0];
	var mid_ay = __left0__ [1];
	return tuple ([t + dt, x + mid_vx * dt, y + mid_vy * dt, vx + mid_ax * dt, vy + mid_ay * dt]);
};
export var crossing = function (point, dt, k_over_m, component, g) {
	var __left0__ = tuple ([0.0, dt]);
	var left = __left0__ [0];
	var right = __left0__ [1];
	for (var _ = 0; _ < 32; _++) {
		var middle = (left + right) / 2;
		var sample = advance (point, middle, k_over_m, g);
		if (sample [component] > 0) {
			var left = middle;
		}
		else {
			var right = middle;
		}
	}
	return advance (point, (left + right) / 2, k_over_m, g);
};
export var simulate = function (ball_name, angle, initial_speed, height, air, world_name, restitution, custom, custom_world) {
	if (typeof world_name == 'undefined' || (world_name != null && world_name.hasOwnProperty ("__kwargtrans__"))) {;
		var world_name = 'earth';
	};
	if (typeof restitution == 'undefined' || (restitution != null && restitution.hasOwnProperty ("__kwargtrans__"))) {;
		var restitution = 0;
	};
	if (typeof custom == 'undefined' || (custom != null && custom.hasOwnProperty ("__kwargtrans__"))) {;
		var custom = null;
	};
	if (typeof custom_world == 'undefined' || (custom_world != null && custom_world.hasOwnProperty ("__kwargtrans__"))) {;
		var custom_world = null;
	};
	var ball = (ball_name == 'custom' ? custom : BALLS [ball_name]);
	var world = (world_name == 'custom' ? custom_world : WORLDS [world_name]);
	var g = world ['g'];
	var k_over_m = (air ? drag_factor (ball, world ['rho']) / ball ['mass'] : 0);
	var radians = (angle * pi) / 180;
	var vx = initial_speed * cos (radians);
	var vy = initial_speed * sin (radians);
	if (abs (angle) == 90) {
		var vx = 0.0;
	}
	var point = tuple ([0.0, 0.0, height, vx, vy]);
	var samples = [point];
	var impacts = [];
	var apex = point;
	var stop_reason = 'ground';
	while (true) {
		var __left0__ = point;
		var t = __left0__ [0];
		var x = __left0__ [1];
		var y = __left0__ [2];
		var vx = __left0__ [3];
		var vy = __left0__ [4];
		if (y > 0 || vy > 0) {
			var dt = (k_over_m == 0 ? 0.05 : STEP);
			var drag_rate = k_over_m * (speed (vx, vy) + g * STEP);
			if (drag_rate * dt > 0.15) {
				var dt = 0.15 / drag_rate;
			}
			var following = advance (point, dt, k_over_m, g);
			if (vy > 0 && following [4] <= 0) {
				var top = crossing (point, dt, k_over_m, 4, g);
				if (k_over_m == 0) {
					samples.append (top);
				}
				if (top [2] > apex [2]) {
					var apex = top;
				}
			}
			if (following [2] > 0) {
				var point = following;
				samples.append (point);
				continue;
			}
			var __left0__ = crossing (point, dt, k_over_m, 2, g);
			var t = __left0__ [0];
			var x = __left0__ [1];
			var _ = __left0__ [2];
			var vx = __left0__ [3];
			var vy = __left0__ [4];
			var point = tuple ([t, x, 0.0, vx, vy]);
			samples.append (point);
		}
		var rebound_vy = -(restitution) * point [4];
		var after = null;
		if (restitution > 0 && rebound_vy >= MIN_BOUNCE_VY) {
			if (len (impacts) < MAX_BOUNCES) {
				var after = tuple ([point [0], point [1], 0.0, point [3], rebound_vy]);
			}
			else {
				var stop_reason = 'limit';
			}
		}
		else if (restitution > 0 && rebound_vy > 0) {
			var stop_reason = 'slow';
		}
		impacts.append (dict ({'before': point, 'after': after}));
		if (after === null) {
			break;
		}
		samples.append (after);
		var point = after;
	}
	return dict ({'samples': samples, 'apex': apex, 'impacts': impacts, 'k_over_m': k_over_m, 'g': g, 'stop_reason': stop_reason});
};
export var at_time = function (flight, seconds) {
	var samples = flight ['samples'];
	if (seconds < 0) {
		return samples [0];
	}
	var last = samples [len (samples) - 1];
	if (seconds >= last [0]) {
		return last;
	}
	var __left0__ = tuple ([0, len (samples)]);
	var left = __left0__ [0];
	var right = __left0__ [1];
	while (right - left > 1) {
		var middle = Math.floor ((left + right) / 2);
		if (samples [middle] [0] <= seconds) {
			var left = middle;
		}
		else {
			var right = middle;
		}
	}
	var point = samples [left];
	return advance (point, seconds - point [0], flight ['k_over_m'], flight ['g']);
};

//# sourceMappingURL=physics.map