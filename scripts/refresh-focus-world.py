#!/usr/bin/env python3
"""Refresh reproducible public-domain airport and settlement catalogs."""
import argparse
import csv
import io
import json
from pathlib import Path
from urllib.request import urlopen

AIRPORTS = "https://ourairports.com/data/airports.csv"
CITIES = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places_simple.geojson"
OUT = Path(__file__).resolve().parents[1] / "public" / "study-partner"

def read(local, url):
    if local:
        return Path(local).read_text(encoding="utf-8-sig")
    with urlopen(url, timeout=45) as source:
        return source.read().decode("utf-8-sig")

def generate(airports_file, cities_file):
    airports = {}
    priority = {"large_airport": 3, "medium_airport": 2, "small_airport": 1}
    for row in csv.DictReader(io.StringIO(read(airports_file, AIRPORTS))):
        code, typ, country = row["iata_code"], row["type"], row["iso_country"]
        if row["scheduled_service"] != "yes" or not (len(code) == 3 and code.isascii() and code.isalpha()) or typ not in priority or len(country) != 2:
            continue
        # Prefer the larger passenger facility if the feed has a duplicate IATA code.
        if code in airports and airports[code][0] >= priority[typ]:
            continue
        lat, lon = float(row["latitude_deg"]), float(row["longitude_deg"])
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        name = row["name"].strip()
        airports[code] = (priority[typ], [code, name, row["municipality"].strip() or name, country, round(lat, 4), round(lon, 4)])
    cities = {}
    for feature in json.loads(read(cities_file, CITIES))["features"]:
        p = feature["properties"]
        code, name = p["iso_a2"], p["name"]
        if not code or len(code) != 2 or not name:
            continue
        lat, lon = p["latitude"], p["longitude"]
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        cities[str(p["ne_id"])] = [str(p["ne_id"]), name, code, round(lat, 4), round(lon, 4)]
    papers = {"airports.json": [x[1] for _, x in sorted(airports.items())], "cities.json": [x for _, x in sorted(cities.items())]}
    if len(papers["airports.json"]) < 3000 or len(papers["cities.json"]) < 6000:
        raise SystemExit("Unexpectedly small catalog; refusing to overwrite existing data")
    OUT.mkdir(parents=True, exist_ok=True)
    for name, rows in papers.items():
        (OUT / name).write_text(json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        print(f"{name}: {len(rows)} entries across {len({x[3 if name == 'airports.json' else 2] for x in rows})} countries/regions")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--airports")
    parser.add_argument("--cities")
    args = parser.parse_args()
    generate(args.airports, args.cities)
