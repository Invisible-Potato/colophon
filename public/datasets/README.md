# Bundled datasets

Public data only. Each file below says where it came from, under what licence, and exactly how it was made.
Every file is rebuilt by `harness/datasets.py` from the source CSV, and the same input gives the same bytes.

## wfp_food_prices.parquet — the published data

- **What:** *Philippines – Food Prices*, retail, wholesale and farm gate prices for 73 commodities in 108
  markets, monthly from January 2000 to October 2026. 247,458 rows, 16 columns.
- **Publisher:** WFP – World Food Programme, on the Humanitarian Data Exchange (HDX).
- **Original sources, as HDX lists them:** Philippine Statistics Authority (PSA) – Retail Prices of
  Agricultural Commodities and Price Situationer of Selected Agricultural Commodities; Bureau of
  Agricultural Statistics, including via FAO GIEWS FPMA.
- **Licence:** Creative Commons Attribution for Intergovernmental Organisations (CC BY-IGO).
- **Page:** https://data.humdata.org/dataset/wfp-food-prices-for-philippines
- **File used:** `wfp_food_prices_phl.csv`, retrieved 2026-11-21, 34,079,271 bytes,
  sha256 `d9e1944c31e57eaedcaea4dbcd39f74f7b9bf25a6c2683462779104841ff8bee`.
- **Changes:** none to the values. Converted to Parquet (ZSTD) and sorted by date, province, market,
  commodity, price type and flag.
- **sha256:** `b71db5146f1c1a481090248ace8a5bac0e70dc916f4f77b810f9b0983de6a46f`

The published file contains none of the six defects Colophon's cleaning engine detects.

## wfp_food_prices_practice.csv — a labelled practice copy, not real data as published

Made so the cleaning engine, and the evaluation's raw-against-cleaned comparison, have real defects to work
on. It is **derived from the file above and deliberately damaged**.

- **Rows:** the per-kilogram rows from Region III in 2024, 2,676 of them, plus one injected total row.
- **Injected, every rule keyed to a row's position in a fixed order:**
  - 382 dates written `dd/mm/yyyy` instead of `yyyy-mm-dd` (every 7th row)
  - 430 units written `kg` or `Kg` instead of `KG` (every 11th and 13th row)
  - 297 province names followed by a space (every 9th row)
  - every price stored as text, with the 13 prices of 1,000 or more written with a thousands separator
  - one row whose region is `TOTAL` and whose price is the sum of all the others
- **Not injected:** placeholders such as `NA`. They destroy the value under them, so no cleaning could
  recover the right answer.
- **Proof:** `lib/clean/practice.engine.test.ts` shows the engine finds exactly these five defects and that
  fixing them gives back the original rows exactly.
- **Licence:** derived from the data above, so CC BY-IGO applies, with the same attribution.
- **sha256:** `bf50cb4391ac34b4ac0592d795c8e28761de0f61bfca4881c375f20ff6a3641a`

The undamaged rows it was made from are in `harness/gold/data/wfp_food_prices_practice_reference.csv`
(sha256 `5624a67392372f752a79f8524d560714e96fd03fbda58a3338af960f07640ca4`). The gold set's reference
answers for cleaning questions come from that file.

## ph_population_2025.csv — province population, for two-table questions

- **What:** projected 2025 population of each province (administrative level 2), by sex and five-year age
  group. 84 rows, 62 columns; `T_TL` is the total.
- **Publisher:** UNFPA, as *Philippines – Subnational Population Statistics* on HDX.
- **Original source:** Philippine Statistics Authority (PSA).
- **Licence:** Creative Commons Attribution for Intergovernmental Organisations (CC BY-IGO).
- **Page:** https://data.humdata.org/dataset/cod-ps-phl
- **File used:** `phl_admpop_adm2_2025_v2.csv`, retrieved 2026-11-21, 34,959 bytes, copied unchanged.
- **sha256:** `37190a1a6cb8bac7fa779a6cff011ef2bd0828d0d2d4be14e3ab01ddf29aa9ec`

**Names are left as published.** The food prices' `admin2` matches this file's `ADM2_NAME` for 73 of its 79
provinces. The other six are named differently here: Metropolitan Manila is *National Capital Region*,
North Cotabato is *Cotabato (North Cotabato)*, Samar is *Samar (Western Samar)*, and the three Zamboanga
provinces are in capitals. An exact join drops them, and Colophon's join check says how many rows it drops.

## Attribution

Food price data: WFP – World Food Programme, *Philippines – Food Prices*, via the Humanitarian Data
Exchange, CC BY-IGO. Original sources: Philippine Statistics Authority and Bureau of Agricultural
Statistics.

Population data: UNFPA, *Philippines – Subnational Population Statistics*, via the Humanitarian Data
Exchange, CC BY-IGO. Original source: Philippine Statistics Authority.
