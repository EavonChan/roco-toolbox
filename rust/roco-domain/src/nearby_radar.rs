//! Nearby radar geometry. Each frame crosses the bridge once, carrying only
//! positions and options. Output rows refer to the original pets by index.
use serde_json::{json, Value};

const UNITS_PER_METER: f64 = 100.0;
type Point = [f64; 2];

// JSON cannot represent NaN or infinities and JS stringification erases -0.
fn number(v: &Value) -> Option<f64> {
    match v.as_str() {
        Some("NaN") => Some(f64::NAN),
        Some("Infinity") => Some(f64::INFINITY),
        Some("-Infinity") => Some(f64::NEG_INFINITY),
        Some("-0") => Some(-0.0),
        _ => v.as_f64(),
    }
}

fn wire(n: f64) -> Value {
    if n.is_nan() {
        return Value::from("NaN");
    }
    if n == f64::INFINITY {
        return Value::from("Infinity");
    }
    if n == f64::NEG_INFINITY {
        return Value::from("-Infinity");
    }
    if n == 0.0 && n.is_sign_negative() {
        return Value::from("-0");
    }
    Value::from(n)
}

fn pair(p: &Value) -> Option<Point> {
    Some([number(&p[0])?, number(&p[1])?])
}

fn vector(p: Point) -> Value {
    Value::Array(vec![wire(p[0]), wire(p[1])])
}

// Scale before squaring, matching two-argument Math.hypot, even near overflow.
fn distance(a: Point, b: Point) -> f64 {
    let x = (a[0] - b[0]).abs();
    let y = (a[1] - b[1]).abs();
    let m = x.max(y);
    if m.is_infinite() {
        return m;
    }
    if x.is_nan() || y.is_nan() {
        return f64::NAN;
    }
    if m == 0.0 {
        return 0.0;
    }
    let q = x.min(y) / m;
    (1.0 + q * q).sqrt() * m
}

fn js_max(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else {
        a.max(b)
    }
}

fn median(points: &[Point]) -> Option<Point> {
    match points {
        [] => return None,
        [p] => return Some(*p),
        _ => {}
    }
    let mut center = [0.0; 2];
    for &[x, y] in points {
        center[0] += x;
        center[1] += y;
    }
    center[0] /= points.len() as f64;
    center[1] /= points.len() as f64;
    for _ in 0..24 {
        let (mut sx, mut sy, mut total) = (0.0, 0.0, 0.0);
        for &p in points {
            let w = 1.0 / js_max(distance(p, center), 1e-9);
            sx += p[0] * w;
            sy += p[1] * w;
            total += w;
        }
        let next = [sx / total, sy / total];
        let moved = distance(next, center);
        center = next;
        if moved < 1e-9 {
            break;
        }
    }
    Some(center)
}

fn nice_ceil(n: f64) -> f64 {
    if !n.is_finite() || n <= 0.0 {
        return 1.0;
    }
    let power = 10_f64.powf(n.log10().floor());
    let ratio = n / power;
    [1., 2., 5., 10.]
        .into_iter()
        .find(|&s| s >= ratio)
        .unwrap_or(10.)
        * power
}

fn densest(points: &[Point], radius: f64) -> Point {
    let mut best = points[0];
    let mut count = 0;
    for &p in points {
        let k = points
            .iter()
            .filter(|&&q| distance(p, q) / UNITS_PER_METER <= radius)
            .count();
        if k > count {
            best = p;
            count = k;
            if k == points.len() {
                break;
            }
        }
    }
    best
}

// Input: [positions, origin, minRadiusM, radiusM, trustOrigin, heading].
// Output: [origin (true means reuse caller's object), radius, rows, unplaced, outside].
fn frame(args: &Value) -> Option<Value> {
    let positions = args[0].as_array()?;
    let mut points = Vec::with_capacity(positions.len());
    let mut indices = Vec::with_capacity(positions.len());
    let mut unplaced = Vec::new();
    for (i, row) in positions.iter().enumerate() {
        match (pair(row), number(&row[2])) {
            (Some([x, y]), Some(z)) if x.is_finite() && y.is_finite() && z.is_finite() => {
                points.push([x, y]);
                indices.push(i);
            }
            _ => unplaced.push(i),
        }
    }
    let origin = pair(&args[1]);
    let min = number(&args[2]).unwrap_or(1.);
    let radius = number(&args[3]);
    let heading = number(&args[5]);
    if points.is_empty() {
        let marker = if origin.is_some() {
            Value::Bool(true)
        } else {
            Value::Null
        };
        return Some(json!([
            marker,
            wire(radius.unwrap_or(min)),
            [],
            unplaced,
            0
        ]));
    }

    let fixed = radius.map(|n| js_max(n, min));
    let mut center = origin.or_else(|| median(&points))?;
    let mut reuse = origin.is_some();
    let mut distances: Vec<_> = points
        .iter()
        .map(|&p| distance(p, center) / UNITS_PER_METER)
        .collect();
    if let Some(r) = fixed {
        if args[4] != true
            && distances.iter().filter(|&&v| v <= r).count() < points.len().div_ceil(2)
        {
            center = densest(&points, r);
            reuse = false;
            for (d, &p) in distances.iter_mut().zip(&points) {
                *d = distance(p, center) / UNITS_PER_METER;
            }
        }
    }
    let radius =
        fixed.unwrap_or_else(|| js_max(nice_ceil(distances.iter().copied().fold(0., js_max)), min));
    let scale = radius * UNITS_PER_METER;
    let mut rows = Vec::with_capacity(points.len());
    for ((p, d), index) in points.iter().zip(distances).zip(indices) {
        if fixed.is_some() && !(d <= radius + 1e-9) {
            continue;
        }
        let dx = p[0] - center[0];
        let dy = p[1] - center[1];
        let world = (dx.atan2(-dy) * 180. / std::f64::consts::PI + 360.) % 360.;
        let angle = heading.map_or(world, |h| (world - h + 360.) % 360.);
        let direction = ((angle / 45. + 0.5).floor() % 8.) as i32;
        let dir = if angle.is_finite() { direction } else { -1 };
        let ny = if dy == 0. { 0. } else { dy / scale };
        rows.push(Value::Array(vec![
            index.into(),
            wire(angle),
            dir.into(),
            wire(d),
            wire(dx / scale),
            wire(ny),
        ]));
    }
    let outside = points.len() - rows.len();
    let marker = if reuse {
        Value::Bool(true)
    } else {
        vector(center)
    };
    Some(Value::Array(vec![
        marker,
        wire(radius),
        Value::Array(rows),
        json!(unplaced),
        outside.into(),
    ]))
}

pub fn run(op: &str, args: &Value) -> Option<Value> {
    match op {
        "geometricMedian" => {
            let points = args[0]
                .as_array()?
                .iter()
                .map(pair)
                .collect::<Option<Vec<_>>>()?;
            Some(median(&points).map_or(Value::Null, vector))
        }
        "niceCeil" => Some(wire(nice_ceil(number(&args[0])?))),
        "buildRadar" => frame(args),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_points_invalid_z_and_empty_radius() {
        let out = run(
            "buildRadar",
            &json!([[null, [1, 2, null]], [1, 2], 30, 10, false, null]),
        )
        .unwrap();
        assert_eq!(out, json!([true, 10.0, [], [0, 1], 0]));
        assert_eq!(run("geometricMedian", &json!([[]])), Some(Value::Null));
        assert_eq!(run("niceCeil", &json!(["NaN"])), Some(json!(1.0)));
    }

    #[test]
    fn trust_origin_threshold_and_heading() {
        let frame = json!([[[0, -100, 0], [0, -101, 0], null], [0, 0], 1, 1, true, 90]);
        let out = run("buildRadar", &frame).unwrap();
        assert_eq!(out[2][0], json!([0, 270., 6, 1., 0., -1.]));
        assert_eq!(out[3], json!([2]));
        assert_eq!(out[4], 1);
    }

    #[test]
    fn fallback_uses_first_densest() {
        let pets = json!([
            [[3000, 0, 0], [20, 0, 0], [0, 0, 0]],
            [5000, 1000],
            null,
            1,
            false,
            null
        ]);
        let out = frame(&pets).unwrap();
        assert_eq!(out[0], json!([20., 0.]));
        assert_eq!(out[2][0][0], 1);
        assert_eq!(out[4], 1);
    }
}
