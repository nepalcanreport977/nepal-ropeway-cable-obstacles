# Obstacle Lifecycle and Trust Specification

Every transition in this state machine biases toward **false positives over false negatives**: warning a crew about a cable that was dismantled yesterday costs altitude; erasing a live steel cable across a gorge is fatal.

## Reporter tiers

| Tier | Role | On create | Verify provisional | Request removal | Confirm removal |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `tier1_aviation` | Commercial pilots, dispatchers, safety officers, military aviation/field personnel | `active` | Yes | Yes | Yes (distinct actor) |
| `tier2_project` | Verified hydropower surveyors, civil engineers, utility operators | `active` | Yes | Yes | Yes (distinct actor) |
| `tier3_public` | Citizens, trekkers, local residents | `provisional` (requires `live_photo`) | No | No | No |

## State transitions

```text
tier3_public (+ live_photo) ---> [ provisional ] ---(tier1/tier2 verify)---> [ active ]
tier1 / tier2 -----------------> [ active ]

[ provisional ]     ---(tier1 reject/spam)-----------------------> [ archived ]
[ active ]          ---(1st verified actor flags removed)--------> [ pending_removal ]
[ pending_removal ] ---(any verified actor confirms standing)----> [ active ]
[ pending_removal ] ---(2nd DISTINCT verified actor confirms)----> [ archived ]
```

## Rationale

1. **Photo-backed single intake over crowd quorum:** Remote valleys have low foot traffic; waiting for three independent citizens delays urgent warnings. A single geotagged photograph enables rapid remote review against satellite imagery.
2. **Two-key removal lock:** Thin steel cables vanish against dark rock in flat mountain light. A single airborne report that a cable was not seen only moves the record to `pending_removal` (still exported in amber caution styling). Permanent archival requires a second distinct verified actor or reviewed ground anchor-dismantling proof.
3. **Sighting reinstatement:** Any verified confirmation that a `pending_removal` wire is still standing immediately restores it to `active` and clears `removal_flag`.
4. **No magnetometer bearing capture:** Winches, diesel generators, and tensioned steel cables deflect smartphone compasses by 20-40 degrees; field capture therefore uses dual GPS, CAD surveys, or one-bank GPS plus an opposite-bank satellite tap.
