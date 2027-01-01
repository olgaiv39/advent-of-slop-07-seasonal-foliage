"""Independently verify downloaded sensor evidence without running the application."""

import argparse
import hashlib
import json
import math
import re
from pathlib import Path
from statistics import mean

DATA_PAYLOADS = ('chirps.json', 'daily.json', 'field.json', 'terrain.json', 'vegetation.json')

def require(condition, reason):
    if not condition:
        raise ValueError(reason)

def numeric(value):
    return type(value) in (float, int) and math.isfinite(value)

def nonnegative(values):
    return all(numeric(v) and v >= 0 for v in values)

def close(actual, expected):
    return actual is None if expected is None else numeric(actual) and math.isclose(
        actual, expected, rel_tol=1e-10, abs_tol=1e-11
    )

def verify_arm(arm, conf, cells):
    observations = arm["observations"]
    expected_sensors = [item["cell"] for item in conf["sensors"]]
    require(len(expected_sensors) == len(set(expected_sensors)), "Duplicate configured sensor")
    require(all(type(cell) is int and 0 <= cell < 144 and cell not in cells for cell in expected_sensors),
            "Sensor outside the grid or included in holdout")
    require(all(type(item["cell"]) is int for item in observations) and
            [item["cell"] for item in observations] == expected_sensors, "Sensor/observation mismatch")
    values = [item["value"] for item in observations if item["value"] is not None]
    require(all(numeric(value) and 0 <= value <= 1 for value in values), "Invalid observed value")
    estimate, spread = arm["estimate"], arm["std"]
    rows = arm["evaluation"]
    require(isinstance(rows, list) and len(rows) <= 144, "Invalid evaluation population")
    if values:
        require(isinstance(estimate, list) and len(estimate) == 144 and
                all(numeric(v) and 0 <= v <= 1 for v in estimate), "Invalid grid prediction")
        require(all(type(row["cell"]) is int for row in rows) and
                [row["cell"] for row in rows] == cells, "Holdout/evaluation alignment mismatch")
        if conf["method"] == "gp":
            require(isinstance(spread, list) and len(spread) == 144 and nonnegative(spread), "Invalid GP grid spread")
        else:
            require(spread is None, "IDW does not provide posterior spread")
    else:
        require(estimate is None and spread is None and not rows, "Prediction present without active sensors")
    residuals, deviations, reference = [], [], {}
    for row in rows:
        cell = row["cell"]
        pred = row["estimate"]
        residual = row["residual"]
        deviation = row["std"]
        require(close(pred, estimate[cell]) and numeric(residual), "Malformed evaluation row")
        require(close(deviation, spread[cell] if spread is not None else None), "Evaluation spread mismatch")
        observed = pred - residual
        require(-1e-10 <= observed <= 1 + 1e-10, "Reconstructed synthetic reference outside [0,1]")
        reference[cell] = observed
        residuals.append(residual)
        if deviation is not None:
            deviations.append(deviation)
    magnitude = [abs(error) for error in residuals]
    avg_std = mean(deviations) if deviations else None
    metrics = {
        "active": len(values), "evaluated": len(rows),
        "rmse": math.sqrt(mean([x*x for x in magnitude])) if magnitude else None,
        "mae": mean(magnitude) if magnitude else None,
        "signed": mean(residuals) if residuals else None,
        "max": max(magnitude) if magnitude else None,
        "coverage95": (sum(abs(error) <= 1.96 * sigma for error, sigma in zip(residuals, deviations))
                       / len(deviations)) if deviations else None,
        "meanIntervalWidth": 3.92 * avg_std if avg_std is not None else None,
        "spread": avg_std,
    }
    for key, observed in metrics.items():
        require(close(arm["metrics"][key], observed), "Inconsistent metric: " + key)
    return metrics, reference

def verify(data, dataset_root=None):
    require(type(data["schemaVersion"]) is int and data["schemaVersion"] in (1, 2), "Unsupported results schema")
    conf, base = data["configuration"], data["baselineConfiguration"]
    require(type(conf["schemaVersion"]) is int and conf["schemaVersion"] == 1 and conf["method"] in ("gp", "idw"),
            "Unsupported configuration")
    require(type(conf["seed"]) is int and 0 <= conf["seed"] <= 0xffffffff, "Invalid configuration seed")
    require({k:v for k,v in conf.items() if k != "failure"} == {k:v for k,v in base.items() if k != "failure"},
            "Baseline and degraded configurations disagree")
    require(base["failure"] == {
        "offline": [], "dropout": 0, "clusterCell": 65, "radiusKm": 0, "clusterLoss": 0,
        "region": "none", "delayDays": 0, "stalePolicy": "use", "noiseStd": 0, "bias": 0,
    }, "Baseline defines a failure")
    provenance = data["provenance"]
    require(provenance["evidenceType"] == "synthetic_sensor_experiment", "Unexpected evidence type")
    for key in ("modelVersion", "datasetVersion", "seed"):
        require(type(provenance[key]) is type(conf[key]) and provenance[key] == conf[key],
                "Provenance mismatch: " + key)
    checked = []
    if data["schemaVersion"] == 2:
        rev = provenance["applicationRevision"]
        require(rev is None or isinstance(rev, str) and re.fullmatch(r"[a-f0-9]{40}", rev),
                "Malformed application revision")
        require(rev is None or f"/blob/{rev}/" in provenance["manifest"], "Application revision link mismatch")
        for key, name in (("manifestSha256", "provenance.json"), ("coefficientsSha256", "model/coefficients.json")):
            digest = provenance[key]
            require(digest is None or isinstance(digest, str) and re.fullmatch(r"[a-f0-9]{64}", digest),
                    "Malformed SHA-256: " + key)
            if digest is not None and key == "manifestSha256":
                require(conf["datasetVersion"].endswith("-" + digest[:8]), "Dataset version fingerprint mismatch")
            if dataset_root:
                actual = hashlib.sha256((dataset_root / name).read_bytes()).hexdigest()
                require(digest == actual, "Dataset digest mismatch: " + name)
                checked.append(name)
        if dataset_root:
            manifest = json.loads((dataset_root / "provenance.json").read_bytes())
            source = manifest["exports"]
            for name in DATA_PAYLOADS:
                payload = (dataset_root / name).read_bytes()
                require(source[name]["bytes"] == len(payload) and
                        source[name]["sha256"] == hashlib.sha256(payload).hexdigest(),
                        "Dataset payload mismatch: " + name)
                checked.append(name)
    elif dataset_root:
        raise ValueError("Schema 1 has no full input digests. Run without --data to verify its metrics.")
    cells = conf["withheld"]
    require(isinstance(cells, list) and 1 <= len(cells) <= 144 and
            all(type(cell) is int and 0 <= cell < 144 for cell in cells) and cells == sorted(set(cells)),
            "Invalid held-out cell order")
    result = data["result"]
    require(cells == data["evaluation"]["withheld"] == result["withheld"], "Holdout metadata mismatch")
    baseline, clean_reference = verify_arm(result["baseline"], base, cells)
    degraded, degraded_reference = verify_arm(result["degraded"], conf, cells)
    require(baseline["active"] == len(conf["sensors"]), "Baseline has unavailable sensor observations")
    require(all(close(v, clean_reference[cell]) for cell, v in degraded_reference.items()),
            "Paired synthetic reference mismatch")
    a, b = baseline["rmse"], degraded["rmse"]
    require(close(result["relativeDegradation"], (b-a)/a if a and b is not None else None),
            "Inconsistent paired relative RMSE")
    return {"schemaVersion": data["schemaVersion"], "checkedInputFiles": checked,
            "baseline": baseline, "degraded": degraded, "optionalStudySummariesVerified": False}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path)
    parser.add_argument("--data", type=Path)
    args = parser.parse_args()
    try:
        receipt = verify(json.loads(args.export.read_text()), args.data)
    except (ValueError, KeyError, TypeError, IndexError, OSError, OverflowError) as error:
        parser.exit(1, f"Could not verify experiment: {error}\n")
    print(json.dumps(receipt, sort_keys=True, indent=2))

if __name__ == "__main__":
    main()
