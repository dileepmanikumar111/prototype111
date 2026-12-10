export interface WeatherSnapshot {
  location: string;
  latitude: number;
  longitude: number;
  temperatureC: number;
  rainfallMmHr: number;
  windKmh: number;
  humidityPct: number;
  condition: string;
  alertLevel: 'Critical' | 'High' | 'Moderate' | 'Normal';
  source: 'live-openweather' | 'live-open-meteo' | 'simulated-fallback';
  sourceLabel: string;
  fetchedAt: string;
}

const DEFAULT_LAT = 13.0827;
const DEFAULT_LNG = 80.2707;

function classifyAlert(rainfall: number, wind: number): WeatherSnapshot['alertLevel'] {
  if (rainfall >= 35 || wind >= 65) return 'Critical';
  if (rainfall >= 15 || wind >= 45) return 'High';
  if (rainfall >= 5 || wind >= 30) return 'Moderate';
  return 'Normal';
}

function wmoToCondition(code: number): string {
  if (code >= 95) return 'Severe Thunderstorm';
  if (code >= 80) return 'Heavy Rain Showers';
  if (code >= 61) return 'Steady Monsoon Rain';
  if (code >= 51) return 'Light Drizzle';
  if (code >= 45) return 'Coastal Fog / Mist';
  if (code >= 1 && code <= 3) return 'Overcast Storm Clouds';
  return 'Clear / Partly Cloudy';
}

export async function fetchRegionalWeather(
  lat = DEFAULT_LAT,
  lng = DEFAULT_LNG,
  location = 'Chennai Coastal Basin',
): Promise<WeatherSnapshot> {
  const openWeatherKey = (
    process.env['OPENWEATHER_API_KEY'] ||
    process.env['OPENWEATHERMAP_API_KEY'] ||
    process.env['OPEN_WEATHER_API_KEY'] ||
    ''
  ).trim();

  if (openWeatherKey) {
    try {
      const url = new URL('https://api.openweathermap.org/data/2.5/weather');
      url.searchParams.set('lat', String(lat));
      url.searchParams.set('lon', String(lng));
      url.searchParams.set('units', 'metric');
      url.searchParams.set('appid', openWeatherKey);

      const res = await fetch(url.toString(), { signal: AbortSignal.timeout(4500) });
      if (res.ok) {
        const data = (await res.json()) as {
          main?: { temp?: number; humidity?: number };
          wind?: { speed?: number };
          rain?: { '1h'?: number };
          weather?: Array<{ description?: string }>;
        };
        const rainfall = Number(data.rain?.['1h'] ?? 0);
        const windKmh = Math.round(Number(data.wind?.speed ?? 0) * 3.6);
        return {
          location,
          latitude: lat,
          longitude: lng,
          temperatureC: Math.round((data.main?.temp ?? 28) * 10) / 10,
          rainfallMmHr: Math.round(rainfall * 10) / 10,
          windKmh,
          humidityPct: Math.round(data.main?.humidity ?? 75),
          condition: data.weather?.[0]?.description ?? 'Live Observation',
          alertLevel: classifyAlert(rainfall, windKmh),
          source: 'live-openweather',
          sourceLabel: 'Live OpenWeatherMap API',
          fetchedAt: new Date().toISOString(),
        };
      }
    } catch (err) {
      console.warn('OpenWeatherMap fetch unavailable, falling back:', err);
    }
  }

  // Try Open-Meteo live weather API (no API key required)
  try {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', String(lat));
    url.searchParams.set('longitude', String(lng));
    url.searchParams.set(
      'current',
      'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code',
    );

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(4500) });
    if (res.ok) {
      const data = (await res.json()) as {
        current?: {
          temperature_2m?: number;
          relative_humidity_2m?: number;
          precipitation?: number;
          wind_speed_10m?: number;
          weather_code?: number;
        };
      };
      if (data.current) {
        const rainfall = Number(data.current.precipitation ?? 0);
        const windKmh = Math.round(Number(data.current.wind_speed_10m ?? 0));
        return {
          location,
          latitude: lat,
          longitude: lng,
          temperatureC: Math.round(Number(data.current.temperature_2m ?? 28) * 10) / 10,
          rainfallMmHr: Math.round(rainfall * 10) / 10,
          windKmh,
          humidityPct: Math.round(Number(data.current.relative_humidity_2m ?? 76)),
          condition: wmoToCondition(Number(data.current.weather_code ?? 0)),
          alertLevel: classifyAlert(rainfall, windKmh),
          source: 'live-open-meteo',
          sourceLabel: 'Live Open-Meteo Telemetry',
          fetchedAt: new Date().toISOString(),
        };
      }
    }
  } catch (err) {
    console.warn('Open-Meteo fetch unavailable, using clearly labeled simulated weather:', err);
  }

  // Clearly labeled simulated weather fallback
  return {
    location,
    latitude: lat,
    longitude: lng,
    temperatureC: 26.4,
    rainfallMmHr: 42.5,
    windKmh: 54,
    humidityPct: 92,
    condition: 'Monsoon Depression (Simulated)',
    alertLevel: 'Critical',
    source: 'simulated-fallback',
    sourceLabel: 'Simulated Weather Telemetry (Offline Fallback)',
    fetchedAt: new Date().toISOString(),
  };
}
