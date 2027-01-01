//! Rare badges and active alerts use different voice thresholds.
//! Body badges come from the species threshold classifier, never from display percentiles.
use crate::{body_size::height_percent_of, species::SpeciesHeightSize};
use serde_json::{json, Value};

fn percentile(weight: &Value, low: &Value, high: &Value) -> Option<f64> {
    let (w, l, h) = (weight.as_f64()?, low.as_f64()?, high.as_f64()?);
    (h > l).then(|| ((w - l) / (h - l) * 100.0).clamp(0.0, 100.0))
}

fn badges(
    mutation: &Value,
    glass: &Value,
    small: &Value,
    big: &Value,
    db: f64,
) -> Vec<&'static str> {
    // JS applies bit masks after truncation modulo 2^32. Only low bits are inspected.
    let bits = (mutation.as_f64().unwrap_or_default() % 4294967296.0) as i64;
    let mut out = Vec::new();
    if glass.as_f64().unwrap_or_default() != 0.0 || bits & 8 != 0 {
        out.push("colorful");
    }
    if bits & 1 != 0 {
        out.push("shiny");
    }
    if bits & 166 != 0 {
        out.push("pollution");
    }
    if big == true {
        out.push("big");
    } else if small == true {
        out.push("small");
    }
    if db >= 96.0 {
        out.push("high");
    } else if db <= -96.0 {
        out.push("low");
    }
    out
}

fn reason(db: f64, kinds: &[&str]) -> Option<String> {
    let body = if db.abs() >= 100.0 {
        ""
    } else if !db.is_finite() || !(kinds.contains(&"high") || kinds.contains(&"low")) {
        return None;
    } else if kinds.contains(&"big") {
        "大块头 · "
    } else if kinds.contains(&"small") {
        "小不点 · "
    } else {
        return None;
    };
    // Math.round rounds negative half units towards +infinity.
    let rounded = db.floor() + if db - db.floor() >= 0.5 { 1.0 } else { 0.0 };
    let sign = if db > 0.0 { "+" } else { "" };
    Some(format!("{body}{sign}{rounded}dB"))
}

// Row order matches evaluateRareBatch. Carry only inputs to the rules, not
// full capture records; compute both display percentiles in the same trip.
fn evaluate(row: &Value) -> Value {
    let db = row[4].as_f64().unwrap_or(f64::NAN);
    let kinds = badges(&row[0], &row[1], &row[2], &row[3], db);
    let height_range = row[9]
        .as_f64()
        .zip(row[10].as_f64())
        .map(|(min, max)| SpeciesHeightSize { min, max });
    json!({
        "weightPct": percentile(&row[5], &row[6], &row[7]),
        "heightPct": height_percent_of(height_range, row[8].as_f64()),
        "rare": !kinds.is_empty(),
        "alertReason": reason(db, &kinds),
        "kinds": kinds,
    })
}

pub fn run(op: &str, args: &Value) -> Option<Value> {
    let a = args.as_array()?.first()?;
    Some(match op {
        "weightPercentile" => json!(percentile(&a["weightKg"], &a["lowKg"], &a["highKg"])),
        "kindsOf" => json!(badges(
            &a["mutation"],
            &a["glassType"],
            &a["small"],
            &a["big"],
            a["voiceDb"].as_f64().unwrap_or(f64::NAN)
        )),
        "isRare" => json!(!a.as_array()?.is_empty()),
        "rareAlertReason" => {
            let kinds: Vec<_> = a["kinds"]
                .as_array()?
                .iter()
                .filter_map(Value::as_str)
                .collect();
            json!(reason(a["voiceDb"].as_f64().unwrap_or(f64::NAN), &kinds))
        }
        "rareAlertTitle" if a.as_f64() == Some(1.0) => json!("稀有精灵出现！"),
        "rareAlertTitle" => json!(format!("稀有精灵 ×{a}")),
        "evaluateRareBatch" => Value::Array(a.as_array()?.iter().map(evaluate).collect()),
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn voice_boundaries_and_mutations() {
        assert_eq!(
            reason(-99.5, &["small", "low"]).as_deref(),
            Some("小不点 · -99dB")
        );
        assert_eq!(reason(100.0, &["high", "big"]).as_deref(), Some("+100dB"));
        assert_eq!(reason(-96.0, &["low"]), None);
        assert_eq!(
            badges(&json!(175), &json!(0), &json!(true), &json!(true), 95.0),
            vec!["colorful", "shiny", "pollution", "big"]
        );
    }

    #[test]
    fn batch_keeps_frame_order_and_uses_explicit_badges() {
        let rows = json!([[
            [0, 0, false, false, 95, 20, 1, 10, 150, 1, 2],
            [0, 0, true, false, -96, null, null, null, null, null, null]
        ]]);
        assert_eq!(
            run("evaluateRareBatch", &rows),
            Some(json!([
                {"weightPct":100.0,"heightPct":50.0,"kinds":[],"rare":false,"alertReason":null},
                {"weightPct":null,"heightPct":null,"kinds":["small","low"],"rare":true,"alertReason":"小不点 · -96dB"}
            ]))
        );
        assert_eq!(percentile(&json!(1), &json!(2), &json!(2)), None);
    }
}
