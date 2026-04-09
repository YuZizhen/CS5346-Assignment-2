from __future__ import annotations

import json
import os
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import pandas as pd
import pycountry

REPO_ROOT = Path(__file__).resolve().parent
CSV_PATH = Path(os.getenv('COVID_CSV_PATH', REPO_ROOT / 'data' / 'cases_deaths_2020_2022.csv'))
PORT = int(os.getenv('PORT', '8000'))

AGGREGATES = {
    'World', 'Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania',
    'High income', 'Upper middle income', 'Lower middle income', 'Low income',
    'European Union (27)', 'European Union (28)', 'Europe (excl. EU-27)',
    'Europe (excl. EU-28)', 'Asia excl. China', 'Asia (excl. China and India)',
    'Asia (excl. China)', 'International'
}

ALIASES = {
    'Bonaire Sint Eustatius and Saba': 'BES',
    'Brunei': 'BRN',
    'Cape Verde': 'CPV',
    'Congo': 'COG',
    'Curacao': 'CUW',
    'Curaçao': 'CUW',
    'Democratic Republic of Congo': 'COD',
    'East Timor': 'TLS',
    'Faeroe Islands': 'FRO',
    'Falkland Islands': 'FLK',
    'Iran': 'IRN',
    'Kosovo': 'XKX',
    'Laos': 'LAO',
    'Micronesia (country)': 'FSM',
    'Moldova': 'MDA',
    'Palestine': 'PSE',
    'Reunion': 'REU',
    'Russia': 'RUS',
    'Saint Barthelemy': 'BLM',
    'Saint Helena': 'SHN',
    'South Korea': 'KOR',
    'Syria': 'SYR',
    'Taiwan': 'TWN',
    'Turkey': 'TUR',
    'United States': 'USA',
    'United States Virgin Islands': 'VIR',
    'Vatican': 'VAT',
    'Venezuela': 'VEN',
    'Vietnam': 'VNM',
}

METRICS = [
    'new_cases',
    'new_cases_per_million',
    'total_cases',
    'total_cases_per_million',
]

DATA: pd.DataFrame | None = None
DATES: list[str] = []
LOAD_ERROR: str | None = None


def to_iso3(name: str) -> str | None:
    if name in ALIASES:
        return ALIASES[name]
    try:
        return pycountry.countries.lookup(name).alpha_3
    except LookupError:
        return None


def load_data(csv_path: Path) -> tuple[pd.DataFrame, list[str]]:
    if not csv_path.exists():
        raise FileNotFoundError(
            f'CSV file not found at {csv_path}. Place cases_deaths.csv in data/ '
            'or set COVID_CSV_PATH to its location.'
        )

    usecols = ['country', 'date', *METRICS]
    df = pd.read_csv(csv_path, usecols=usecols)
    df['date'] = pd.to_datetime(df['date'], errors='coerce').dt.strftime('%Y-%m-%d')
    df = df[df['date'].notna()].copy()
    df = df[~df['country'].isin(AGGREGATES)]
    df = df[~df['country'].str.contains(r'income|excl\.', case=False, na=False)].copy()

    iso_map = {country: to_iso3(country) for country in sorted(df['country'].dropna().unique())}
    df['iso3'] = df['country'].map(iso_map)
    df = df[df['iso3'].notna()].copy()

    for metric in METRICS:
        df[metric] = pd.to_numeric(df[metric], errors='coerce')

    df = df[['country', 'iso3', 'date', *METRICS]].sort_values(['date', 'country']).reset_index(drop=True)
    dates = sorted(df['date'].unique().tolist())
    return df, dates

def clean_records_for_json(records: list[dict]) -> list[dict]:
        cleaned = []
        for row in records:
            cleaned.append({
                key: (None if pd.isna(value) else value)
                for key, value in row.items()
            })
        return cleaned

class AppHandler(SimpleHTTPRequestHandler):
    def do_GET(self) -> None:
        parsed = urlparse(self.path)

        if parsed.path == '/api/dates':
            return self._send_json({
                'dates': DATES,
                'min_date': DATES[0] if DATES else None,
                'max_date': DATES[-1] if DATES else None,
                'default_date': DATES[-1] if DATES else None,
                'load_error': LOAD_ERROR,
            })

        if parsed.path == '/api/map-data':
            if LOAD_ERROR:
                return self._send_json({'error': LOAD_ERROR}, status=500)

            query = parse_qs(parsed.query)
            target_date = query.get('date', [DATES[-1] if DATES else None])[0]

            if not target_date:
                return self._send_json({'error': 'No date available.'}, status=400)
            if target_date not in DATES:
                return self._send_json({'error': f'Date {target_date} not found in dataset.'}, status=404)

            subset = DATA[DATA['date'] == target_date].copy()
            records = subset.to_dict(orient='records')
            records = clean_records_for_json(records)

            return self._send_json({
                'date': target_date,
                'country_count': len(records),
                'metrics': METRICS,
                'records': records,
            })

        return super().do_GET()

    def _send_json(self, payload: dict, status: int = 200) -> None:
        content = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def log_message(self, fmt: str, *args) -> None:
        if self.path.startswith('/api/'):
            print(f'{self.command} {self.path} -> {fmt % args}')
        else:
            super().log_message(fmt, *args)


def main() -> None:
    global DATA, DATES, LOAD_ERROR

    try:
        DATA, DATES = load_data(CSV_PATH)
        print(f'Loaded {len(DATA):,} rows across {len(DATES):,} dates from {CSV_PATH}')
    except Exception as exc:  # noqa: BLE001
        LOAD_ERROR = str(exc)
        DATA = pd.DataFrame(columns=['country', 'iso3', 'date', *METRICS])
        DATES = []
        print(f'Warning: {LOAD_ERROR}')

    handler = partial(AppHandler, directory=str(REPO_ROOT))
    server = ThreadingHTTPServer(('0.0.0.0', PORT), handler)
    print(f'Serving Case A redesign at http://localhost:{PORT}')
    server.serve_forever()


if __name__ == '__main__':
    main()
