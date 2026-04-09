from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd
import pycountry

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


def to_iso3(name: str) -> str | None:
    if name in ALIASES:
        return ALIASES[name]
    try:
        return pycountry.countries.lookup(name).alpha_3
    except LookupError:
        return None


def main(input_csv: str, output_json: str) -> None:
    df = pd.read_csv(input_csv)
    df['date'] = pd.to_datetime(df['date'], errors='coerce')
    latest_date = df['date'].max()

    latest = df[df['date'] == latest_date].copy()
    latest = latest[~latest['country'].isin(AGGREGATES)]
    latest = latest[~latest['country'].str.contains(r'income|excl\.', case=False, na=False)].copy()
    latest['iso3'] = latest['country'].map(to_iso3)
    latest = latest[latest['iso3'].notna()].copy()

    records = []
    for _, row in latest.sort_values('country').iterrows():
        records.append({
            'country': row['country'],
            'iso3': row['iso3'],
            'date': row['date'].strftime('%Y-%m-%d'),
            'total_cases': _safe_float(row.get('total_cases')),
            'total_cases_per_million': _safe_float(row.get('total_cases_per_million')),
            'weekly_cases': _safe_float(row.get('weekly_cases')),
            'weekly_cases_per_million': _safe_float(row.get('weekly_cases_per_million')),
        })

    payload = {
        'meta': {
            'snapshot_date': latest_date.strftime('%Y-%m-%d'),
            'country_count': len(records),
            'metrics': [
                'total_cases',
                'total_cases_per_million',
                'weekly_cases',
                'weekly_cases_per_million',
            ],
        },
        'records': records,
    }

    output_path = Path(output_json)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(payload, indent=2), encoding='utf-8')
    print(f'Wrote {len(records)} countries to {output_path}')



def _safe_float(value):
    try:
        if pd.isna(value):
            return None
        return float(value)
    except TypeError:
        return None


if __name__ == '__main__':
    if len(sys.argv) != 3:
        print('Usage: python scripts/prepare_data.py data/cases_deaths.csv public/data/snapshot.json')
        raise SystemExit(1)
    main(sys.argv[1], sys.argv[2])
