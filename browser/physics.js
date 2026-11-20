// Transcrypt'ed from Python, 2026-11-20 11:09:01
import {AssertionError, AttributeError, BaseException, DeprecationWarning, Exception, IndexError, IterableError, KeyError, NotImplementedError, RuntimeWarning, StopIteration, UserWarning, ValueError, Warning, __JsIterator__, __PyIterator__, __Terminal__, __add__, __and__, __call__, __class__, __envir__, __eq__, __floordiv__, __ge__, __get__, __getcm__, __getitem__, __getslice__, __getsm__, __gt__, __i__, __iadd__, __iand__, __idiv__, __ijsmod__, __ilshift__, __imatmul__, __imod__, __imul__, __in__, __init__, __ior__, __ipow__, __irshift__, __isub__, __ixor__, __jsUsePyNext__, __jsmod__, __k__, __kwargtrans__, __le__, __lshift__, __lt__, __matmul__, __mergefields__, __mergekwargtrans__, __mod__, __mul__, __ne__, __neg__, __nest__, __or__, __pow__, __pragma__, __pyUseJsNext__, __rshift__, __setitem__, __setproperty__, __setslice__, __sort__, __specialattrib__, __sub__, __super__, __t__, __terminal__, __truediv__, __withblock__, __xor__, _sort, abs, all, any, assert, bin, bool, bytearray, bytes, callable, chr, delattr, dict, dir, divmod, filter, float, getattr, hasattr, hex, input, int, isinstance, issubclass, len, list, map, max, min, object, oct, ord, pow, print, property, py_TypeError, py_enumerate, py_iter, py_metatype, py_next, py_reversed, py_typeof, range, repr, round, set, setattr, sorted, str, sum, tuple, zip} from './org.transcrypt.__runtime__.js';
import {cos, pi, sin, sqrt} from './math.js';
var __name__ = '__main__';
export var G = 9.81;
export var RHO = 1.225;
export var STEP = 0.005;
export var BALLS = dict ({'football': dict ({'mass': 0.43, 'diameter': 0.22, 'cd': 0.25}), 'tennis': dict ({'mass': 0.057, 'diameter': 0.067, 'cd': 0.55}), 'bowling': dict ({'mass': 6.8, 'diameter': 0.216, 'cd': 0.47})});
export var speed = function (vx, vy) {
	return sqrt (vx * vx + vy * vy);
};
export var drag_factor = function (ball) {
	var area = pi * Math.pow (ball ['diameter'] / 2, 2);
	return ((RHO * ball ['cd']) * area) / 2;
};
export var acceleration = function (vx, vy, k_over_m) {
	var factor = k_over_m * speed (vx, vy);
	var ax = -(factor) * vx;
	var ay = -(G) - factor * vy;
	return tuple ([ax, ay]);
};
export var advance = function (point, dt, k_over_m) {
	var __left0__ = point;
	var t = __left0__ [0];
	var x = __left0__ [1];
	var y = __left0__ [2];
	var vx = __left0__ [3];
	var vy = __left0__ [4];
	var __left0__ = acceleration (vx, vy, k_over_m);
	var ax = __left0__ [0];
	var ay = __left0__ [1];
	var mid_vx = vx + (ax * dt) / 2;
	var mid_vy = vy + (ay * dt) / 2;
	var __left0__ = acceleration (mid_vx, mid_vy, k_over_m);
	var mid_ax = __left0__ [0];
	var mid_ay = __left0__ [1];
	return tuple ([t + dt, x + mid_vx * dt, y + mid_vy * dt, vx + mid_ax * dt, vy + mid_ay * dt]);
};
export var crossing = function (point, dt, k_over_m, component) {
	var __left0__ = tuple ([0.0, dt]);
	var left = __left0__ [0];
	var right = __left0__ [1];
	for (var _ = 0; _ < 32; _++) {
		var middle = (left + right) / 2;
		var sample = advance (point, middle, k_over_m);
		if (sample [component] > 0) {
			var left = middle;
		}
		else {
			var right = middle;
		}
	}
	return advance (point, (left + right) / 2, k_over_m);
};
export var simulate = function (ball_name, angle, initial_speed, height, air) {
	var ball = BALLS [ball_name];
	var k_over_m = (air ? drag_factor (ball) / ball ['mass'] : 0);
	var radians = (angle * pi) / 180;
	var vx = initial_speed * cos (radians);
	var vy = initial_speed * sin (radians);
	if (abs (angle) == 90) {
		var vx = 0.0;
	}
	var point = tuple ([0.0, 0.0, height, vx, vy]);
	var samples = [point];
	var apex = point;
	while (point [2] > 0 || point [4] > 0) {
		var following = advance (point, STEP, k_over_m);
		if (point [4] > 0 && following [4] <= 0) {
			var apex = crossing (point, STEP, k_over_m, 4);
		}
		if (following [2] <= 0) {
			var __left0__ = crossing (point, STEP, k_over_m, 2);
			var t = __left0__ [0];
			var x = __left0__ [1];
			var _ = __left0__ [2];
			var vx = __left0__ [3];
			var vy = __left0__ [4];
			samples.append (tuple ([t, x, 0.0, vx, vy]));
			break;
		}
		samples.append (following);
		var point = following;
	}
	return dict ({'samples': samples, 'apex': apex, 'k_over_m': k_over_m});
};
export var at_time = function (flight, seconds) {
	var samples = flight ['samples'];
	var last = samples [len (samples) - 1];
	if (seconds >= last [0]) {
		return last;
	}
	if (seconds <= 0) {
		return samples [0];
	}
	var index = min (int (seconds / STEP), len (samples) - 2);
	var point = samples [index];
	return advance (point, seconds - point [0], flight ['k_over_m']);
};

//# sourceMappingURL=physics.map