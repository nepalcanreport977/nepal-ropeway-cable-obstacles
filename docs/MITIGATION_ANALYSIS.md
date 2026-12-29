# Overhead ropeway and cable strike mitigation for rotorcraft operations in Nepal

**Overhead ropeway and cable strike mitigation** refers to the physical, electronic, procedural, and regulatory measures used to reduce collisions between low-flying helicopters and suspended valley cables—specifically hydropower material ropeways, river-crossing *tuin* wires, temporary construction haul lines, and long-span overhead conductors—in mountainous terrain in Nepal.

Unlike urban utility wiring mounted on roadside poles, material ropeways and valley crossings span hundreds of meters across deep river gorges that coincide with standard visual flight rules (VFR) helicopter corridors. Following a fatal collision involving a Simrik Air Airbus H125 (`9N-AKD`) on 27 December 2026 in Dolakha District, the Civil Aviation Authority of Nepal (CAAN) issued a directive on 29 December 2026 calling for nationwide mapping of suspended cables and ropeways.^[1][2] A 2015 aviation inquiry in Nepal had previously recommended making overhead cables conspicuous to pilots, though implementation remained fragmented across civil aviation, electricity, and local municipal authorities.^[3]

This document evaluates six principal mitigation approaches—secondary overhead marker cables, an electronic GPS obstacle registry integrated into cockpit Electronic Flight Bags (EFBs), active ground radio-frequency beacons, tower lighting and bank chevrons, airborne wire-detection sensors, and mechanical wire strike protection systems (WSPS)—using first-principles engineering calculations audited against Himalayan operating conditions.

---

## Background

Hydropower construction, transmission line stringing, and rural freight transport across steep Himalayan river basins rely extensively on aerial ropeways (*Materialseilbahnen* in alpine engineering terminology) and steel-wire river crossings. Construction ropeways are often installed for one to three years while access roads or headworks are built; in multiple documented corridors, steel cables have remained suspended across valleys for years after active haulage ceased.

On 27 December 2026, an Airbus H125 helicopter operating between Kathmandu and Lamabagar in Bigu Rural Municipality, Dolakha District struck an unused material-transport cable associated with the 22 MW Rolwaling Khola Hydropower Project, killing all four occupants.^[1] Photographic sequences published by *The Kathmandu Post* indicated that the aircraft cleared the same cable span during its outbound pass and collided with it during the return leg amid morning valley fog.^[1] That operational detail has direct engineering consequences: purely visual markers fail when visibility drops below the distance required for pilot recognition and rotorcraft climb response, and informal local knowledge of a hazard does not reliably prevent spatial misjudgment in degraded visual environments.

---

## Operational constraints in Himalayan river valleys

### Atmospheric reference conditions

Calculations in this analysis use the International Standard Atmosphere (ISA) at a representative mid-Himalayan river gorge elevation of $h = 2{,}200\text{ m}$ above mean sea level (MSL):

* Ambient temperature: $T = 288.15 - 0.0065 \times 2{,}200 = 273.85\text{ K}$ ($0.70^\circ\text{C}$)
* Ambient pressure: $P = 101{,}325 \times (273.85 / 288.15)^{5.25588} = 77{,}541\text{ Pa}$
* Air density: $\rho = P / (R T) = 0.9864\text{ kg/m}^3$ (19.5% lower than sea-level density of $1.225\text{ kg/m}^3$)
* Dynamic viscosity (Sutherland's formula): $\mu = 1.720 \times 10^{-5}\text{ Pa}\cdot\text{s}$

### Closing speed and reaction window

The Airbus H125 (AS350 B3e), the most common single-engine utility helicopter in Nepali mountain charter operations, has a typical fast cruise speed of approximately 135 knots (250 km/h; 69.45 m/s) and a sea-level maximum rate of climb of approximately 9.1 m/s (1,800 ft/min), which decreases at high density altitude.^[4] During valley transit in marginal visibility, helicopters typically operate between 60 and 100 knots (30.87 to 51.44 m/s).

Time to impact $t = d / v$ across fog visibility distances ($50\text{–}150\text{ m}$) compared with electronic cockpit warning radii ($800\text{–}1{,}000\text{ m}$) is shown below:

| Ground speed | Speed (m/s) | $d = 50\text{ m}$ (dense fog) | $d = 100\text{ m}$ (fog) | $d = 150\text{ m}$ (mist) | $d = 800\text{ m}$ (EFB alert) | $d = 1{,}000\text{ m}$ (EFB alert) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| 60 kt (111 km/h) | 30.87 | 1.62 s | 3.24 s | 4.86 s | 25.92 s | 32.40 s |
| 80 kt (148 km/h) | 41.16 | 1.21 s | 2.43 s | 3.64 s | 19.44 s | 24.30 s |
| 100 kt (185 km/h) | 51.44 | 0.97 s | 1.94 s | 2.92 s | 15.55 s | 19.44 s |
| 135 kt (250 km/h) | 69.45 | 0.72 s | 1.44 s | 2.16 s | 11.52 s | 14.40 s |

Combined visual detection, hazard recognition, pilot control input, and rotor thrust buildup typically require 1.5 to 2.5 seconds before sustained vertical climb begins. At 80 to 100 knots in 50 to 100 meters of fog, a helicopter traverses the entire visible distance within that reaction latency, leaving insufficient margin to climb above a 15 to 20 meter vertical uncertainty band even if marker spheres are attached to the wire. By contrast, an alert triggered 800 to 1,000 meters ahead provides 11.5 to 24.3 seconds of advance warning—adequate to establish a climb well above the obstacle ceiling or execute a turn-back.

![Detection Distance vs. Time to Impact in Himalayan Valley Corridors](figures/fig1-fog-vs-efb-reaction.svg)
*Figure 1. Rotorcraft closing time versus detection distance at 60–135 kt, contrasting valley fog visibility (50–150 m) against cockpit EFB warning radii (800–1,000 m) and the 1.5–2.5 s recognition and thrust-buildup window. Generated from `src/physics.ts`.*

---

## Evaluation of mitigation alternatives

### 1. Secondary overhead marker cable

Because cargo carriages and pulleys travel along the working track and haul ropes of a material ropeway, aviation marker spheres cannot be clamped directly onto the working cables. In alpine jurisdictions such as Switzerland, a dedicated unloaded marker wire is sometimes strung several meters above the active ropeway to carry international-orange spheres.

#### Structural and aerodynamic model

Consider a representative valley crossing of span $L = 500\text{ m}$ at $2{,}200\text{ m}$ MSL ($\rho = 0.9864\text{ kg/m}^3$), with a 5 m vertical tower extension ($\Delta h = 5\text{ m}$) above the main ropeway hub to separate the marker wire from the working line.

Under International Civil Aviation Organization (ICAO) Annex 14, Chapter 6, standard 600 mm diameter ($D = 0.60\text{ m}$) aviation marker spheres are spaced at a maximum interval of 30 m.^[5] For $L = 500\text{ m}$:

* Number of bays: $\lceil 500 / 30 \rceil = 17$ bays (actual spacing $29.41\text{ m}$), requiring $N = 16$ interior spheres.
* Sphere mass: commercial ICAO-compliant 600 mm ABS or fiberglass-reinforced polyester spheres with aluminum clamps weigh 5.0 to 6.5 kg each;^[5][6] a nominal value of $m_s = 5.5\text{ kg}$ gives a total marker mass of $16 \times 5.5 = 88.0\text{ kg}$.
* Projected frontal area per sphere: $A_s = \pi D^2 / 4 = 0.2827\text{ m}^2$.

Four cable-and-marker configurations are compared under still air and a cross-valley gust of $V = 25\text{ m/s}$ ($90\text{ km/h}$, dynamic pressure $q_{\text{dyn}} = \frac{1}{2}\rho V^2 = 308.25\text{ Pa}$):

1. **10 mm galvanized steel wire rope (6×19 IWRC, 1960 N/mm² grade) + 16 × 600 mm spheres:** linear mass $0.400\text{ kg/m}$, minimum breaking load (MBL) $69.8\text{ kN}$,^[7] axial stiffness $EA \approx 4.78\text{ MN}$, still-air horizontal pretension $H_0 = 14.0\text{ kN}$ (static safety factor $5.0$).
2. **10 mm 12-strand UHMWPE (Dyneema SK75) + 16 × 600 mm spheres:** linear mass $0.061\text{ kg/m}$, MBL $105.0\text{ kN}$,^[8] $EA \approx 2.82\text{ MN}$, same pretension $H_0 = 14.0\text{ kN}$.
3. **6 mm 12-strand UHMWPE + 16 × 600 mm spheres:** linear mass $0.023\text{ kg/m}$, MBL $40.8\text{ kN}$,^[8] $EA \approx 1.06\text{ MN}$, lower pretension $H_0 = 6.0\text{ kN}$ to reduce tower bending moment.
4. **6 mm 12-strand UHMWPE + 16 lightweight reflective aerodynamic spinners:** marker mass $0.6\text{ kg}$ each, effective frontal area $0.0375\text{ m}^2$ ($C_d \approx 0.80$), $H_0 = 6.0\text{ kN}$.

At $V = 25\text{ m/s}$, the sphere Reynolds number is $\mathrm{Re} = \rho V D / \mu = 8.60 \times 10^5$. Although this lies above the drag-crisis transition for an ideal smooth sphere, bolted clamp flanges, equatorial seams, and drain holes produce boundary-layer roughness consistent with $C_d \approx 0.45$. Stranded or braided ropes are modeled with a cylindrical drag coefficient $C_{d,\text{cyl}} = 1.1$.

Because horizontal tension increases when wind loads stretch a fixed-length span elastically, gust tension $H_1$ is solved from the parabolic elastic change-of-state equation:

$$H_1^2 \left(H_1 - H_0 + \frac{E A \, q_0^2 L^2}{24 H_0^2}\right) = \frac{E A \, q_1^2 L^2}{24}$$

where $q_0$ is the vertical gravity load per unit length and $q_1 = \sqrt{q_0^2 + q_w^2}$ is the resultant load per unit length under crosswind load $q_w$. Static parabolic sag $f_0 = q_0 L^2 / (8 H_0)$ was cross-checked against the exact catenary $f = (H_0/q_0)[\cosh(q_0 L / (2 H_0)) - 1]$; across all four cases, the parabolic approximation differed by at most 0.011 m (0.09%).

| Configuration ($L = 500\text{ m}$) | Total mass (kg) | Still sag $f_0$ (m) | Wind drag $F_w$ (N) | Gust tension $H_1$ (kN) | Gust SF (MBL/$H_1$) | Blowout angle | Gust vertical sag (m) | Lateral swing (m) | Added tower moment ($\Delta h = 5\text{ m}$) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 mm steel + 16 spheres ($H_0=14\text{ kN}$) | 288.0 | 12.61 | 2,323 | 16.13 | 4.3 | 39.4° | 10.94 | 9.00 | 70.0 → 80.7 kN·m |
| 10 mm UHMWPE + 16 spheres ($H_0=14\text{ kN}$) | 118.5 | 5.19 | 2,323 | 16.21 | 6.5 | 63.4° | 4.48 | 8.96 | 70.0 → 81.0 kN·m |
| 6 mm UHMWPE + 16 spheres ($H_0=6\text{ kN}$) | 99.5 | 10.16 | 1,645 | 7.62 | 5.4 | 59.3° | 8.01 | 13.50 | 30.0 → 38.1 kN·m |
| 6 mm UHMWPE + 16 spinners ($H_0=6\text{ kN}$) | 21.1 | 2.16 | 1,165 | 7.16 | 5.7 | 79.9° | 1.81 | 10.18 | 30.0 → 35.8 kN·m |

#### Engineering findings

* **Cable drag dominates sphere drag:** On a 500 m span of 10 mm rope, aerodynamic drag on the bare rope ($1{,}695\text{ N}$) is 2.7 times larger than the combined drag of all 16 spheres ($628\text{ N}$). Reducing rope diameter from 10 mm to 6 mm using UHMWPE cuts cable drag by 40% ($1{,}017\text{ N}$).
* **Tower foundation penalty:** A 10 mm steel marker wire adds 70.0 to 80.7 kN·m of overturning moment to each 5 m tower extension before accounting for winter rime ice or dynamic galloping. Temporary hydropower ropeways frequently use lightweight bolted A-frames or shallow rock anchors that are not engineered for that additional moment.
* **Synthetic rope wind-blowout trade-off:** Replacing steel with 6 mm UHMWPE and lightweight reflective spinners cuts total suspended mass by 92.7% ($288.0\text{ kg} \rightarrow 21.1\text{ kg}$), reduces gust tower moment by 55.6% ($80.7 \rightarrow 35.8\text{ kN}\cdot\text{m}$), and keeps vertical sag below 2.2 m. However, the lower self-weight raises the lateral blowout angle to 79.9° ($10.18\text{ m}$ sideways swing), requiring lateral clearance from adjacent cliffs and parallel conductors.
* **Raised obstacle envelope and fog failure:** Placing a marker wire above the working cable increases the vertical height of the obstacle; a pilot spotting the upper balls in poor visibility who descends beneath them flies directly into the unmarked load-bearing steel cable underneath. Most critically, no passive visual marker resolves low-visibility valley fog.

![Secondary Overhead Marker Cable: Wind Blowout vs. Tower Overturning Moment](figures/fig2-marker-cable-mechanics.svg)
*Figure 2. Two-panel structural and aerodynamic comparison of 500 m secondary marker cables at 2,200 m MSL: (a) mid-span lateral wind swing from 0 to 30 m/s, and (b) added overturning moment on a 5 m tower extension alongside the 25 m/s cable-versus-sphere drag split. Generated from `src/physics.ts`.*

---

### 2. National electronic obstacle registry and cockpit EFB integration

Switzerland operates a comparable density of mountain material ropeways and cableways across narrow alpine valleys. Under Article 63 ff. of the Swiss Ordinance on Aviation Infrastructure (AvIO, SR 748.131.1), the Federal Office of Civil Aviation (FOCA) requires registration of air navigation obstacles—including overhead cables exceeding 25 m height in non-built-up areas—via its Aviation Data Collection System (DCS), publishing daily updated obstacle datasets for cockpit navigation systems and collision-avoidance receivers.^[9]

Adapting this architecture to Nepal requires addressing four local field constraints:

1. **Coordinate capture without cross-valley hiking or compass bearings:** Requiring field personnel to record live GPS fixes at both banks fails because material ropeways exist precisely where river gorges cannot be crossed quickly. Projecting Anchor B using a smartphone magnetometer is unreliable because steel winches, generators, and tensioned wire ropes distort local magnetic fields by 20° to 40°. The viable field workflow is **Anchor A live GPS lock paired with an opposite-bank tap on cached satellite imagery**, wrapped in conservative safety buffers.
2. **Safety buffer error budget:**
   * *Horizontal buffer (default 300 m):* Accounts for canyon-wall GNSS multipath error ($\pm 15\text{–}40\text{ m}$), opposite-bank satellite tap error ($\pm 25\text{ m}$), lateral wind blowout ($\sim 10\text{–}15\text{ m}$), and an approximately 5-second visual reaction cushion inside the polygon boundary at 80 knots ($\sim 206\text{ m}$), totaling $\sim 260\text{–}290\text{ m}$ (rounded to 300 m).
   * *Vertical buffer (default 150 m above highest anchor):* Accounts for open DEM elevation RMSE in steep Himalayan terrain ($\sim 15\text{–}30\text{ m}$), tower height above ground ($\sim 10\text{–}20\text{ m}$), barometric altimeter QNH drift in valleys without local weather stations ($\pm 3\text{ hPa} \approx \pm 25\text{ m}$) plus cold-temperature altimetry error, and minimum rotor clearance margin ($\ge 60\text{ m}$), totaling $\sim 110\text{–}145\text{ m}$ (rounded to 150 m).
3. **Asymmetric verification and two-key removal lock:** Because remote river valleys have sparse foot traffic, requiring a multi-person crowd quorum (such as three independent public reports) before surfacing a hazard leaves crews exposed for weeks. Public reports instead require a live geotagged photograph and enter immediately as `provisional` for rapid dispatcher review. Conversely, erasing a live wire is fatal: public users cannot remove spans, a single verified pilot or officer flagging a cable gone only transitions it to `pending_removal` (still rendered in amber), and permanent archival requires a second independent verified actor.
4. **Standard cockpit output formats:** Exporting ForeFlight Content Packs (strict-subset KML map layers plus `navdata/user_waypoints.csv` with elevations in integer feet), SkyDemon/Garmin GPX 1.1 files (encoding clearance altitude in `<name>` because basic GPX user-waypoint imports strip `<desc>`), and standard GeoJSON allows daily Wi-Fi/4G updates on existing iPads without new certified avionics.

![Valley Gorge Cross-Section: Dual-Cable Marker Wire vs. 3D EFB Clearance Envelope](figures/fig4-gorge-cross-section.svg)
*Figure 3. Cross-sectional comparison of a raised overhead marker wire (illustrating the "duck-under" hazard above an unmarked steel haul rope) and the conservative +150 m vertical by ±300 m horizontal cockpit EFB clearance envelope implemented in `src/geo.ts` and `src/lifecycle.ts`.*

#### Limitations

An electronic database does not detect unlogged temporary wires erected without notice ("clean-screen illusion"), requires institutional stewardship (CAAN, DoED, or AOAN) to avoid data decay, and remains a supplemental situational awareness tool rather than a replacement for weather minimums or physical decommissioning of unused cables.

---

### 3. Active ground-based radio-frequency beacons

Low-power radio-frequency (RF) obstacle transmitters (such as ground FLARM beacons operating in ISM bands around 868/915 MHz) broadcast obstacle coordinates directly to equipped aircraft, closing the update-latency gap for short-term pop-up cables.

In deep Himalayan valleys, however, fixed ground RF beacons face three structural limitations:

* **Terrain masking:** At 868 MHz ($\lambda = 0.345\text{ m}$), granite and phyllite ridges along winding gorges attenuate low-power signals by 30 to 60 dB via knife-edge diffraction, blocking reception around river bends until line of sight opens. A pre-loaded GPS database warns crews through terrain 1 to 2 km before the turn.
* **Winter solar power budget:** Assume a continuous average draw of $P_{\text{avg}} = 1.5\text{ W}$ ($36.0\text{ Wh/day}$) for an RF transceiver, GPS timing receiver, and telemetry watchdog. In a deep winter gorge where topographic shading restricts effective Peak Sun Hours to $\text{PSH} = 2.0\text{ h/day}$, sizing for 7 days of cloudy/snowy autonomy ($252\text{ Wh}$) at 80% depth of discharge, 30% cold-temperature capacity derating at $-10^\circ\text{C}$ to $-15^\circ\text{C}$ ($\eta_{\text{cold}} = 0.70$), and 85% system efficiency ($\eta_{\text{sys}} = 0.85$) requires:
  * Nominal battery capacity: $E_{\text{batt}} = 252 / (0.80 \times 0.70 \times 0.85) = 529.4\text{ Wh}$ ($44.1\text{ Ah}$ at 12 V).
  * Photovoltaic array (with 0.75 MPPT/soiling factor and 1.3 recharge margin): $P_{\text{PV}} = (36.0 / (2.0 \times 0.75)) \times 1.3 = 31.2\text{ W}$ (practically a 40–50 W module plus low-temperature charge-cutoff protection).
* **Compliance paradox:** Contractors reluctant to submit two GPS coordinates to a free registry are unlikely to purchase, secure against theft, and maintain cliff-mounted solar RF installations.

Active RF beacons remain justified primarily as portable, battery-powered units clamped onto short-duration military, disaster-relief, or emergency rigging lines that cannot wait for database synchronization.

---

### 4. Tower-mounted obstruction lighting and bank panels

Solar-powered medium-intensity aviation strobes and high-contrast chevron boards mounted on anchor towers are inexpensive relative to full-span marker cables and do not add mechanical load to the wire. In thin mist or twilight, flashing strobes penetrate further than passive orange paint. Their primary geometric weakness is span width: across a 500 to 800 m gorge, lights mounted on opposing cliffs do not visually communicate mid-span catenary sag or exact crossing elevation along the river centerline.

---

### 5. Airborne wire-detection sensors

Airborne active obstacle-avoidance systems fall into three technologies:^[10]

* **Electromagnetic power-line detectors (e.g., 50/60 Hz field sensors):** Lightweight (~0.4 kg) and moderate in cost (~US$12,000), capable of detecting energized high-voltage lines up to ~1.5 km away. They are completely blind to non-energized steel material ropeways, *tuin* cables, and de-energized lines.
* **Lidar (laser) wire scanners:** Detect 5–10 mm wires at ~500 m in clear air,^[11] but optical wavelengths suffer severe Mie scattering and attenuation in the exact fog and cloud conditions where visual detection fails.
* **Millimeter-wave (mmWave) radar:** Penetrates fog and light precipitation effectively, but installed unit cost (typically US$200,000–500,000+ per airframe), weight penalty (reducing high-altitude useful load), and STC certification overhead render fleet-wide retrofits economically unviable for light commercial utility helicopters in Nepal.

---

### 6. Wire strike protection systems (WSPS)

A mechanical Wire Strike Protection System mounts upper and lower wedge-shaped steel cutters and windshield deflectors onto the helicopter fuselage to guide impacting cables into shear blades.^[10][11] WSPS is a crash-mitigation device rather than a collision-avoidance system and exhibits two physical limits against material ropeways:

1. **Cable strength mismatch:** Standard light-helicopter WSPS installations are qualified to shear up to 3/8-inch (9.525 mm) 7-strand high-strength galvanized steel guy wire (approximate MBL $48\text{ kN}$) at airspeeds above roughly 30 knots.^[11] Hydropower material ropeway track cables commonly use 16 to 24 mm 6×19 IWRC steel wire rope (1960 N/mm² grade):
   * 16 mm cable: cross-sectional area $2.82\times$ WSPS reference, estimated MBL $\approx 178.7\text{ kN}$ ($3.72\times$ limit).
   * 20 mm cable: cross-sectional area $4.41\times$ WSPS reference, estimated MBL $\approx 279.2\text{ kN}$ ($5.82\times$ limit).
   * 24 mm cable: cross-sectional area $6.35\times$ WSPS reference, estimated MBL $\approx 402.0\text{ kN}$ ($8.38\times$ limit).
2. **Unprotected rotor systems:** WSPS provides no protection to the 10.69 m main rotor disc, mast, or tail rotor.

![Wire Strike Protection System (WSPS) Limit vs. Material Ropeway Cable Strength](figures/fig3-wsps-vs-ropeway-mbl.svg)
*Figure 4. Minimum breaking load of 16–24 mm 6×19 IWRC steel material-ropeway cables compared against the 48 kN (3/8-inch galvanized guy wire) qualification threshold of light-helicopter WSPS cutters. Generated from `src/physics.ts`.*

---

## Comparative matrix

| Mitigation approach | Effective in dense fog? | Detects unenergized steel ropeways? | Relative deployment cost | Primary engineering or operational limitation |
| :--- | :--- | :--- | :--- | :--- |
| Electronic GPS registry + cockpit EFB sync | Yes | Yes | Very low (software) | Relies on permit enforcement and active maintenance to avoid unmapped cables |
| Secondary upper marker cable (steel + 600 mm balls) | No | N/A (visual) | Medium–high per span | Heavy tower moment (+70–81 kN·m), fog blindness, raised obstacle envelope |
| Secondary upper marker cable (6 mm UHMWPE + spinners) | No | N/A (visual) | Medium per span | High lateral wind blowout (79.9° at 25 m/s), fog blindness |
| Active ground RF beacons (ground FLARM) | Yes | Yes | Medium per span + cockpit rx | Canyon terrain masking, winter shaded-gorge solar/battery sizing (529 Wh) |
| Tower solar strobes + cliff chevron panels | Partial (thin mist) | N/A (visual) | Low–medium per span | Does not mark mid-span sag across wide gorges |
| Airborne EM 50/60 Hz detector | Yes | **No** | Medium per aircraft | Blind to all non-energized ropeways and *tuin* wires |
| Airborne lidar / mmWave radar | Lidar: No; mmWave: Yes | Yes | Extreme ($200k–$500k+/heli) | Cost, payload penalty at high density altitude, certification |
| Mechanical WSPS cutters | N/A (mitigation) | Partial (< 9.5 mm) | Medium ($20k–$50k/heli) | Cannot shear 16–24 mm steel haul ropes; zero main-rotor protection |

---

## Calculation audit and assumptions

All numerical values and engineering figures in this document are reproduced and regression-tested programmatically in `src/physics.ts`, `src/figures.ts`, `tests/physics.test.ts`, and `tests/figures.test.ts` (runnable via `npm run audit:calcs`, `npm run generate:figures`, and `npm test`).

Key modeling assumptions and known conservative bounds:

1. **Ice accretion excluded:** Winter rime or glaze ice on cables and spheres at 2,200–3,500 m increases both dead weight and effective wind diameter; static and gust loads computed above therefore represent **lower bounds** for winter mountain conditions.
2. **Steady crosswind only:** The elastic state equation evaluates steady aerodynamic drag at 25 m/s and does not model dynamic vortex-induced vibration or wake-induced galloping, which further increases peak tower fatigue loads.
3. **Uniform load distribution:** Discrete sphere masses and drag forces are smeared uniformly over the 500 m span ($q = F/L$). For $N = 16$ evenly spaced point loads, mid-span sag error relative to discrete-point integration is below 0.5%.
4. **Parabolic vs. exact catenary check:** Verified numerically in `src/physics.ts`; maximum deviation across all four configurations is 11 mm over a 500 m span (0.09%).
5. **MBL scaling:** Wire rope breaking loads for 16–24 mm 6×19 IWRC ropes are scaled quadratically from the EN 12385 nominal 10 mm reference ($69.8\text{ kN}$ at $1{,}960\text{ N/mm}^2$); actual manufacturer minimum breaking forces vary by ±3% depending on strand geometry.

---

## References

1. Kedar Shiwakoti, "Cable hazard flagged before, but helicopter strikes it again", *The Kathmandu Post*, 28 December 2026.
2. Civil Aviation Authority of Nepal (CAAN) directive on mapping suspended cables and ropeways following the Dolakha helicopter accident, reported by *Bizness News*, 29 December 2026 (14 Poush 2083 BS).
3. Editorial reporting on the 2015 Nepal aviation inquiry recommendations regarding overhead cable marking, *The Kathmandu Post*, December 2026.
4. Airbus Helicopters, *H125 (AS350 B3e) Technical Specifications* (cruise speed ~135 kt, MTOW 2,250–2,370 kg, rotor diameter 10.69 m, rate of climb 9.1 m/s).
5. International Civil Aviation Organization (ICAO), *Annex 14 to the Convention on International Civil Aviation — Aerodromes, Volume I*, Chapter 6 (600 mm marker sphere diameter and 30 m maximum spacing); FAA Advisory Circular AC 70/7460-1L.
6. Commercial 600 mm aviation warning sphere datasheets (Indolite Indo-Ø600 ABS, 5.0 kg; Revon AO-WS-A1 FRP, 6.3 kg; Farlight polycarbonate, 6.5 kg).
7. EN 12385-4, *Steel wire ropes — Safety — Part 4: Stranded ropes for general lifting applications*, Class 6×19 IWRC 1960 N/mm² (10 mm nominal mass 0.400 kg/m, MBL 69.8 kN).
8. ISO 2307 / Hampidjan DynIce 75 12-strand UHMWPE (Dyneema SK75) rope specifications (6 mm: 0.023 kg/m, 40.8 kN MBL; 10 mm: 0.061 kg/m, 105 kN MBL).
9. Federal Office of Civil Aviation (FOCA / BAZL), Switzerland, *Air Navigation Obstacles* and *Ordinance on Aviation Infrastructure (AvIO, SR 748.131.1)*, Article 63 ff.
10. VAST Aero, *Helicopter Wire Strike Protection and Prevention Devices* (pre-print review, 2024).
11. Transportation Safety Board of Canada, *Aviation Investigation Report A95A0040* (WSPS 3/8-inch galvanized steel cable reference); *AviationStream*, "Helicopter Wire Strikes: Why Pilots Hit Cables", 28 December 2026.
