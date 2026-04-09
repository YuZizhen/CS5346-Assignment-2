const state = {
  metric: 'new_cases_per_million',
  scale: 'linear',
  currentDate: null,
  availableDates: [],
  dataset: null,
  selectedIso3: null,
};

const METRIC_META = {
  new_cases_per_million: {
    label: 'New cases per million',
    description: 'Daily increase adjusted for population, making countries more comparable on the selected date.',
  },
  new_cases: {
    label: 'Raw new cases',
    description: 'Daily increase in confirmed cases on the selected date. This view shows absolute daily burden but naturally favors larger-population countries.',
  },
};

const els = {
  snapshotDate: document.querySelector('#snapshot-date'),
  countryCount: document.querySelector('#country-count'),
  chartTitle: document.querySelector('#chart-title'),
  chartDescription: document.querySelector('#chart-description'),
  legendNote: document.querySelector('#legend-note'),
  scaleSelect: document.querySelector('#scale-select'),
  metricToggle: document.querySelector('#metric-toggle'),
  dateInput: document.querySelector('#date-input'),
  latestButton: document.querySelector('#latest-button'),
  dateRange: document.querySelector('#date-range'),
  topList: document.querySelector('#top-list'),
  rankingLabel: document.querySelector('#ranking-label'),
  map: document.querySelector('#map'),
  statusMessage: document.querySelector('#status-message'),
  countryDetail: document.querySelector('#country-detail'),
};

init();

async function init() {
  try {
    setStatus('Loading available dates…');
    const response = await fetch('/api/dates');
    const payload = await response.json();

    if (!response.ok || payload.load_error) {
      throw new Error(payload.load_error || 'Unable to load available dates.');
    }

    state.availableDates = payload.dates;
    state.currentDate = payload.default_date;

    els.dateInput.min = payload.min_date;
    els.dateInput.max = payload.max_date;
    els.dateInput.value = payload.default_date;
    els.dateRange.textContent = `${formatDisplayDate(payload.min_date)} to ${formatDisplayDate(payload.max_date)}`;
    els.scaleSelect.value = state.scale;

    bindControls();
    await loadDate(state.currentDate);
  } catch (error) {
    showError(error.message);
  }
}

function bindControls() {
  els.metricToggle.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-metric]');
    if (!button) return;

    state.metric = button.dataset.metric;
    for (const node of els.metricToggle.querySelectorAll('button')) {
      node.classList.toggle('active', node === button);
    }
    render();
  });

  els.scaleSelect.addEventListener('change', (event) => {
    state.scale = event.target.value;
    render();
  });

  els.topList.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-iso3]');
    if (!button) return;

    state.selectedIso3 = button.dataset.iso3;
    render();
  });

  const handleDateChange = async (event) => {
    const nextDate = event.target.value;
    if (!nextDate || nextDate === state.currentDate) return;
    await loadDate(nextDate);
  };

  els.dateInput.addEventListener('change', handleDateChange);
  els.latestButton.addEventListener('click', async () => {
    const latest = state.availableDates[state.availableDates.length - 1];
    if (!latest || latest === state.currentDate) return;
    els.dateInput.value = latest;
    await loadDate(latest);
  });
}

async function loadDate(date) {
  try {
    setStatus(`Loading map for ${date}…`);
    const response = await fetch(`/api/map-data?date=${encodeURIComponent(date)}`);
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.error || `Unable to load data for ${date}.`);
    }

    state.currentDate = payload.date;
    state.dataset = payload;
    render();
    clearStatus();
  } catch (error) {
    showError(error.message);
  }
}

function render() {
  if (!state.dataset) return;

  const meta = METRIC_META[state.metric];
  const allRecords = state.dataset.records
    .map((d) => {
      const rawValue = Number(d[state.metric]);
      const value = Number.isFinite(rawValue) ? Math.max(0, rawValue) : NaN;
      return { ...d, rawValue, value };
    })
    .filter((d) => Number.isFinite(d.value));

  const records = allRecords.filter((d) => d.value > 0);

  if (!records.length) {
    showError(`No positive data is available for ${state.currentDate}.`);
    return;
  }

  const values = records.map((d) => d.value).sort((a, b) => a - b);
  const displayMax = state.scale === 'linear'
    ? percentile(values, 0.98)
    : values[values.length - 1];

  const zValues = state.scale === 'log'
    ? records.map((d) => Math.log10(Math.min(d.value, displayMax) + 1))
    : records.map((d) => Math.min(d.value, displayMax));

  const hoverData = records.map((d) => [
    d.country,
    d.new_cases,
    d.new_cases_per_million,
    d.total_cases,
    d.total_cases_per_million,
  ]);

  const tickValues = makeTicks(state.scale, displayMax);
  const colorbarValues = state.scale === 'log'
    ? tickValues.map((value) => Math.log10(value + 1))
    : tickValues;

  const trace = {
    type: 'choropleth',
    locationmode: 'ISO-3',
    locations: records.map((d) => d.iso3),
    z: zValues,
    text: records.map((d) => d.country),
    customdata: hoverData,
    colorscale: [
      [0, '#dbeafe'],
      [0.2, '#bfdbfe'],
      [0.4, '#93c5fd'],
      [0.6, '#60a5fa'],
      [0.8, '#2563eb'],
      [1, '#1e3a8a'],
    ],
    marker: {
      line: {
        color: 'white',
        width: 0.3,
      },
    },
    hovertemplate:
      '<b>%{customdata[0]}</b><br>' +
      'New cases: %{customdata[1]:,.0f}<br>' +
      'New cases per million: %{customdata[2]:,.0f}<br>' +
      'Total cases: %{customdata[3]:,.0f}<br>' +
      'Total cases per million: %{customdata[4]:,.0f}<extra></extra>',
    colorbar: {
      title: meta.label,
      tickvals: colorbarValues,
      ticktext: tickValues.map(formatTick),
      thickness: 14,
      len: 0.75,
    },
    zmin: 0,
    zmax: state.scale === 'log' ? Math.log10(displayMax + 1) : displayMax,
  };

  const layout = {
    margin: { t: 10, r: 10, b: 10, l: 10 },
    paper_bgcolor: 'white',
    plot_bgcolor: 'white',
    geo: {
      projection: { type: 'natural earth' },
      showframe: false,
      showcoastlines: false,
      showcountries: true,
      countrycolor: 'white',
      showland: true,
      landcolor: '#eef2f7',
      bgcolor: 'rgba(0,0,0,0)',
    },
  };

  const traces = [trace];

  const selectedRecord = allRecords.find((d) => d.iso3 === state.selectedIso3);
  if (selectedRecord) {
    traces.push({
      type: 'choropleth',
      locationmode: 'ISO-3',
      locations: [selectedRecord.iso3],
      z: [1],
      text: [selectedRecord.country],
      showscale: false,
      hoverinfo: 'skip',
      colorscale: [
        [0, 'rgba(245, 158, 11, 0.35)'],
        [1, 'rgba(245, 158, 11, 0.35)'],
      ],
      marker: {
        line: {
          color: '#f59e0b',
          width: 2.5,
        },
      },
      zmin: 0,
      zmax: 1,
    });
  }

  Plotly.react(els.map, traces, layout, {
    responsive: true,
    displayModeBar: false,
  });

  els.snapshotDate.textContent = formatDisplayDate(state.currentDate);
  els.countryCount.textContent = `${state.dataset.country_count} mapped countries`;
  els.chartTitle.textContent = meta.label;
  els.chartDescription.textContent = meta.description;
  els.legendNote.textContent = state.scale === 'linear'
    ? 'Linear scale uses a 98th-percentile cap so mid-range differences stay visible. Countries with zero new cases appear in grey.'
    : 'Log scale compresses extremes to reveal more variation. Countries with zero new cases appear in grey.';
  els.rankingLabel.textContent = `${meta.label} · ${state.scale} scale`;

  renderTopList(records);
  renderCountryDetail(selectedRecord);
}

function renderTopList(records) {
  const sorted = [...records]
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);

  els.topList.innerHTML = sorted
    .map((d) => `
      <li>
        <button
          type="button"
          class="country-row-button ${state.selectedIso3 === d.iso3 ? 'active' : ''}"
          data-iso3="${d.iso3}"
        >
          <span class="country-name">${d.country}</span>
          <span class="country-value">${formatNumber(d.value)}</span>
        </button>
      </li>
    `)
    .join('');
}

function renderCountryDetail(record) {
  if (!record) {
    els.countryDetail.hidden = true;
    els.countryDetail.innerHTML = '';
    return;
  }

  els.countryDetail.hidden = false;
  els.countryDetail.innerHTML = `
    <h3>${record.country}</h3>
    <p class="detail-date">${formatDisplayDate(state.currentDate)}</p>
    <ul class="detail-list">
      <li><span>New cases per million</span><strong>${formatNumber(record.new_cases_per_million ?? 0)}</strong></li>
      <li><span>Raw new cases</span><strong>${formatNumber(record.new_cases ?? 0)}</strong></li>
      <li><span>Total cases</span><strong>${formatNumber(record.total_cases ?? 0)}</strong></li>
      <li><span>Total cases per million</span><strong>${formatNumber(record.total_cases_per_million ?? 0)}</strong></li>
    </ul>
  `;
}

function makeTicks(scale, maxValue) {
  if (maxValue <= 0) return [0];

  if (scale === 'linear') {
    const step = niceStep(maxValue / 4);
    const ticks = [];
    for (let value = 0; value < maxValue; value += step) {
      ticks.push(Number(value.toPrecision(12)));
    }
    ticks.push(maxValue);
    return [...new Set(ticks)].sort((a, b) => a - b);
  }

  const ticks = [0];
  const endExp = Math.ceil(Math.log10(maxValue));
  for (let exp = 0; exp <= endExp; exp += 1) {
    const value = 10 ** exp;
    if (value <= maxValue) ticks.push(value);
  }
  if (!ticks.includes(maxValue)) ticks.push(maxValue);
  return [...new Set(ticks)].sort((a, b) => a - b);
}

function percentile(sortedValues, p) {
  if (!sortedValues.length) return 0;
  const index = (sortedValues.length - 1) * p;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);

  if (lower === upper) return sortedValues[lower];

  const weight = index - lower;
  return sortedValues[lower] * (1 - weight) + sortedValues[upper] * weight;
}

function niceStep(rawStep) {
  if (rawStep <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const residual = rawStep / magnitude;

  if (residual <= 1) return 1 * magnitude;
  if (residual <= 2) return 2 * magnitude;
  if (residual <= 5) return 5 * magnitude;
  return 10 * magnitude;
}

function formatTick(value) {
  if (value < 1 && value > 0) return value.toFixed(2);
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(value);
}

function formatNumber(value) {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);
}

function formatDisplayDate(dateString) {
  const date = new Date(`${dateString}T00:00:00`);
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

function setStatus(message) {
  els.statusMessage.classList.remove('error');
  els.statusMessage.textContent = message;
  els.statusMessage.hidden = false;
}

function clearStatus() {
  els.statusMessage.classList.remove('error');
  els.statusMessage.hidden = true;
}

function showError(message) {
  els.statusMessage.classList.add('error');
  els.statusMessage.textContent = message;
  els.statusMessage.hidden = false;
}
