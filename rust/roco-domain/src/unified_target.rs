//! Unified nearby/guard alerts. The species filter is independent of attribute mode.
use crate::pet_filters::matches_voice_option;
use serde_json::Value;

#[derive(Clone, Copy)]
pub enum Source {
    Nearby,
    Encounter,
}

fn list<'a>(value: &'a Value, key: &str) -> &'a [Value] {
    value[key].as_array().map(Vec::as_slice).unwrap_or_default()
}

fn has_attributes(target: &Value) -> bool {
    target["gender"].as_str().is_some_and(|s| !s.is_empty())
        || ["natures", "voices", "bodies"]
            .iter()
            .any(|key| !list(target, key).is_empty())
}

pub fn has_target(species: &[Value], target: &Value) -> bool {
    !species.is_empty() || has_attributes(target)
}

pub fn matches_target(pet: &Value, species: &[Value], target: &Value, source: Source) -> bool {
    if pet.is_null() {
        return false;
    }
    let (id, bodies, known_nature) = match source {
        Source::Nearby => (
            &pet["petId"],
            list(pet, "kinds"),
            pet["nature"].as_str().is_some_and(|s| !s.is_empty()),
        ),
        Source::Encounter => (
            &pet["rewardPetId"],
            list(pet, "bodyKinds"),
            pet["natureConfirmed"] == true,
        ),
    };
    if !species.is_empty() && (id.is_null() || !species.contains(id)) {
        return false;
    }
    if !has_attributes(target) {
        return !species.is_empty();
    }

    let natures = list(target, "natures");
    let voices = list(target, "voices");
    let sizes = list(target, "bodies");
    let gender = target["gender"].as_str().filter(|s| !s.is_empty());
    let mut hits = [
        (!natures.is_empty()).then(|| known_nature && natures.contains(&pet["nature"])),
        gender.map(|g| pet["gender"] == g),
        (!voices.is_empty()).then(|| {
            pet["voiceDb"].as_f64().is_some_and(|db| {
                voices
                    .iter()
                    .filter_map(Value::as_str)
                    .any(|voice| matches_voice_option(db, voice))
            })
        }),
        (!sizes.is_empty()).then(|| {
            sizes
                .iter()
                .any(|size| matches!(size.as_str(), Some("big" | "small")) && bodies.contains(size))
        }),
    ]
    .into_iter()
    .flatten();
    if target["mode"] == "all" {
        hits.all(|hit| hit)
    } else {
        hits.any(|hit| hit)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn empty_and_species_only() {
        let pet = json!({"petId": 3});
        let empty = json!({});
        assert!(!matches_target(&pet, &[], &empty, Source::Nearby));
        assert!(matches_target(&pet, &[json!(3)], &empty, Source::Nearby));
        assert!(!matches_target(
            &pet,
            &[json!(3)],
            &empty,
            Source::Encounter
        ));
        assert!(!matches_target(
            &Value::Null,
            &[json!(3)],
            &empty,
            Source::Encounter
        ));
    }

    #[test]
    fn species_and_attributes_intersect_even_in_any_mode() {
        let pet = json!({"petId": 3, "kinds":["big","shiny"], "voiceDb":96});
        let mut target = json!({"mode":"any","bodies":["small"],"voices":["+100","婉转声"]});
        assert!(!matches_target(&pet, &[json!(4)], &target, Source::Nearby));
        assert!(matches_target(&pet, &[json!(3)], &target, Source::Nearby));
        target["mode"] = json!("all");
        assert!(!matches_target(&pet, &[], &target, Source::Nearby));
        target["bodies"] = json!(["small", "big"]);
        assert!(matches_target(&pet, &[], &target, Source::Nearby));
    }

    #[test]
    fn encounter_requires_confirmed_nature() {
        let mut guard =
            json!({"rewardPetId": 3, "nature":"勇敢", "bodyKinds":["small"], "gender":"公"});
        let target = json!({"mode":"all","natures":["勇敢"],"bodies":["small"],"gender":"公"});
        assert!(!matches_target(&guard, &[], &target, Source::Encounter));
        guard["natureConfirmed"] = json!(true);
        assert!(matches_target(
            &guard,
            &[json!(3)],
            &target,
            Source::Encounter
        ));
    }
}
