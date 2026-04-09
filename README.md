# Case A Redesign — COVID-19 Global Map

This repo contains a focused redesign for **Case A (OWID COVID-19 Map)** for CS5346 Assignment 2.

## What this redesign fixes

This version targets the two issues you selected:

1. **Convert raw totals into a population-aware view**
   - The map defaults to **cases per million**.
   - Users can still toggle back to **raw total cases** for comparison.

2. **Scale properly so large countries do not dominate the map**
   - The map includes a **linear/logarithmic scale toggle**.
   - The default is **linear**, but the user can switch to **log** to reduce domination by extreme values.

It also adds a **calendar-style date selector** so the user can inspect a specific date from the full CSV rather than being locked to one snapshot.

## Why this fits the assignment

- It **remains geospatial**: the redesign is a choropleth world map.
- It includes **new interaction** beyond the standalone OWID grapher page: the user can switch **raw vs per million** and choose **linear vs log scaling**.
- It stays within scope: **one well-designed map view**, not a full dashboard.

## Repo structure

```text
case-a-covid-map-redesign/
├── index.html
├── README.md
├── requirements.txt
├── server.py
├── cases_deaths.csv          # place your CSV here, or set COVID_CSV_PATH
├── scripts/
│   └── prepare_data.py       # older snapshot-prep script; no longer required
└── src/
    ├── app.js
    └── style.css
```

## Run locally

1. Install the Python dependencies:

```bash
pip install -r requirements.txt
```

2. Put your large CSV in the repo root and name it `cases_deaths.csv`.

3. Start the local server:

```bash
python server.py
```

4. Open:

```text
http://localhost:8000
```

### If your CSV is somewhere else

You can point the server to it like this:

```bash
COVID_CSV_PATH=/full/path/to/cases_deaths.csv python server.py
```

## GitHub setup steps

Create a new repo and push this folder:

```bash
git init
git add .
git commit -m "Add Case A choropleth redesign"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/case-a-covid-map-redesign.git
git push -u origin main
```

## Suggested write-up angle

You can describe the design in your report like this:

- **Original issue 1:** raw counts visually privilege large-population countries.
- **Fix:** make **cases per million** the default encoding and keep raw totals as an optional comparison mode.
- **Original issue 2:** a single fixed scale can hide meaningful differences across most countries.
- **Fix:** provide a **linear/log toggle** so the user can inspect either absolute magnitude or compressed variation.
- **Interaction rationale:** the viewer can query a specific date, switch normalization, and switch scaling without leaving the geospatial view.

## Notes

- This version no longer depends on a prebuilt `snapshot.json`; it queries the full CSV through a small Python server.
- Countries without usable data for the selected metric are shown in light gray.
- If you want the map to be fully offline, download Plotly and replace the CDN script in `index.html` with a local file path.
