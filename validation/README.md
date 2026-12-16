# Windshield field tests

[Open the case viewer](https://yuanrui3.github.io/windshield-frost/validation.html) · December 16, 2026 · [Forecast model 2026-12-15.1](https://github.com/yuanrui3/windshield-frost/blob/1d92a9a0d3b4313346b3143a4caede88f15b74ec/model.mjs)

A warning on a windshield reported free of frost counts as a false alarm. The denominator is **all reported frost-free windshields** in that input set. The share of alerts that turn out to be unnecessary is a different question. The search deliberately selected examples with and without frost, so it cannot estimate that share or a local false-positive rate.

| Weather input | False alarms, possible or likely | Frost detected, possible or likely | False alarms, likely only | Frost detected, likely only |
| --- | ---: | ---: | ---: | ---: |
| ECMWF IFS | 5/9 | 14/15 | 4/9 | 8/15 |
| NOAA HRRR | 2/4 | 6/8 | 2/4 | 3/8 |
| ERA5 reanalysis | 15/19 | 15/21 | 7/19 | 10/21 |

**Decision.** Keep the current rule. Requiring “likely” missed six additional frosts with IFS to avoid one false alarm. It missed three more with HRRR and avoided none. ERA5 yields a different tradeoff, but it uses observations that were unavailable at forecast time. These results support further testing on the forecasts people actually receive.

## Reproduce the comparison

From the project root, use Node 20 or newer. The commands need no network access or additional packages.

```sh
node validation/replay.mjs
node --test
```

The first command runs the current solver on every archived input without modifying any files. The second checks the benchmark, the underlying snow physics and synthetic feedback examples. To update the viewer after reviewing an intentional change, run `node validation/replay.mjs --write` and review the resulting changes to the results, test expectations and page text together.

## How we selected reports

* The 19 negative cases come from 13 [CoCoRaHS](https://www.cocorahs.org/) stations. We searched for windshield language in daily notes over 682 days from March 2024 through December 2026 and in individual station histories going back to 2012. We required explicit absence of frost on the windshield. Blank comments, generic “no frost” remarks, ice despite absent frost, and reports about other surfaces alone were excluded. Dew was allowed.
* The 21 positive cases are observations of windshield frost in [NWS cooperative station comments archived by the Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/COOP/). They are observer remarks. No automated windshield sensor is implied. The largest contributor is Ordway, Colorado.
* [observations.json](observations.json) contains the station IDs, local dates, check or observation times, time zones, labels, paraphrased negative reports and links. For an annual station log, find the date in the linked year. There are no personal feedback records. The reports cover different sites, different networks and repeated stations. The observation time can be a poor proxy for when the windshield was checked.
* Each site and day counts once within a product. Only available runs enter a comparison. Do not pool weather products or treat them as independent observations. Among the four frost-free mornings shared by IFS and HRRR, each model warned twice. Only one of those warnings fell on the same morning.

## Weather and scoring

[Open-Meteo single runs](https://open-meteo.com/en/docs/single-runs-api) use the previous day's 18 UTC initialization for ECMWF IFS and NOAA HRRR. The older IFS series includes historical reruns. We dropped the incomplete initialization row and retained 47 hourly samples beginning at 19 UTC. Snow falling earlier can be missed. We left gaps unfilled, including the IFS run for the Oregon observation on May 8, 2024 and HRRR for South Dakota on December 1, 2026. [ERA5](https://open-meteo.com/en/docs/historical-weather-api) includes 72 hours from the previous UTC midnight. The live site and emails use Open-Meteo's forecast blend.

The three weather files are keyed by station and date. Each record starts at `start` in UTC Unix seconds. The hourly arrays retain Open-Meteo variable names. Temperatures are in °C, cloud cover in percent, wind in m/s, radiation in W/m², rain and showers in mm, and snowfall in cm. The replay aligns each station's local clock to the Indiana solver and checks every hourly timestamp and departure. It assumes open parking, moderate sunlight, closed windows and no initial water. Parking and vehicle history are generally unknown. Assuming partial shelter instead reduces IFS false alarms to 4/9 but also reduces detections to 8/15.

[results.json](results.json) contains the forecast version and individual outputs. `airF` and `glassF` are the air temperature and central glass estimate at the check time. `iceGM2` is central ice mass per square meter in grams. The binary warning uses `risk` at that time, including ice in colder scenarios. Snow alone never triggers this score. `snow` flags modeled snow separately. Dropping both flagged ERA5 rows gives 14/18 false alarms and 14/20 detections. Neither single-run series had flagged snow. `shelteredRisk` repeats the prediction with partial shelter. The private feedback form keeps “possible” separate as uncertain.

## Earlier and later mornings

We split records at July 1, 2026. On earlier dates we minimized false alarms plus missed frost, giving each error equal weight. Candidate rules were possible or likely, likely alone, or central ice reaching 5, 10 or 15 g/m². Ties go to the first rule listed. A second comparison fitted a fixed cooling offset of 0–10°F in 1°F steps, warning when air minus that offset was 32°F or colder. Ties go to the smallest offset.

The 13 earlier IFS cases selected the current warning rule and a 4°F cooling offset. On the 11 later IFS cases, the current rule produced two false alarms and one miss. Likely alone gave one false alarm and three misses. The fitted 36°F air cutoff gave one false alarm and six misses. Of six disagreements between the current rule and the air cutoff, the current rule was right five times. The HRRR archive had only one earlier case per outcome, so we skipped fitting. For ERA5 the earlier cases favored likely alone, which saved three false alarms but introduced two misses on later dates.

This is an exploratory retrospective split. We had already seen the observations. Future evaluation should save the actual forecast before departure, collect timed observations on both quiet and alerted mornings, and compare rules on the same new dates. No production parameters were fitted to these cases.

## Data credits

Reports are from [CoCoRaHS contributors](https://www.cocorahs.org/Content.aspx?page=datausagepolicy) and the [NWS Cooperative Observer Program via the Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/COOP/). Hourly data are from [Open-Meteo](https://open-meteo.com/), ECMWF IFS, NOAA/NCEP HRRR and Copernicus Climate Change Service ERA5. Data were selected, summarized, reformatted and paired with model outputs. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) applies to the attributed Open-Meteo and CoCoRaHS data. Contains modified Copernicus Climate Change Service information (2026). Neither the European Commission nor ECMWF is responsible for use of this information.
